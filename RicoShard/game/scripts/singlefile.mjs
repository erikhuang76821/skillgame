// After `vite build -c vite.zip.config.js`: inline the JS and CSS into dist-zip/index.html, drop the asset files, zip it.
// The result opens with a double click (file://): no module fetches, no external URLs, nothing loaded at runtime.
// Same method as LanternHold/game/scripts/singlefile.mjs; the size limit comes from rules.json, not from this file.
import { existsSync, readFileSync, writeFileSync, rmSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const HARD = await (async () => {
  let d = fileURLToPath(new URL('.', import.meta.url));
  while (!existsSync(join(d, 'shared', 'tools', 'rules.mjs'))) {
    const up = dirname(d);
    if (up === d) throw new Error('shared/tools/rules.mjs not found');
    d = up;
  }
  const { loadRules } = await import(pathToFileURL(join(d, 'shared', 'tools', 'rules.mjs')).href);
  return loadRules({ from: fileURLToPath(import.meta.url) }).value('RULE-BUNDLE-SIZE', 'hard');
})();

const DIR = 'dist-zip', html = join(DIR, 'index.html');
let page = readFileSync(html, 'utf8');
// function replacements: the bundle contains `$&`-like sequences that a string replacement would expand
page = page.replace(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/g, (_, f) =>
  `<script type="module">${readFileSync(join(DIR, f), 'utf8').replace(/<\/script/gi, '<\\/script')}</script>`);
page = page.replace(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/g, (_, f) => `<style>${readFileSync(join(DIR, f), 'utf8')}</style>`);
if (/src="\.\/assets|href="\.\/assets/.test(page)) throw new Error('an asset reference was not inlined');
writeFileSync(html, page);
rmSync(join(DIR, 'assets'), { recursive: true, force: true });
const out = join('..', 'release', 'refract.zip');
mkdirSync(dirname(out), { recursive: true });
rmSync(out, { force: true });
execFileSync('tar', ['-a', '-c', '-f', out, '-C', DIR, 'index.html']);
const kb = n => `${(n / 1024).toFixed(1)} KB`;
console.log(`index.html ${kb(statSync(html).size)} · zip ${kb(statSync(out).size)} -> ${out}`);
if (statSync(out).size > HARD) { console.error('zip over the hard limit of RULE-BUNDLE-SIZE'); process.exit(1); }
