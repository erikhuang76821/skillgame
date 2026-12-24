// store — the store's upload format (knowledge-base/23_store-submission.md): one zip holding one index.html that runs
// from file://, plus the listing texts and images. Every limit comes from rules.json (RULE-STORE-*, RULE-BUNDLE-SIZE).
//
//   node ../../shared/tools/store.mjs pack       in <Game>/game after `vite build --mode zip` (that is `npm run build:zip`):
//                                                 dist-zip/ -> one index.html -> <Game>/release/<Game>.zip
//   node shared/tools/store.mjs init <Game>      write the empty <Game>/docs/store_listing.md to fill in
//   node shared/tools/store.mjs listing <Game>   check the listing texts, the icon and the cover
//
// Exit codes follow the test-card convention: 0 pass, 1 the check failed, 2 could not run.
// Limit: the pack looks for resources loaded from other sites in the usual forms (src / href, @import, url(), fetch,
// import); an address put together at runtime is only caught by opening the file offline (RULE-STORE-FORMAT).
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { loadRules } from './rules.mjs';

export const LISTING = 'docs/store_listing.md';
const LISTING_FILES = [LISTING, 'release/store/listing.md'], IMAGE_DIR = 'release/store';
/** Listing field -> its heading in the listing file and its limits in RULE-STORE-LISTING. */
const FIELDS = [
  { title: '設計理念', max: 'concept' }, { title: '遊戲名稱', max: 'name' }, { title: '簡短說明', max: 'short' },
  { title: '玩法說明', max: 'howToMax', min: 'howToMin' },
];
const kb = n => `${(n / 1024).toFixed(1)} KB`;
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));

// ---------- package ----------

/** A script body that cannot end, or change the parsing of, the <script> element around it. \x3C is `<` in strings, templates and regexes. */
const scriptSafe = js => js.replace(/<(?=\/script|!--)/gi, '\\x3C');

/** Put the built JS and CSS into the page. read(path) returns a built file's text; the paths used are added to `used`. */
export function inlinePage(html, read, used = new Set()) {
  const local = tag => tag.match(/\b(?:src|href)="\.?\/?([^":]+)"/)?.[1];
  const take = f => { used.add(f); return read(f); };
  // function replacements: a bundle holds `$&`-like sequences that a string replacement would expand
  return html
    .replace(/<link\b[^>]*rel="modulepreload"[^>]*>\s*/g, '')
    .replace(/<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/g, tag => {
      const f = local(tag);
      return f ? `<script${/type="module"/.test(tag) ? ' type="module"' : ''}>${scriptSafe(take(f))}</script>` : tag;
    })
    .replace(/<link\b[^>]*rel="stylesheet"[^>]*>/g, tag => { const f = local(tag); return f ? `<style>${take(f)}</style>` : tag; });
}

/** What the page would load from another site or from a file beside it: a list of problems. */
export function externalLoads(page) {
  const markup = page.replace(/(<(script|style)\b[^>]*>)[\s\S]*?<\/\2>/g, '$1'), out = [];
  for (const m of markup.matchAll(/<(?!a\b)\w+\b[^>]*?\b(?:src|href)="(?!data:|#|blob:)([^"]+)"/g)) out.push(m[1]);
  for (const m of page.matchAll(/(?:@import\s*|\burl\(\s*|\bfetch\(\s*|\bimport\(\s*)["'`]?((?:https?:)?\/\/[^"'`)\s]+)/g)) out.push(m[1]);
  return [...new Set(out)].filter(u => !/^https?:\/\/www\.w3\.org\//.test(u));
}

/** A zip archive of [{ name, data }]. The timestamp is fixed, so the same build gives the same bytes. */
export function zip(files) {
  const parts = [], central = [];
  let at = 0;
  for (const { name, data } of files) {
    const n = Buffer.from(name), body = deflateRawSync(data, { level: 9 }), h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(0, 6); h.writeUInt16LE(0x21, 8);
    h.writeUInt32LE(crc32(data), 10); h.writeUInt32LE(body.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(n.length, 22);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), h, n, body);
    central.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, tail, n);
    at += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}

/** Pack <gameDir>/dist-zip. @returns { errors, warnings, out, page, zipped } (nothing is written to release/ when there are errors) */
export function pack(gameDir, rules) {
  const dir = join(gameDir, 'dist-zip'), entry = rules.value('RULE-STORE-PACKAGE', 'entry'), html = join(dir, entry);
  const errors = [], warnings = [], used = new Set(), game = basename(dirname(gameDir));
  const page = inlinePage(readFileSync(html, 'utf8'), f => readFileSync(join(dir, f), 'utf8'), used);

  const left = walk(dir).map(p => relative(dir, p).replace(/\\/g, '/')).filter(f => f !== entry && !used.has(f));
  if (left.length) errors.push(`單檔裡沒有包進這些檔案：${left.slice(0, 8).join('、')}（public/ 的檔案不會被內嵌，改放 src/assets/ 用 import 或 new URL(…, import.meta.url) 引用）`);
  const loads = externalLoads(page);
  if (loads.length) errors.push(`會從外部或旁邊的檔案載入：${loads.slice(0, 8).join('、')}`);
  const allowed = rules.value('RULE-STORE-PACKAGE', 'dependencies');
  const deps = Object.keys(JSON.parse(readFileSync(join(gameDir, 'package.json'), 'utf8')).dependencies ?? {}).filter(d => !allowed.includes(d));
  if (deps.length) errors.push(`上架只收 ${allowed.join('、')}，package.json 還有 ${deps.join('、')}`);

  const data = zip([{ name: entry, data: Buffer.from(page) }]), out = join(gameDir, '..', 'release', `${game}.zip`);
  const hard = rules.value('RULE-BUNDLE-SIZE', 'hard'), suggested = rules.value('RULE-STORE-PACKAGE', 'suggested');
  if (data.length > hard) errors.push(`zip ${kb(data.length)} 超過上限 ${kb(hard)}（RULE-BUNDLE-SIZE）`);
  else if (data.length > suggested) warnings.push(`zip ${kb(data.length)} 超過建議的 ${kb(suggested)}`);
  if (!errors.length) {
    writeFileSync(html, page);
    for (const f of used) rmSync(join(dir, f), { force: true });
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, data);
  }
  return { errors, warnings, out, page: Buffer.byteLength(page), zipped: data.length };
}

// ---------- listing ----------

export const TEMPLATE = `# 上架資料

> 每一格的字數上限與圖片規格在 \`RULE-STORE-LISTING\`，填好後跑 \`node shared/tools/store.mjs listing <Game>\`。
> 只有「玩家文字」標記之間的內容會給玩家看到；備註、查重紀錄寫在標記外面。
> 圖示與封面放 \`release/store/\`，檔名以 \`icon\`、\`cover\` 開頭。

<!-- 玩家文字 -->
${FIELDS.map(f => `## ${f.title}\n`).join('\n')}
<!-- /玩家文字 -->

## 備註

- 名稱查重（大廳已發布的作品、Google Play）：
- 畫面方向（直式或橫式）：
`;

/** The text under each field's `## …` heading; null when the heading is missing. */
export function listingFields(md) {
  const out = Object.fromEntries(FIELDS.map(f => [f.title, null]));
  let at = null;
  for (const line of md.split(/\r?\n/)) {
    const head = line.match(/^#{1,6}\s+(.*)/);
    if (head) { at = FIELDS.find(f => head[1].includes(f.title))?.title ?? null; if (at) out[at] ??= ''; continue; }
    if (/^<!--\s*\/玩家文字/.test(line.trim())) at = null;
    else if (at) out[at] += `${line}\n`;
  }
  for (const k of Object.keys(out)) if (out[k] !== null) out[k] = out[k].replace(/<!--[\s\S]*?-->/g, '').trim();
  return out;
}

/** { type, w, h } of a PNG or JPG, or null. */
export function imageSize(b) {
  if (b.length > 24 && b.toString('latin1', 1, 4) === 'PNG') return { type: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { type: 'jpg', w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/** @returns { errors, rows } for <root>/<game> */
export function checkListing(root, game, rules) {
  const v = name => rules.value('RULE-STORE-LISTING', name), errors = [], rows = [];
  const file = LISTING_FILES.find(f => existsSync(join(root, game, f)));
  if (!file) errors.push(`缺 ${LISTING}（node shared/tools/store.mjs init ${game} 產生空白表）`);
  else {
    const got = listingFields(readFileSync(join(root, game, file), 'utf8'));
    for (const f of FIELDS) {
      const text = got[f.title], n = [...(text ?? '')].length, max = v(f.max), min = f.min ? v(f.min) : 1;
      rows.push(`${f.title} ${n} / ${max}`);
      if (!text) errors.push(`${file}：「${f.title}」沒有內容`);
      else if (n > max) errors.push(`${file}：「${f.title}」${n} 字，上限 ${max}`);
      else if (n < min) errors.push(`${file}：「${f.title}」${n} 字，至少 ${min}`);
    }
  }
  const dir = join(root, game, IMAGE_DIR), names = existsSync(dir) ? readdirSync(dir) : [];
  const image = (label, prefix, bytes, fits, want) => {
    const f = names.find(n => n.startsWith(prefix) && /\.(png|jpe?g)$/i.test(n));
    if (!f) { errors.push(`缺${label}：${IMAGE_DIR}/${prefix}*.png 或 .jpg`); return; }
    const size = statSync(join(dir, f)).size, s = imageSize(readFileSync(join(dir, f)));
    rows.push(`${label} ${f} ${s ? `${s.w}×${s.h}` : '？'} ${kb(size)}`);
    if (!s) errors.push(`${f} 不是可讀的 PNG 或 JPG`);
    else if (!fits(s)) errors.push(`${f} 是 ${s.w}×${s.h}，要${want}`);
    if (size > bytes) errors.push(`${f} ${kb(size)}，上限 ${kb(bytes)}`);
  };
  image('遊戲圖示', 'icon', v('iconBytes'), s => s.w === s.h && s.w >= v('iconMin'), `正方形、邊長至少 ${v('iconMin')}`);
  image('封面圖', 'cover', v('coverBytes'), s => s.w > s.h && s.w >= v('coverMinWidth') && s.h >= v('coverMinHeight'), `橫式、至少 ${v('coverMinWidth')}×${v('coverMinHeight')}`);
  return { errors, rows };
}

// ---------- command line ----------
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd, game] = process.argv.slice(2);
  const stop = (code, msg) => { console.error(msg); process.exit(code); };
  if (cmd === 'pack') {
    const dir = process.cwd();
    if (!existsSync(join(dir, 'package.json')) || !existsSync(join(dir, 'dist-zip', 'index.html'))) stop(2, '在 <Game>/game 內跑 npm run build:zip（要先有 dist-zip/index.html）');
    const r = pack(dir, loadRules({ from: dir }));
    for (const w of r.warnings) console.warn(`注意：${w}`);
    if (r.errors.length) stop(1, r.errors.map(e => `✘ ${e}`).join('\n'));
    console.log(`✔ index.html ${kb(r.page)} · zip ${kb(r.zipped)} → ${r.out}`);
  } else if ((cmd === 'init' || cmd === 'listing') && game) {
    const rules = loadRules({ from: process.cwd(), game }), root = rules.root;
    if (!existsSync(join(root, game))) stop(2, `找不到 ${game}/`);
    if (cmd === 'init') {
      const have = LISTING_FILES.find(f => existsSync(join(root, game, f)));
      if (have) stop(2, `已經有 ${game}/${have}，不覆寫`);
      mkdirSync(join(root, game, 'docs'), { recursive: true });
      writeFileSync(join(root, game, LISTING), TEMPLATE.replace('<Game>', game));
      console.log(`${game}/${LISTING}`);
    } else {
      const r = checkListing(root, game, rules);
      console.log(r.rows.join('\n'));
      if (r.errors.length) stop(1, r.errors.map(e => `✘ ${e}`).join('\n'));
      console.log('✔ 上架資料符合 RULE-STORE-LISTING');
    }
  } else stop(2, '用法：store.mjs pack | init <Game> | listing <Game>');
}
