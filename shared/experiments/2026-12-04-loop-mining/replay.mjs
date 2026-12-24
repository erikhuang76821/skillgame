// Counterfactual replays over the recorded loop events (read-only; prints only).
//   node shared/experiments/2026-12-04-loop-mining/replay.mjs
// Each block asks: had this mechanism been in place, which recorded gates would have gone differently?
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadNodes, readEvents, upstream } from '../../tools/loop.mjs';
import { findRoot } from '../../tools/rules.mjs';

const root = findRoot(dirname(fileURLToPath(import.meta.url))), nodes = loadNodes(root).nodes;
const games = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory() && existsSync(join(root, d.name, 'docs', 'loop'))).map(d => d.name);
const sig = e => JSON.stringify([(e.rules ?? []).map(r => `${r.id}=${r.result}`).sort(), (e.tests ?? []).map(t => `${t.id}=${t.status}`).sort()]);
const failSig = e => [...(e.rules ?? []).filter(r => r.result === 'fail').map(r => r.id), ...(e.tests ?? []).filter(t => t.status === 'fail').map(t => t.id)].sort().join('+') || '(無明細)';

console.log('# 反事實重播\n');
let total = 0, same = 0, sameIdentical = 0, sameChanged = [];
const sigAbort = [], n0 = {}, cascade = {};
for (const game of games) {
  const events = readEvents(root, game), gates = events.filter(e => e.type === 'gate'), last = {};
  // C: outputs of N0 (profile + README) changing re-open every downstream node.
  const outs = id => new Set(gates.filter(e => e.node === id).map(e => e.outputHash)).size;
  n0[game] = Object.fromEntries(nodes.map(n => [n.id, outs(n.id)]).filter(([, c]) => c));
  cascade[game] = {};
  for (const e of gates) {
    total++;
    const p = last[e.node];
    if (p?.result === 'pass' && p.inputHash === e.inputHash && p.outputHash === e.outputHash) {
      same++;
      if (sig(p) === sig(e) && e.result === 'pass') sameIdentical++; else sameChanged.push(`${game} ${p.eventId} → ${e.eventId}（${e.result}）`);
    }
    // B: same failure signature twice in a row on one node (the reference's convergence abort) — what did the next gate do?
    if (p?.result === 'fail' && e.result === 'fail' && failSig(p) === failSig(e)) {
      const next = gates.filter(x => x.node === e.node && x.at > e.at)[0];
      sigAbort.push(`${game} ${e.node}：${failSig(e)} 連續兩次（${p.eventId}、${e.eventId}）；之後的下一次關卡：${next ? `${next.eventId} ${next.result}` : '沒有'}；現行路由：${e.route?.goto}`);
    }
    if (p?.result === 'pass' && p.inputHash !== e.inputHash) cascade[game][e.node] = (cascade[game][e.node] ?? 0) + 1;
    last[e.node] = e;
  }
}
console.log(`## A. 雜湊沒變就不重跑關卡\n\n${total} 次關卡中，${same} 次是「上一次已通過、輸入與產出雜湊都沒變」又跑一次。`);
console.log(`其中 ${sameIdentical} 次逐條規則與測試結果完全相同（純重複）；${sameChanged.length} 次結果有差異（代表有雜湊以外的東西變了，例如規則或索引）：`);
for (const x of sameChanged.slice(0, 12)) console.log(`- ${x}`);
if (sameChanged.length > 12) console.log(`- …另 ${sameChanged.length - 12} 筆`);
console.log(`\n## B. 同一失敗特徵連續兩次就中止（參考包 S11）\n\n${sigAbort.length ? sigAbort.map(x => `- ${x}`).join('\n') : '歷史上沒有這種情況。'}`);
console.log('\n## C. 上游一變、下游全部重驗\n\n各節點產出雜湊出現過幾種（＝產出被改過幾版），與因上游改變而重跑的次數：\n');
for (const game of games) {
  console.log(`- ${game}：產出版本數 ${Object.entries(n0[game]).map(([k, v]) => `${k.split('-')[0]}=${v}`).join(' ')}`);
  console.log(`  因上游改變而重跑 ${Object.entries(cascade[game]).map(([k, v]) => `${k.split('-')[0]}=${v}`).join(' ') || '—'}`);
}
console.log('\n下游節點數（N0 產出一變會被重開的節點）：' + nodes.filter(n => upstream(nodes, n.id).has('N0-kickoff')).length);
