// player-text — the texts a player reads, taken out of source files as whole sentences (used by copy-pass.mjs).
// `<li><b>拖曳</b>瞄準，${n} 發</li>` is one item: 拖曳瞄準，{n} 發. A value stays visible as {code}; texts a value chooses
// between are listed inside it: {開｜關}, with nothing after the last ｜ when it can be empty.
// Not a JS parser: strings, templates, comments and regex literals are enough to find the texts. No dependencies.

const CJK = /[\u3400-\u9fff]/;
const HOLE = /[\ue000-\uf8ff]/g;                        // one private-use character stands for one ${…}
const INLINE = new Set('a b i u s em strong small span mark kbd sup sub code label br td th'.split(' '));
const SPACED = new Set(['br', 'td', 'th']);             // inline, but the reader sees a gap
const NOT_TEXT = /^(class|style|id|d|href|src|type|for|name|points|transform|viewBox)$/i;

let all = false;                                        // in an i18n file every string is a text
/** Chinese, or an English sentence (three words up, first one capitalised). Short English labels are found only in i18n files. */
function readable(s) {
  if (CJK.test(s)) return true;
  if (all) return /[A-Za-z]{2}/.test(s);
  if (/^[A-Z][A-Z’'!?.,]*(?: [A-Z][A-Z’'!?.,]*){2,}$/.test(s)) return true;
  return /^[A-Z][\w\s’'",.!?…:;%+\-–—()/&{}]*$/.test(s) && (s.match(/(?<![\w.])[A-Za-z][a-z’']*(?![\w])/g) ?? []).filter(w => w.length > 1).length >= 3;
}
const unescape = (c, src, i) => c === 'n' || c === 't' || c === 'r' ? [' ', 1]
  : c === 'u' && /^[0-9a-f]{4}$/i.test(src.slice(i + 1, i + 5)) ? [String.fromCharCode(parseInt(src.slice(i + 1, i + 5), 16)), 5]
  : c === '\n' ? ['', 1] : [c, 1];

/** Every string and template literal from i on: { at, end, chars: [[char, position]], holes: [{ code, lits }] }. Stops at the } that closes a ${. */
function scan(src, i = 0, nested = false) {
  const lits = [];
  let depth = 0, prev = '';
  const literal = q => {
    const lit = { at: i, end: 0, chars: [], holes: [] };
    for (i++; i < src.length && src[i] !== q; i++) {
      if (src[i] === '\\') { const [ch, n] = unescape(src[i + 1], src, i + 1); if (ch) lit.chars.push([ch, i]); i += n; }
      else if (q === '`' && src[i] === '$' && src[i + 1] === '{') {
        const from = i + 2, inner = scan(src, from, true);
        lit.chars.push([lit.holes.length, i]); lit.holes.push({ code: src.slice(from, inner.end), from, lits: inner.lits });
        i = inner.end;
      } else if (q !== '`' && src[i] === '\n') break;     // unterminated: not a string after all
      else lit.chars.push([src[i], i]);
    }
    lit.end = i + 1;
    return lit;
  };
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 1; continue; }
    if (c === '/' && (!prev || /[(,=:[!&|?{};+\->~^%*]/.test(prev) || /\b(return|typeof|case|in|of)\s*$/.test(src.slice(Math.max(0, i - 12), i)))) {
      let set = false;
      for (i++; i < src.length && src[i] !== '\n' && (set || src[i] !== '/'); i++) { if (src[i] === '\\') i++; else if (src[i] === '[') set = true; else if (src[i] === ']') set = false; }
      prev = 'x'; continue;
    }
    if (c === '"' || c === "'" || c === '`') { const compared = /[=!]==?\s*$/.test(src.slice(Math.max(0, i - 5), i)), l = literal(c); if (!compared) lits.push(l); prev = 'x'; continue; }
    if (c === '{') depth++;
    if (c === '}' && nested && depth-- === 0) break;
    if (!/\s/.test(c)) prev = c;
  }
  return { lits: joinSums(src, lits), end: i };
}

/** 'a ' + n + ' b' reads as one text. */
function joinSums(src, lits) {
  const out = [];
  for (const b of lits) {
    const a = out.at(-1), sum = a && src.slice(a.end, b.at).match(/^\s*\+\s*(?:((?:[\w$.]|\[[^\]]*\]|\([^()]*\))+)\s*\+\s*)?$/);
    if (!sum) { out.push(b); continue; }
    if (sum[1]) { a.chars.push([a.holes.length, a.end]); a.holes.push({ code: sum[1], from: a.end, lits: [] }); }
    const n = a.holes.length;
    a.chars.push(...b.chars.map(([ch, p]) => [typeof ch === 'number' ? ch + n : ch, p]));
    a.holes.push(...b.holes); a.end = b.end;
  }
  return out;
}

/** One literal (or a whole HTML page) → its texts [{ at, text }]: block tags separate them, inline tags disappear. */
function texts(chars, holes = []) {
  const out = [], more = [];
  const s = chars.map(([ch]) => (typeof ch === 'number' ? String.fromCharCode(0xe000 + ch) : ch)).join('');
  const shown = new Map();
  const hole = ch => {
    const k = ch.charCodeAt(0) - 0xe000, h = holes[k];
    if (!h) return '';
    if (!shown.has(k)) shown.set(k, showHole(h, more));
    return shown.get(k);
  };
  const push = (raw, at) => {
    const text = raw.replace(HOLE, hole).replace(/\s+/g, ' ').trim();
    if (readable(raw.replace(HOLE, c => { const v = hole(c); return v.startsWith('{') && !CJK.test(v) ? '' : v; }).trim())) out.push({ at, text });
  };
  let buf = '', at = -1, last = 0, tagEnd = -1;
  const flush = () => { if (buf.trim()) push(buf, at); buf = ''; at = -1; };
  const add = (from, to) => {
    const piece = s.slice(from, to), first = piece.search(/\S/);
    if (first >= 0 && at < 0) at = chars[from + first][1];
    buf += piece;
  };
  for (const m of s.matchAll(/<!--[\s\S]*?-->|<\/?([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^<>"'])*)>/g)) {
    add(last, m.index); last = m.index + m[0].length;
    if (!m[1]) continue;
    const name = m[1].toLowerCase(), touching = tagEnd >= 0 && !s.slice(tagEnd, m.index).trim();
    if (!INLINE.has(name)) flush();
    else if (SPACED.has(name) || (touching && !m[0].startsWith('</'))) buf += ' ';
    for (const a of m[2].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) if (!NOT_TEXT.test(a[1])) push(a[2] ?? a[3], chars[m.index][1]);
    tagEnd = last;
  }
  add(last, s.length); flush();
  return [...out, ...more];
}

/** What stands in the sentence for one ${…}: its code, or the texts it chooses between. Texts with their own blocks become items of their own. */
function showHole({ code, from, lits }, more) {
  const options = [];
  for (const l of lits) {
    const plain = l.chars.map(([ch]) => (typeof ch === 'number' ? '' : ch)).join(''), found = texts(l.chars, l.holes);
    const blocks = [...plain.matchAll(/<\/?([a-zA-Z][\w-]*)/g)].some(m => !INLINE.has(m[1].toLowerCase()));
    if (blocks || found.length > 1) { more.push(...found); options.push(null); }
    else if (found.length) options.push(found[0].text);
    else if (/(\?|:|\|\|)\s*$/.test(code.slice(0, l.at - from)) && !/</.test(plain)) options.push(plain.trim() && !l.holes.length ? plain.trim() : '');
  }
  const words = options.filter(o => o != null);
  if (words.some(readable)) return `{${[...new Set(words.filter(Boolean)), ...(words.includes('') ? [''] : [])].join('｜')}}`;
  if (options.includes(null)) return '';
  const short = code.replace(/\s+/g, ' ').trim();
  return `{${short.length > 40 ? `${short.slice(0, 39)}…` : short}}`;
}

/** A Markdown file, line by line. When it marks its player-facing parts (<!-- 玩家文字 --> … <!-- /玩家文字 -->), only those count. */
function markdown(src) {
  const lines = src.split('\n').map((l, i) => ({ line: i + 1, text: l.trim() })), marked = /<!--\s*玩家文字\s*-->/.test(src);
  let inside = !marked;
  return lines.filter(({ text }) => {
    const mark = text.match(/^<!--\s*(\/?)玩家文字\s*-->$/);
    if (mark) { inside = !mark[1]; return false; }
    return inside && text && !/^\|?[\s:|-]+\|?$/.test(text);
  });
}

/** The player-facing texts of one file: [{ line, text }]. */
export function extractText(file, source) {
  const src = source.replace(/\r\n/g, '\n');
  all = /(^|[\\/])i18n[\\/]/.test(file);
  if (file.endsWith('.md')) return markdown(src);
  const code = (s, base) => scan(s).lits.flatMap(l => texts(l.chars, l.holes)).map(x => ({ at: x.at + base, text: x.text }));
  let found;
  if (file.endsWith('.html')) {
    found = [];
    const page = src.replace(/(<(script|style)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi, (m, open, tag, body, close, at) => {
      if (tag.toLowerCase() === 'script') found.push(...code(body, at + open.length));
      return open + body.replace(/[^\n]/g, ' ') + close;
    });
    found.push(...texts(page.split('').map((c, i) => [c, i])));
  } else found = code(src, 0);
  const starts = [0]; for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
  const lineOf = at => { let a = 0, b = starts.length; while (b - a > 1) { const m = (a + b) >> 1; if (starts[m] <= at) a = m; else b = m; } return a + 1; };
  return found.sort((a, b) => a.at - b.at).map(x => ({ line: lineOf(x.at), text: x.text }));
}
