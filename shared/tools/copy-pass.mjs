// copy-pass — the last step before release, on the player-facing text: every sentence that states a rule is compared with
// the game's own rules, and the text goes through sepia (https://github.com/Nanako0129/sepia) so it does not read as
// machine-written (knowledge-base/decisions/2026-12-04-loop-dispatch.md, 補記 2026-12-24).
//
//   node shared/tools/copy-pass.mjs list <Game>                every player-facing sentence with file:line, and whether it was checked
//   node shared/tools/copy-pass.mjs done <Game> --rules <verdict> --note <sepia verdict>   record both checks of the text as it stands now
//   node shared/tools/copy-pass.mjs skip <Game> --note <reason>    record that a check was not done, and why
//
// The PreToolUse hook (loop-guard.mjs -> copyPassVerdict) refuses the recorded gate of the `before` node until the
// receipt <Game>/docs/copy_pass.json matches the current text. Only the text is hashed, not the code around it.
// The receipt is a statement, not proof that anyone checked. Which files and which node: shared/loop/dispatch.json `copyPass`;
// its `readOnly` files (names and descriptions kept in the sim) are compared with the rules but not reworded.
// No loop / context imports: the hook loads this on every tool call.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractText } from './player-text.mjs';

export const RECEIPT = 'docs/copy_pass.json';
const CONFIG = 'shared/loop/dispatch.json';
const readJson = p => JSON.parse(readFileSync(p, 'utf8'));
const walk = p => (!existsSync(p) ? [] : statSync(p).isFile() ? [p] : readdirSync(p).sort().flatMap(f => walk(join(p, f))));

export function playerText(root, game, cfg = readJson(join(root, CONFIG)).copyPass) {
  const read = (files, extra) => files.flatMap(f => walk(join(root, game, f))).filter(p => /\.(js|mjs|html|json|md)$/.test(p))
    .flatMap(p => extractText(p, readFileSync(p, 'utf8')).map(x => ({ file: relative(join(root, game), p).replace(/\\/g, '/'), ...x, ...extra })));
  return [...read(cfg.files, {}), ...read(cfg.readOnly ?? [], { readOnly: true })];
}
export const textHash = items => createHash('sha256').update(items.map(x => `${x.file}\0${x.text}`).join('\n')).digest('hex').slice(0, 16);

/** none = nothing to check | unchecked | changed = the text moved on since the receipt | done | skipped */
export function copyPassState(root, game) {
  const items = playerText(root, game), hash = textHash(items), p = join(root, game, RECEIPT);
  if (!items.length) return { state: 'none', items, hash };
  let receipt = null;
  try { receipt = readJson(p); } catch { /* missing or unreadable: unchecked */ }
  return { state: !receipt || (receipt.result === 'done' && !receipt.rules) ? 'unchecked' : receipt.hash !== hash ? 'changed' : receipt.result, items, hash, receipt };
}

/** The hook's verdict on a shell command: a deny when it runs the recorded release gate on unchecked text, else null. */
export function copyPassVerdict(root, command) {
  if (!/loop\.mjs["']?\s+gate\b/.test(command)) return null;
  const cfg = join(root, CONFIG), before = existsSync(cfg) ? readJson(cfg).copyPass?.before : null;
  if (!before) return null;
  for (const run of command.split(/(?=loop\.mjs["']?\s+gate\b)/).slice(command.startsWith('loop.mjs') ? 0 : 1)) {
    const game = run.match(/\bgate\s+["']?([\w-]+)/)?.[1];
    if (!game || /\s--dry\b/.test(run) || !existsSync(join(root, game, 'game.profile.json'))) continue;
    let node = run.match(/--node[\s=]+["']?([\w-]+)/)?.[1];
    if (!node) try { node = readJson(join(root, game, 'loop', 'state.json')).current; } catch { /* no cache: unknown node */ }
    if (node !== before) continue;
    const { state, items } = copyPassState(root, game);
    if (state !== 'unchecked' && state !== 'changed') continue;
    const me = 'node shared/tools/copy-pass.mjs';
    return { decision: 'deny', reason: `${game} 發布前還缺文字檢查：玩家會看到的 ${items.length} 句文字${state === 'changed' ? '在上次檢查後改過' : '還沒核對規則、也還沒用 sepia 檢查'}。`
      + `照 loop-controller skill 的「發布前：文字檢查」做（${me} list ${game} → 逐句核對規則 → sepia-review → 修改），完成後 ${me} done ${game} --rules "<核對結論>" --note "<sepia 結論>"，再重跑這個關卡。`
      + `找不到 sepia skill 時不要自行安裝：告訴使用者，並用 ${me} skip ${game} --note "<原因>" 留下紀錄。` };
  }
  return null;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const [cmd, game, ...rest] = process.argv.slice(2);
  const opt = name => { const i = rest.indexOf(name), v = i >= 0 ? rest[i + 1]?.trim() : ''; return v && !v.startsWith('--') ? v : ''; };
  const note = opt('--note'), rules = opt('--rules');
  if (!['list', 'done', 'skip'].includes(cmd) || !game || (cmd !== 'list' && !note) || (cmd === 'done' && !rules)) {
    console.error('用法：node shared/tools/copy-pass.mjs list <Game>｜done <Game> --rules <規則核對結論> --note <sepia 結論>｜skip <Game> --note <原因>'); process.exit(2);
  }
  if (!existsSync(join(root, game, 'game.profile.json'))) { console.error(`缺 ${game}/game.profile.json`); process.exit(2); }
  const { state, items, hash } = copyPassState(root, game);
  if (cmd === 'list') {
    const label = { none: '沒有玩家文字', unchecked: '尚未檢查', changed: '上次檢查後改過', done: '已檢查', skipped: '已略過' };
    console.log(`# ${game} 玩家文字：${items.length} 句，${label[state]}。{…} 是執行時填入的值，{A｜B} 是擇一顯示`);
    for (const [title, part] of [['介面與上架文字：核對規則，也用 sepia 檢查', items.filter(x => !x.readOnly)], ['sim 裡的名稱與說明：只核對規則，不改字（含玩家看不到的內部名稱）', items.filter(x => x.readOnly)]]) {
      if (part.length) console.log(`\n## ${title}（${part.length} 句）\n`);
      for (const x of part) console.log(`${game}/${x.file}:${x.line}\t${x.text}`);
    }
  } else {
    const p = join(root, game, RECEIPT);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify({ about: '發布前文字檢查紀錄，由 shared/tools/copy-pass.mjs 寫入；文字改過就失效', result: cmd === 'done' ? 'done' : 'skipped', hash, texts: items.length, ...(rules && { rules }), note, at: new Date().toISOString() }, null, 1) + '\n');
    console.log(`紀錄：${game}/${RECEIPT}（${items.length} 句，${cmd === 'done' ? '已檢查' : '略過'}）`);
  }
}
