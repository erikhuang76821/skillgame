// Read-only mining of every game's loop events (<Game>/docs/loop/*.md). Writes nothing outside out/.
//   node shared/experiments/2026-12-04-loop-mining/mine.mjs [--json]
// Observations only: no thresholds are defined here. Replays (what a different stop rule would have done) are labelled
// as counterfactuals and use the nodes' own maxIterations from shared/loop/nodes.json.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadNodes, readEvents } from '../../tools/loop.mjs';
import { findRoot } from '../../tools/rules.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = findRoot(here), nodes = loadNodes(root).nodes;
const games = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory() && existsSync(join(root, d.name, 'docs', 'loop'))).map(d => d.name);
const inc = (m, k, n = 1) => { m[k] = (m[k] ?? 0) + n; return m; };
const maxRun = (xs, pred) => xs.reduce((a, x) => { a.cur = pred(x) ? a.cur + 1 : 0; a.best = Math.max(a.best, a.cur); return a; }, { cur: 0, best: 0 }).best;

const report = { games: {}, totals: { events: 0, gates: 0, byResult: {}, failRules: {}, blockedRules: {}, routes: {}, rollbacks: {} } };
for (const game of games) {
  const events = readEvents(root, game), g = { events: events.length, first: events[0]?.at, last: events.at(-1)?.at, nodes: {} };
  report.totals.events += events.length;
  for (const n of nodes) {
    const mine = events.filter(e => e.node === n.id), gates = mine.filter(e => e.type === 'gate');
    if (!mine.length) continue;
    const r = { max: n.maxIterations, gates: gates.length, byResult: {}, approvals: mine.filter(e => e.type === 'approval' && !e.approval?.waive).length,
      waives: mine.filter(e => e.approval?.waive).length, notes: mine.filter(e => e.type === 'note').length, failRules: {}, blockedRules: {}, routes: {}, rollbacksOut: {},
      inputHashes: new Set(gates.map(e => e.inputHash)).size, outputHashes: new Set(gates.map(e => e.outputHash)).size };
    const failsByInput = {}, triesByInput = {};
    let prevPass = null;
    r.regates = 0;                                              // a gate run after an earlier pass of the same node (re-verification churn)
    for (const e of gates) {
      inc(r.byResult, e.result); inc(report.totals.byResult, e.result); report.totals.gates++;
      inc(triesByInput, e.inputHash);
      if (e.result === 'fail') inc(failsByInput, e.inputHash);
      for (const x of e.rules ?? []) {
        if (x.result === 'fail') { inc(r.failRules, x.id); inc(report.totals.failRules, x.id); }
        if (['not-run', 'pending'].includes(x.result)) { inc(r.blockedRules, x.id); inc(report.totals.blockedRules, x.id); }
      }
      if (e.result !== 'pass') { const to = Array.isArray(e.route?.goto) ? e.route.goto.join('+') : e.route?.goto ?? '—'; inc(r.routes, `${e.result}→${to}`); inc(report.totals.routes, `${n.id}:${e.result}→${to}`); }
      if (prevPass) r.regates++;
      if (e.result === 'pass') prevPass = e;
    }
    for (const e of mine) if (e.rollback) { inc(r.rollbacksOut, e.rollback); inc(report.totals.rollbacks, `${n.id}→${e.rollback}`); }
    r.rollbacksIn = events.filter(e => e.rollback === n.id).length;
    r.totalFails = r.byResult.fail ?? 0;
    r.maxFailsOneInput = Math.max(0, ...Object.values(failsByInput));       // what the current cap counts
    r.maxTriesOneInput = Math.max(0, ...Object.values(triesByInput));       // what the status column shows as "n/max"
    r.maxFailStreak = maxRun(gates, e => e.result === 'fail');              // consecutive fails regardless of input
    r.maxNotPassStreak = maxRun(gates, e => e.result !== 'pass');
    r.gatesToFirstPass = gates.findIndex(e => e.result === 'pass') + 1 || null;
    r.escalatedByCurrentRule = r.maxFailsOneInput >= n.maxIterations;
    // Counterfactuals: would the node have been handed to a person under an input-independent count?
    r.cfTotalFailsHitsCap = r.totalFails >= n.maxIterations;
    r.cfStreakHitsCap = r.maxFailStreak >= n.maxIterations;
    const passes = gates.filter(e => e.result === 'pass');
    r.spanMin = gates.length > 1 ? Math.round((Date.parse(gates.at(-1).at) - Date.parse(gates[0].at)) / 60000) : 0;
    r.passes = passes.length;
    g.nodes[n.id] = r;
  }
  report.games[game] = g;
}

// Second pass: why gates were re-run after a pass, how often a person was asked, and how much of each record was filled in.
const churn = { inputChanged: 0, outputOnly: 0, unchanged: 0 }, human = {}, extra = { dry: 0, requests: 0, requestsAfterPass: 0, gatesWithParts: 0 }, filled = { gates: 0, hypothesis: 0, changes: 0, next: 0 }, testFails = {};
for (const game of games) {
  const events = readEvents(root, game), last = {};
  human[game] = { approvals: 0, waives: 0, reapprovals: 0, nodes: {} };
  for (const e of events) {
    if (e.type === 'approval') {
      const h = human[game];
      e.approval?.waive ? h.waives++ : h.approvals++;
      if (h.nodes[e.node]) h.reapprovals++;
      inc(h.nodes, e.node);
    }
    if (e.type === 'dry') extra.dry++;
    if (e.type === 'request') { extra.requests++; if (e.request?.status === 'pass') extra.requestsAfterPass++; }
    if (e.type !== 'gate') continue;
    if (e.inputParts) extra.gatesWithParts++;
    const body = readFileSync(join(root, game, 'docs', 'loop', e.file), 'utf8');
    const sec = name => (body.split(`## ${name}`)[1] ?? '').split('\n## ')[0].trim();
    filled.gates++;
    for (const [k, name] of [['hypothesis', '假設'], ['changes', '改了什麼'], ['next', '下一步']]) if (sec(name) && sec(name) !== '（未填）') filled[k]++;
    for (const t of e.tests ?? []) if (t.status === 'fail') inc(testFails, t.id);
    const p = last[e.node];
    if (p?.result === 'pass') churn[p.inputHash !== e.inputHash ? 'inputChanged' : p.outputHash !== e.outputHash ? 'outputOnly' : 'unchanged']++;
    last[e.node] = e;
  }
}
Object.assign(report.totals, { regateCause: churn, human, recordsFilled: filled, testFails, extra });

if (process.argv.includes('--json')) { console.log(JSON.stringify(report, null, 1)); process.exit(0); }
const top = (m, k = 8) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, k).map(([id, c]) => `${id} ×${c}`).join('、') || '—';
const out = [`# 迴圈事件探勘（${games.length} 款有紀錄，${report.totals.events} 筆事件，${report.totals.gates} 次關卡）`, '',
  `關卡結果：${top(report.totals.byResult)}`, `失敗規則：${top(report.totals.failRules, 12)}`, `無法驗證的規則：${top(report.totals.blockedRules, 12)}`,
  `未過時的路由：${top(report.totals.routes, 14)}`, `退回：${top(report.totals.rollbacks, 12)}`,
  `失敗的測試卡：${top(testFails)}`,
  `通過後再跑關卡的原因：上游變了 ${churn.inputChanged}、只有本節點產出變了 ${churn.outputOnly}、雜湊都沒變 ${churn.unchanged}`,
  `人工核准：${Object.entries(human).map(([g, h]) => `${g} 核准 ${h.approvals}（其中同節點再核准 ${h.reapprovals}）、略過 ${h.waives}`).join('；')}`,
  `關卡紀錄填寫率（${filled.gates} 次）：假設 ${filled.hypothesis}、改了什麼 ${filled.changes}、下一步 ${filled.next}`,
  `新紀錄（2026-12-04 起）：試跑未過 ${extra.dry}、人的修改要求 ${extra.requests}（其中針對已通過節點 ${extra.requestsAfterPass}）、帶分項雜湊的關卡 ${extra.gatesWithParts}`, ''];
for (const [game, g] of Object.entries(report.games)) {
  out.push(`## ${game}（${g.events} 筆，${g.first?.slice(0, 10)} → ${g.last?.slice(0, 10)}）`, '',
    '| 節點 | 上限 | 關卡 | pass/fail/blocked | 首次通過前 | 通過後再驗 | 輸入雜湊數 | 同輸入最多失敗 | 失敗總數 | 最長連續失敗 | 被退回 | 現行規則交給人 | 改計總數會交給人 | 改計連續會交給人 |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [id, r] of Object.entries(g.nodes))
    out.push(`| ${id} | ${r.max} | ${r.gates} | ${r.byResult.pass ?? 0}/${r.byResult.fail ?? 0}/${r.byResult.blocked ?? 0} | ${r.gatesToFirstPass ?? '未通過'} | ${r.regates} | ${r.inputHashes} | ${r.maxFailsOneInput} | ${r.totalFails} | ${r.maxFailStreak} | ${r.rollbacksIn} | ${r.escalatedByCurrentRule ? '是' : '—'} | ${r.cfTotalFailsHitsCap ? '是' : '—'} | ${r.cfStreakHitsCap ? '是' : '—'} |`);
  out.push('');
  for (const [id, r] of Object.entries(g.nodes)) if (Object.keys(r.failRules).length || Object.keys(r.routes).length)
    out.push(`- ${id}：失敗 ${top(r.failRules)}；路由 ${top(r.routes)}`);
  out.push('');
}
mkdirSync(join(here, 'out'), { recursive: true });
writeFileSync(join(here, 'out', 'report.md'), out.join('\n'));
writeFileSync(join(here, 'out', 'report.json'), JSON.stringify(report, null, 1));
console.log(out.join('\n'));
