// Per-leg outcome check against test/leg-targets.json: clear rate for the casual, regular and skilled human models and
// the regular model's hits per match. Slow (3000 matches per leg), so it is its own script, not part of `npm test`.
// Usage: node test/leg-targets.check.mjs [--legs 1,2] [--seeds N] [--root <game dir>] [--json]
//   --root plays another copy of the game (a tuning candidate); --json prints the measurements only.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';

const BOTS = ['casual', 'regular', 'skilled'];

async function playSlice({ root, leg, bot, from, to }) {
  const S = await import(root + 'src/sim/sim.js');
  const { hash32 } = await import(root + 'src/sim/core/index.js');
  const { HUMANS } = await import(root + 'tools/humanBots.mjs');
  const G = leg === 1 ? S.GAME : (await import(root + `src/sim/leg${leg}.js`))[`GAME${leg}`];
  const h = HUMANS[bot];
  let cleared = 0, hits = 0;
  for (let i = from; i < to; i++) {
    const sim = G.createSim(hash32(2026, 9, i));
    while (G.phase(sim) !== 'over') { if (G.phase(sim) === 'choice') G.choose(sim, h.pick(sim)); else G.step(sim, h.input(sim)); }
    if (sim.won === 1) cleared++;
    hits += sim.hits;
  }
  return { cleared, hits, n: to - from };
}

if (!isMainThread) {
  parentPort.postMessage(await playSlice(workerData));
} else {
  const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const T = JSON.parse(readFileSync(new URL('./leg-targets.json', import.meta.url), 'utf8'));
  const legs = (arg('--legs') ?? '1,2,3,4,5,6').split(',').map(Number);
  const seeds = Number(arg('--seeds') ?? T.seedsPerBot);
  const root = arg('--root') ? pathToFileURL(arg('--root').replace(/[\\/]?$/, '/')).href : new URL('../', import.meta.url).href;
  const W = Math.max(1, cpus().length - 1), self = fileURLToPath(import.meta.url);
  const jobs = [];
  for (const leg of legs) for (const bot of BOTS) for (let k = 0; k < W; k++) {
    const from = Math.floor((seeds * k) / W), to = Math.floor((seeds * (k + 1)) / W);
    if (to > from) jobs.push({ root, leg, bot, from, to });
  }
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: W }, async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      const r = await new Promise((ok, fail) => { const w = new Worker(self, { workerData: job }); w.once('message', ok); w.once('error', fail); });
      results.push({ ...job, ...r });
    }
  }));
  const out = {};
  for (const leg of legs) {
    const m = { leg };
    for (const bot of BOTS) {
      const rs = results.filter(r => r.leg === leg && r.bot === bot), n = rs.reduce((a, r) => a + r.n, 0);
      m[bot] = rs.reduce((a, r) => a + r.cleared, 0) / n;
      if (bot === 'regular') m.regularHits = rs.reduce((a, r) => a + r.hits, 0) / n;
    }
    out[leg] = m;
  }
  if (process.argv.includes('--json')) { console.log(JSON.stringify(out)); process.exit(0); }
  const pct = x => `${(x * 100).toFixed(1)}%`;
  let bad = 0;
  console.log(`| 航段 | 一般 過關 | 新手 過關 | 熟手 過關 | 一般 被打中 | 結果 |\n|---|---|---|---|---|---|`);
  for (const leg of legs) {
    const m = out[leg], t = T.legs[leg], cell = [];
    let ok = true;
    for (const k of ['regular', 'casual', 'skilled']) { const pass = Math.abs(m[k] - t[k]) <= T.tolerance.clear; ok &&= pass; cell.push(`${pct(m[k])}（目標 ${pct(t[k])}）${pass ? '' : ' ✗'}`); }
    const hp = Math.abs(m.regularHits - t.regularHits) <= T.tolerance.hits; ok &&= hp;
    cell.push(`${m.regularHits.toFixed(2)}（目標 ${t.regularHits}）${hp ? '' : ' ✗'}`);
    if (!ok) bad++;
    console.log(`| ${leg} | ${cell.join(' | ')} | ${ok ? '✅' : '❌'} |`);
  }
  console.log(`\n${seeds} seeds x 3 models per leg; tolerance ±${T.tolerance.clear * 100} pp clear, ±${T.tolerance.hits} hits.`);
  process.exit(bad ? 1 : 0);
}
