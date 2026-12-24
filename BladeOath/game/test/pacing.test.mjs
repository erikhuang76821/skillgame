// v9 difficulty relief (gdd/05 §5.9 rule 4): in the first stage (tier ≤ EARLY_TIER) at most EARLY_ATTACKERS foes are
// winding up or swinging at once; later stages allow MAX_ATTACKERS (one per side).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, step, S, STAGES, EARLY_TIER, EARLY_ATTACKERS, MAX_ATTACKERS } from '../src/sim/sim.js';

/** Two soldiers flank the standing player on the same line; the most foes attacking at once over 300 ticks. */
function flanked(stage) {
  const s = createSim(7);
  s.stage = stage;
  for (const f of s.foes) f.alive = 0;
  const [a, b] = s.foes.filter(f => f.type === 0);
  for (const [f, dx] of [[a, -26], [b, 26]]) {
    Object.assign(f, { alive: 1, on: 1, wait: 0, x: s.p.x + dx * 256, y: s.p.y, z: 0, st: S.READY, stT: 99, gap: 0, hp: 999, hpMax: 999 });
  }
  let peak = 0;
  for (let t = 0; t < 300; t++) {
    s.p.hp = s.p.hpMax;
    step(s, 0);
    peak = Math.max(peak, s.foes.filter(f => f.alive && (f.st === S.WINDUP || f.st === S.ACTIVE)).length);
  }
  return peak;
}

test('first stage: a flanked player faces one attacker at a time; later stages two', () => {
  const early = STAGES.findIndex(st => st.tier <= EARLY_TIER), later = STAGES.findIndex(st => st.tier > EARLY_TIER);
  assert.equal(flanked(early), EARLY_ATTACKERS);
  assert.equal(flanked(later), MAX_ATTACKERS);
});

test('a foe whose two stand points are blocked (locked edge one side, a prop the other) comes closer and attacks', async () => {
  // Confirmation batch 6, question 1737363607: the expert stood 12 px from the locked right edge of 屍傀將殿 with a lamp
  // at striking distance on the left; the boss flipped sides every tick for 16,000 ticks and never swung (v9 fix).
  const { playMatch } = await import('../src/sim/core/index.js');
  const { GAME } = await import('../src/sim/sim.js');
  const { STRATEGIES } = await import('../tools/strategies.mjs');
  const rec = playMatch(GAME, 1737363607, STRATEGIES.expert.policy);
  assert.ok(rec.sim.stage > 3, `still in stage ${rec.sim.stage}`);
  assert.ok(rec.ticks < GAME.maxTicks, 'the match ended before the clock ran out');
});
