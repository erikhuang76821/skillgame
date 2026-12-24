// v7 attack strings (gdd/05 §5.2): which move an attack press starts, given what came before it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSim, step, encodeInput, S, FACE_RIGHT, COMBO_LINK, ACT_ATTACK, ACT_BLOCK, ACT_DODGE, ACT_JUMP,
  AIR_HANG, MOVE_DASH, MOVE_SPIN, MOVE_AIR, MOVE_AIR2, MOVE_RIPOSTE, MOVE_BRANCH, MOVE_TURN, MOVE_DIVE,
  MOVE_SKILL, NEXT_HIT, SKILLS, playerMove,
} from '../src/sim/sim.js';
import { readFileSync } from 'node:fs';

test('move id tables line up: basics, NEXT_HIT, cel frames, skills', () => {
  let n = 0;
  while (playerMove(n)) n++;
  assert.ok(n <= MOVE_SKILL, 'basic ids run into the skill range');
  assert.equal(NEXT_HIT.length, n, 'NEXT_HIT has one entry per basic move');
  for (const v of NEXT_HIT) assert.ok(v === -1 || playerMove(v), `NEXT_HIT target ${v} is a real move`);
  for (let s = 0; s < SKILLS.length; s++) assert.equal(playerMove(MOVE_SKILL + s), SKILLS[s]);
  assert.equal(playerMove(MOVE_BRANCH + 2).name, '連環刺', 'cel.js MOVE_FLURRY = MOVE_BRANCH + 2');
  const cel = readFileSync(new URL('../src/render/cel.js', import.meta.url), 'utf8');
  const frames = cel.match(/const BASIC_FRAMES = \[([\s\S]*?)\];/)[1].match(/\['/g).length;
  assert.equal(frames, n, 'cel.js BASIC_FRAMES has one pair per basic move');
});

test('the sim never starts an unused move id (13..15 would crash render)', () => {
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) >>> 0);
  const acts = [0, ACT_ATTACK, ACT_ATTACK, ACT_BLOCK, ACT_DODGE, ACT_JUMP];
  for (let run = 0; run < 20; run++) {
    const s = createSim(run + 1);
    for (let t = 0; t < 3000 && s.p.hp > 0; t++) {
      const dir = next() % 9 - 1;
      step(s, encodeInput(dir, acts[next() % acts.length]));
      if (s.p.mv >= 0) assert.ok(playerMove(s.p.mv), `run ${run} tick ${t}: mv ${s.p.mv} has no move`);
    }
  }
});

const RIGHT = 2, LEFT = 6, DOWN = 0;
const K = encodeInput(-1, ACT_ATTACK);
function blank() {
  const s = createSim(1);
  for (const f of s.foes) f.alive = 0;
  s.props = []; s.wave = 9; s.p.face = FACE_RIGHT;
  return s;
}
/** Play [wait, input] pairs, then idle; returns the distinct moves started, in order. */
function moves(script, s = blank()) {
  const seen = [];
  const rec = () => { if (s.p.mv >= 0 && seen.at(-1) !== s.p.mv) seen.push(s.p.mv); };
  for (const [wait, inp] of script) { for (let i = 0; i < wait; i++) { step(s, 0); rec(); } step(s, inp); rec(); }
  for (let i = 0; i < 90; i++) { step(s, 0); rec(); }
  return seen;
}

test('ground string: three hits; past COMBO_LINK idle ticks the next press is hit 1 again', () => {
  assert.deepEqual(moves([[0, K], [15, K], [15, K]]), [0, 1, 2]);
  const after = gap => { const s = blank(); step(s, K); while (s.p.st !== S.IDLE) step(s, 0); for (let i = 0; i < gap; i++) step(s, 0); step(s, K); return s.p.mv; };
  assert.equal(after(COMBO_LINK - 1), 1);
  assert.equal(after(COMBO_LINK), 0);
});

test('branches: tap forward after hit n = branch n; tap back = turn slash, which continues at hit 2', () => {
  const F = encodeInput(RIGHT, ACT_ATTACK), B = encodeInput(LEFT, ACT_ATTACK);
  assert.deepEqual(moves([[0, K], [15, F]]), [0, MOVE_BRANCH]);
  assert.deepEqual(moves([[0, K], [15, K], [15, F]]), [0, 1, MOVE_BRANCH + 1]);
  assert.deepEqual(moves([[0, K], [15, K], [15, K], [22, F]]), [0, 1, 2, MOVE_BRANCH + 2]);
  assert.deepEqual(moves([[0, K], [15, B], [12, K]]), [0, MOVE_TURN, 1]);
});

test('holding a direction is not a tap: walking while attacking keeps the plain string', () => {
  const s = blank(), seen = [];
  for (let i = 0; i < 20; i++) step(s, encodeInput(RIGHT, 0));
  for (let i = 0; i < 60; i++) { step(s, encodeInput(RIGHT, i % 10 === 0 ? ACT_ATTACK : 0)); if (s.p.mv >= 0 && seen.at(-1) !== s.p.mv) seen.push(s.p.mv); }
  assert.deepEqual(seen.slice(0, 3), [0, 1, 2]);          // v8: the faster string may start over at hit 1 in this window
  assert.ok(seen.every(v => v <= 2), `only plain hits, got ${seen}`);
});

test('dash string after a dodge, two air slashes, tap down in the air = dive', () => {
  const s = blank();
  step(s, encodeInput(RIGHT, ACT_DODGE));
  for (let i = 0; i < 60 && s.p.st === S.DODGE; i++) step(s, 0);
  const seen = moves([[0, K], [12, K]], s);
  assert.deepEqual(seen.slice(0, 2), [MOVE_DASH, MOVE_SPIN]);
  const J = encodeInput(-1, ACT_JUMP);
  assert.deepEqual(moves([[0, J], [3, K], [8, K]]).slice(0, 2), [MOVE_AIR, MOVE_AIR2]);
  assert.deepEqual(moves([[0, J], [4, encodeInput(DOWN, ACT_ATTACK)]]), [MOVE_DIVE]);
});

test('riposte: a parry on the guard counters by itself; attack presses then carry on at hit 1', () => {
  const s = blank();
  step(s, encodeInput(-1, ACT_BLOCK));
  s.p.riposte = 1;                                   // what a parry sets
  step(s, 0);
  assert.equal(s.p.mv, MOVE_RIPOSTE);
  assert.deepEqual(moves([[6, K]], s).slice(0, 2), [MOVE_RIPOSTE, 0]);
});

test('an attack pressed early in a swing is kept until the next hit can start', () => {
  assert.deepEqual(moves([[0, K], [1, K], [1, K]]).slice(0, 2), [0, 1]);   // pressed during hit 1's wind-up
});

test('an air slash hangs the jumper in the air for AIR_HANG ticks', () => {
  const air = slash => {
    const s = blank(); step(s, encodeInput(-1, ACT_JUMP));
    let t = 1;
    while (s.p.z > 0 || t < 3) { step(s, slash && t === 10 ? K : 0); t++; }
    return t;
  };
  assert.equal(air(true) - air(false), AIR_HANG);
});

test('snap: a string hit glides into reach; a riposte string reaches further; a walking swing keeps a little of the walk', () => {
  // gap (px, centre to centre) -> [player px moved in the wind-up, foe hp lost], fresh or after a riposte
  const swing = (gap, riposte) => {
    const s = blank(), f = s.foes[0];
    const put = () => Object.assign(f, { alive: 1, on: 1, wait: 0, x: s.p.x + gap * 256, y: s.p.y, hp: 999, hpMax: 999, st: S.HITSTUN, stun: 999, vx: 0 });
    if (riposte) { s.p.st = S.BLOCK; s.p.riposte = 1; step(s, 0); while (s.p.mv === MOVE_RIPOSTE) step(s, 0); }
    put(); f.hp = 999;
    step(s, K);
    const x0 = s.p.x;
    while (s.p.st === S.WINDUP) step(s, 0);
    const moved = (s.p.x - x0) / 256;
    for (let i = 0; i < 12; i++) step(s, 0);
    return [moved, 999 - f.hp];
  };
  const [near, nearHit] = swing(50, false);
  assert.ok(near > 4 && nearHit > 0, `fresh hit 1 snaps a short way and lands (${near} px)`);
  assert.equal(swing(90, false)[1], 0, 'a foe well out of reach is not chased by a fresh hit');
  assert.ok(swing(90, true)[1] > 0, 'the riposte string catches it');
  // walking into a swing with nobody around keeps SNAP_CARRY px; standing still keeps none
  const carry = walk => { const s = blank(); if (walk) for (let i = 0; i < 4; i++) step(s, encodeInput(RIGHT, 0)); step(s, K); const x0 = s.p.x; while (s.p.st === S.WINDUP) step(s, 0); return (s.p.x - x0) / 256; };
  assert.ok(carry(true) > carry(false));
});

test('move cancel: a held direction walks out of the recovery at the dodge-cancel tick; the string stays open', () => {
  const s = blank();
  step(s, K);
  while (s.p.st !== S.RECOVER) step(s, 0);
  let t = 0; while (s.p.st === S.RECOVER && t++ < 40) step(s, encodeInput(RIGHT, 0));
  assert.equal(s.p.st, S.MOVE);
  assert.ok(t <= 9, `left recovery after ${t} ticks`);
  step(s, encodeInput(RIGHT, 0)); step(s, encodeInput(RIGHT, 0));
  step(s, K);
  assert.equal(s.p.mv, 1, 'the next press is hit 2');
});
