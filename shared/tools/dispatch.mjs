// dispatch — the dispatch plane on top of loop.mjs (knowledge-base/decisions/2026-12-04-loop-dispatch.md): what one
// controller session hands to worker sessions / subagents, and what it checks when they come back.
//
//   node shared/tools/dispatch.mjs plan    <Game> [--json]              ready nodes -> one task each (who does it, scope, conflicts)
//   node shared/tools/dispatch.mjs brief   <Game> --node <id>           write the worker's brief (contract + context pack), print its path
//   node shared/tools/dispatch.mjs claim   <Game> --node <id> --by <name>   take the node's write lease (refused when scopes overlap)
//   node shared/tools/dispatch.mjs release <Game> --node <id>           drop the lease
//   node shared/tools/dispatch.mjs verify  <Game> --node <id> [--base <ref>]   changed files vs. the node's scope (exit 1 when out of scope)
//
// The dispatcher decides nothing loop.mjs already decides: state comes from gameStatus (docs/loop/ events), passing is
// loop.mjs gate, routing is the gate's route. It adds the write scope (nodes.json produces + dispatch.json writes), the
// lease (<Game>/loop/claims/, a cache like state.json) and the brief (<Game>/loop/briefs/). Exit 2 = misuse.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContext, renderPack } from './context.mjs';
import { CLAIMS_DIR, pathInScope, readClaims, scopesOverlap } from './loop-guard.mjs';
import { LOOP_DIR, approvalPolicy, gameStatus, loadNodes, nodeProduces, readEvents, readProfile } from './loop.mjs';
import { findRoot } from './rules.mjs';

export const DISPATCH_FILE = 'shared/loop/dispatch.json';
export const BRIEFS_DIR = 'loop/briefs';
const EXECUTORS = ['subagent', 'session', 'human'];
const readJson = p => JSON.parse(readFileSync(p, 'utf8'));

export const loadDispatch = root => readJson(join(root, DISPATCH_FILE));

/** Validate dispatch.json against the node graph. */
export function checkDispatch(cfg, nodes) {
  const errors = [], ids = new Set(nodes.map(n => n.id));
  if (cfg.schemaVersion !== 1) errors.push(`${DISPATCH_FILE}: schemaVersion 必須是 1`);
  if (!EXECUTORS.includes(cfg.executor?.default)) errors.push(`${DISPATCH_FILE}: executor.default 要是 ${EXECUTORS.join('｜')}`);
  for (const [id, ex] of Object.entries(cfg.executor?.nodes ?? {})) {
    if (!ids.has(id)) errors.push(`${DISPATCH_FILE}: executor.nodes 引用不存在的節點 ${id}`);
    if (!EXECUTORS.includes(ex)) errors.push(`${DISPATCH_FILE}: ${id} 的 executor「${ex}」要是 ${EXECUTORS.join('｜')}`);
  }
  const ap = cfg.approvals ?? {};
  if (ap.default !== undefined && ap.default !== 'all' && !ap.modes?.[ap.default]) errors.push(`${DISPATCH_FILE}: approvals.default「${ap.default}」不在 approvals.modes`);
  for (const [mode, m] of Object.entries(ap.modes ?? {})) {
    if (mode === 'all') errors.push(`${DISPATCH_FILE}: approvals.modes 不能叫 all（保留字）`);
    if (!Array.isArray(m.blocking)) errors.push(`${DISPATCH_FILE}: approvals.modes.${mode}.blocking 要是節點 id 陣列`);
    for (const id of m.clearBefore ?? []) if (!ids.has(id)) errors.push(`${DISPATCH_FILE}: approvals.modes.${mode}.clearBefore 引用不存在的節點 ${id}`);
    for (const id of m.humanNodes ?? []) if (!ids.has(id)) errors.push(`${DISPATCH_FILE}: approvals.modes.${mode}.humanNodes 引用不存在的節點 ${id}`);
    for (const id of m.blocking ?? []) if (!ids.has(id)) errors.push(`${DISPATCH_FILE}: approvals.modes.${mode} 引用不存在的節點 ${id}`);
  }
  for (const [id, paths] of Object.entries(cfg.writes ?? {})) {
    if (!ids.has(id)) errors.push(`${DISPATCH_FILE}: writes 引用不存在的節點 ${id}`);
    for (const p of paths) if (typeof p !== 'string' || p.includes('..') || p.startsWith('/')) errors.push(`${DISPATCH_FILE}: ${id} 的路徑「${p}」要相對於 <Game>/`);
  }
  const cp = cfg.copyPass;
  if (cp) {
    if (!ids.has(cp.before)) errors.push(`${DISPATCH_FILE}: copyPass.before 引用不存在的節點 ${cp.before}`);
    for (const [key, list] of [['files', cp.files], ['readOnly', cp.readOnly ?? []]]) {
      if (!Array.isArray(list) || list.some(p => typeof p !== 'string' || p.includes('..') || p.startsWith('/'))) errors.push(`${DISPATCH_FILE}: copyPass.${key} 要是相對於 <Game>/ 的路徑陣列`);
    }
  }
  return errors;
}

/** The paths a worker on this node may write: its produces plus dispatch.json `writes`. */
export function nodeScope(node, profile, cfg) {
  return [...new Set([...nodeProduces(node, profile), ...(cfg.writes?.[node.id] ?? [])])];
}

/**
 * Pure: one task per ready node. action:
 *   approve    gate passed, a person must `loop.mjs log --approve`
 *   escalated  maxIterations reached: a person takes over
 *   wait       already claimed by a worker
 *   gate       the node writes nothing, or it passed before and is stale: the controller runs the gate itself
 *   human      a person has to supply the material (executor: human)
 *   dispatch   hand it to a worker (executor: subagent | session)
 * conflictsWith lists the other dispatch / wait tasks whose scope overlaps: never run those two in one checkout.
 */
export function planTasks(doc, st, profile, cfg, claims = [], policy = { blocking: null }) {
  const byId = new Map(doc.nodes.map(n => [n.id, n]));
  const tasks = st.ready.map(id => {
    const node = byId.get(id), s = st.nodes[id], scope = nodeScope(node, profile, cfg);
    const claim = claims.find(c => c.node === id) ?? null;
    const executor = cfg.executor?.nodes?.[id] ?? cfg.executor?.default;
    const action = s.status === 'awaiting-approval' ? 'approve' : s.status === 'escalated' ? 'escalated'
      : claim ? 'wait' : !scope.length || s.status === 'stale' ? 'gate' : executor === 'human' ? (policy.blocking && (policy.humanNodes ?? []).includes(id) ? 'gate' : 'human') : 'dispatch';   // stale = passed before, inputs or outputs changed: re-verify first, rework only if that fails
    return { node: id, name: node.name, status: s.status, iteration: s.iteration + 1, maxIterations: s.maxIterations, action,
      executor: action === 'dispatch' ? executor : null, scope, claim: claim && { by: claim.by, at: claim.at }, checkpoint: node.checkpoint ?? null };
  });
  const writers = tasks.filter(t => t.action === 'dispatch' || t.action === 'wait');
  for (const t of tasks) t.conflictsWith = writers.filter(o => o !== t && writers.includes(t) && scopesOverlap(t.scope, o.scope)).map(o => o.node);
  return { done: st.done, tasks };
}

// ---------- claims ----------
const sha = p => (existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 16) : 'deleted');

/** Paths under <Game>/ that git sees as changed (working tree, plus commits since `base` when given), relative to <Game>/. */
export function changedFiles(root, game, base = null) {
  const git = args => {
    const r = spawnSync('git', ['-c', 'core.quotepath=off', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}：${(r.stderr ?? '').trim() || r.error?.message}`);
    return r.stdout.split('\n').filter(Boolean);
  };
  const strip = p => p.replace(/^"|"$/g, '').slice(game.length + 1);
  const out = new Set(git(['status', '--porcelain', '-uall', '--', game]).map(l => strip(l.slice(3).split(' -> ').pop())));
  if (base) for (const p of git(['diff', '--name-only', `${base}...HEAD`, '--', game])) out.add(strip(p));
  return [...out].sort();
}

/** Take the lease. Throws when the node is already claimed or its scope overlaps another claim of this game. */
export function claimNode(root, game, node, by, { cfg = loadDispatch(root), profile = readProfile(root, game), changed = changedFiles(root, game), now = new Date() } = {}) {
  const scope = nodeScope(node, profile, cfg), claims = readClaims(root, game);
  const held = claims.find(c => c.node === node.id);
  if (held) throw new Error(`${game}@${node.id} 已由 ${held.by} 於 ${held.at} 領取（確定對方已停止才 release）`);
  const clash = claims.filter(c => scopesOverlap(scope, c.scope));
  if (clash.length) throw new Error(`${game}@${node.id} 的可改範圍與 ${clash.map(c => `${c.node}（${c.by}）`).join('、')} 重疊：同一份工作區不能同時寫，等對方結束或改用獨立 worktree`);
  const claim = { game, node: node.id, by, at: now.toISOString(), scope,
    baseline: Object.fromEntries(changed.map(p => [p, sha(join(root, game, p))])) };   // what was already dirty: not this worker's doing
  mkdirSync(join(root, game, CLAIMS_DIR), { recursive: true });
  writeFileSync(join(root, game, CLAIMS_DIR, `${node.id}.json`), JSON.stringify(claim, null, 1) + '\n');
  return claim;
}
export function releaseNode(root, game, nodeId) {
  const p = join(root, game, CLAIMS_DIR, `${nodeId}.json`), had = existsSync(p);
  rmSync(p, { force: true });
  return had;
}

/**
 * Pure: sort the changed files (relative to <Game>/) of one node's run.
 *   outOfScope  not in this node's scope nor in another live claim's: the worker left its lane
 *   foreign     inside another live claim's scope (a parallel worker in the same checkout)
 * Loop events (docs/loop/) and files that were already dirty at claim time and have not changed since are left out.
 */
export function verifyScope({ changed, scope, others = [], baseline = {}, shaOf = () => null }) {
  const outOfScope = [], foreign = [], inScope = [];
  for (const p of changed) {
    if (p.startsWith(`${LOOP_DIR}/`) || p.startsWith('loop/')) continue;
    if (p in baseline && baseline[p] === shaOf(p)) continue;
    if (pathInScope(p, scope)) inScope.push(p);
    else if (others.some(s => pathInScope(p, s))) foreign.push(p);
    else outOfScope.push(p);
  }
  return { inScope, foreign, outOfScope };
}

// ---------- brief ----------
/** The worker's brief: the contract first (a session's report is cut at 400 characters, so RESULT leads), then the context pack. */
export function renderBrief(root, game, node, { st, cfg = loadDispatch(root), profile = readProfile(root, game), events = readEvents(root, game) }) {
  const s = st.nodes[node.id], scope = nodeScope(node, profile, cfg);
  const last = events.filter(e => e.node === node.id && e.type === 'gate').at(-1);
  const reopen = events.filter(e => e.rollback === node.id).at(-1);
  const { errors, warnings, pack } = buildContext(root, game, node);
  const out = [
    `# 任務單 — ${game} @ ${node.id} ${node.name}（本輸入第 ${s.iteration + 1} 輪，上限 ${s.maxIterations}）`, '',
    '你是迴圈的**節點工作者**：只做這一個節點，做完回報，不往下一個節點走，也不再分派。', '',
    '## 可改範圍（相對於 ' + game + '/；範圍外的寫入會被 hook 擋下）', '',
    ...(scope.length ? scope.map(p => `- \`${p}\``) : ['- （不改檔，只驗證）']), '',
    '## 不可以', '',
    '- 改門檻：`knowledge-base/index/rules.json`、`config/rules.overrides.json`。過不了就回報，不調門檻。',
    `- 手寫或修改 \`${LOOP_DIR}/\`；執行 \`loop.mjs log --approve\`（核准只能由人做）。`,
    '- 改範圍外的檔案。需要改＝要路由到別的節點：停下來，回報 `needs-route`。',
    '- commit、push、切分支（除非主控在指示裡另外說明）。', '',
  ];
  if (last) out.push('## 上一輪關卡', '', `- ${last.eventId}：${last.result}；${last.route?.reason ?? ''}`,
    ...(last.rules ?? []).filter(r => !['pass', 'review'].includes(r.result)).map(r => `- ${r.id}：${r.result}`), '');
  if (reopen && reopen.eventId !== last?.eventId) out.push('## 被退回', '', `- ${reopen.eventId}（${reopen.node}）：${reopen.route?.reason ?? '見該紀錄'}`, '');
  out.push(
    '## 完成條件', '',
    `\`node shared/tools/loop.mjs gate ${game} --node ${node.id} --dry\` 的結果是 pass（review 規則與檢查點留給人核准）。`,
    '只用 `--dry` 自我檢查：正式關卡與紀錄由主控執行。', '',
    '## 回報格式（第一行固定，全文 400 字內）', '',
    '```', 'RESULT: done | blocked | needs-route:<節點 id>', '假設：這一輪想驗證什麼', '改了什麼：檔案與要點', '關卡 --dry：pass / fail 的規則', '下一步或卡在哪', '```', '',
    '---', '', renderPack(pack, errors, warnings));
  return out.join('\n');
}

// ---------- CLI ----------
const ACTION_LABEL = { approve: '✋ 等人核准', escalated: '🆘 交給人', wait: '⏳ 執行中', gate: '▶ 主控直接跑關卡', human: '🙋 要人提供材料', dispatch: '📤 派出' };

function nextStep(game, t) {
  const loop = `node shared/tools/loop.mjs`, me = `node shared/tools/dispatch.mjs`;
  switch (t.action) {
    case 'approve': return `人工：${loop} log ${game} --node ${t.node} --approve <名字> [--note <審查結論>]`;
    case 'escalated': return `停下來交給人：${loop} next ${game} --node ${t.node}（列出最後三輪）`;
    case 'wait': return `${t.claim.by} 自 ${t.claim.at} 執行中；回報後：${me} verify ${game} --node ${t.node} → ${loop} gate ${game} --node ${t.node} → ${me} release ${game} --node ${t.node}`;
    case 'gate': return `${loop} gate ${game} --node ${t.node}`;
    case 'human': return `請人準備 ${t.scope.join('、')}，備妥後 ${loop} gate ${game} --node ${t.node}`;
    default: return `${me} brief ${game} --node ${t.node} → ${me} claim ${game} --node ${t.node} --by <工作者> → 交給 ${t.executor}`;
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url).replace(/\\/g, '/').endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) main().catch(e => { console.error(e.message); process.exit(1); });

async function main() {
  const [cmd, game, ...rest] = process.argv.slice(2);
  const opt = n => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : null; };
  const usage = () => { console.error('用法：node shared/tools/dispatch.mjs plan|brief|claim|release|verify <Game> [--node <id>] …（見檔頭）'); process.exit(2); };
  if (!['plan', 'brief', 'claim', 'release', 'verify'].includes(cmd) || !game) usage();
  const root = findRoot(process.cwd()), doc = loadNodes(root), cfg = loadDispatch(root);
  if (!existsSync(join(root, game, 'game.profile.json'))) { console.error(`缺 ${game}/game.profile.json`); process.exit(2); }
  const bad = checkDispatch(cfg, doc.nodes);
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  const profile = readProfile(root, game), st = gameStatus(root, game, doc), claims = readClaims(root, game);
  const node = doc.nodes.find(n => n.id === opt('--node'));
  if (cmd !== 'plan' && !node) { console.error(opt('--node') ? `沒有節點 ${opt('--node')}` : '要指定 --node <id>'); process.exit(2); }

  if (cmd === 'plan') {
    const plan = planTasks(doc, st, profile, cfg, claims, approvalPolicy(root, game));
    const stale = claims.filter(c => !plan.tasks.some(t => t.node === c.node));
    if (rest.includes('--json')) { console.log(JSON.stringify({ game, ...plan, staleClaims: stale.map(c => c.node) }, null, 1)); return; }
    console.log(`# ${game} 分派計畫（狀態由 ${game}/${LOOP_DIR}/ 重建）\n`);
    if (plan.done) console.log('全部節點完成。');
    else {
      console.log('| 節點 | 狀態 | 動作 | 輪次 | 可改範圍 | 不可並行 |\n|---|---|---|---|---|---|');
      for (const t of plan.tasks) console.log(`| ${t.node} ${t.name} | ${t.status} | ${ACTION_LABEL[t.action]}${t.executor ? `（${t.executor}）` : ''} | ${t.iteration}/${t.maxIterations} | ${t.scope.map(p => `\`${p}\``).join(' ') || '—'} | ${t.conflictsWith.join('、') || '—'} |`);
      console.log('');
      for (const t of plan.tasks) console.log(`- **${t.node}**：${nextStep(game, t)}`);
    }
    if (stale.length) console.log(`\n⚠ 這些節點已不在待辦但仍有領取紀錄（工作者可能已結束）：${stale.map(c => `${c.node}（${c.by}）`).join('、')} → dispatch.mjs release`);
  } else if (cmd === 'brief') {
    const dir = join(root, game, BRIEFS_DIR);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${node.id}.md`), renderBrief(root, game, node, { st, cfg, profile }));
    console.log(`${game}/${BRIEFS_DIR}/${node.id}.md`);
  } else if (cmd === 'claim') {
    const by = opt('--by');
    if (!by) usage();
    const c = claimNode(root, game, node, by, { cfg, profile });
    console.log(`${game}@${node.id} 由 ${by} 領取；可改：${c.scope.join('、') || '（不改檔）'}`);
  } else if (cmd === 'release') {
    console.log(releaseNode(root, game, node.id) ? `${game}@${node.id} 已釋出` : `${game}@${node.id} 沒有領取紀錄`);
  } else if (cmd === 'verify') {
    const mine = claims.find(c => c.node === node.id);
    const v = verifyScope({ changed: changedFiles(root, game, opt('--base')), scope: mine?.scope ?? nodeScope(node, profile, cfg),
      others: claims.filter(c => c.node !== node.id).map(c => c.scope), baseline: mine?.baseline ?? {}, shaOf: p => sha(join(root, game, p)) });
    console.log(`# ${game} @ ${node.id} 範圍檢查${mine ? '' : '（沒有領取紀錄：無法排除原本就有的改動）'}\n`);
    console.log(`範圍內 ${v.inScope.length} 檔${v.foreign.length ? `；其他執行中節點的範圍 ${v.foreign.length} 檔：${v.foreign.join('、')}` : ''}`);
    if (v.outOfScope.length) { console.log(`\n✘ 範圍外 ${v.outOfScope.length} 檔：\n${v.outOfScope.map(p => `- ${game}/${p}`).join('\n')}\n\n還原它們，或把這些改動路由到擁有該路徑的節點。`); process.exit(1); }
    console.log('\n✓ 沒有範圍外的改動');
  }
}
