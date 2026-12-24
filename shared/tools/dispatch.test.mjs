// Tests for dispatch.mjs and loop-guard.mjs (decision 2026-12-04-loop-dispatch).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDispatch, claimNode, loadDispatch, nodeScope, planTasks, releaseNode, renderBrief, verifyScope } from './dispatch.mjs';
import { guardDecision, pathInScope, readClaims, scopesOverlap } from './loop-guard.mjs';
import { gameStatus, loadNodes } from './loop.mjs';
import { findRoot } from './rules.mjs';

const root = findRoot(fileURLToPath(import.meta.url));
const doc = loadNodes(root), cfg = loadDispatch(root);
const node = id => doc.nodes.find(n => n.id === id);

test('dispatch.json validates against the node graph; bad entries are reported', () => {
  assert.deepEqual(checkDispatch(cfg, doc.nodes), []);
  const e = checkDispatch({ schemaVersion: 1, executor: { default: 'robot', nodes: { 'N99-x': 'session' } }, writes: { 'N4-sim': ['../x'] }, copyPass: { before: 'N98-y', files: ['../z'], readOnly: '/w' } }, doc.nodes).join('\n');
  for (const m of ['executor\\.default', 'N99-x', '\\.\\./x', 'N98-y', 'copyPass\\.files', 'copyPass\\.readOnly']) assert.match(e, new RegExp(m));
});

test('pathInScope / scopesOverlap: files, directories, no prefix confusion', () => {
  assert.ok(pathInScope('art/a/b.png', ['art/']));
  assert.ok(pathInScope('game/src/sim/sim.js', ['game/src/sim/sim.js']));
  assert.ok(!pathInScope('game/src/sim/sim.js.bak', ['game/src/sim/sim.js']));
  assert.ok(!pathInScope('artifacts/x', ['art/']));
  assert.ok(scopesOverlap(['game/'], ['game/src/fx/feel.js']));
  assert.ok(!scopesOverlap(['art/', 'game/src/assets/'], ['game/src/fx/', 'game/src/ui/']));
});

test('N6 and N7 can run in one checkout; N4 cannot run beside N7 only if scopes meet', () => {
  assert.ok(!scopesOverlap(nodeScope(node('N6-art'), {}, cfg), nodeScope(node('N7-feel'), {}, cfg)));
  assert.ok(!scopesOverlap(nodeScope(node('N4-sim'), {}, cfg), nodeScope(node('N7-feel'), {}, cfg)));
  assert.ok(scopesOverlap(nodeScope(node('N3-scaffold'), {}, cfg), nodeScope(node('N4-sim'), {}, cfg)));
});

test('planTasks: action per status, executor from dispatch.json, claimed nodes wait', () => {
  const s = (status, extra = {}) => ({ status, iteration: 0, maxIterations: 5, ...extra });
  const st = { done: false, ready: ['N5-tune', 'N6-art', 'N7-feel', 'N8-budget', 'N0-kickoff', 'N2-spec', 'N9-human'],
    nodes: { 'N5-tune': s('failed', { iteration: 2 }), 'N6-art': s('todo'), 'N7-feel': s('todo'), 'N8-budget': s('todo'),
      'N0-kickoff': s('awaiting-approval'), 'N2-spec': s('escalated'), 'N9-human': s('todo') } };
  const { tasks } = planTasks(doc, st, {}, cfg, [{ node: 'N7-feel', by: 'w1', at: 'T', scope: nodeScope(node('N7-feel'), {}, cfg) }]);
  const by = Object.fromEntries(tasks.map(t => [t.node, t]));
  assert.deepEqual([by['N5-tune'].action, by['N5-tune'].executor, by['N5-tune'].iteration], ['dispatch', 'subagent', 3]);
  assert.deepEqual([by['N6-art'].action, by['N6-art'].executor], ['dispatch', 'session']);
  assert.equal(by['N7-feel'].action, 'wait');
  assert.equal(by['N8-budget'].action, 'gate');
  assert.equal(by['N0-kickoff'].action, 'approve');
  assert.equal(by['N2-spec'].action, 'escalated');
  assert.equal(by['N9-human'].action, 'human');
  const again = planTasks(doc, { done: false, ready: ['N4-sim'], nodes: { 'N4-sim': s('stale') } }, {}, cfg);
  assert.equal(again.tasks[0].action, 'gate', 'a stale node is re-verified before anyone reworks it');
  assert.deepEqual(by['N6-art'].conflictsWith, []);
});

// A throwaway repo: one game with a profile, no git needed (changed files are injected).
function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'dispatch-'));
  mkdirSync(join(dir, 'shared', 'loop'), { recursive: true });
  writeFileSync(join(dir, 'shared', 'loop', 'nodes.json'), '{}');
  mkdirSync(join(dir, 'G', 'game', 'src', 'sim'), { recursive: true });
  writeFileSync(join(dir, 'G', 'game.profile.json'), '{}');
  writeFileSync(join(dir, 'G', 'game', 'src', 'main.js'), 'old');
  return dir;
}

test('claim: records scope and baseline; a second claim or an overlapping scope is refused; release drops it', () => {
  const dir = sandbox();
  try {
    const c = claimNode(dir, 'G', node('N4-sim'), 'w1', { cfg, profile: {}, changed: ['game/src/main.js'] });
    assert.ok(c.scope.includes('game/src/sim/') && c.baseline['game/src/main.js']);
    assert.throws(() => claimNode(dir, 'G', node('N4-sim'), 'w2', { cfg, profile: {}, changed: [] }), /已由 w1/);
    assert.throws(() => claimNode(dir, 'G', node('N3-scaffold'), 'w2', { cfg, profile: {}, changed: [] }), /重疊/);
    claimNode(dir, 'G', node('N6-art'), 'w2', { cfg, profile: {}, changed: [] });
    assert.equal(readClaims(dir, 'G').length, 2);
    assert.ok(releaseNode(dir, 'G', 'N4-sim') && !releaseNode(dir, 'G', 'N4-sim'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('guardDecision: scope, loop events, thresholds and approvals', () => {
  const dir = sandbox();
  try {
    const g = file => guardDecision(dir, { file: join(dir, file) })?.decision ?? null;
    assert.equal(g('G/game/src/main.js'), null, 'no claim: nothing is restricted');
    assert.equal(g('knowledge-base/index/rules.json'), null, 'no loop running: thresholds are ordinary edits');
    assert.equal(g('G/docs/loop/2026-12-04-N4-sim-1.md'), 'deny', 'loop events are never hand-written');
    claimNode(dir, 'G', node('N4-sim'), 'w1', { cfg, profile: {}, changed: [] });
    assert.equal(g('G/game/src/sim/sim.js'), null);
    assert.equal(g('G/game/src/sim/core/rng.js'), null);
    assert.equal(g('G/game/src/main.js'), 'deny');
    assert.equal(g('G/gdd/05_game_spec.md'), 'deny');
    assert.equal(g('G/loop/briefs/N4-sim.md'), null, 'the cache directory is not guarded');
    assert.equal(g('knowledge-base/index/rules.json'), 'ask');
    assert.equal(g('G/config/rules.overrides.json'), 'ask');
    assert.equal(g('shared/tools/loop.mjs'), null, 'outside any game');
    assert.equal(guardDecision(dir, { file: join(dir, '..', 'elsewhere.txt') }), null, 'outside the repo');
    assert.equal(guardDecision(dir, { command: 'node shared/tools/loop.mjs log G --node N0-kickoff --approve me' }).decision, 'ask');
    assert.equal(guardDecision(dir, { command: 'node shared/tools/loop.mjs log G --node N4-sim --note x' }), null);
    assert.equal(guardDecision(dir, { command: 'node shared/tools/loop.mjs gate G' }), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('verifyScope: out of scope, another claim, unchanged baseline, loop events', () => {
  const v = verifyScope({
    changed: ['game/src/sim/sim.js', 'game/src/main.js', 'art/a.png', 'gdd/05_game_spec.md', 'docs/loop/2026-12-04-N4-sim-1.md', 'README.md'],
    scope: ['game/src/sim/'], others: [['art/']], baseline: { 'game/src/main.js': 'aa', 'README.md': 'bb' },
    shaOf: p => (p === 'game/src/main.js' ? 'aa' : 'changed'),
  });
  assert.deepEqual(v, { inScope: ['game/src/sim/sim.js'], foreign: ['art/a.png'], outOfScope: ['gdd/05_game_spec.md', 'README.md'] });
});

test('renderBrief: the contract comes before the context pack and names scope, limits and the done condition', () => {
  const st = gameStatus(root, 'GateLane', doc);
  const text = renderBrief(root, 'GateLane', node('N4-sim'), { st, cfg });
  for (const m of ['節點工作者', '`game/src/sim/`', 'rules.json', 'loop.mjs gate GateLane --node N4-sim --dry', 'RESULT: done', '# Context pack — GateLane @ N4-sim'])
    assert.ok(text.includes(m), m);
  assert.ok(text.indexOf('RESULT: done') < text.indexOf('# Context pack'));
});

// ---------- fault injection (shared/experiments/2026-12-04-loop-mining) ----------
import { spawnSync } from 'node:child_process';
import { changedFiles } from './dispatch.mjs';
const git = (dir, ...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });

test('fault: a shell write outside the scope passes the hook but verify catches it', () => {
  const dir = sandbox();
  try {
    git(dir, 'init', '-q'); git(dir, 'add', '-A'); git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base');
    const c = claimNode(dir, 'G', node('N4-sim'), 'w1', { cfg, profile: {} });
    assert.equal(guardDecision(dir, { command: 'echo hacked > G/game/src/main.js' }), null, 'level 1 cannot see shell writes');
    writeFileSync(join(dir, 'G', 'game', 'src', 'main.js'), 'hacked');
    writeFileSync(join(dir, 'G', 'game', 'src', 'sim', 'sim.js'), 'ok');
    const v = verifyScope({ changed: changedFiles(dir, 'G'), scope: c.scope, baseline: c.baseline, shaOf: () => 'x' });
    assert.deepEqual(v.outOfScope, ['game/src/main.js']);
    assert.deepEqual(v.inScope, ['game/src/sim/sim.js']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('fault: a worker cannot widen or remove its own lease with a file tool', () => {
  const dir = sandbox();
  try {
    claimNode(dir, 'G', node('N4-sim'), 'w1', { cfg, profile: {}, changed: [] });
    assert.equal(guardDecision(dir, { file: join(dir, 'G', 'loop', 'claims', 'N4-sim.json') })?.decision, 'deny');
    assert.equal(guardDecision(dir, { file: join(dir, 'G', 'loop', 'claims', 'N9-new.json') })?.decision, 'deny');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('fault: an unreadable lease closes the game instead of opening it', () => {
  const dir = sandbox();
  try {
    mkdirSync(join(dir, 'G', 'loop', 'claims'), { recursive: true });
    writeFileSync(join(dir, 'G', 'loop', 'claims', 'N4-sim.json'), '{ half-written');
    assert.equal(guardDecision(dir, { file: join(dir, 'G', 'game', 'src', 'sim', 'sim.js') })?.decision, 'deny');
    assert.ok(releaseNode(dir, 'G', 'N4-sim'));
    assert.equal(guardDecision(dir, { file: join(dir, 'G', 'game', 'src', 'sim', 'sim.js') }), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('fault: a worker that died keeps its lease — the plan shows who and since when, and nobody else can take the node', () => {
  const dir = sandbox();
  try {
    claimNode(dir, 'G', node('N4-sim'), 'dead', { cfg, profile: {}, changed: [], now: new Date('2026-01-01T00:00:00Z') });
    const st = { done: false, ready: ['N4-sim'], nodes: { 'N4-sim': { status: 'todo', iteration: 0, maxIterations: 5 } } };
    const t = planTasks(doc, st, {}, cfg, readClaims(dir, 'G')).tasks[0];
    assert.deepEqual([t.action, t.claim.by, t.claim.at], ['wait', 'dead', '2026-01-01T00:00:00.000Z']);
    assert.throws(() => claimNode(dir, 'G', node('N4-sim'), 'w2', { cfg, profile: {}, changed: [] }), /已由 dead/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
