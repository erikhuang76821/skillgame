// Attack shapes stay as they are while difficulty is tuned (2026-11-30): see shape-lock.mjs for what is locked and
// which knobs are free. To change a shape on purpose: UPDATE_GOLDEN=1 node --test test/boss-shapes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { patternShape } from './shape-lock.mjs';
import { L6_PATTERNS } from '../src/sim/leg6.js';

const GOLDEN = new URL('./boss-shapes.golden.json', import.meta.url);

test('attack shapes: only periods, health, extra counts, boss density and overtime may change without updating the golden', () => {
  const now = JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL('./shape-lock.mjs', import.meta.url))], { encoding: 'utf8' }));
  if (process.env.UPDATE_GOLDEN) writeFileSync(GOLDEN, JSON.stringify(now, null, 1) + '\n');
  assert.deepEqual(now, JSON.parse(readFileSync(GOLDEN, 'utf8')),
    'an attack changed shape: if that was meant, rerun with UPDATE_GOLDEN=1 and commit boss-shapes.golden.json');
});

// Legs two to five share a base ring and fan between some bosses (each has a signature attack of its own in code);
// in leg six the table is what tells the bosses apart.
test("attack shapes: leg six's mid-bosses and bosses keep patterns of their own (no two the same once periods are taken out)", () => {
  const shapes = Object.entries(L6_PATTERNS).map(([name, p]) => [name, JSON.stringify(patternShape(p))]);
  for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++)
    assert.notEqual(shapes[i][1], shapes[j][1], `${shapes[i][0]} and ${shapes[j][0]} fire the same patterns`);
});
