// 折光 Refract — rules (spec: RicoShard/gdd/05_game_spec.md). Turn-based: no ticks, one shot = one choose() call.
// Deterministic: no rendering, no wall clock, no unseeded randomness. Same seed + same aim indices = same score.
//
// A beam leaves a fixed emitter, bounces off the walls and off mirrored block faces, and breaks every block it enters
// through an unmirrored face (it passes on without turning). After each shot the board moves down one row; a block
// left on the bottom row when the board has to move ends the match. Five stages, each a fixed recipe.
import { makeRng, createHasher } from './core/index.js';

// --- Spec §0 ---
export const ONE = 256;            // sub-pixels per world unit
export const DIR_SCALE = 4096;     // direction vectors are integers at this scale
export const COLS = 8, ROWS = 10, CELL = 90, FIELD_TOP = 140;
export const EMIT_X = 360, EMIT_Y = 1150;
export const STAGES = 5, STAGE_SHOTS = 10, MAX_SHOTS = 50;
// --- Spec §3 ---
export const RETRY_MAX = 16;
// --- Spec §5 ---
export const STAGE_ROWS = Object.freeze([2, 3, 3, 4, 5]);
export const STAGE_COUNT = Object.freeze([3, 3, 4, 5, 6]);
export const STAGE_MIRROR = Object.freeze([5, 10, 16, 25, 34]);   // percent per face
export const AIM_COUNT = 321;      // angle = 10° + 0.5° × index; index 160 is straight up
export const MAX_BOUNCES = 3;
export const PREVIEW_BOUNCES = 1;
// --- Spec §6 ---
export const BREAK_SCORE = 5, SHOT_BONUS = 10;   // per block / per shot saved, both times the stage number (1..5)
/** Spec §6: what a stage's points are multiplied by. `stage` is the 0-based stage index. */
export const stageWeight = stage => stage + 1;

// Cell byte: bit0 = block, bits1-4 = mirror on the top / right / bottom / left face.
export const BLOCK = 1, FACE_TOP = 0, FACE_RIGHT = 1, FACE_BOTTOM = 2, FACE_LEFT = 3;
export const hasMirror = (cell, face) => (cell >> (face + 1)) & 1;

// --- Spec §3 random streams (never renumber after release) ---
const rng = makeRng({ row: 1, mirror: 2, open: 3, 'row-retry': 4 });

// --- Direction table: Taylor series of basic arithmetic only, mirrored so left and right are exactly symmetric ---
function taylorSin(x) {
  const x2 = x * x;
  let term = x, sum = x;
  for (let k = 1; k < 14; k++) { term *= -x2 / ((2 * k) * (2 * k + 1)); sum += term; }
  return sum;
}
/** AIM_DX[i], AIM_DY[i]: the beam's direction for aim index i (screen coordinates: +y is down, so DY is negative). */
export const AIM_DX = new Int32Array(AIM_COUNT), AIM_DY = new Int32Array(AIM_COUNT);
for (let i = 0; i < AIM_COUNT; i++) {
  const half = 20 + i, r = half <= 180 ? half : 360 - half;          // half-degrees, folded into 10°..90°
  const c = Math.round(taylorSin(((180 - r) * Math.PI) / 360) * DIR_SCALE);
  AIM_DX[i] = half <= 180 ? c : -c;
  AIM_DY[i] = -Math.round(taylorSin((r * Math.PI) / 360) * DIR_SCALE);
}

const CELL_S = CELL * ONE, TOP_S = FIELD_TOP * ONE, EMIT_XS = EMIT_X * ONE, EMIT_YS = EMIT_Y * ONE;
const BELOW = ROWS;                 // the band between the bottom line and the emitter: no cells, walls only

/**
 * Spec §5.2: run one beam over `cells` (mutated: broken blocks are removed). Returns how many blocks broke.
 * `events` (optional array) receives fire / bounce / break / fizzle / exit; coordinates are sub-pixels.
 * `stopAfter` (optional) ends the trace once that many bounces have happened and the next collision is reached
 * (the preview line uses it); the collision is still reported.
 */
export function traceShot(cells, aim, events = null, stopAfter = MAX_BOUNCES) {
  let x = EMIT_XS, y = EMIT_YS, dx = AIM_DX[aim], dy = AIM_DY[aim];
  let col = dx < 0 ? EMIT_X / CELL - 1 : EMIT_X / CELL, row = BELOW;   // a beam on a grid line with dx = 0 is in the column to its right
  let bounces = 0, broken = 0;
  if (events) events.push({ type: 'fire', aim });

  // One collision with a wall or a mirror. Returns true when the beam is gone.
  const hit = wall => {
    if (bounces >= stopAfter) { if (events) events.push(bounces >= MAX_BOUNCES ? { type: 'fizzle', x, y } : { type: 'bounce', x, y, wall }); return true; }
    bounces++;
    if (events) events.push({ type: 'bounce', x, y, wall });
    return false;
  };
  // Enter cell (r, c) through `face`. Returns 0 = entered, 1 = bounced, 2 = beam gone.
  const enter = (r, c, face) => {
    const k = r * COLS + c, cell = cells[k];
    if (!(cell & BLOCK)) return 0;
    if (hasMirror(cell, face)) return hit(false) ? 2 : 1;
    cells[k] = 0; broken++;
    if (events) events.push({ type: 'break', col: c, row: r, n: broken });
    return 0;
  };
  const crossVertical = () => {
    const nc = dx > 0 ? col + 1 : col - 1;
    if (nc < 0 || nc >= COLS) { if (hit(true)) return true; dx = -dx; return false; }
    const r = row === BELOW ? 0 : enter(row, nc, dx > 0 ? FACE_LEFT : FACE_RIGHT);
    if (r === 2) return true;
    if (r === 1) dx = -dx; else col = nc;
    return false;
  };
  const crossHorizontal = () => {
    if (dy < 0) {
      if (row === 0) { if (hit(true)) return true; dy = -dy; return false; }
      const r = enter(row - 1, col, FACE_BOTTOM);
      if (r === 2) return true;
      if (r === 1) dy = -dy; else row--;
      return false;
    }
    if (row === BELOW) { if (events) events.push({ type: 'exit', x }); return true; }
    if (row === ROWS - 1) { row = BELOW; return false; }
    const r = enter(row + 1, col, FACE_TOP);
    if (r === 2) return true;
    if (r === 1) dy = -dy; else row++;
    return false;
  };

  // Every pass crosses one grid line; a beam has at most MAX_BOUNCES + 1 straight runs of at most COLS + ROWS + 1 lines.
  for (let guard = (MAX_BOUNCES + 1) * (COLS + ROWS + 2); guard > 0; guard--) {
    const hy = dy < 0 ? TOP_S + (row === BELOW ? ROWS : row) * CELL_S : row === BELOW ? EMIT_YS : TOP_S + (row + 1) * CELL_S;
    if (dx === 0) { y = hy; if (crossHorizontal()) break; continue; }
    const ay = dy < 0 ? y - hy : hy - y, ady = dy < 0 ? -dy : dy;
    const vx = dx > 0 ? (col + 1) * CELL_S : col * CELL_S;
    const ax = dx > 0 ? vx - x : x - vx, adx = dx > 0 ? dx : -dx;
    const cmp = ax * ady - ay * adx;                 // < 0: the vertical line comes first (exact: both products < 2^31)
    if (cmp < 0) {
      const d = Math.round((ax * ady) / adx);
      x = vx; y += dy < 0 ? -d : d;
      if (crossVertical()) break;
    } else if (cmp > 0) {
      const d = Math.round((ay * adx) / ady);
      y = hy; x += dx < 0 ? -d : d;
      if (crossHorizontal()) break;
    } else {                                         // on a grid corner: the vertical line first, then the horizontal one
      x = vx; y = hy;
      if (crossVertical() || crossHorizontal()) break;
    }
  }
  return broken;
}

/** Spec §5.4: the points of the preview line for this aim (sub-pixels), computed by the same trace as the shot. */
export function previewPath(sim, aim) {
  const events = [];
  traceShot(sim.cells.slice(), aim, events, PREVIEW_BOUNCES);
  const pts = [{ x: EMIT_XS, y: EMIT_YS }];
  for (const e of events) {
    if (e.type === 'bounce' || e.type === 'fizzle') pts.push({ x: e.x, y: e.y });
    else if (e.type === 'exit') pts.push({ x: e.x, y: EMIT_YS });
  }
  return pts;
}

// ---------- board generation (spec §3, §5.1) ----------
const ALL_COLS = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7]);
const FALLBACK_COLS = Object.freeze([0, 2, 4, 5, 7, 1]);

function blockAt(seed, k, j, percent) {
  const v = rng.int(seed, 'mirror', k * COLS + j, 100000000);
  // A face against a side wall can never be reached: it carries no mirror and does not count as an open face.
  const reach = [];
  let faces = 0;
  for (let f = 0, d = 1; f < 4; f++, d *= 100) {
    if ((f === FACE_LEFT && j === 0) || (f === FACE_RIGHT && j === COLS - 1)) continue;
    reach.push(f);
    if (Math.floor(v / d) % 100 < percent) faces |= 1 << f;
  }
  if (reach.every(f => (faces >> f) & 1)) faces &= ~(1 << reach[rng.int(seed, 'open', k * COLS + j, reach.length)]);
  return BLOCK | (faces << 1);
}

function writeRow(cells, seed, r, k, cols, percent) {
  cells.fill(0, r * COLS, (r + 1) * COLS);
  for (const j of cols) cells[r * COLS + j] = percent < 0 ? BLOCK : blockAt(seed, k, j, percent);
}

/** True when at least one aim breaks at least one block on this board. */
export function hasBreakingShot(cells) {
  for (let aim = 0; aim < AIM_COUNT; aim++) if (traceShot(cells.slice(), aim) > 0) return true;
  return false;
}

/**
 * Indices of the blocks that can never break, whatever is shot (spec §3 "解鎖"). The beam enters a block from an
 * empty neighbouring cell, so a block can break when one of its unmirrored faces looks at an empty cell, at the space
 * above or below the board, or at a block that can itself break. Faces against the side walls never count.
 * Moving the board down keeps every neighbour, so one check when the stage starts holds for the whole stage.
 */
export function lockedBlocks(cells) {
  const ok = new Uint8Array(cells.length);
  const free = (r, c) => r < 0 || r >= ROWS || !(cells[r * COLS + c] & BLOCK) || ok[r * COLS + c] === 1;
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (!(cell & BLOCK) || ok[i]) continue;
      const r = (i / COLS) | 0, c = i % COLS;
      if ((!hasMirror(cell, FACE_TOP) && free(r - 1, c)) || (!hasMirror(cell, FACE_BOTTOM) && free(r + 1, c))
        || (c < COLS - 1 && !hasMirror(cell, FACE_RIGHT) && free(r, c + 1)) || (c > 0 && !hasMirror(cell, FACE_LEFT) && free(r, c - 1))) { ok[i] = 1; changed = true; }
    }
  }
  const locked = [];
  for (let i = 0; i < cells.length; i++) if ((cells[i] & BLOCK) && !ok[i]) locked.push(i);
  return locked;
}

/** Spec §3 "解鎖": take the bottom mirror off the lowest locked block (leftmost in its row) until none is locked. */
function unlock(cells) {
  for (let locked = lockedBlocks(cells); locked.length > 0; locked = lockedBlocks(cells)) {
    const row = (locked[locked.length - 1] / COLS) | 0;
    cells[locked.find(i => ((i / COLS) | 0) === row)] &= ~(1 << (FACE_BOTTOM + 1));
  }
}

export const blocksLeft = cells => { let n = 0; for (let i = 0; i < cells.length; i++) n += cells[i] & BLOCK; return n; };

function startStage(sim) {
  const s = sim.stage, rows = STAGE_ROWS[s], n = STAGE_COUNT[s], percent = STAGE_MIRROR[s], seed = sim.seed;
  sim.cells.fill(0);
  for (let r = 0; r < rows; r++) writeRow(sim.cells, seed, r, sim.rowsMade + r, rng.shuffle(seed, 'row', sim.rowsMade + r, ALL_COLS).slice(0, n), percent);
  const last = rows - 1, k = sim.rowsMade + last;
  for (let attempt = 0; !hasBreakingShot(sim.cells); attempt++) {
    if (attempt === RETRY_MAX) { writeRow(sim.cells, seed, last, k, FALLBACK_COLS.slice(0, n), -1); break; }
    writeRow(sim.cells, seed, last, k, rng.shuffle(seed, 'row-retry', k * RETRY_MAX + attempt, ALL_COLS).slice(0, n), percent);
  }
  unlock(sim.cells);
  sim.rowsMade += rows;
  sim.stageShots = 0;
}

// ---------- GameDef ----------
export function createSim(seed) {
  const sim = {
    seed: seed >>> 0, shots: 0, stage: 0, stageShots: 0, rowsMade: 0,
    cells: new Uint8Array(COLS * ROWS),
    score: 0, broken: 0, breakPts: 0, savedShots: 0, shotBonus: 0, wasted: 0, ended: 0,
    events: [], recordEvents: true,
  };
  startStage(sim);
  return sim;
}

export const phase = sim => (sim.ended ? 'over' : 'choice');
export function step() {}   // never called: maxTicks is 0

/** Spec §4: one shot. Returns false, leaving the sim untouched, when the aim index is not legal. */
export function choose(sim, aim) {
  if (sim.ended || !Number.isInteger(aim) || aim < 0 || aim >= AIM_COUNT) return false;
  const ev = sim.recordEvents ? sim.events : null;
  sim.events.length = 0;
  sim.shots++; sim.stageShots++;

  const n = traceShot(sim.cells, aim, ev), w = stageWeight(sim.stage);
  sim.broken += n; sim.breakPts += n * BREAK_SCORE * w; sim.score += n * BREAK_SCORE * w;
  if (n === 0) sim.wasted++;

  if (blocksLeft(sim.cells) === 0) {
    const saved = STAGE_SHOTS - sim.stageShots;
    sim.savedShots += saved; sim.shotBonus += saved * SHOT_BONUS * w; sim.score += saved * SHOT_BONUS * w;
    if (ev) ev.push({ type: 'stageClear', stage: sim.stage, saved });
    sim.stage++;
    if (sim.stage === STAGES) { sim.ended = 1; if (ev) ev.push({ type: 'over', reason: 'clear' }); }
    else { startStage(sim); if (ev) ev.push({ type: 'stageStart', stage: sim.stage }); }
    return true;
  }
  const cells = sim.cells, bottom = (ROWS - 1) * COLS;
  for (let j = 0; j < COLS; j++) {
    if (cells[bottom + j] & BLOCK) { sim.ended = 2; if (ev) ev.push({ type: 'over', reason: 'crush' }); return true; }
  }
  cells.copyWithin(COLS, 0, bottom);
  cells.fill(0, 0, COLS);
  if (ev) ev.push({ type: 'descend' });
  return true;
}

export const score = sim => sim.score;
export const completed = sim => sim.ended === 1;
export const scoreBreakdown = sim => ({
  broken: sim.broken, breakPts: sim.breakPts,
  savedShots: sim.savedShots, shotBonus: sim.shotBonus,
  wasted: sim.wasted, stage: sim.stage, cleared: sim.ended === 1,
});

export function stateHash(sim) {
  return createHasher(sim.seed).mixAll([
    sim.shots, sim.stage, sim.stageShots, sim.rowsMade, sim.score, sim.broken, sim.breakPts, sim.savedShots, sim.shotBonus, sim.wasted, sim.ended,
  ]).mixAll(sim.cells).value();
}

/** GameDef consumed by core/match.js (Recorder, replay, verify) and tools/skill-evidence.mjs. */
export const GAME = Object.freeze({
  id: 'refract', version: 4, maxTicks: 0, maxChoices: MAX_SHOTS,
  createSim, step, phase, choose, score, stateHash, scoreBreakdown, completed,
});
