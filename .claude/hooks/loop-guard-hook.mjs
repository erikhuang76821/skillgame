// PreToolUse hook for the dispatched loop: reads the tool call on stdin, asks shared/tools/loop-guard.mjs, and prints
// a deny / ask decision when the guard has one. Fails open: any error here lets the tool call through.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const ti = input.tool_input ?? {}, cwd = input.cwd ?? process.cwd();
  const file = ti.file_path ?? ti.notebook_path ?? null;
  const from = file ? dirname(resolve(cwd, file)) : cwd;
  const { findLoopRoot, guardDecision } = await import(pathToFileURL(resolve(import.meta.dirname, '../../shared/tools/loop-guard.mjs')));
  const root = findLoopRoot(from);
  const verdict = root && guardDecision(root, file ? { file: resolve(cwd, file) } : { command: ti.command ?? '' });
  if (verdict) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: verdict.decision, permissionDecisionReason: verdict.reason } }));
} catch { /* fail open */ }
