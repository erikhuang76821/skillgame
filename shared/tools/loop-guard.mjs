// loop-guard — the write rules of a dispatched loop (knowledge-base/decisions/2026-12-04-loop-dispatch.md §4).
// Kept free of the loop / context imports: the PreToolUse hook (.claude/hooks/loop-guard-hook.mjs) loads it on every
// file write, and dispatch.mjs reuses the same functions, so the hook and the dispatcher cannot disagree.
//
// A claim is <Game>/loop/claims/<node>.json (cache, git-ignored): { game, node, by, at, scope: [paths], baseline }.
// While a game has claims, writes inside that game must fall in the union of the claimed scopes.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { copyPassVerdict } from './copy-pass.mjs';

export const NODES_FILE = 'shared/loop/nodes.json';
export const RULES_PATH = 'knowledge-base/index/rules.json';
export const OVERRIDES_PATH = 'config/rules.overrides.json';
export const CLAIMS_DIR = 'loop/claims';
const EVENT_RE = /^docs\/loop\/[^/]+\.md$/;

/** The repo root above `from` (the directory holding shared/loop/nodes.json), or null. */
export function findLoopRoot(from) {
  let d = resolve(from);
  for (;;) {
    if (existsSync(join(d, NODES_FILE))) return d;
    const up = dirname(d);
    if (up === d) return null;
    d = up;
  }
}

/** Is `rel` (relative to <Game>/, forward slashes) one of `scope` or inside one of them? */
export function pathInScope(rel, scope) {
  return scope.some(p => { const s = p.replace(/\/+$/, ''); return rel === s || rel.startsWith(`${s}/`); });
}
/** Do two scopes share a path (one contains the other)? */
export function scopesOverlap(a, b) {
  return a.some(p => pathInScope(p.replace(/\/+$/, ''), b)) || b.some(p => pathInScope(p.replace(/\/+$/, ''), a));
}

export function readClaims(root, game) {
  const dir = join(root, game, CLAIMS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(f => f.endsWith('.json')).map(f => {
    try { const c = JSON.parse(readFileSync(join(dir, f), 'utf8')); if (Array.isArray(c.scope)) return c; } catch { /* below */ }
    // An unreadable lease closes the game (empty scope) instead of opening it: failing open here would lift every limit silently.
    return { game, node: f.slice(0, -5), by: '（領取紀錄無法讀取）', at: null, scope: [], unreadable: true };
  });
}
export function allClaims(root) {
  return readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.'))
    .flatMap(d => readClaims(root, d.name));
}

const deny = reason => ({ decision: 'deny', reason });
const ask = reason => ({ decision: 'ask', reason });

/**
 * The guard's verdict on one tool call: null (no opinion) | { decision: 'deny' | 'ask', reason }.
 *   file     the path a file tool is about to write (absolute, or relative to root)
 *   command  the text of a shell command
 */
export function guardDecision(root, { file, command }) {
  if (command !== undefined) {
    if (/loop\.mjs["']?\s+log\b/.test(command) && /--approve\b/.test(command))
      return ask('loop.mjs log --approve 是人工檢查點的核准：要由人確認，工作者與主控都不能自行核准。');
    return copyPassVerdict(root, command);
  }
  if (!file) return null;
  const rel = relative(root, resolve(root, file)).replace(/\\/g, '/');
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return null;
  const [game, ...rest] = rel.split('/'), inGame = rest.join('/');
  const isGame = rest.length > 0 && existsSync(join(root, game, 'game.profile.json'));
  if (isGame && EVENT_RE.test(inGame))
    return deny(`${rel} 是迴圈事件紀錄（只新增、綁內容雜湊）：只能由 node shared/tools/loop.mjs gate / log 寫入，不能手改。`);
  if (rel === RULES_PATH || (isGame && inGame === OVERRIDES_PATH)) {
    const running = allClaims(root);
    return running.length ? ask(`迴圈執行中（${running.map(c => `${c.game}@${c.node}`).join('、')}）不得為了過關改門檻：${rel} 的改動要由人確認。`) : null;
  }
  if (isGame && inGame.startsWith(`${CLAIMS_DIR}/`))
    return deny(`${rel} 是領取紀錄：只能由 node shared/tools/dispatch.mjs claim / release 寫入（改它等於自己放寬可改範圍）。`);
  if (!isGame || inGame.startsWith('loop/')) return null;
  const claims = readClaims(root, game);
  if (!claims.length || claims.some(c => pathInScope(inGame, c.scope))) return null;
  return deny(`${rel} 不在 ${game} 目前派出節點的可改範圍內（${claims.map(c => `${c.node}：${c.scope.join('、') || '不改檔'}`).join('；')}）。`
    + '需要改它＝要路由到別的節點：停下來回報主控（RESULT: needs-route:<節點>），不要繞過。');
}
