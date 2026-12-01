// What every attack looks like, as data: every constant the sim and the six legs export, plus every kind of enemy,
// with the difficulty knobs taken out. A difficulty pass may move those knobs freely (how often an attack comes, how
// much health things have, how many extra come, the boss density, the overtime); anything else that changes (bullets
// in a ring, speeds, fan angles, gaps, telegraph times, a boss's size or armour) is a change to how an attack looks
// and has to be made on purpose: rerun with UPDATE_GOLDEN=1 and commit the new boss-shapes.golden.json.
// Kind numbers depend on the order the legs are loaded in, so the snapshot is always taken in a fresh process.
// Usage: node test/shape-lock.mjs [game root]   prints the snapshot as JSON.
import { pathToFileURL } from 'node:url';

export const KNOB = /PERIOD|EVERY|HP|MORE|DENSITY|OVERTIME|MAX_TICKS|SCORE_CAP/;   // MAX_TICKS and SCORE_CAP follow from the overtime and the periods
/** Fields of a leg's per-boss pattern table (L2_PATTERNS .. L6_PATTERNS) that are periods (kept out of the snapshot). */
const PATTERN_PERIODS = { fan: 1, ring: [0] };

const plain = v => (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean' ? v
  : Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v, plain)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).filter(k => k !== 'hp').sort().map(k => [k, plain(v[k])])) : undefined);   // health is a knob at any depth

/** One pattern-table entry without its periods. */
export const patternShape = p => Object.fromEntries(Object.entries(p).filter(([k]) => PATTERN_PERIODS[k] !== 1)
  .map(([k, v]) => [k, Array.isArray(v) && Array.isArray(PATTERN_PERIODS[k]) ? v.filter((_, i) => !PATTERN_PERIODS[k].includes(i)) : v]));
const PATTERNS = /^L\d_PATTERNS$/;

export async function snapshot(root = new URL('../', import.meta.url).href) {
  const mods = { sim: await import(root + 'src/sim/sim.js') };
  for (let n = 2; n <= 6; n++) mods[`leg${n}`] = await import(root + `src/sim/leg${n}.js`);
  const out = {};
  for (const [file, m] of Object.entries(mods)) {
    const c = {};
    for (const k of Object.keys(m).sort()) {
      if (!/^[A-Z][A-Z0-9_]*$/.test(k) || KNOB.test(k) || k === 'KIND' || k === 'GAME' || /^GAME\d$/.test(k) || PATTERNS.test(k)) continue;
      const v = plain(m[k]);
      if (v !== undefined) c[k] = v;
    }
    out[file] = c;
  }
  out.kinds = mods.sim.KIND.map(plain);
  for (const [file, m] of Object.entries(mods)) for (const k of Object.keys(m).filter(k => PATTERNS.test(k)))
    out[k] = plain(Object.fromEntries(Object.entries(m[k]).map(([n, p]) => [n, patternShape(p)])));
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2] ? pathToFileURL(process.argv[2].replace(/[\\/]?$/, '/')).href : undefined;
  console.log(JSON.stringify(await snapshot(root), null, 1));
}
