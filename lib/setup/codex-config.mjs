// Huddle: the repo's `.codex/config.toml` (Issue #215). OpenAI Codex reads it in a trusted project: it declares the Huddle marketplace and
// enables the plugin in that repo only, so a machine with Codex needs one `codex plugin marketplace upgrade huddle` (docs/design.md §25).
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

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

// --- the trust of Huddle's startup hook (Issue #579), only read: giving it is a step of the person, in Codex ------------------------------
// Checked in the source of Codex 0.180.0 (openai/codex, tag rust-v0.180.0): codex-rs/hooks/src/engine/{discovery,plugin_trust,plugin_fingerprint}.rs and
// codex-rs/config/src/{hook_config,fingerprint}.rs. The trust is in `[hooks.state."<key>"]` of the user's config.toml: `trusted_hash`, of what hooks.json declares, and since
// Codex 0.164 `trusted_content_hash`, of all the files of the plugin, so every update of Huddle asks for it again.

const HOOK_KEY = 'huddle@huddle:hooks/hooks.json:session_start:0:0';
const sha256 = (...parts) => { const hash = createHash('sha256'); for (const part of parts) hash.update(part); return hash.digest('hex'); };
const size = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };

/** The folder of the Huddle that Codex runs: `local`, else its newest version. */
function activePlugin(home) {
  const base = path.join(home, 'plugins', 'cache', 'huddle', 'huddle');
  const versions = readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  if (versions.includes('local')) return path.join(base, 'local');
  if (!versions.length || (versions.length > 1 && !versions.every((v) => /^\d+\.\d+\.\d+$/.test(v)))) throw new Error('no version to choose');
  const parts = (v) => v.split('.').map(Number);
  return path.join(base, versions.sort((a, b) => { const [x, y] = [parts(a), parts(b)]; const i = x.findIndex((n, k) => n !== y[k]); return i < 0 ? 0 : x[i] - y[i]; }).at(-1));
}

/** The hash that Codex gives to what hooks.json declares for the first hook of the session start. Throws for a field that this Huddle does not know. */
function hookHash(root) {
  const [group] = JSON.parse(readFileSync(path.join(root, 'hooks', 'hooks.json'), 'utf8')).hooks.SessionStart;
  const { type, command, timeout = 600, async: background = false, statusMessage, ...more } = group.hooks[0];
  if (type !== 'command' || typeof command !== 'string' || Object.keys(more).length) throw new Error('a hook of another kind');
  return `sha256:${sha256(JSON.stringify({ event_name: 'session_start', hooks: [{ async: background, command, statusMessage, timeout, type }], matcher: group.matcher }))}`; // the keys in order
}

/** The hash that Codex gives to all the files of a plugin. Throws, as Codex does, for what is neither a file nor a folder. */
function contentHash(root) {
  const parts = ['codex-plugin-bundle-v1'];
  const add = (name) => {
    const file = path.join(root, name);
    const stat = lstatSync(file);
    parts.push(size(Buffer.byteLength(name)), name);
    if (stat.isDirectory()) {
      parts.push('directory');
      const names = readdirSync(file).filter((n) => !['__pycache__', '.venv'].includes(n) && !/\.(?:pyc|egg-info)$/.test(n));
      for (const n of names.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))) add(path.join(name, n));
    } else if (stat.isFile()) {
      const bytes = readFileSync(file);
      parts.push('file', size(bytes.length), bytes);
    } else throw new Error('not a file');
  };
  add('');
  return `sha256:${sha256(...parts)}`;
}

/**
 * Issue #586: what turns the hook off whoever trusted it, each with its keys, the one that wins first (codex-rs/features/src/{lib,legacy}.rs and codex-rs/core-plugins/src/loader.rs of the
 * same tag). All are on when nobody sets them.
 */
const SWITCHES = [
  { what: 'hooks', keys: [['features', 'hooks'], ['features', 'codex_hooks']] },
  { what: 'plugins', keys: [['features', 'plugins']] },
  { what: 'plugin', keys: [['plugins', 'huddle@huddle', 'enabled']] },
];

/** What the TOML `text`, scanned as `toml`, has at a path, as it is written there, or null. */
const written = (toml, text, ...at) => { const e = toml.entries.find((x) => isPath(x.path, ...at)); return e ? text.slice(e.start, e.end) : null; };

/** Does the person's config say that Codex trusts the project at one of `roots`? The first one it names decides, as in Codex (codex-rs/config/src/loader/mod.rs). */
function trustsProject(toml, text, roots, same) {
  for (const root of roots) {
    const e = toml.entries.find((x) => x.path.length === 3 && x.path[0] === 'projects' && x.path[2] === 'trust_level' && same(x.path[1], root));
    if (e) return /^(["'])trusted\1$/.test(text.slice(e.start, e.end));
  }
  return false;
}

/**
 * Whether the person trusted Huddle's startup hook in Codex, for the Huddle that is installed now: { state }, being `trusted`, `untrusted`, `changed` (the trust on record is for
 * another version of the hook or of the plugin), `off`, or `unknown` with `why`. `home`: the folder of Codex; `text`: its config.toml, '' when there is none. It says
 * `trusted` only when every hash that Codex keeps is the one of the installed files, and it writes nothing.
 * `off` is the hook itself, or with `what` one of SWITCHES, `key` being its name and `inProject` whether the config of the project says it. `project`: { text or why, roots, same }, that
 * config, which Codex reads over the person's own only in a project it trusts: `roots` are the folders that may be named there, `same(a, b)` compares two.
 */
export function hookTrust(home, text, project = null) {
  const unknown = (why) => ({ state: 'unknown', why });
  const toml = scanToml(text);
  if (!toml) return unknown('config.toml of Codex: it cannot be read as TOML');
  let over = null;
  if (project && trustsProject(toml, text, project.roots, project.same)) {
    over = project.why ? null : scanToml(project.text);
    if (!over) return unknown(`.codex/config.toml of this project: ${project.why ?? 'it cannot be read as TOML'}`);
  }
  for (const { what, keys } of SWITCHES) {
    for (const key of keys) {
      const there = over && written(over, project.text, ...key);
      const is = there ?? written(toml, text, ...key);
      if (is === 'false') return { state: 'off', what, key: key.at(-1), inProject: Boolean(there) };
      if (is !== null) break;
    }
  }
  const value = (name) => written(toml, text, 'hooks', 'state', HOOK_KEY, name);
  const [declared, content] = ['trusted_hash', 'trusted_content_hash'].map(value);
  if (value('enabled') === 'false') return { state: 'off' };
  if (declared === null) return { state: 'untrusted' };
  const hashIn = (v) => /^(["'])(sha256:[\da-f]{64})\1$/.exec(v)?.[2];
  if (!hashIn(declared) || (content !== null && !hashIn(content))) return unknown('Codex wrote it in a way this Huddle does not know');
  try {
    const root = activePlugin(home);
    if (hashIn(declared) !== hookHash(root)) return { state: 'changed' };
    let expected = content === null ? null : hashIn(content);
    if (expected === null) {
      // A trust from before Codex 0.164: a newer Codex notes the files it finds the first time, in a file named after the path of config.toml. With no note yet it accepts them.
      let notes = [];
      try { notes = readdirSync(path.join(home, '.hook-trust')); } catch (e) { if (e?.code !== 'ENOENT') throw e; }
      if (!notes.length) return { state: 'trusted' };
      const note = sha256(...[path.join(home, 'config.toml'), 'huddle@huddle'].flatMap((part) => [size(Buffer.byteLength(part)), part]));
      if (!notes.includes(note)) return unknown('Codex keeps it in a place this Huddle does not know');
      expected = readFileSync(path.join(home, '.hook-trust', note), 'utf8');
    }
    return { state: expected === contentHash(root) ? 'trusted' : 'changed' };
  } catch { return unknown('the installed plugin could not be read'); }
}
