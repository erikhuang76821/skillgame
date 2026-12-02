// 折光 Refract: rule determinism and fairness (spec gdd/05 §12). Test names follow the template where they apply.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Recorder, playMatch, verify, replay, hash32 } from '../src/sim/core/index.js';
import {
  GAME, createSim, choose, phase, stateHash, traceShot, previewPath, hasBreakingShot, lockedBlocks, blocksLeft, hasMirror,
  AIM_COUNT, AIM_DX, AIM_DY, BLOCK, COLS, ROWS, CELL, ONE, FIELD_TOP, EMIT_X, EMIT_Y, STAGES, STAGE_SHOTS, MAX_SHOTS,
  STAGE_ROWS, STAGE_COUNT, MAX_BOUNCES, PREVIEW_BOUNCES, BREAK_SCORE, SHOT_BONUS, FACE_TOP, FACE_RIGHT, FACE_BOTTOM, FACE_LEFT,
} from '../src/sim/sim.js';
import { STRATEGIES } from '../tools/strategies.mjs';
import { runEvidence } from '../tools/lib/evidence.mjs';

const play = role => Object.values(STRATEGIES).find(s => s.role === role).policy;
const STRONG = play('strong'), SIMPLE = play('simple'), RANDOM = play('random');
const UP = (AIM_COUNT - 1) / 2;
const board = blocks => { const c = new Uint8Array(COLS * ROWS); for (const [row, col, faces = 0] of blocks) c[row * COLS + col] = BLOCK | (faces << 1); return c; };
const shoot = (cells, aim) => { const events = []; const n = traceShot(cells, aim, events); return { n, events, types: events.map(e => e.type) }; };

test('same seed + same inputs => identical result', () => {
  assert.deepEqual(playMatch(GAME, 1234, STRONG).result(), playMatch(GAME, 1234, STRONG).result());
});

test('golden match (cross-engine determinism; update only when GAME.version is bumped)', () => {
  assert.deepEqual(playMatch(GAME, 1234, STRONG).result(), GOLDEN);
});
const GOLDEN = { game: 'refract', version: 4, seed: 1234, ticks: 0, score: 2460, hash: 164229353 };

test('uploaded match verifies; a tampered score, version, extra shot, missing shot or swapped order does not', () => {
  const up = playMatch(GAME, 98765, SIMPLE).upload();
  assert.equal(verify(GAME, up).valid, true);
  assert.ok(up.choices.length >= 3);
  assert.equal(verify(GAME, { ...up, score: up.score + BREAK_SCORE }).valid, false);
  assert.equal(verify(GAME, { ...up, version: up.version + 1 }).valid, false);
  const n = up.choices.length;
  assert.equal(verify(GAME, { ...up, choices: [...up.choices, [0, n, UP]] }).valid, false, 'one more shot');
  assert.equal(verify(GAME, { ...up, choices: up.choices.slice(0, -1) }).valid, false, 'one shot fewer');
  const strong = playMatch(GAME, 98765, STRONG).upload();
  const i = strong.choices.findIndex((c, k) => k > 0 && c[2] !== strong.choices[k - 1][2]);
  const swapped = strong.choices.map(c => c.slice());
  [swapped[i][2], swapped[i - 1][2]] = [swapped[i - 1][2], swapped[i][2]];
  assert.equal(verify(GAME, { ...strong, choices: swapped }).valid, false, 'two shots swapped');
});

test('different seeds diverge', () => {
  assert.notEqual(playMatch(GAME, 1, STRONG).result().hash, playMatch(GAME, 2, STRONG).result().hash);
});

/** The five stage boards of a seed, taken without playing: empty the board, and the next shot starts the next stage. */
function stageBoards(seed) {
  const sim = createSim(seed), boards = [];
  for (let s = 0; s < STAGES; s++) {
    boards.push(Array.from(sim.cells));
    sim.cells.fill(0);
    assert.equal(choose(sim, UP), true);
  }
  assert.equal(sim.ended, 1);
  return boards;
}

test('the challenge depends only on the seed, not on player behaviour (fairness E2)', () => {
  for (const seed of [77, 4242]) {
    const want = stageBoards(seed);
    for (const policy of [STRONG, RANDOM, SIMPLE]) {
      const rec = new Recorder(GAME, seed);
      let seen = 0;
      const check = () => { assert.deepEqual(Array.from(rec.sim.cells), want[rec.sim.stage]); seen++; };
      check();
      while (rec.phase !== 'over') {
        const before = rec.sim.stage;
        rec.choose(policy.pick(rec.sim));
        if (rec.sim.stage !== before && rec.phase !== 'over') check();
      }
      if (policy === STRONG) assert.ok(seen >= 3, `the strong strategy saw ${seen} stage boards`);
    }
  }
});

test('render events never change the outcome (recordEvents off = same hash)', () => {
  const rec = new Recorder(GAME, 4242);                  // events on, like the live client
  while (rec.phase !== 'over') rec.choose(RANDOM.pick(rec.sim));
  assert.equal(rec.sim.recordEvents, true);
  const r = replay(GAME, 4242, rec.log, rec.choices, rec.ticks);   // events off, like the server
  assert.equal(r.valid, true);
  assert.equal(r.hash, rec.result().hash);
});

test('a refused shot leaves the sim untouched', () => {
  const sim = createSim(5), h = stateHash(sim), cells = Array.from(sim.cells);
  for (const bad of [-1, AIM_COUNT, 1.5, NaN, '3', undefined]) assert.equal(choose(sim, bad), false, String(bad));
  assert.equal(stateHash(sim), h); assert.deepEqual(Array.from(sim.cells), cells); assert.equal(sim.shots, 0);
  const done = playMatch(GAME, 5, SIMPLE).sim, hd = stateHash(done);
  assert.equal(phase(done), 'over');
  assert.equal(choose(done, UP), false);
  assert.equal(stateHash(done), hd);
});

test('aim table: straight up in the middle, left and right exactly mirrored, never horizontal', () => {
  assert.equal(AIM_DX[UP], 0); assert.equal(AIM_DY[UP], -4096);
  for (let i = 0; i < AIM_COUNT; i++) {
    assert.equal(AIM_DX[i] + AIM_DX[AIM_COUNT - 1 - i], 0); assert.equal(AIM_DY[i], AIM_DY[AIM_COUNT - 1 - i]);
    assert.ok(AIM_DY[i] < 0);
    if (i < UP) assert.ok(AIM_DX[i] > AIM_DX[i + 1], 'index 0 points right, the last one left');
    const len2 = AIM_DX[i] ** 2 + AIM_DY[i] ** 2;
    assert.ok(Math.abs(len2 - 4096 ** 2) < 3 * 4096, `unit length at ${i}`);
  }
});

test('beam rules: walls, mirrors, breaking without turning, corner order, bounce cap, exit', () => {
  const topY = FIELD_TOP * ONE, midX = EMIT_X * ONE;
  // Empty board, straight up: one bounce on the top wall, then out past the emitter.
  let s = shoot(board([]), UP);
  assert.deepEqual(s.events, [{ type: 'fire', aim: UP }, { type: 'bounce', x: midX, y: topY, wall: true }, { type: 'exit', x: midX }]);
  // Straight up runs in column 4 (the emitter sits on the line between columns 3 and 4).
  let cells = board([[5, 3], [5, 4]]);
  s = shoot(cells, UP);
  assert.deepEqual(s.types, ['fire', 'break', 'bounce', 'exit']);
  assert.deepEqual(s.events[1], { type: 'break', col: 4, row: 5, n: 1 });
  assert.equal(cells[5 * COLS + 3], BLOCK, 'the block left of the line is untouched');
  // A mirror on the bottom face turns the beam back; the block stays.
  cells = board([[5, 4, 1 << FACE_BOTTOM]]);
  s = shoot(cells, UP);
  assert.deepEqual(s.events.slice(1), [{ type: 'bounce', x: midX, y: (FIELD_TOP + 6 * CELL) * ONE, wall: false }, { type: 'exit', x: midX }]);
  assert.equal(s.n, 0); assert.equal(blocksLeft(cells), 1);
  // Mirrors on the other faces do not matter when the beam comes in through the open one, and it passes on to the next block.
  cells = board([[5, 4, (1 << FACE_TOP) | (1 << FACE_LEFT) | (1 << FACE_RIGHT)], [2, 4]]);
  s = shoot(cells, UP);
  assert.deepEqual(s.types, ['fire', 'break', 'break', 'bounce', 'exit']);
  assert.deepEqual(s.events[2], { type: 'break', col: 4, row: 2, n: 2 });
  // A block with only its top face open breaks on the way down, after the top wall.
  cells = board([[3, 4, (1 << FACE_BOTTOM) | (1 << FACE_LEFT) | (1 << FACE_RIGHT)], [3, 5]]);
  s = shoot(cells, UP);
  assert.deepEqual(s.types, ['fire', 'bounce', 'exit'], 'straight up is turned back by the bottom mirror');
  // No aim ever bounces more than the cap, every beam ends exactly once, and a shot never adds blocks.
  const seeded = createSim(31).cells;
  for (const base of [board([]), seeded]) {
    for (let aim = 0; aim < AIM_COUNT; aim++) {
      const c = base.slice(), r = shoot(c, aim);
      assert.ok(r.types.filter(t => t === 'bounce').length <= MAX_BOUNCES);
      assert.equal(r.types.filter(t => t === 'exit' || t === 'fizzle').length, 1);
      assert.ok(['exit', 'fizzle'].includes(r.types.at(-1)));
      assert.equal(blocksLeft(base) - blocksLeft(c), r.n);
      for (const e of r.events) if ('x' in e) assert.ok(Number.isInteger(e.x) && e.x >= 0 && e.x <= COLS * CELL * ONE);
    }
  }
  // The shallowest aim rattles between the side walls and runs out of bounces before it gets anywhere.
  s = shoot(board([]), 0);
  assert.equal(s.types.filter(t => t === 'bounce').length, MAX_BOUNCES);
  // A mirrored run is the exact mirror image.
  for (const aim of [3, 57, 131]) {
    const a = shoot(board([]), aim).events, b = shoot(board([]), AIM_COUNT - 1 - aim).events;
    assert.deepEqual(b.filter(e => 'x' in e).map(e => e.x), a.filter(e => 'x' in e).map(e => COLS * CELL * ONE - e.x));
  }
});

test('every stage of every seed can be played: some aim breaks a block, and no block is out of reach for good', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const boards = stageBoards(seed);
    boards.forEach((cells, s) => {
      const b = Uint8Array.from(cells);
      assert.equal(blocksLeft(b), STAGE_ROWS[s] * STAGE_COUNT[s], `seed ${seed} stage ${s}: block count`);
      assert.ok(b.subarray(STAGE_ROWS[s] * COLS).every(v => v === 0), 'a stage fills the top rows only');
      assert.ok(hasBreakingShot(b), `seed ${seed} stage ${s}: no aim breaks anything`);
      assert.deepEqual(lockedBlocks(b), [], `seed ${seed} stage ${s}: blocks that can never break`);
      b.forEach((cell, i) => {
        if (!(cell & BLOCK)) return;
        const j = i % COLS;
        const open = [FACE_TOP, FACE_BOTTOM, ...(j > 0 ? [FACE_LEFT] : []), ...(j < COLS - 1 ? [FACE_RIGHT] : [])].filter(f => !hasMirror(cell, f));
        assert.ok(open.length > 0, `seed ${seed} stage ${s} cell ${i}: every reachable face is mirrored`);
        if (j === 0) assert.equal(hasMirror(cell, FACE_LEFT), 0);
        if (j === COLS - 1) assert.equal(hasMirror(cell, FACE_RIGHT), 0);
      });
    });
  }
});

test('locked blocks: two neighbours whose only open faces look at each other, chains ending in such a pair, walls', () => {
  const all = 15, only = f => all & ~(1 << f);
  assert.deepEqual(lockedBlocks(board([[2, 3, only(FACE_RIGHT)], [2, 4, only(FACE_LEFT)]])), [2 * COLS + 3, 2 * COLS + 4]);
  assert.deepEqual(lockedBlocks(board([[2, 3, only(FACE_BOTTOM)], [3, 3, only(FACE_TOP)]])), [2 * COLS + 3, 3 * COLS + 3]);
  assert.deepEqual(lockedBlocks(board([[2, 2, only(FACE_RIGHT)], [2, 3, only(FACE_RIGHT)], [2, 4, only(FACE_LEFT)]])).length, 3, 'a chain into a locked pair');
  assert.deepEqual(lockedBlocks(board([[2, 3, only(FACE_RIGHT)], [2, 4, only(FACE_TOP)]])), [], 'the neighbour can break first');
  assert.deepEqual(lockedBlocks(board([[0, 3, only(FACE_TOP)], [9, 3, only(FACE_BOTTOM)]])), [], 'above and below the board is open space');
  assert.deepEqual(lockedBlocks(board([[4, 0, only(FACE_LEFT)], [4, 7, only(FACE_RIGHT)]])), [4 * COLS, 4 * COLS + 7], 'a face on a side wall never counts');
});

test('the preview line is the start of the real beam (same trace, spec §5.4)', () => {
  for (const seed of [3, 8, 21]) {
    const sim = createSim(seed);
    for (let k = 0; k < 4 && phase(sim) === 'choice'; k++) choose(sim, RANDOM.pick(sim));
    if (phase(sim) !== 'choice') continue;
    for (let aim = 0; aim < AIM_COUNT; aim += 7) {
      const before = Array.from(sim.cells), pts = previewPath(sim, aim);
      assert.deepEqual(Array.from(sim.cells), before, 'the preview never changes the board');
      const real = shoot(sim.cells.slice(), aim).events.filter(e => e.type !== 'fire' && e.type !== 'break')
        .map(e => ({ x: e.x, y: e.type === 'exit' ? EMIT_Y * ONE : e.y }));
      assert.deepEqual(pts[0], { x: EMIT_X * ONE, y: EMIT_Y * ONE });
      assert.ok(pts.length - 1 <= PREVIEW_BOUNCES + 1);
      assert.deepEqual(pts.slice(1), real.slice(0, pts.length - 1));
      if (real.length > PREVIEW_BOUNCES + 1) assert.equal(pts.length - 1, PREVIEW_BOUNCES + 1);
    }
  }
});

test('invariants under random shots: counts, score parts, shot caps, integer state', () => {
  let MAX_SCORE = 0;
  for (let k = 0; k < STAGES; k++) MAX_SCORE += (STAGE_ROWS[k] * STAGE_COUNT[k] * BREAK_SCORE + (STAGE_SHOTS - 1) * SHOT_BONUS) * (k + 1);
  assert.equal(MAX_SCORE, 2800);
  for (let seed = 500; seed < 540; seed++) {
    const sim = createSim(seed);
    let made = blocksLeft(sim.cells), shot = 0;
    while (phase(sim) === 'choice') {
      const stage = sim.stage, left = blocksLeft(sim.cells);
      assert.equal(choose(sim, hash32(seed, 17, shot++) % AIM_COUNT), true);
      const types = sim.events.map(e => e.type);
      assert.equal(types[0], 'fire');
      if (sim.stage !== stage) {
        assert.ok(types.includes('stageClear'));
        if (!sim.ended) { assert.ok(types.includes('stageStart')); made += blocksLeft(sim.cells); assert.equal(sim.stageShots, 0); }
      } else if (!sim.ended) {
        assert.equal(types.at(-1), 'descend');
        assert.equal(blocksLeft(sim.cells), left - types.filter(t => t === 'break').length);
      }
      assert.equal(blocksLeft(sim.cells), made - sim.broken);
      assert.equal(sim.score, sim.breakPts + sim.shotBonus);
      assert.ok(sim.breakPts >= sim.broken * BREAK_SCORE && sim.breakPts <= sim.broken * BREAK_SCORE * STAGES && sim.shotBonus >= sim.savedShots * SHOT_BONUS);
      assert.ok(sim.stageShots <= STAGE_SHOTS && sim.shots <= MAX_SHOTS && sim.score <= MAX_SCORE && sim.wasted <= sim.shots);
      for (const k of ['shots', 'stage', 'stageShots', 'rowsMade', 'score', 'broken', 'breakPts', 'savedShots', 'shotBonus', 'wasted', 'ended']) assert.ok(Number.isInteger(sim[k]) && sim[k] >= 0, k);
      if (sim.ended) assert.equal(sim.events.at(-1).type, 'over');
    }
    assert.ok(sim.ended === 1 || sim.ended === 2);
    if (sim.ended === 2) assert.ok(blocksLeft(sim.cells) > 0, 'a crushed match keeps its score and its board');
  }
});

test('the bottom line: a block on the last row after a shot ends the match; otherwise the board moves down one row', () => {
  const sim = createSim(9);
  sim.cells.set(board([[ROWS - 2, 0, 1 << FACE_BOTTOM]]));
  choose(sim, UP);
  assert.equal(sim.ended, 0); assert.equal(sim.cells[(ROWS - 1) * COLS], BLOCK | (1 << (FACE_BOTTOM + 1)));
  const score = sim.score;
  choose(sim, UP);
  assert.equal(sim.ended, 2); assert.equal(sim.score, score); assert.equal(sim.events.at(-1).reason, 'crush');
  // Clearing a stage pays the shots saved; the last stage ends the match.
  const fast = createSim(9);
  fast.cells.set(board([[4, 4]]));
  choose(fast, UP);
  assert.deepEqual([fast.stage, fast.score, fast.shotBonus, fast.stageShots], [1, BREAK_SCORE + (STAGE_SHOTS - 1) * SHOT_BONUS, (STAGE_SHOTS - 1) * SHOT_BONUS, 0]);
  assert.deepEqual(fast.events.filter(e => e.type === 'stageClear'), [{ type: 'stageClear', stage: 0, saved: STAGE_SHOTS - 1 }]);
});

// Thresholds come from RULE-SKILL-EVIDENCE through shared/tools/rules.mjs (never written here). Tuning questions only:
// the confirmation run is npm run evidence:confirm, done by a person once the strategies are frozen.
async function evidenceThresholds() {
  const { dirname, join } = await import('node:path'), { fileURLToPath, pathToFileURL } = await import('node:url');
  let d = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(d, 'shared', 'tools', 'rules.mjs'))) { const up = dirname(d); if (up === d) throw new Error('shared/tools/rules.mjs not found'); d = up; }
  const rules = (await import(pathToFileURL(join(d, 'shared', 'tools', 'rules.mjs')).href)).loadRules({ from: fileURLToPath(import.meta.url) });
  return { alpha: rules.value('RULE-SKILL-EVIDENCE', 'alpha'), minQuestions: rules.value('RULE-SKILL-EVIDENCE', 'minQuestions') };
}

test('skill evidence on the tuning questions: the strong strategy beats the random one and every simple one', async () => {
  const thresholds = await evidenceThresholds();
  const r = runEvidence(GAME, STRATEGIES, { n: thresholds.minQuestions, thresholds });
  assert.deepEqual(r.verdict, { enoughQuestions: true, beatsRandom: true, beatsEverySimple: true, pass: true }, r.pairs.map(p => `${p.other}: ${p.wins}-${p.ties}-${p.losses} p=${p.p}`).join('; '));
});

// Legacy measure (RULE-SKILL-DOMINANCE applies to the three first games only): this game has no tools/bots.mjs, so it skips.
const hasTiers = existsSync(new URL('../tools/bots.mjs', import.meta.url));
test('legacy: skill tiers separate on the same seeds (only with tools/bots.mjs)', { skip: !hasTiers && 'no tools/bots.mjs' }, async () => {
  const { runDominance } = await import('../tools/lib/dominance.mjs');
  const { BOTS } = await import('../tools/bots.mjs');
  const r = runDominance(GAME, BOTS, 12);
  assert.ok(r.pass, `skill share ${r.shares.skillTier.toFixed(2)}, top win rate ${r.top.toFixed(2)}`);
});

// 30 seeds, like the report: with very few seeds the regular player can hit every shot of stage 1 and leave the band (gdd/07 §6).
const noCurve = (() => {
  try { return JSON.parse(readFileSync(new URL('../../game.profile.json', import.meta.url), 'utf8')).scriptedProgression === false; } catch { return false; }
})();
const curveReady = !/Beat Tap|sectionAt/.test(readFileSync(new URL('../tools/playtest.mjs', import.meta.url), 'utf8'));
test('scripted difficulty curve passes the D-gates (knowledge-base/16; full report: npm run playtest)',
  { skip: (noCurve && 'game.profile.json: scriptedProgression is false') || (!curveReady && 'N5：tools/playtest.mjs 還是範本的示範遊戲，本作的試玩在 N5 寫') }, async () => {
    const { execFileSync } = await import('node:child_process');
    assert.doesNotThrow(() => execFileSync(process.execPath, ['tools/playtest.mjs', '30'], { cwd: new URL('..', import.meta.url), stdio: 'pipe' }));
  });

test('full-match replay fits the server budget', () => {
  const rec = playMatch(GAME, 4242, STRONG);
  const t0 = performance.now();
  assert.equal(replay(GAME, 4242, rec.log, rec.choices, rec.ticks).valid, true);
  assert.ok(performance.now() - t0 < 500);
});
