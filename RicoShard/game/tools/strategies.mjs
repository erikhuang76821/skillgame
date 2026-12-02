// Comparison strategies for 折光's skill evidence (tools/skill-evidence.mjs); spec §9.
// Frozen before a confirmation run. None sees more than the player sees: the board on screen and the rules.
//   strong  tries every aim for this one shot and keeps the best (no look-ahead past the shot)
//   random  uniform over all aims (every aim is legal and moves the game forward)
//   simple  rules a beginner can follow from one sentence
import { hash32 } from '../src/sim/core/index.js';
import { AIM_COUNT, AIM_DX, AIM_DY, BLOCK, CELL, COLS, EMIT_X, EMIT_Y, FACE_BOTTOM, FIELD_TOP, ROWS, hasMirror, traceShot } from '../src/sim/sim.js';

/** Row of the lowest block left on the board, or -1 when it is empty. */
function lowestRow(cells) {
  for (let i = cells.length - 1; i >= 0; i--) if (cells[i] & BLOCK) return (i / COLS) | 0;
  return -1;
}

/** Most blocks this shot; then the board whose lowest block is furthest from the bottom line; then the smaller index. */
function searchPick(sim) {
  let best = 0, bestN = -1, bestLow = ROWS;
  for (let aim = 0; aim < AIM_COUNT; aim++) {
    const cells = sim.cells.slice(), n = traceShot(cells, aim), low = lowestRow(cells);
    if (n > bestN || (n === bestN && low < bestLow)) { best = aim; bestN = n; bestLow = low; }
  }
  return best;
}

/** The aim index whose direction is closest to the line from the emitter to world point (tx, ty). */
function aimAt(tx, ty) {
  const vx = tx - EMIT_X, vy = ty - EMIT_Y;
  let best = 0, bestDot = -Infinity;
  for (let aim = 0; aim < AIM_COUNT; aim++) {
    const d = vx * AIM_DX[aim] + vy * AIM_DY[aim];
    if (d > bestDot) { bestDot = d; best = aim; }
  }
  return best;
}

/** The block of `row` nearest the middle (ties: left) that passes `ok`, or -1. */
function nearestInRow(cells, row, ok) {
  let col = -1, bestD = Infinity;
  for (let j = 0; j < COLS; j++) {
    const cell = cells[row * COLS + j];
    if (!(cell & BLOCK) || !ok(cell)) continue;
    const d = Math.abs(j * CELL + CELL / 2 - EMIT_X);
    if (d < bestD) { bestD = d; col = j; }
  }
  return col;
}
const aimAtCell = (row, col) => aimAt(col * CELL + CELL / 2, FIELD_TOP + row * CELL + CELL / 2);

/** Straight at the centre of the lowest block; among the blocks of that row, the one nearest the middle. */
function aimLowestPick(sim) {
  const row = lowestRow(sim.cells);
  return row < 0 ? UP : aimAtCell(row, nearestInRow(sim.cells, row, () => true));
}

/** Straight at the lowest block whose bottom face has no mirror (nearest the middle in its row); none: the lowest block. */
function aimOpenPick(sim) {
  for (let row = lowestRow(sim.cells); row >= 0; row--) {
    const col = nearestInRow(sim.cells, row, cell => !hasMirror(cell, FACE_BOTTOM));
    if (col >= 0) return aimAtCell(row, col);
  }
  return aimLowestPick(sim);
}

const UNIFORM_SALT = 911, UP = (AIM_COUNT - 1) / 2;

export const STRATEGIES = {
  search: {
    role: 'strong', sees: '目前盤面（晶塊位置與鏡面，玩家也看得到）',
    limits: `每一發試過全部 ${AIM_COUNT} 個角度，選這一發打碎最多的；同數選打碎後最低晶塊離底線最遠的，再同選索引小的。只看一發，不往後搜尋`,
    policy: { pick: searchPick },
  },
  uniform: {
    role: 'random', sees: '不看盤面',
    limits: `在 ${AIM_COUNT} 個角度裡均勻抽；全部角度都合法且會推進遊戲，沒有排除`,
    policy: { pick: sim => Math.floor((hash32(sim.seed, UNIFORM_SALT, sim.shots) / 4294967296) * AIM_COUNT) },
  },
  'aim-lowest': {
    role: 'simple', sees: '目前盤面',
    limits: '瞄準最靠近底線的那一塊：朝最低一列中離中央最近的晶塊中心直射，取最接近的角度格；不算反彈',
    policy: { pick: aimLowestPick },
  },
  'aim-open': {
    role: 'simple', sees: '目前盤面',
    limits: '瞄準最靠近底線、底面沒有鏡面的那一塊（同列取離中央最近的），朝它的中心直射；都沒有就照 aim-lowest。不算反彈、不管前面有沒有東西擋',
    policy: { pick: aimOpenPick },
  },
  'straight-up': {
    role: 'simple', sees: '不看盤面', limits: `永遠往正上方射（索引 ${UP}）`,
    policy: { pick: () => UP },
  },
  zigzag: {
    role: 'simple', sees: '不看盤面', limits: '左右輪流射固定斜角：單數發索引 100、雙數發索引 220',
    policy: { pick: sim => (sim.shots % 2 === 0 ? 100 : 220) },
  },
};
