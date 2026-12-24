// v8 hit flash: every foe pose in the cel atlas has its white silhouette ("!w", art/tools/cel_flash.py), so a struck foe
// never falls back to the blink. The player has none (it blinks; its own effects are jade, gdd/02 玩家特效色).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const atlas = JSON.parse(readFileSync(new URL('../src/assets/cel/actors.json', import.meta.url), 'utf8'));

test('every foe pose has a white flash silhouette; the player has none', () => {
  const names = Object.keys(atlas.frames);
  const poses = names.filter(n => !n.endsWith('!w'));
  const foePoses = poses.filter(n => !n.startsWith('player/'));
  assert.ok(foePoses.length > 0);
  for (const n of foePoses) assert.ok(atlas.frames[`${n}!w`], `missing flash frame for ${n}`);
  assert.equal(names.filter(n => n.startsWith('player/') && n.endsWith('!w')).length, 0);
  for (const n of names) {
    const f = atlas.frames[n].frame;
    assert.ok(f.x + f.w <= atlas.meta.size.w && f.y + f.h <= atlas.meta.size.h, `${n} inside the atlas`);
  }
});
