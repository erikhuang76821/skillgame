// Whole-game automated playtest for 折光 (knowledge-base/16 D2–D6): the difficulty curve stage by stage, with the
// human-factor players of tools/humanBots.mjs. Skill evidence is a separate report (tools/skill-evidence.mjs).
// Definitions (unit, difficulty index, hit) are in gdd/07_difficulty_curve.md.
// Usage: node tools/playtest.mjs [seeds=30] [--out ../docs/playtest_report.md]   (exit 1 if a check fails)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { hash32 } from '../src/sim/core/index.js';
import { GAME, createSim, choose, phase, blocksLeft, STAGES, STAGE_ROWS, STAGE_COUNT, STAGE_MIRROR, AIM_COUNT } from '../src/sim/sim.js';
import { HUMANS, mirrorLoad } from './humanBots.mjs';
import { curveChecks, checksTable, mean, pct } from './lib/curve.mjs';

const args = process.argv.slice(2);
const N = Number(args.find(a => /^\d+$/.test(a))) || 30;
const outIdx = args.indexOf('--out');
const seeds = Array.from({ length: N }, (_, i) => hash32(2026, 9, i));
const UP = (AIM_COUNT - 1) / 2;
const NAMES = ['一 入門', '二 鏡面', '三 繞射', '四 密陣', '五 終局'];
const WHO = { casual: '新手', regular: '一般', skilled: '熟手' };

// ---------- units: one stage = one unit; every stage is a main section ----------
const units = Array.from({ length: STAGES }, (_, k) => ({ name: `第 ${k + 1} 段`, t: k, section: k }));

// DI = blocks at the start of the stage / 10 × (1 + share of mirrored faces), measured on the generated boards.
const di = units.map(() => []), load = units.map(() => []);
for (const seed of seeds) {
  const sim = createSim(seed);
  sim.recordEvents = false;
  for (let s = 0; s < STAGES; s++) {
    const m = mirrorLoad(sim.cells);
    load[s].push(m); di[s].push((blocksLeft(sim.cells) / 10) * (1 + m));
    sim.cells.fill(0); choose(sim, UP);                     // an empty board: the next shot starts the next stage
  }
}
units.forEach((u, k) => { u.di = mean(di[k]); u.load = mean(load[k]); u.hit = {}; u.reach = {}; u.clear = {}; u.shots = {}; });

// hit = a shot that breaks at least one block; the hit rate of a stage is the mean over the runs that reached it.
const people = {};
for (const [name, bot] of Object.entries(HUMANS)) {
  const hit = units.map(() => []), reach = units.map(() => 0), clear = units.map(() => 0), shots = units.map(() => []), ends = [], scores = [];
  for (const seed of seeds) {
    const sim = createSim(seed);
    sim.recordEvents = false;
    const h = units.map(() => 0), n = units.map(() => 0);
    while (phase(sim) === 'choice') {
      const s = sim.stage, broken = sim.broken;
      choose(sim, bot.pick(sim));
      n[s]++; if (sim.broken > broken) h[s]++;
      if (sim.stage !== s) clear[s]++;
    }
    units.forEach((u, k) => { if (n[k]) { reach[k]++; hit[k].push(h[k] / n[k]); shots[k].push(n[k]); } });
    ends.push(sim.stage); scores.push(sim.score);
  }
  units.forEach((u, k) => { u.hit[name] = mean(hit[k]); u.reach[name] = reach[k] / N; u.clear[name] = clear[k] / N; u.shots[name] = mean(shots[k]); });
  ends.sort((a, b) => a - b);
  people[name] = { medianEnd: ends[N >> 1], cleared: ends.filter(e => e === STAGES).length / N, score: mean(scores) };
}

// ---------- checks ----------
const curve = curveChecks(units, NAMES.map(name => ({ name, main: true })));
// DI should predict where people miss: higher DI, lower hit rate (reported, not gated; knowledge-base/16 §3.2).
const corr = (xs, ys) => {
  const keep = xs.map((_, j) => j).filter(j => Number.isFinite(xs[j]) && Number.isFinite(ys[j]));   // stages nobody reached are left out
  const a = keep.map(j => xs[j]), b = keep.map(j => ys[j]), ma = mean(a), mb = mean(b);
  return a.reduce((s, x, j) => s + (x - ma) * (b[j] - mb), 0) / Math.sqrt(a.reduce((s, x) => s + (x - ma) ** 2, 0) * b.reduce((s, x) => s + (x - mb) ** 2, 0));
};
const r = Object.fromEntries(Object.keys(HUMANS).map(p => [p, corr(units.map(u => u.di), units.map(u => u.hit[p]))]));
const checks = [
  ...curve.checks,
  { name: '拍格與樂句長度（RULE-CURVE-BEATGRID / PHRASE，節奏類才檢查）', ok: null, detail: '本作不是節奏類' },
];
const three = f => ['casual', 'regular', 'skilled'].map(f).join(' · ');

const md = [
  `# Playtest Report — ${GAME.id}（自動產生）`,
  '',
  `- 產生：\`node tools/playtest.mjs ${N}\`；${N} 個種子；sim v${GAME.version}；單位 = 一段（共 ${STAGES} 段，全部是主段落）`,
  '- DI = 開段晶塊數 ÷ 10 ×（1 + 鏡面佔全部面的比例），由實際生成的盤面量出；命中 = 一發至少打碎一塊',
  '- 人性化試玩：tools/humanBots.mjs（新手 / 一般 / 熟手）；定義與參數見 gdd/07_difficulty_curve.md',
  '',
  '## 檢查',
  '',
  checksTable(checks),
  '',
  '## 各段',
  '',
  '| 段 | 配方（列 × 每列 / 鏡面 %） | 鏡面實測 | DI | 命中率 新手 · 一般 · 熟手 | 到達率 | 段清率 | 平均發數 |',
  '|---|---|---|---|---|---|---|---|',
  ...units.map((u, k) => `| ${NAMES[k]} | ${STAGE_ROWS[k]} × ${STAGE_COUNT[k]} / ${STAGE_MIRROR[k]} | ${pct(u.load)} | ${u.di.toFixed(2)} | ${three(p => pct(u.hit[p]))} | ${three(p => pct(u.reach[p]))} | ${three(p => pct(u.clear[p]))} | ${three(p => (Number.isFinite(u.shots[p]) ? u.shots[p].toFixed(1) : '—'))} |`),
  '',
  '## 三位玩家（目標值，不是硬門檻）',
  '',
  '| 玩家 | 結束時所在段的中位數（5 = 全清） | 全清比例 | 平均分 |',
  '|---|---|---|---|',
  ...Object.entries(people).map(([p, o]) => `| ${WHO[p]} | ${o.medianEnd} | ${pct(o.cleared)} | ${o.score.toFixed(0)} |`),
  '',
  `曲線擬合（主段落）：DI ≈ ${curve.fit.icpt.toFixed(2)} + ${curve.fit.slope.toFixed(3)} × 段序，R² ${curve.fit.r2.toFixed(2)}，Spearman ρ ${curve.fit.rho.toFixed(2)}。（檢查表的「DI/秒」在本作是「DI/段」。）`,
  `DI 與命中率的相關係數（應為負）：新手 ${r.casual.toFixed(2)}、一般 ${r.regular.toFixed(2)}、熟手 ${r.skilled.toFixed(2)}。`,
  '',
].join('\n');

if (outIdx >= 0) { mkdirSync(dirname(args[outIdx + 1]), { recursive: true }); writeFileSync(args[outIdx + 1], md, 'utf8'); }
console.log(md);
process.exitCode = checks.every(c => c.ok !== false) ? 0 : 1;
