import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { extractText } from './player-text.mjs';
import { findRoot, loadRules } from './rules.mjs';
import { TEMPLATE, checkListing, externalLoads, imageSize, inlinePage, listingFields, pack, zip } from './store.mjs';

const root = findRoot(import.meta.dirname), rules = loadRules({ from: root });
const put = (dir, files) => { for (const [f, s] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), s); } };
const HTML = '<html><head><script type="module" crossorigin src="./assets/a.js"></script><link rel="stylesheet" crossorigin href="./assets/a.css"></head><body></body></html>';
/** A built game in a temp folder: <tmp>/Demo/game/dist-zip */
const built = (files = {}, deps = { 'pixi.js': '8' }) => {
  const dir = join(mkdtempSync(join(tmpdir(), 'store-')), 'Demo', 'game');
  put(dir, { 'package.json': JSON.stringify({ dependencies: deps }), 'dist-zip/index.html': HTML, 'dist-zip/assets/a.js': 'go("$& </script> <!-- x")', 'dist-zip/assets/a.css': 'b{}', ...files });
  return dir;
};

test('inlinePage: scripts and styles move into the page, and the script cannot close its own element', () => {
  const page = inlinePage(HTML, f => (f.endsWith('.js') ? 'x("$& </script> <!-- y")' : 'b{}'));
  assert.ok(page.includes('<script type="module">x("$& \\x3C/script> \\x3C!-- y")</script>') && page.includes('<style>b{}</style>'));
});

test('externalLoads: finds other sites and sibling files, not links, data URIs or addresses in plain strings', () => {
  assert.deepEqual(externalLoads('<a href="https://a.example/">a</a><img src="data:x"><script>var s="https://doc.example/"; var n="http://www.w3.org/2000/svg"</script>'), []);
  assert.deepEqual(externalLoads('<img src="./b.png"><style>@import "https://f.example/x.css"; i{background:url(//c.example/i.png)}</style><script>fetch("https://d.example/j")</script>'),
    ['./b.png', 'https://f.example/x.css', '//c.example/i.png', 'https://d.example/j']);
});

test('pack: one index.html in the zip, named after the game folder; the same build gives the same bytes', () => {
  const dir = built(), r = pack(dir, rules), z = readFileSync(r.out);
  assert.deepEqual(r.errors, []);
  assert.ok(r.out.replace(/\\/g, '/').endsWith('release/Demo.zip'));
  assert.equal(z.readUInt16LE(z.length - 12), 1);
  const n = z.readUInt16LE(26), size = z.readUInt32LE(18);
  assert.equal(z.toString('utf8', 30, 30 + n), 'index.html');
  assert.equal(inflateRawSync(z.subarray(30 + n, 30 + n + size)).toString(), readFileSync(join(dir, 'dist-zip/index.html'), 'utf8'));
  assert.deepEqual(readFileSync(pack(built(), rules).out), z);
  assert.deepEqual(zip([{ name: 'a', data: Buffer.from('b') }]), zip([{ name: 'a', data: Buffer.from('b') }]));
});

test('pack: refuses files left outside the page and dependencies the store does not take, and writes no zip', () => {
  const dir = built({ 'dist-zip/music.webm': 'x' }, { 'pixi.js': '8', three: '1' }), r = pack(dir, rules);
  assert.match(r.errors.join('\n'), /music\.webm[\s\S]*three/);
  assert.ok(!existsSync(r.out) && readdirSync(join(dir, 'dist-zip/assets')).length === 2);
});

const png = (w, h) => { const b = Buffer.alloc(40); b.write('\x89PNG', 0, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
test('imageSize reads PNG and JPG headers', () => {
  assert.deepEqual(imageSize(png(512, 512)), { type: 'png', w: 512, h: 512 });
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 1, 0xf4, 4, 0, 3, 0, 0, 0, 0]);
  assert.deepEqual(imageSize(jpg), { type: 'jpg', w: 1024, h: 500 });
  assert.equal(imageSize(Buffer.from('GIF89a')), null);
});

const v = n => rules.value('RULE-STORE-LISTING', n);
const listing = (over = {}) => {
  const t = { 設計理念: '守', 遊戲名稱: '守夜', 簡短說明: '守住燈火', 玩法說明: '拖'.repeat(v('howToMin')), ...over };
  return `<!-- 玩家文字 -->\n${Object.entries(t).map(([k, s], i) => `## 0${i + 2} ${k}（1 / 9）\n\n${s}\n`).join('\n')}<!-- /玩家文字 -->\n## 備註\n內部\n`;
};
const demo = (md, images = { 'icon_512.png': png(512, 512), 'cover.png': png(1024, 500) }) => {
  const dir = mkdtempSync(join(tmpdir(), 'store-'));
  put(join(dir, 'Demo'), { 'docs/store_listing.md': md, ...Object.fromEntries(Object.entries(images).map(([f, b]) => [`release/store/${f}`, b])) });
  return checkListing(dir, 'Demo', rules).errors;
};

test('checkListing: passes within the limits and names every field or image outside them', () => {
  assert.deepEqual(demo(listing()), []);
  assert.deepEqual(demo(listing({ 遊戲名稱: '名'.repeat(v('name')) })), [], 'the limit itself is allowed');
  const bad = demo(listing({ 遊戲名稱: '名'.repeat(v('name') + 1), 玩法說明: '短', 簡短說明: '' }), { 'icon.png': png(512, 300) }).join('\n');
  for (const re of [/遊戲名稱」\d+ 字，上限/, /玩法說明」1 字，至少/, /簡短說明」沒有內容/, /icon\.png 是 512×300/, /缺封面圖/]) assert.match(bad, re);
});

test('the blank listing has every field, fails until filled, and only its marked part counts as player text', () => {
  assert.ok(Object.values(listingFields(TEMPLATE)).every(x => x === ''));
  assert.equal(demo(TEMPLATE).length, 4);
  assert.ok(!extractText('x.md', listing()).some(x => x.text.includes('內部')));
});
