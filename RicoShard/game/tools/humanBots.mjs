// Human-factor playtest players for 折光 (knowledge-base/16 §3; parameters and reasons: gdd/07 §3).
// They model WHY people miss in an aiming puzzle, not three strengths of one machine:
//   reading   how many bounces ahead a person can follow (the preview line shows the first; the rest is in the head)
//   scanning  a person tries a handful of directions, not every half-degree
//   aim       the released angle lands a few steps off the intended one; more so on a mirrored board and late in a match
//   caution   people prefer a direction whose neighbours also work
//   lapses    now and then a shot is simply let go
// Same rules as every strategy: only legal aim indices, only what is on screen, deterministic per (seed, shot).
import { hash32 } from '../src/sim/core/index.js';
import { AIM_COUNT, AIM_DX, AIM_DY, BLOCK, CELL, COLS, EMIT_X, EMIT_Y, FIELD_TOP, hasMirror, traceShot } from '../src/sim/sim.js';

const bell = (seed, salt, i) => { let s = 0; for (let k = 0; k < 4; k++) s += (hash32(seed, salt + k, i) / 4294967296) * 2 - 1; return s / 2 / 0.58; };
const roll = (seed, salt, i) => hash32(seed, salt, i) / 4294967296;
const clampAim = a => Math.max(0, Math.min(AIM_COUNT - 1, a));

/** Share of the faces on the board that are mirrors (0..1): the reading load of the position. */
export function mirrorLoad(cells) {
  let faces = 0, mirrors = 0;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (!(cell & BLOCK)) continue;
    for (let f = 0; f < 4; f++) { faces++; mirrors += hasMirror(cell, f); }
  }
  return faces ? mirrors / faces : 0;
}

/**
 * @param p { reads: bounces followed, stride: aim steps between the directions tried, sd: aim spread in steps,
 *            loadK: extra spread per unit of mirror load, fatigueK: extra spread after shot 15, lapsePm: lapses per mille }
 */
export function makeHumanBot(salt, p) {
  const seen = (cells, aim) => traceShot(cells.slice(), clampAim(aim), null, p.reads);
  return {
    pick(sim) {
      const seed = sim.seed, i = sim.shots;
      if (roll(seed, salt + 9, i) * 1000 < p.lapsePm) return Math.floor(roll(seed, salt + 10, i) * AIM_COUNT);
      const sd = p.sd * (1 + p.loadK * mirrorLoad(sim.cells)) * (i >= 15 ? 1 + p.fatigueK : 1);
      const d = Math.max(1, Math.round(sd)), phase = hash32(seed, salt + 11, i) % p.stride;
      let best = (AIM_COUNT - 1) / 2, bestV = -1;
      for (let aim = phase; aim < AIM_COUNT; aim += p.stride) {
        const v = 2 * seen(sim.cells, aim) + seen(sim.cells, aim - d) + seen(sim.cells, aim + d);   // caution: neighbours count
        if (v > bestV) { bestV = v; best = aim; }
      }
      return clampAim(best + Math.round(bell(seed, salt, i) * sd));
    },
  };
}

/** The aim index whose direction is closest to the line from the emitter to world point (tx, ty). */
function aimAt(tx, ty) {
  const vx = tx - EMIT_X, vy = ty - EMIT_Y;
  let best = 0, bestDot = -Infinity;
  for (let aim = 0; aim < AIM_COUNT; aim++) { const d = vx * AIM_DX[aim] + vy * AIM_DY[aim]; if (d > bestDot) { bestDot = d; best = aim; } }
  return best;
}

/**
 * A first-session player (added after the first human playtest, gdd/07 §3): no scanning and no bounce reading.
 * They point straight at a block they can see is open from where the light comes, the lowest one first, and let go
 * a few steps off. When no block can be hit directly they still shoot at something.
 * @param p { sd: aim spread in steps, lapsePm: lapses per mille }
 */
export function makeDirectBot(salt, p) {
  return {
    pick(sim) {
      const seed = sim.seed, i = sim.shots, cells = sim.cells;
      if (roll(seed, salt + 9, i) * 1000 < p.lapsePm) return Math.floor(roll(seed, salt + 10, i) * AIM_COUNT);
      let best = (AIM_COUNT - 1) / 2, bestV = -1;
      for (let idx = cells.length - 1; idx >= 0; idx--) {
        if (!(cells[idx] & BLOCK)) continue;
        const row = (idx / COLS) | 0, aim = aimAt((idx % COLS) * CELL + CELL / 2, FIELD_TOP + row * CELL + CELL / 2);
        const v = traceShot(cells.slice(), aim, null, 0) > 0 ? 100 + row : 0;     // a block a straight shot breaks; lowest first
        if (v > bestV) { bestV = v; best = aim; }
      }
      return clampAim(best + Math.round(bell(seed, salt, i) * p.sd));
    },
  };
}

// Three people (v3, recalibrated after the first human playtest found the old set far too able):
//   casual   first session: straight shots only
//   regular  has learned to drag the preview around and use one bounce
//   skilled  follows two bounces and tries many directions
export const HUMAN_PARAMS = Object.freeze({
  casual: { sd: 3.5, lapsePm: 40 },
  regular: { reads: 1, stride: 6, sd: 2.2, loadK: 0.8, fatigueK: 0.1, lapsePm: 20 },
  skilled: { reads: 2, stride: 2, sd: 0.8, loadK: 0.4, fatigueK: 0.04, lapsePm: 3 },
});
export const HUMANS = {
  casual: makeDirectBot(2100, HUMAN_PARAMS.casual),
  regular: makeHumanBot(1150, HUMAN_PARAMS.regular),
  skilled: makeHumanBot(1300, HUMAN_PARAMS.skilled),
};
