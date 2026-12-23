// Huddle: the cap of subagents that each tool has of its own (Issue #571, docs/design.md §24). The number of `huddle limit` is worth nothing when Codex or Claude Code
// runs fewer, so choosing one raises the tool's cap: only that value, never lower, with a backup, in one step. These are the person's own files, for all their projects.
import { accessSync, constants, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { CODEX_CAP_KEY, codexCap, withCodexCap } from './codex-config.mjs';

/** https://code.claude.com/docs/en/env-vars: a whole number in plain digits; anything else is ignored. */
const CLAUDE_CAP_KEY = 'CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS';
const CLAUDE_DEFAULT = 64;
const NO_LIMIT = 1000; // what `huddle limit none` writes
export const capWanted = (limit) => limit ?? NO_LIMIT;

// --- settings.json ----------------------------------------------------------------------------------------------------------------------

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const parsed = (text) => { try { return JSON.parse(text); } catch { return undefined; } };

/** The members of the object that opens at `at`, each { key, from, start, end }: where its key and its value sit. Only for a text that JSON.parse already took. */
function members(text, at) {
  const found = [];
  const skip = (re) => { re.lastIndex = i; re.exec(text); i = re.lastIndex; };
  const string = () => { const from = i; skip(/"(?:[^"\\]|\\.)*"/y); return JSON.parse(text.slice(from, i)); };
  let i = at + 1;
  for (;;) {
    skip(/[\s,]*/y);
    if (text[i] === '}') return found;
    const from = i;
    const key = string();
    skip(/\s*:\s*/y);
    const start = i;
    for (let depth = 0; ;) {
      if (text[i] === '"') string();
      else if (/[[{]/.test(text[i])) { depth += 1; i += 1; } else if (/[\]}]/.test(text[i])) { depth -= 1; i += 1; } else if (depth > 0) i += 1;
      else skip(/[^\s,\]}]+/y);
      if (depth === 0) break;
    }
    found.push({ key, from, start, end: i });
  }
}

/** The number in the file; null when there is none that Claude Code would read; undefined when it is not a settings file. */
export function claudeCap(text) {
  if (text.trim() === '') return null;
  const data = parsed(text);
  if (!isObject(data) || (data.env !== undefined && !isObject(data.env))) return undefined;
  const value = String(data.env?.[CLAUDE_CAP_KEY] ?? '');
  return /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : null;
}

/** The text with that one value set to `n` and nothing else changed, or null when it must be left alone. */
export function withClaudeCap(text, n) {
  if (claudeCap(text) === undefined) return null;
  const data = parsed(text) ?? {};
  if (!Object.keys(data).length) return `${JSON.stringify({ env: { [CLAUDE_CAP_KEY]: String(n) } }, null, 2)}\n`;
  const eol = /\r\n/.test(text) ? '\r\n' : '\n';
  const top = members(text, text.indexOf('{'));
  const lead = /\s*$/.exec(text.slice(0, top[0].from))[0]; // the space before the first key: its line and indent, or none in a file of one line
  const indent = lead.includes('\n') ? lead.slice(lead.lastIndexOf('\n') + 1) : null;
  const pair = `"${CLAUDE_CAP_KEY}":${indent === null ? '' : ' '}"${n}"`;
  const block = indent === null ? `{${pair}}` : `{${eol}${indent}${indent}${pair}${eol}${indent}}`;
  const put = (start, end, what) => `${text.slice(0, start)}${what}${text.slice(end)}`;
  const env = top.findLast((m) => m.key === 'env'); // of two equal keys JSON takes the last
  const inside = env ? members(text, env.start) : [];
  const own = inside.findLast((m) => m.key === CLAUDE_CAP_KEY);
  let next;
  if (own) next = put(own.start, own.end, `"${n}"`);
  else if (inside.length) next = put(inside.at(-1).end, inside.at(-1).end, `,${/\s*$/.exec(text.slice(0, inside[0].from))[0]}${pair}`);
  else if (env) next = put(env.start, env.end, block);
  else next = put(top.at(-1).end, top.at(-1).end, `,${lead}"env":${indent === null ? '' : ' '}${block}`);
  return isDeepStrictEqual(parsed(next), { ...data, env: { ...data.env, [CLAUDE_CAP_KEY]: String(n) } }) ? next : null; // read again: nothing else may change
}

// --- the files --------------------------------------------------------------------------------------------------------------------------

const TOOLS = {
  codex: { name: 'Codex', format: 'TOML', capIn: codexCap, withCap: withCodexCap, line: (n) => `${CODEX_CAP_KEY} = ${n}`, where: 'under [agents] (add that table when it is not there)', from: 'It works from a new Codex chat on' },
  claude: { name: 'Claude Code', format: 'JSON settings', capIn: claudeCap, withCap: withClaudeCap, line: (n) => `"${CLAUDE_CAP_KEY}": "${n}"`, where: 'inside "env"', standard: CLAUDE_DEFAULT, from: 'It works after you restart Claude Code' },
};
const NOT_WRITTEN = { ENOSPC: 'the disk is full', EDQUOT: 'the disk is full', EROFS: 'that folder is read-only', EACCES: 'Huddle may not write there', EPERM: 'Huddle may not write there', EBUSY: 'another program holds the file' };

/** { at, bytes, text, mode } of a file, `at` being where a link leads; bytes null when there is no file. Throws when it is there and cannot be read as text. */
function load(file) {
  let at;
  try { at = realpathSync(file); } catch (e) {
    if (e?.code !== 'ENOENT') throw e;
    try { lstatSync(file); } catch { return { at: file, bytes: null, text: '', mode: 0o600 }; }
    throw new Error('a link to nothing');
  }
  const stat = statSync(at);
  if (!stat.isFile()) throw new Error('not a file');
  const bytes = readFileSync(at);
  return { at, bytes, text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes), mode: stat.mode & 0o777 };
}

/** What the tool runs by its file: { file, cap }, the default included; cap null when the tool does not say it, with `unreadable` when the file cannot be read. */
export function readCap(tool, file) {
  const { capIn, standard = null } = TOOLS[tool];
  let cap;
  try { cap = capIn(load(file).text); } catch { /* said below */ }
  return cap === undefined ? { file, cap: null, unreadable: true } : { file, cap: cap ?? standard, ...(cap === null && standard !== null && { standard: true }) };
}

/**
 * Raises the tool's cap to `n` when it is lower or not set: { file, cap, raised, from?, backup? }, or { file, cap, raised: false, why, add } when it could not; `add` is the
 * line for the person. A higher cap gives what `readCap` gives. `replace(file, content, { mode })` puts a whole file in place in one step (`ctx.replaceFile`).
 */
export function raiseCap(tool, file, n, { replace }) {
  const { format, withCap, line } = TOOLS[tool];
  const now = readCap(tool, file);
  if (!now.unreadable && now.cap !== null && now.cap >= n) return now;
  const failed = (why) => ({ ...now, raised: false, why, add: line(n) });
  if (now.unreadable) return failed(`it cannot be read as ${format}`);
  try {
    for (let tries = 3; tries > 0; tries -= 1) {
      const old = load(file);
      const next = withCap(old.text, n);
      if (next === null) return failed(`it cannot be read as ${format}`);
      const backup = old.bytes === null ? null : `${file}.huddle-backup`;
      if (backup) {
        accessSync(old.at, constants.W_OK); // a file its owner made read-only is not replaced
        replace(backup, old.bytes, { mode: old.mode });
      }
      const again = load(file); // the tool saves this file too: its change is never lost
      if (again.at !== old.at || (old.bytes === null ? again.bytes !== null : !again.bytes?.equals(old.bytes))) continue;
      replace(old.at, next, { mode: old.mode });
      return { file, cap: n, raised: true, from: now.standard ? null : now.cap, ...(backup && { backup }) };
    }
    return failed('another program keeps changing it');
  } catch (e) {
    return failed(NOT_WRITTEN[e?.code] ?? 'it could not be written');
  }
}

// --- what is said -----------------------------------------------------------------------------------------------------------------------

/** One line of a cap: { mark, name, detail }. `limit`: the number of `huddle limit` (null: none); `chosen`: whether the person chose it. */
function capLine(tool, c, { limit, chosen }) {
  const wanted = capWanted(limit);
  const how = `huddle limit ${limit ?? 'none'}`;
  if (tool === 'project') return { mark: '⚠', name: 'This project', detail: `its .codex/config.toml sets ${c.cap}, below the ${wanted} of huddle limit, and Codex follows it here. Huddle does not change it: it belongs to the repo` };
  const { name, format, where, from } = TOOLS[tool];
  const line = (mark, detail) => ({ mark, name, detail });
  if (c.raised) return line('✔', `Huddle ${c.from === null ? `set its own cap to ${c.cap} (it had none)` : `raised its own cap from ${c.from} to ${c.cap}`} in ${c.file}, for all your projects. ${from}${c.backup ? `. The file as it was: ${c.backup}` : ''}`);
  if (c.raised === false) return line('⚠', `its own cap could not be raised to ${wanted} in ${c.file}: ${c.why}, so nothing in it changed. The line to add there, ${where}: ${c.add}`);
  if (c.unreadable) return line('⚠', `its own cap is not known: ${c.file} cannot be read as ${format}`);
  if (c.cap === null) return line(chosen ? '⚠' : '✔', `its own cap is not set, so Codex chooses the number, and it may be lower than ${wanted}. To set it: ${how}`);
  if (c.below) return line('⚠', `its own cap is ${c.cap}, below the ${wanted} of huddle limit, so no more than ${c.cap} run at once. To raise it: ${how}`);
  return line('✔', `its own cap is ${c.cap}${c.standard ? ', the default' : ''}`);
}

/** The lines of `limit` and `doctor`, from { codex?, claude?, project? }. */
export const capLines = (caps, state) => Object.entries(caps).filter(([tool, c]) => tool !== 'project' || c.below).map(([tool, c]) => capLine(tool, c, state));
