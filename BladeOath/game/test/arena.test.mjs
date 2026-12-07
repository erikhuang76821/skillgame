// Arena practice mode (gdd/05 §14): the chosen foes, round after round; the chapter itself is untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Recorder } from '../src/sim/core/index.js';
import { createArena, arenaGame, step, encodeInput, ACT_ATTACK, S, T_SOLDIER, T_MOTHER, T_FALLEN, GAME } from '../src/sim/sim.js';

const run = (sim, n) => { for (let i = 0; i < n; i++) step(sim, 0); };
const killAll = sim => { for (const f of sim.foes) { f.alive = 0; f.st = S.DEAD; } };

test('arena spawns exactly the chosen foes and locks the screen', () => {
  const sim = createArena(1, [T_SOLDIER, T_SOLDIER, T_MOTHER]);
  step(sim, 0);
  assert.equal(sim.waveOn, 1);
  assert.deepEqual(sim.foes.map(f => f.type), [T_SOLDIER, T_SOLDIER, T_MOTHER]);
  assert.ok(sim.foes.every(f => f.on && f.alive));
  assert.ok(sim.p.x >= sim.cam);
});

test('the final boss picks the terrace; killing it does not end the arena', () => {
  const sim = createArena(1, [T_FALLEN]);
  assert.equal(sim.stage, 5);
  step(sim, 0);
  assert.equal(sim.over, 0);
});

test('clearing every foe starts the next round with the same foes', () => {
  const sim = createArena(1, [T_SOLDIER, T_MOTHER]);
  step(sim, 0); killAll(sim);
  run(sim, 40);
  assert.equal(sim.arena.round, 1);
  assert.ok(sim.foes.every(f => f.alive && f.on));
});

test('a fall restarts the round: the foes come back at full health', () => {
  const sim = createArena(1, [T_SOLDIER]);
  step(sim, 0);
  sim.foes[0].hp = 1; sim.p.hp = 0; sim.p.st = S.DOWN; sim.p.stT = 0;
  run(sim, 70);
  assert.equal(sim.deaths, 1);
  assert.equal(sim.foes[0].hp, sim.foes[0].hpMax);
  assert.equal(sim.arena.round, 0);
});

test('arena matches replay deterministically and carry their own game id', () => {
  const g = arenaGame([T_SOLDIER, T_MOTHER]);
  assert.equal(g.id, 'blade-oath-arena');
  assert.equal(g.version, GAME.version);
  const a = new Recorder(g, 9), b = new Recorder(g, 9);
  for (let i = 0; i < 600; i++) { const k = i % 7 ? 0 : encodeInput(-1, ACT_ATTACK); a.step(k); b.step(k); }
  assert.equal(g.stateHash(a.sim), g.stateHash(b.sim));
});
