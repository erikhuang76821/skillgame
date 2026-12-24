// Tests for copy-pass.mjs (decision 2026-12-04-loop-dispatch, 補記 2026-12-24).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyPassState, playerText, RECEIPT } from './copy-pass.mjs';
import { extractText } from './player-text.mjs';
import { guardDecision } from './loop-guard.mjs';

const GATE = 'node shared/tools/loop.mjs gate G --node N10-release --next x';
function sandbox(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'copy-'));
  const put = (p, s) => { mkdirSync(join(dir, p, '..'), { recursive: true }); writeFileSync(join(dir, p), s); };
  put('shared/loop/dispatch.json', JSON.stringify({ copyPass: { before: 'N10-release', files: ['game/src/ui/', 'docs/store_listing.md'], readOnly: ['game/src/sim/'] } }));
  put('G/game.profile.json', '{}');
  put('G/game/src/ui/hud.js', "el.textContent = '擋下這一刀';\n");
  const receipt = result => put(`G/${RECEIPT}`, JSON.stringify({ result, ...(result === 'done' && { rules: '相符' }), hash: copyPassState(dir, 'G').hash }));
  try { fn({ dir, put, receipt, on: command => guardDecision(dir, { command })?.decision ?? null }); } finally { rmSync(dir, { recursive: true, force: true }); }
}

const js = src => extractText('x.js', src).map(x => [x.line, x.text]);

test('extractText: a sentence stays whole across inline tags, ${} and +; blocks split it', () => {
  assert.deepEqual(js("p = `<ul>\n<li><b>拖曳</b>瞄準，剩 <i class=\"n\">${n}</i> 發。</li>\n<li>第二行</li></ul>`;"), [[2, '拖曳瞄準，剩 {n} 發。'], [3, '第二行']]);
  assert.deepEqual(js("a = '第 ' + (n + 1) + ' 局';\nb = '開始';"), [[1, '第 {(n + 1)} 局'], [2, '開始']]);
  assert.deepEqual(js("t = `<tr><td>打碎</td><td>${b.broken} 塊</td></tr>`;"), [[1, '打碎 {b.broken} 塊']]);
});

test('extractText: choices inside ${} are listed; those with their own block become items', () => {
  assert.deepEqual(js("m = `音效<b>${muted ? '關' : '開'}</b>`; s = `第 ${n} 題${best ? `　最佳 ${best} 分` : ''}`;"), [[1, '音效{關｜開}'], [1, '第 {n} 題{最佳 {best} 分｜}']]);
  assert.deepEqual(js("r = `<div>結算${isBest ? '<p>新紀錄</p>' : `<p>最佳 ${best} 分</p>`}</div>`;"), [[1, '結算'], [1, '新紀錄'], [1, '最佳 {best} 分']]);
});

test('extractText: comments, regexes, class names, URLs and paths are not texts; attributes, English and i18n are', () => {
  assert.deepEqual(js("// 註解 '假的'\n/* 多行\n註解 */\nx = s.replace(/[^\\w一-鿿'\"-]/g, ''); y = a / b; u = 'https://a.b/c'; d = 'btn btn-main wide'; v = 'M10 20 L30 40 Z';\nb = `<button aria-label=\"往左一格\" style=\"font: 'Noto Sans TC'\">◀</button>`; c = 'Hold to block the hit'; e = 'TAP TO START NOW';"),
    [[5, '往左一格'], [5, 'Hold to block the hit'], [5, 'TAP TO START NOW']]);
  assert.deepEqual(extractText('game/src/i18n/en.js', "export default { play: 'PLAY', fx: q => `EFFECTS: ${q === 'high' ? 'HIGH' : 'LOW'}` };").map(x => x.text), ['PLAY', 'EFFECTS: {HIGH｜LOW}']);
  assert.deepEqual(extractText('x.html', "<style>p{font:'微軟正黑'}</style>\r\n<!-- 註解 -->\r\n<p>你好<b>世界</b></p>\r\n<script>a = '開始';</script>"), [{ line: 3, text: '你好世界' }, { line: 4, text: '開始' }]);
  assert.deepEqual(extractText('x.md', '# 標題\r\n\r\n內文\r\n'), [{ line: 1, text: '# 標題' }, { line: 3, text: '內文' }]);
});

test('extractText: a Markdown file that marks its player-facing parts lists only those', () => {
  const md = '# 內部對照\n<!-- 玩家文字 -->\n| 欄 | 內容 |\n|---|---|\n| 名稱 | 守夜 |\n<!-- /玩家文字 -->\n備註\n<!-- 玩家文字 -->\n簡短說明\n<!-- /玩家文字 -->\n';
  assert.deepEqual(extractText('x.md', md).map(x => [x.line, x.text]), [[3, '| 欄 | 內容 |'], [5, '| 名稱 | 守夜 |'], [9, '簡短說明']]);
});

test('hook: the recorded release gate waits for the text check; everything else passes', () => sandbox(({ dir, put, on }) => {
  assert.equal(on(GATE), 'deny');
  assert.equal(on(`cd x && ${GATE}`), 'deny');
  assert.equal(on(`node shared/tools/loop.mjs gate G --node N8-budget && ${GATE}`), 'deny', 'second gate of one command');
  assert.equal(on(`${GATE} --dry`), null);
  assert.equal(on('node shared/tools/loop.mjs gate G --node N8-budget'), null);
  assert.equal(on('node shared/tools/loop.mjs gate Nope --node N10-release'), null, 'no such game: loop.mjs reports it');
  assert.equal(on('node shared/tools/loop.mjs status G'), null);
  assert.equal(on('node shared/tools/loop.mjs gate G'), null, 'node unknown without the state cache');
  put('G/loop/state.json', JSON.stringify({ current: 'N10-release' }));
  assert.equal(on('node shared/tools/loop.mjs gate G'), 'deny', 'no --node: the current node');
}));

test('receipt: done and skipped open the gate; changed text closes it again, changed code does not', () => sandbox(({ put, receipt, on }) => {
  for (const r of ['done', 'skipped']) { receipt(r); assert.equal(on(GATE), null, r); }
  put('G/game/src/ui/hud.js', "// 新註解\nconst x = 1;\nel.textContent = '擋下這一刀';\n");
  assert.equal(on(GATE), null, 'same text');
  put('G/game/src/ui/hud.js', "el.textContent = '擋下那一刀';\n");
  assert.equal(on(GATE), 'deny');
  put(`G/${RECEIPT}`, 'not json');
  assert.equal(on(GATE), 'deny');
}));

test('receipt: done needs the rule comparison; sim texts are listed read-only and count', () => sandbox(({ dir, put, receipt, on }) => {
  put(`G/${RECEIPT}`, JSON.stringify({ result: 'done', hash: copyPassState(dir, 'G').hash }));
  assert.equal(on(GATE), 'deny', 'no rules verdict');
  receipt('done');
  assert.equal(on(GATE), null);
  put('G/game/src/sim/sim.js', "export const CARDS = [{ text: '敵人緩速 20%' }];\n");
  assert.deepEqual(playerText(dir, 'G').map(x => [x.text, !!x.readOnly]), [['擋下這一刀', false], ['敵人緩速 20%', true]]);
  assert.equal(on(GATE), 'deny', 'a new rule text in the sim');
}));

test('a game without player text has nothing to check', () => sandbox(({ put, on }) => {
  put('G/game/src/ui/hud.js', 'export const x = 1;\n');
  assert.equal(on(GATE), null);
}));

test('the installed hook script denies through stdin', () => sandbox(({ dir }) => {
  const hook = fileURLToPath(new URL('../../.claude/hooks/loop-guard-hook.mjs', import.meta.url));
  mkdirSync(join(dir, 'shared', 'loop'), { recursive: true });
  writeFileSync(join(dir, 'shared', 'loop', 'nodes.json'), '{}');
  const r = spawnSync(process.execPath, [hook], { input: JSON.stringify({ cwd: dir, tool_input: { command: GATE } }), encoding: 'utf8' });
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
}));
