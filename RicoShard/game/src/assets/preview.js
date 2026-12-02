// Art review page for N6 (not part of the build: only index.html is an entry). Composes three mock screens with
// Canvas 2D from the same atlas the game bakes at boot. Boards and light paths come from the sim, so what is drawn
// here is what the rules produce. The render layer (N7) draws the same frames with Pixi sprites.
import { bakeAtlas, bakeBackground, FRAMES } from './atlas.js';
import { BEAM, BG, INK, LINE, MIRROR, STAGE_TINT, css } from './palette.js';
import {
  AIM_COUNT, BLOCK, CELL, COLS, EMIT_X, EMIT_Y, FIELD_TOP, ONE, ROWS,
  FACE_TOP, FACE_RIGHT, FACE_BOTTOM, FACE_LEFT, choose, createSim, hasMirror, previewPath, traceShot,
} from '../sim/sim.js';

const W = 720, H = 1280, BOTTOM = FIELD_TOP + ROWS * CELL, UP = (AIM_COUNT - 1) / 2;
const atlas = bakeAtlas().canvas;
const bg = bakeBackground({ width: W, height: H, cols: COLS, rows: ROWS, cell: CELL, fieldTop: FIELD_TOP, emitY: EMIT_Y });

const tintCache = new Map();
/** A frame multiplied by a colour (what Pixi's `tint` does). */
function tinted(name, color) {
  const key = name + color;
  if (tintCache.has(key)) return tintCache.get(key);
  const f = FRAMES[name], c = document.createElement('canvas'); c.width = f.w; c.height = f.h;
  const g = c.getContext('2d');
  g.drawImage(atlas, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
  g.globalCompositeOperation = 'multiply'; g.fillStyle = css(color); g.fillRect(0, 0, f.w, f.h);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(atlas, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
  tintCache.set(key, c); return c;
}
const frame = (g, name, x, y, w = FRAMES[name].w, h = FRAMES[name].h) => { const f = FRAMES[name]; g.drawImage(atlas, f.x, f.y, f.w, f.h, x, y, w, h); };

function board(g, cells, stage, ghost = new Set()) {
  // shadows first, under every block: the key light is upper left, so they fall to the lower right
  for (let i = 0; i < cells.length; i++) {
    if (!(cells[i] & BLOCK) || ghost.has(i)) continue;
    frame(g, 'shadow', (i % COLS) * CELL - 3 + 7, FIELD_TOP + ((i / COLS) | 0) * CELL - 3 + 11);
  }
  for (let i = 0; i < cells.length; i++) {
    if (!(cells[i] & BLOCK)) continue;
    const x = (i % COLS) * CELL, y = FIELD_TOP + ((i / COLS) | 0) * CELL;
    g.globalAlpha = ghost.has(i) ? 0.25 : 1;
    g.drawImage(tinted('block', STAGE_TINT[stage]), x, y); frame(g, 'blockFace', x, y);
    // the mirror frame lies along the top edge; the other three faces are the same frame rotated about the cell centre
    for (const [face, turn] of [[FACE_TOP, 0], [FACE_RIGHT, 1], [FACE_BOTTOM, 2], [FACE_LEFT, 3]]) {
      if (!hasMirror(cells[i], face)) continue;
      g.save(); g.translate(x + CELL / 2, y + CELL / 2); g.rotate(turn * Math.PI / 2);
      frame(g, 'mirror', -40, -CELL / 2 + 1, 80, 22); g.restore();   // same size and inset as render/view.js
    }
  }
  g.globalAlpha = 1;
}

function bottomLine(g, color) { g.drawImage(tinted('line', color), 0, 0, 8, 8, 0, BOTTOM - 3, W, 6); }
function emitter(g) { glowAt(g, { x: EMIT_X, y: EMIT_Y }, BEAM.spark, 150, 0.55); const f = FRAMES.emitter; frame(g, 'emitter', EMIT_X - f.w / 2, EMIT_Y - f.h / 2); }

function segment(g, a, b, name, color, thick) {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), f = FRAMES[name];
  g.save(); g.translate(a.x, a.y); g.rotate(Math.atan2(dy, dx));
  g.drawImage(tinted(name, color), 0, 0, f.w, f.h, 0, -thick / 2, len, thick); g.restore();
}
function beam(g, pts) {
  // normal blend: a wide soft halo, an orange band with round joints, then the pale core on top
  g.globalAlpha = 0.5; for (let i = 1; i < pts.length; i++) segment(g, pts[i - 1], pts[i], 'beamHalo', BEAM.halo, 64); g.globalAlpha = 1;
  for (let i = 1; i < pts.length; i++) segment(g, pts[i - 1], pts[i], 'beamGlow', BEAM.glow, 18);
  for (const p of pts.slice(1, -1)) g.drawImage(tinted('dot', BEAM.glow), p.x - 9, p.y - 9, 18, 18);
  for (let i = 1; i < pts.length; i++) segment(g, pts[i - 1], pts[i], 'beamCore', BEAM.core, 8);
}
function dashes(g, pts) {
  const f = FRAMES.dash, step = 30;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
    for (let d = step / 2; d < len; d += step) {
      g.save(); g.translate(a.x + (b.x - a.x) * d / len, a.y + (b.y - a.y) * d / len); g.rotate(ang);
      g.globalAlpha = i === 1 ? 0.75 : 0.4;                       // the part after the bounce is fainter
      g.drawImage(tinted('dash', BEAM.preview), -f.w / 2, -f.h / 2); g.restore();
    }
  }
  g.globalAlpha = 1;
}
function glowAt(g, p, color, size, alpha = 1) { g.globalAlpha = alpha; g.drawImage(tinted('glow', color), p.x - size / 2, p.y - size / 2, size, size); g.globalAlpha = 1; }
function glint(g, p, size, turn = 0) { g.save(); g.translate(p.x, p.y); g.rotate(turn); g.drawImage(tinted('sparkle', BEAM.glint), -size / 2, -size / 2, size, size); g.restore(); }
function spark(g, p, color, size) { g.drawImage(tinted('dot', color), p.x - size / 2, p.y - size / 2, size, size); }
function shatter(g, col, row, color) {
  const cx = col * CELL + CELL / 2, cy = FIELD_TOP + row * CELL + CELL / 2;
  glowAt(g, { x: cx, y: cy }, 0xffffff, 130, 0.8);
  g.drawImage(tinted('ring', color), cx - 44, cy - 44, 88, 88);
  for (let k = 0; k < 9; k++) {                                   // fixed layout: a preview, not the particle system
    const a = k * 0.7 + 0.3, r = 22 + (k % 3) * 14;
    g.save(); g.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.rotate(a * 2);
    g.drawImage(tinted('shard', color), -8, -8); g.restore();
  }
}
const world = p => ({ x: p.x / ONE, y: p.y / ONE });

function atStage(seed, stage) {
  const sim = createSim(seed); sim.recordEvents = false;
  for (let s = 0; s < stage; s++) { sim.cells.fill(0); choose(sim, UP); }   // an empty board: the shot starts the next stage
  return sim;
}
function bestAim(cells) {
  let best = UP, bestN = -1;
  for (let aim = 0; aim < AIM_COUNT; aim++) { const n = traceShot(cells.slice(), aim); if (n > bestN) { bestN = n; best = aim; } }
  return best;
}
const ctx = id => { const g = document.getElementById(id).getContext('2d'); g.drawImage(bg, 0, 0); return g; };

// A: stage 1, aiming
{
  const g = ctx('s1'), sim = atStage(1234, 0);
  bottomLine(g, LINE.calm); board(g, sim.cells, 0); dashes(g, previewPath(sim, 118).map(world)); emitter(g);
}
// B: stage 4, one shot replayed
{
  const g = ctx('s2'), sim = atStage(1234, 3), aim = bestAim(sim.cells), events = [];
  traceShot(sim.cells.slice(), aim, events);
  const pts = [{ x: EMIT_X, y: EMIT_Y }], broken = new Set();
  for (const e of events) {
    if (e.type === 'bounce' || e.type === 'fizzle') pts.push(world(e));
    else if (e.type === 'exit') pts.push({ x: e.x / ONE, y: EMIT_Y });
    else if (e.type === 'break') broken.add(e.row * COLS + e.col);
  }
  bottomLine(g, LINE.calm); board(g, sim.cells, 3, broken);
  for (const i of broken) shatter(g, i % COLS, (i / COLS) | 0, STAGE_TINT[3]);
  beam(g, pts);
  for (const p of pts.slice(1, -1)) { glowAt(g, p, BEAM.spark, 110, 0.85); spark(g, p, BEAM.core, 20); glint(g, p, 54); glint(g, p, 30, Math.PI / 4); }
  emitter(g);
}
// C: stage 5, danger line (the board moved down for the mock-up)
{
  const g = ctx('s3'), sim = atStage(1234, 4), cells = new Uint8Array(sim.cells.length);
  let low = 0; for (let i = 0; i < sim.cells.length; i++) if (sim.cells[i] & BLOCK) low = (i / COLS) | 0;
  const shift = (ROWS - 2 - low) * COLS;
  for (let i = 0; i < sim.cells.length; i++) if (sim.cells[i] && i + shift < cells.length) cells[i + shift] = sim.cells[i];
  bottomLine(g, LINE.danger); board(g, cells, 4); emitter(g);
}

// atlas on a checker (transparent areas show the checker)
{
  const g = document.getElementById('atlas').getContext('2d');
  for (let y = 0; y < 256; y += 8) for (let x = 0; x < 256; x += 8) { g.fillStyle = ((x + y) / 8) % 2 ? '#8f8aa8' : '#857f9f'; g.fillRect(x, y, 8, 8); }
  g.drawImage(atlas, 0, 0);
}
const row = (label, colors) => `<div>${label} ${colors.map(c => `<span class="sw" style="background:${c}" title="${c}"></span>`).join('')}</div>`;
document.getElementById('pal').innerHTML =
  row('各段晶塊', STAGE_TINT.map(css)) + row('光束 核心／外帶／預覽／落空／火花', [BEAM.core, BEAM.glow, BEAM.preview, BEAM.whiff, BEAM.spark].map(css)) +
  row('底線 平時／預警／壓線', [LINE.calm, LINE.danger, LINE.lost].map(css)) + row('鏡面', [MIRROR.top, MIRROR.base, MIRROR.edge]) + row('外框線／底色', [INK, BG.top, BG.below]);
