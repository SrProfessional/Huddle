// Huddle: the repo's `.codex/config.toml` (Issue #215). OpenAI Codex reads it in a trusted project: it declares the Huddle marketplace and
// enables the plugin in that repo only, so a machine with Codex needs one `codex plugin marketplace upgrade huddle` (docs/design.md §25).

export const CODEX_FILE = '.codex/config.toml';
const SOURCE = 'https://github.com/SrProfessional/Huddle.git';
const MARKETPLACE = `[marketplaces.huddle]\nsource_type = "git"\nsource = "${SOURCE}"\n`;
const PLUGIN = '[plugins."huddle@huddle"]\nenabled = true\n';
export const CODEX_TABLES = `${MARKETPLACE}\n${PLUGIN}`;

/** { text } to write (the project's own text kept, the missing Huddle tables added once), or { reason } when it must be left alone. */
export function mergeCodexConfig(current) {
  const own = current ?? '';
  if (own.trim() === '') return { text: CODEX_TABLES };
  const hasMarket = /^\[marketplaces\.huddle\]\s*$/m.test(own);
  if (hasMarket && !own.includes('SrProfessional/Huddle')) return { reason: 'it names another source for the huddle marketplace' };
  const add = [hasMarket ? null : MARKETPLACE, /^\[plugins\."huddle@huddle"\]\s*$/m.test(own) ? null : PLUGIN].filter(Boolean);
  if (!add.length) return { text: own };
  return { text: `${own}${own.endsWith('\n') ? '' : '\n'}\n${add.join('\n')}` };
}

// --- the person's own config.toml (Issue #571): how many subagents Codex runs at once ----------------------------------------------------

/** https://learn.chatgpt.com/docs/config-file/config-reference: the spawned threads, the main one not counted. The second is its older name, still read. */
export const CODEX_CAP_KEY = 'max_concurrent_threads_per_session';
const CODEX_CAP_KEYS = [CODEX_CAP_KEY, 'max_threads'];

const DATE_TIME = String.raw`\d{4}-\d\d-\d\d(?:[Tt ]\d\d:\d\d:\d\d(?:\.\d+)?(?:[Zz]|[+-]\d\d:\d\d)?)?|\d\d:\d\d:\d\d(?:\.\d+)?`;
const NUMBER = String.raw`0x[\da-fA-F](?:_?[\da-fA-F])*|0o[0-7](?:_?[0-7])*|0b[01](?:_?[01])*|[+-]?(?:inf|nan|(?:0|[1-9](?:_?\d)*)(?:\.\d(?:_?\d)*)?(?:[eE][+-]?\d(?:_?\d)*)?)`;
const SCALAR = new RegExp(`(?:true|false|${DATE_TIME}|${NUMBER})(?=[\\s,\\]}#]|$)`, 'y');
const STRINGS = [
  /"""(?:[^"\\\0]|\\(?:["\\bfnrt]|u[\da-fA-F]{4}|U[\da-fA-F]{8}|[ \t]*\r?\n)|"{1,2}(?!"))*"{3,5}/y,
  /'''(?:[^'\0]|'{1,2}(?!'))*'{3,5}/y,
  /"(?:[^"\\\0-\x08\x0a-\x1f\x7f]|\\(?:["\\bfnrt]|u[\da-fA-F]{4}|U[\da-fA-F]{8}))*"/y,
  /'[^'\0-\x08\x0a-\x1f\x7f]*'/y,
];

/**
 * Reads a TOML 1.0 text whole (and, as Codex does, an inline table over several lines or with a comma at the end, Issue #579), so that a file Codex could not read is never edited: { entries, tables }, or null when it is not valid. `entries`: each key with its full
 * `path`, the `start` and `end` of its value, its `table` (null at the top of the file), `inline` (inside braces) and `next`, where the line after it starts. `tables`: each
 * header, with its `path`, `array` and `next`.
 */
function scanToml(text) {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const entries = [];
  const tables = [];
  const kinds = new Map(); // path -> how it was defined: value, dotted, header, implicit (only named as the parent of another header)
  const instances = new Map(); // an array of tables -> the number of its last one
  const id = (p) => JSON.stringify(p);
  const bad = () => { throw new SyntaxError('not valid TOML'); };
  const match = (re) => { re.lastIndex = i; const m = re.exec(text); if (m) i = re.lastIndex; return m?.[0] ?? null; };
  const space = () => match(/[ \t]*/y);
  const eat = (c) => (text[i] === c ? (i += 1, true) : false);
  const lineEnd = () => { space(); match(/#[^\n\0-\x08\x0b-\x1f\x7f]*(?=\r?\n|$)/y); if (i < text.length && match(/\r?\n/y) === null) bad(); };
  const blank = () => { for (;;) { space(); if (text[i] !== '#' && !/[\r\n]/.test(text[i] ?? '')) return; lineEnd(); } };
  const string = (kinds2 = STRINGS) => { for (const re of kinds2) { const s = match(re); if (s !== null) return s; } return bad(); };
  const key = () => {
    const parts = [];
    do {
      space();
      const bare = match(/[\w-]+/y);
      if (bare !== null) parts.push(bare);
      else { const s = string(STRINGS.slice(2)); parts.push(s[0] === '"' ? s.slice(1, -1).replace(/\\(?:u(.{4})|U(.{8})|(.))/g, (_, a, b, c) => (c ? { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }[c] ?? c : String.fromCodePoint(parseInt(a ?? b, 16)))) : s.slice(1, -1)); }
      space();
    } while (eat('.'));
    return parts;
  };
  /** The path with the number of the current item after each array of tables, so the keys of two items are never the same one. */
  const real = (p) => { const r = []; for (const part of p) { r.push(part); if (instances.has(id(r))) r.push(instances.get(id(r))); } return r; };
  const define = (base, parts) => {
    for (let n = 1; n < parts.length; n += 1) {
      const at = id([...base, ...parts.slice(0, n)]);
      if (kinds.has(at) && kinds.get(at) !== 'dotted') bad();
      kinds.set(at, 'dotted');
    }
    const at = id([...base, ...parts]);
    if (kinds.has(at)) bad();
    kinds.set(at, 'value');
  };
  const pair = (base, table, inline) => {
    const parts = key();
    if (!eat('=')) bad();
    space();
    define(base, parts);
    const entry = { path: [...base, ...parts], start: i, table, inline };
    entries.push(entry);
    value(entry.path, table);
    entry.end = i;
    return entry;
  };
  const value = (p, table) => {
    if (text[i] === '"' || text[i] === "'") { string(); return; }
    if (eat('[')) {
      for (let n = 0; ; n += 1) { blank(); if (eat(']')) return; value([...p, n], table); blank(); if (!eat(',')) { if (!eat(']')) bad(); return; } }
    }
    if (eat('{')) {
      for (;;) { blank(); if (eat('}')) return; pair(p, table, true); blank(); if (!eat(',')) { if (!eat('}')) bad(); return; } }
    }
    if (match(SCALAR) === null) bad();
  };
  const header = () => {
    const array = text[i + 1] === '[';
    i += array ? 2 : 1;
    const parts = key();
    if (!eat(']') || (array && !eat(']'))) bad();
    lineEnd();
    for (let n = 1; n < parts.length; n += 1) {
      const at = id(real(parts.slice(0, n)));
      if (kinds.get(at) === 'value') bad();
      if (!kinds.has(at)) kinds.set(at, 'implicit');
    }
    const at = id([...real(parts.slice(0, -1)), parts.at(-1)]);
    if (array) {
      if (kinds.has(at) && kinds.get(at) !== 'array') bad();
      kinds.set(at, 'array');
      instances.set(at, (instances.get(at) ?? -1) + 1);
    } else {
      if (kinds.has(at) && kinds.get(at) !== 'implicit') bad();
      kinds.set(at, 'header');
    }
    const table = { path: real(parts), array, next: i };
    tables.push(table);
    return table;
  };
  try {
    let table = null;
    for (;;) {
      blank();
      if (i >= text.length) return { entries, tables };
      if (text[i] === '[') table = header();
      else { const entry = pair(table?.path ?? [], table, false); lineEnd(); entry.next = i; }
    }
  } catch { return null; }
}

const isPath = (p, ...parts) => p.length === parts.length && parts.every((part, n) => p[n] === part);
const capEntry = ({ entries }) => CODEX_CAP_KEYS.map((name) => entries.find((e) => isPath(e.path, 'agents', name))).find(Boolean);
const numberAt = (text, { start, end }) => { const n = Number(text.slice(start, end).replaceAll('_', '')); return Number.isSafeInteger(n) ? n : null; };

/**
 * Why the number cannot be read, for a person (Issue #579): { why, key? }, `key` being the name whose value is wrong; null when it can, also when there is none. It never
 * repeats what the file holds.
 */
export function codexCapProblem(text) {
  const toml = scanToml(text);
  if (!toml) return { why: 'it cannot be read as TOML' };
  const entry = capEntry(toml);
  if (entry && numberAt(text, entry) === null) {
    const key = entry.path.at(-1);
    return { key, why: /["']/.test(text[entry.start]) ? `its ${key} is in quotes, so Codex does not read it as a number` : `its ${key} is not a whole number` };
  }
  const agents = toml.entries.find((e) => isPath(e.path, 'agents'));
  if ((agents && text[agents.start] !== '{') || toml.tables.some((t) => t.array && t.path[0] === 'agents' && t.path.length === 2)) return { why: 'its agents is not a table of settings' };
  return null;
}

/** The number in the file; null when there is none; undefined when the text is not valid TOML or holds something else there. */
export function codexCap(text) {
  const toml = scanToml(text);
  if (!toml) return undefined;
  const entry = capEntry(toml);
  return entry ? numberAt(text, entry) ?? undefined : null;
}

/** The text with that one number set to `n` and nothing else changed, or null when it must be left alone. */
export function withCodexCap(text, n) {
  const toml = scanToml(text);
  if (!toml || codexCap(text) === undefined) return null;
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const line = `${CODEX_CAP_KEY} = ${n}`;
  const put = (start, end, what) => `${text.slice(0, start)}${what}${text.slice(end)}`;
  const addLine = (at, what) => put(at, at, `${at > 0 && text[at - 1] !== '\n' ? eol : ''}${what}${eol}`);
  const edited = () => {
    const entry = capEntry(toml);
    if (entry) return put(entry.start, entry.end, String(n));
    const table = toml.tables.find((t) => !t.array && isPath(t.path, 'agents'));
    if (table) return addLine(table.next, line);
    const whole = toml.entries.find((e) => isPath(e.path, 'agents'));
    if (whole) {
      if (text[whole.start] !== '{') return null;
      const inside = text.slice(whole.start + 1, whole.end - 1); // it may take several lines and hold comments: all of it stays (Issue #579)
      const gap = /^\s/.test(inside) ? '' : ' ';
      if (!inside.trim()) return put(whole.start, whole.end, `{ ${line} }`);
      if (!toml.entries.some((e) => e.start > whole.start && e.end < whole.end)) return put(whole.start, whole.end, `{ ${line}${gap}${inside}}`);
      const lead = /^\s*/.exec(inside)[0];
      return put(whole.start, whole.end, `{${lead.includes('\n') ? lead : ' '}${line},${gap}${inside}}`);
    }
    const dotted = toml.entries.filter((e) => e.table === null && !e.inline && e.path[0] === 'agents').at(-1);
    if (dotted) return addLine(dotted.next, `agents.${line}`);
    return `${text}${text && !text.endsWith('\n') ? eol : ''}${text.trim() ? eol : ''}[agents]${eol}${line}${eol}`;
  };
  const next = edited();
  return next !== null && codexCap(next) === n ? next : null; // read again: a text that would not say the number is not written
}
