// Per-game view of the loop events, split into the generation phase (up to the moment every node that ever passed has
// passed once) and everything after it. Read-only. A finding counts for the loop only if it shows up in each game's
// generation phase; pooled totals are dominated by whichever game has the most events.
//   node shared/experiments/2026-12-04-loop-mining/by-game.mjs
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readEvents } from '../../tools/loop.mjs';
import { findRoot } from '../../tools/rules.mjs';

const root = findRoot(dirname(fileURLToPath(import.meta.url)));
const games = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory() && existsSync(join(root, d.name, 'docs', 'loop'))).map(d => d.name);
const pct = (a, b) => (b ? `${Math.round(100 * a / b)}%` : '—');
console.log('| 遊戲 | 階段 | 事件 | 關卡 | 未過 | 無法驗證 | 純重複關卡 | 因上游變而重驗 | 只因本節點產出變而重驗 | 核准 | 其中再核准 | 天數 |\n|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const game of games) {
  const events = readEvents(root, game), firstPass = {};
  for (const e of events) if (e.type === 'gate' && e.result === 'pass' && !firstPass[e.node]) firstPass[e.node] = e.at;
  const cut = Object.values(firstPass).sort().at(-1) ?? '';            // generation ends when the last node to ever pass first passes
  const last = {}, seen = {};
  const rows = { 生成: null, 之後: null };
  for (const k of Object.keys(rows)) rows[k] = { ev: 0, gates: 0, fail: 0, blocked: 0, dup: 0, up: 0, own: 0, appr: 0, reappr: 0, from: null, to: null };
  for (const e of events) {
    const r = rows[e.at <= cut ? '生成' : '之後'];
    r.ev++; r.from ??= e.at; r.to = e.at;
    if (e.type === 'approval' && !e.approval?.waive) { r.appr++; if (seen[e.node]) r.reappr++; seen[e.node] = true; }
    if (e.type !== 'gate') continue;
    r.gates++; if (e.result === 'fail') r.fail++; if (e.result === 'blocked') r.blocked++;
    const p = last[e.node];
    if (p?.result === 'pass') { if (p.inputHash !== e.inputHash) r.up++; else if (p.outputHash !== e.outputHash) r.own++; else r.dup++; }
    last[e.node] = e;
  }
  for (const [k, r] of Object.entries(rows)) if (r.ev)
    console.log(`| ${game} | ${k}（${Object.keys(firstPass).length} 個節點通過過） | ${r.ev} | ${r.gates} | ${r.fail} | ${r.blocked} | ${r.dup}（${pct(r.dup, r.gates)}） | ${r.up}（${pct(r.up, r.gates)}） | ${r.own}（${pct(r.own, r.gates)}） | ${r.appr} | ${r.reappr}（${pct(r.reappr, r.appr)}） | ${((Date.parse(r.to) - Date.parse(r.from)) / 864e5).toFixed(1)} |`);
}
