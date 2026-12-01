// Huddle: `huddle update` (docs/design.md §17). Brings a set-up repo to the installed Huddle: the questions a release added since the repo's
// `setup_version` are asked once (the skill asks; this takes the answers), then it refreshes the block, the templates and the version exactly as setup does.
// Only files: no platform, no login, no network, and it never commits.
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { validate } from '../cli/validate.mjs';
import { setup, installedVersion } from './index.mjs';
import { statusLineOffer } from '../core/resume.mjs';
import { QUESTIONS, pendingQuestions, describe, compareVersions } from './questions.mjs';

const SCHEMA_FILE = new URL('../../huddle.schema.json', import.meta.url);

/** The repo's huddle.json as an object. Throws with a message that says what to do. */
function readConfig(root, fallback = null) {
  const file = path.join(root, 'huddle.json');
  if (!existsSync(file)) {
    // Issue #179: a branch made before Huddle was set up. Update writes only a real file on this branch, so it changes nothing and says how to bring it.
    let there = null;
    try { there = fallback ? fallback(root) : null; } catch { there = null; }
    if (there) throw new Error(`this branch has no huddle.json: update it from ${there.ref} (git merge ${there.ref}) or run /huddle-update from a branch made from it`);
    throw new Error('there is no huddle.json here: run /huddle-setup first to install Huddle in this repo');
  }
  let config;
  try { config = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new Error(`huddle.json is not valid JSON: ${e.message}`); }
  if (config === null || typeof config !== 'object' || Array.isArray(config)) throw new Error('huddle.json is not a JSON object');
  return config;
}

/** The answers must be for pending questions only, and the file with them must still pass the schema. Throws before anything is written. */
function checkAnswers(config, answers, pending) {
  const keys = new Set(pending.map((q) => q.key));
  const refused = Object.keys(answers).filter((k) => !keys.has(k));
  if (refused.length) {
    throw new Error(`"${refused.join('", "')}" is not a pending question: update only takes answers to the questions it lists (huddle.json never holds secrets or unknown keys)`);
  }
  const errors = validate(JSON.parse(readFileSync(SCHEMA_FILE, 'utf8')), { ...config, ...answers });
  if (errors.length) throw new Error(errors.map((e) => `huddle.json: "${e.path}" ${e.message}`).join('\n'));
}

/** The files that would really change: huddle.json counts only when an answer goes into it (a new setup_version alone is not a change worth a PR). */
const meaningful = (changed, answers) => changed.filter((f) => f !== 'huddle.json' || Object.keys(answers).length > 0);

/**
 * Updates the repo at `root`. `answers`: { key: value } for pending questions. `check` and `dryRun` write nothing.
 * Returns { status, setupVersion, installed, pendingQuestions, written, skipped, changed, claudeMd, agentsMd, notes } where status is
 * 'questions' (a question has no answer: nothing was written), 'up-to-date', 'would-change' (check / dryRun) or 'updated'.
 */
export function update(root, { answers = {}, check = false, dryRun = false, registry = QUESTIONS, fallback = null } = {}) {
  const config = readConfig(root, fallback);
  const pending = pendingQuestions(config, registry);
  checkAnswers(config, answers, pending);
  const missing = pending.filter((q) => !(q.key in answers));
  const base = { setupVersion: config.setup_version ?? null, installed: installedVersion(), offers: offers(root) };

  const preview = setup(root, {}, { dryRun: true, extra: answers, registry });
  const changed = meaningful(preview.changed, answers);
  const shown = { ...base, pendingQuestions: missing.map(describe), written: preview.written, skipped: preview.skipped, changed, claudeMd: preview.claudeMd, agentsMd: preview.agentsMd, notes: preview.notes };

  if (missing.length) return { status: 'questions', ...shown };
  if (check || dryRun) return { status: changed.length ? 'would-change' : 'up-to-date', ...shown };

  const done = setup(root, {}, { extra: answers, registry });
  return { status: 'updated', ...base, pendingQuestions: [], written: done.written, skipped: done.skipped, changed: meaningful(done.changed, answers), claudeMd: done.claudeMd, agentsMd: done.agentsMd, notes: done.notes };
}

/** The per-machine, git-ignored settings file the offers go to (Issue #457). The committed `.claude/settings.json` is never written: the offered command holds this machine's own path. */
export const LOCAL_SETTINGS = '.claude/settings.local.json';
const readSettings = (root, name) => {
  try { const v = JSON.parse(readFileSync(path.join(root, '.claude', name), 'utf8')); return v && typeof v === 'object' ? v : null; } catch { return null; /* none, or not JSON */ }
};
const OURS = /resume --statusline/;

/**
 * The opt-in offers of this release (Issue #455, #457), as questions for the person: not huddle.json keys, so they are never «pending» and never block an update.
 * Today: the status line that records the usage-limit reset time. Read-only: nothing is written here; `acceptOffer` writes the offered setting to the
 * per-machine `.claude/settings.local.json`, only after the person chose. A status line of this machine (local file) or of the project is chained, never replaced;
 * a project line that is already Huddle's own holds the path of whoever set it, so it does not count as set on this machine. `declined`: the offer ids this machine said no to.
 */
export function offers(start, { declined = [] } = {}) {
  const { main: root } = mainCheckout(start);
  const local = readSettings(root, 'settings.local.json');
  const project = readSettings(root, 'settings.json');
  const projectLine = typeof project?.statusLine?.command === 'string' && OURS.test(project.statusLine.command) ? null : project;
  const effective = local?.statusLine ? local : projectLine;
  const offer = statusLineOffer(effective, fileURLToPath(new URL('../../bin/huddle', import.meta.url)));
  return offer && !declined.includes(offer.id) ? [{ ...offer, file: LOCAL_SETTINGS }] : [];
}

/**
 * The main checkout of the repo that holds `root` and its git common dir (Issue #457): /huddle-update runs in a linked worktree that is removed afterwards, so the
 * per-machine settings belong to the main checkout. Falls back to `root` (and no git dir) when git cannot say.
 */
export function mainCheckout(root) {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (common) return { main: path.dirname(common), common };
  } catch { /* not a git repo, or git is missing */ }
  return { main: root, common: null };
}

const gitIgnores = (main, rel) => {
  try { execFileSync('git', ['check-ignore', '-q', rel], { cwd: main, stdio: 'ignore' }); return true; } catch { return false; }
};

/**
 * Applies one offer the person chose (Issue #457): merges its setting into the main checkout's `.claude/settings.local.json` (every other key stays). When git does not
 * already ignore that file, the line goes to `<git-common-dir>/info/exclude`, never to the tracked `.gitignore`, so no uncommitted change is left on the default branch.
 * Throws for an unknown offer, or one with nothing left to offer, and for a settings file that is not valid JSON (nothing is written then).
 * Returns { id, file, main, written: [paths] }.
 */
export function acceptOffer(start, id) {
  const { main: root, common } = mainCheckout(start);
  const offer = offers(start).find((o) => o.id === id);
  if (!offer) throw new Error(`there is no open offer "${id}" to accept here`);
  const file = path.join(root, LOCAL_SETTINGS);
  let current = {};
  if (existsSync(file)) {
    try { current = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${LOCAL_SETTINGS} is not valid JSON: ${e.message}`); }
    if (!current || typeof current !== 'object' || Array.isArray(current)) throw new Error(`${LOCAL_SETTINGS} is not a JSON object`);
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ ...current, ...offer.setting }, null, 2)}\n`);
  const written = [LOCAL_SETTINGS];
  if (common && !gitIgnores(root, LOCAL_SETTINGS)) {
    const exclude = path.join(common, 'info', 'exclude');
    const before = existsSync(exclude) ? readFileSync(exclude, 'utf8') : '';
    mkdirSync(path.dirname(exclude), { recursive: true });
    writeFileSync(exclude, `${before}${before === '' || before.endsWith('\n') ? '' : '\n'}${LOCAL_SETTINGS}\n`);
    written.push('.git/info/exclude');
  }
  return { id, file: LOCAL_SETTINGS, main: root, written };
}

const OURS_PATH = /node "([^"]+)" resume --statusline/g;
const currentBin = () => fileURLToPath(new URL('../../bin/huddle', import.meta.url));

/** The Huddle paths of the status line command in this machine's `.claude/settings.local.json` (Issue #459), or null when there is none or it is unreadable. */
function localStatusLine(start) {
  const { main } = mainCheckout(start);
  const file = path.join(main, LOCAL_SETTINGS);
  let current;
  try { current = JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
  const command = current?.statusLine?.command;
  return typeof command === 'string' && current && typeof current === 'object' ? { file, current, command, bins: [...command.matchAll(OURS_PATH)].map((m) => m[1]) } : null;
}

/**
 * Issue #459: the status line command holds the path of one plugin version, and a plugin update removes that folder. `huddle update` runs from the new version, so it
 * points every Huddle path of the local status line at itself, keeping the person's chained command and every other key. Returns { from: [old paths], to } or null
 * when there is nothing to change. Never throws: a settings file that is not JSON is left as it is.
 */
export function refreshStatusLine(start) {
  const line = localStatusLine(start);
  const to = currentBin();
  const from = [...new Set(line?.bins.filter((b) => b !== to))];
  if (!line || !from.length) return null;
  try {
    const command = line.command.replace(OURS_PATH, () => `node "${to}" resume --statusline`);
    writeFileSync(line.file, `${JSON.stringify({ ...line.current, statusLine: { ...line.current.statusLine, command } }, null, 2)}\n`);
  } catch { return null; }
  return { from, to };
}

/** For `huddle doctor` (Issue #459): { missing: [paths that no longer exist], present: [paths that do] } of the local status line, or null when it has no Huddle command. */
export function statusLineHealth(start) {
  const bins = [...new Set(localStatusLine(start)?.bins)];
  if (!bins.length) return null;
  return { missing: bins.filter((b) => !existsSync(b)), present: bins.filter((b) => existsSync(b)) };
}

/**
 * For `huddle doctor`: where the repo stands against the installed Huddle, or null when huddle.json is missing or unusable.
 * state: 'current' | 'version-only' (only the number differs: nothing to refresh) | 'needs' (a question is pending or a file would change)
 * | 'newer' (Issue #325: the repo is set up for a newer Huddle than this one: the fix is to reload the plugin, not to update the repo).
 * With equal versions only `changed` can make it 'needs' (a question is pending only when it is newer than `setup_version`), so `changed` is the reason.
 */
export function setupStatus(root, { registry = QUESTIONS } = {}) {
  try {
    const config = readConfig(root);
    const pending = pendingQuestions(config, registry);
    const changed = meaningful(setup(root, {}, { dryRun: true, registry }).changed, {});
    const installed = installedVersion();
    const setupVersion = config.setup_version ?? null;
    const isVersion = (v) => typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v);
    if (isVersion(setupVersion) && isVersion(installed) && compareVersions(setupVersion, installed) > 0) return { state: 'newer', setupVersion, installed, pending: [], changed: [] };
    const state = pending.length || changed.length ? 'needs' : setupVersion === installed ? 'current' : 'version-only';
    return { state, setupVersion, installed, pending: pending.map((q) => q.id), changed };
  } catch {
    return null;
  }
}
