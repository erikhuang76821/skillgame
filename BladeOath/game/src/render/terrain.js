// Scrolling terrain laid out by program (render only). Each stage ships a few edge-matched tiles per row
// (art/tools/cel_tiles.py: every tile starts and ends on the same source columns, so any order joins without a seam);
// this module decides which tile goes where along the stage. The choice is a fixed hash of stage, row and slot:
// the same stage always looks the same, no tile repeats back to back, and the wall and floor joints never line up.

/** Small integer hash (render only; the sim has its own). */
function mix(a, b) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
}
const seedOf = s => [...s].reduce((h, c) => mix(h, c.charCodeAt(0)), 7);

/**
 * Tile placements for one row: [{ i, x }] covering [0, length) world px.
 * widths = world width of each tile variant; start = world px to begin at (negative = start half a tile early).
 */
export function layoutRow(stageId, row, widths, length, start = 0) {
  const out = [], n = widths.length, seed = mix(seedOf(stageId), seedOf(row));
  let x = start, last = -1;
  for (let k = 0; x < length; k++) {
    let i = mix(seed, k) % n;
    if (i === last && n > 1) i = (i + 1 + (mix(seed, k + 1000) % (n - 1))) % n;   // never the same tile twice in a row
    out.push({ i, x });
    x += widths[i]; last = i;
  }
  return out;
}
