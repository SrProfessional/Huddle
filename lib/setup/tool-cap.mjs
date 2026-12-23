// Huddle: the cap of subagents that each tool has of its own (Issue #571, docs/design.md §24). The number of `huddle limit` is worth nothing when Codex or Claude Code
// runs fewer, so choosing one raises the tool's cap: only that value, never lower, with a backup, in one step. These are the person's own files, for all their projects.
import { accessSync, constants, lstatSync, readFileSync, realpathSync, renameSync, statSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { isNewer } from '../core/update.mjs';
import { CODEX_CAP_KEY, codexCap, codexCapProblem, withCodexCap } from './codex-config.mjs';

/** https://code.claude.com/docs/en/env-vars: a whole number in plain digits; anything else is ignored. */
const CLAUDE_CAP_KEY = 'CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS';
/**
 * Its default (the same page, and the decision of the Coach on Issue #571): 64, or 32 with 4 GB of memory or less. Before 2.1.349 «it could be as low as 20», so an older
 * version counts as 20.
 */
const CLAUDE_DEFAULT = { usual: 64, small: 32, old: 20, smallMemory: 4 * 1024 ** 3, since: '2.1.349' };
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

/** Why the settings cannot be read, for a person (Issue #579): { why }, or null when they can. */
function claudeCapProblem(text) {
  if (claudeCap(text) !== undefined) return null;
  return { why: isObject(parsed(text)) ? 'its "env" is not a group of settings' : 'it cannot be read as JSON settings' };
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
  codex: { name: 'Codex', problem: codexCapProblem, capIn: codexCap, withCap: withCodexCap, line: (n, key = CODEX_CAP_KEY) => `${key} = ${n}`, where: 'under [agents] (add that table when it is not there)', from: 'It works from a new Codex chat on' },
  claude: { name: 'Claude Code', problem: claudeCapProblem, capIn: claudeCap, withCap: withClaudeCap, line: (n) => `"${CLAUDE_CAP_KEY}": "${n}"`, where: 'inside "env"', from: 'It works after you restart Claude Code' },
};
const NOT_WRITTEN = { ENOSPC: 'the disk is full', EDQUOT: 'the disk is full', EROFS: 'that folder is read-only', EACCES: 'Huddle may not write there', EPERM: 'Huddle may not write there', EBUSY: 'another program holds the file' };

const NOT_READ = { EACCES: 'Huddle has no permission to read it', EPERM: 'Huddle has no permission to read it', EBUSY: 'another program holds the file', ELOOP: 'it is a link that leads back to itself', ENOTDIR: 'its folder is not a folder', ERR_ENCODING_INVALID_ENCODED_DATA: 'it cannot be read as UTF-8 text' };
const refuse = (why) => { throw Object.assign(new Error(why), { why }); };
/** The reason of a failed read, for a person (Issue #579). */
const notRead = (e) => e?.why ?? NOT_READ[e?.code] ?? 'it could not be read';

/** { at, bytes, text, mode } of a file, `at` being where a link leads; bytes null when there is no file. Throws when it is there and cannot be read as text. */
function load(file) {
  let at;
  try { at = realpathSync(file); } catch (e) {
    if (e?.code !== 'ENOENT') throw e;
    try { lstatSync(file); } catch { return { at: file, bytes: null, text: '', mode: 0o600 }; }
    refuse('it is a link to a file that is not there');
  }
  const stat = statSync(at);
  if (!stat.isFile()) refuse(stat.isDirectory() ? 'it is a folder, not a file' : 'it is not a file');
  const bytes = readFileSync(at);
  return { at, bytes, text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes), mode: stat.mode & 0o777 };
}

/** The text of one of the person's settings files, only read: { text }, '' when there is no file, or { why, noFile } when it cannot be read (`noFile`: a folder or a broken link). */
export function settingsText(file) { try { return { text: load(file).text }; } catch (e) { return { why: notRead(e), ...(e?.why && { noFile: true }) }; } }

/**
 * The default of Claude Code here: { cap, standard, version? }, `version` when it is an old one. `pc`: { memory (bytes), claudeVersion() }. Asking the version starts a
 * process, so it is asked only when it can change the answer: not for a number that every default allows, nor (`raise`) for one above them all, which is written anyway.
 */
function claudeDefault(wanted, { memory, claudeVersion } = {}, raise) {
  const cap = memory > 0 && memory <= CLAUDE_DEFAULT.smallMemory ? CLAUDE_DEFAULT.small : CLAUDE_DEFAULT.usual;
  let version = null;
  if (wanted > CLAUDE_DEFAULT.old && !(raise && wanted > cap)) {
    try { version = claudeVersion?.() ?? null; } catch { /* not known: the default of a new version */ }
  }
  return version !== null && isNewer(CLAUDE_DEFAULT.since, version)
    ? { cap: CLAUDE_DEFAULT.old, standard: true, version, ...(wanted <= cap && { updating: true }) }
    : { cap, standard: true };
}

/** `readCap` of a text that was read. */
function capOf(tool, file, text, { wanted = 0, pc, raise = false }) {
  const problem = TOOLS[tool].problem(text);
  if (problem) return { file, cap: null, unreadable: true, ...problem };
  const cap = TOOLS[tool].capIn(text);
  return { file, ...(cap === null && tool === 'claude' ? claudeDefault(wanted, pc, raise) : { cap }) };
}

/**
 * What the tool runs by its file, for the number `wanted`: { file, cap }, with `standard` when it is the default of the tool; cap null when the tool does not say it, with
 * `unreadable` and `why` when the file cannot be read (`key`: the name whose value is wrong). `updating`: a new version of the tool would be enough.
 */
export function readCap(tool, file, options = {}) {
  const { text, ...problem } = settingsText(file);
  return problem.why ? { file, cap: null, unreadable: true, ...problem } : capOf(tool, file, text, options);
}

const CHANGED = 'HUDDLE_CHANGED'; // the file is not the one that was read any more

/**
 * Raises the tool's cap to `n` when it is lower or not set: { file, cap, raised, from?, backup? }, or { file, cap, raised: false, why, add } when it could not; `add` is the
 * line for the person. A higher cap gives what `readCap` gives. `replace(file, content, { mode, rename })` puts a whole file in place in one step (`ctx.replaceFile`).
 * Each read compares the cap again, and the file is read once more just before the new one takes its place, so a change of another session or of the tool at the same
 * moment is kept, and its higher number too (Issue #579).
 */
export function raiseCap(tool, file, n, { replace, pc = {} }) {
  const { withCap, line } = TOOLS[tool];
  let version; // asked once, however many times the file is read
  const options = { wanted: n, raise: true, pc: { ...pc, claudeVersion: () => { version ??= { is: pc.claudeVersion?.() ?? null }; return version.is; } } };
  let now = readCap(tool, file, options);
  const enough = () => now.cap !== null && now.cap >= n;
  const failed = (why) => ({ ...now, raised: false, why, add: line(n, now.key) });
  if (now.unreadable) return failed(now.why);
  if (enough()) return now;
  try {
    for (let tries = 3; tries > 0; tries -= 1) {
      const old = load(file);
      now = capOf(tool, file, old.text, options);
      if (now.unreadable) return failed(now.why);
      if (enough()) return now;
      const next = withCap(old.text, n);
      if (next === null) return failed('Huddle cannot change it safely');
      const same = () => { const again = load(file); return again.at === old.at && (old.bytes === null ? again.bytes === null : Boolean(again.bytes?.equals(old.bytes))); };
      const backup = old.bytes === null ? null : `${file}.huddle-backup`;
      if (backup) {
        accessSync(old.at, constants.W_OK); // a file its owner made read-only is not replaced
        replace(backup, old.bytes, { mode: old.mode });
      }
      if (!same()) continue; // the tool saves this file too: its change is never lost
      try {
        replace(old.at, next, { mode: old.mode, rename: (from, to) => { if (!same()) throw Object.assign(new Error('changed'), { code: CHANGED }); renameSync(from, to); } });
      } catch (e) { if (e?.code === CHANGED) continue; throw e; }
      return { file, cap: n, raised: true, from: now.standard ? null : now.cap, ...(now.version && { version: now.version, updating: now.updating }), ...(backup && { backup }) };
    }
    return failed('another program keeps changing it');
  } catch (e) {
    return failed(e?.why ?? NOT_WRITTEN[e?.code] ?? 'it could not be written');
  }
}

// --- what is said -----------------------------------------------------------------------------------------------------------------------

/** One line of a cap: { mark, name, detail }. `limit`: the number of `huddle limit` (null: none); `chosen`: whether the person chose it. */
function capLine(tool, c, { limit, chosen }) {
  const wanted = capWanted(limit);
  const how = `huddle limit ${limit ?? 'none'}`;
  if (tool === 'project') return { mark: '⚠', name: 'This project', detail: `its .codex/config.toml sets ${c.cap}, below the ${wanted} of huddle limit, and Codex follows it here. Huddle does not change it: it belongs to the repo` };
  const { name, where, from } = TOOLS[tool];
  const line = (mark, detail) => ({ mark, name, detail });
  const old = c.version && `version ${c.version} may allow only ${CLAUDE_DEFAULT.old}`;
  if (c.raised) return line('✔', `Huddle ${c.from === null ? `set its own cap to ${c.cap} (it had none${old ? `, and ${old}${c.updating ? '; updating Claude Code also fixes that' : ''}` : ''})` : `raised its own cap from ${c.from} to ${c.cap}`} in ${c.file}, for all your projects. ${from}${c.backup ? `. The file as it was: ${c.backup}` : ''}`);
  if (c.raised === false) return line('⚠', `its own cap could not be raised to ${wanted} in ${c.file}: ${c.why}, so nothing in it changed${c.noFile ? '' : c.key ? `. The line there must be: ${c.add}` : `. The line to add there, ${where}: ${c.add}`}`);
  if (c.unreadable) return line('⚠', `its own cap is not known: ${c.why} (${c.file})`);
  if (c.cap === null) return line(chosen ? '⚠' : '✔', `its own cap is not set, so Codex chooses the number, and it may be lower than ${wanted}. To set it: ${how}`);
  if (old) return line('⚠', `its own cap is not set, and ${old} at once, below the ${wanted} of huddle limit. To raise it: ${how}${c.updating ? '. Updating Claude Code also fixes it' : ''}`);
  const standard = !c.standard ? '' : c.cap === CLAUDE_DEFAULT.small ? ', the default on this computer' : ', the default';
  if (c.below) return line('⚠', `its own cap is ${c.cap}${standard}, below the ${wanted} of huddle limit, so no more than ${c.cap} run at once. To raise it: ${how}`);
  return line('✔', `its own cap is ${c.cap}${standard}`);
}

/** The lines of `limit` and `doctor`, from { codex?, claude?, project? }. */
export const capLines = (caps, state) => Object.entries(caps).filter(([tool, c]) => tool !== 'project' || c.below).map(([tool, c]) => capLine(tool, c, state));
