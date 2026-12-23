// Huddle: the file-writing part of `huddle-setup` (docs/design.md §4, §5, §6). The skill asks the questions and calls this.
// Writes huddle.json, the templates of the chosen platform, the .claude/settings.json snippet and the CLAUDE.md block. Safe to run again: it replaces only the
// block and the two settings keys, never overwrites a template the project edited, and keeps the huddle.json and settings.json keys it does not ask for.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '../cli/validate.mjs';
import { stagingBranchError } from '../cli/config.mjs';
import { insertBlock, hasBlock } from './block.mjs';
import { OWN_LABELS_JOB, DEFAULT_LABELS_JOB, LABELS_JOB_MODES, findLabelsJob, refNote, renderLabelsJob, modeNote } from './labels-job.mjs';
import { QUESTIONS, pendingQuestions } from './questions.mjs';
import { CODEX_FILE, CODEX_TABLES, mergeCodexConfig } from './codex-config.mjs';

const SCHEMA_FILE = new URL('../../huddle.schema.json', import.meta.url);
const PLUGIN_JSON = new URL('../../.claude-plugin/plugin.json', import.meta.url);
const TEMPLATES = fileURLToPath(new URL('../../templates/', import.meta.url));
const SCHEMA_URL = 'https://raw.githubusercontent.com/SrProfessional/Huddle/main/huddle.schema.json';
const ASKED = ['platform', 'host', 'project', 'coach', 'ai_manager', 'assignees', 'max_open_per_person', 'default_branch', 'staging_branch', 'language', 'labels_job'];
/** «none» is how the answer «no staging branch» is typed; it is stored as "" (docs/design.md §21). */
const noStaging = (o) => (typeof o.staging_branch === 'string' && o.staging_branch.trim().toLowerCase() === 'none' ? { ...o, staging_branch: '' } : o);

/** Template (inside templates/) -> where it goes in the repo, per platform. */
export const FILES = {
  github: [
    ['github/ISSUE_TEMPLATE/task.md', '.github/ISSUE_TEMPLATE/task.md'],
    ['github/ISSUE_TEMPLATE/bug.md', '.github/ISSUE_TEMPLATE/bug.md'],
    ['github/ISSUE_TEMPLATE/bug-report.yml', '.github/ISSUE_TEMPLATE/bug-report.yml'],
    ['github/ISSUE_TEMPLATE/design.md', '.github/ISSUE_TEMPLATE/design.md'],
    ['github/pull_request_template.md', '.github/pull_request_template.md'],
    ['github/workflows/huddle-labels.yml', '.github/workflows/huddle-labels.yml'],
  ],
  gitlab: [
    ['gitlab/issue_templates/Task.md', '.gitlab/issue_templates/Task.md'],
    ['gitlab/issue_templates/Bug.md', '.gitlab/issue_templates/Bug.md'],
    ['gitlab/issue_templates/Design.md', '.gitlab/issue_templates/Design.md'],
    ['gitlab/merge_request_templates/Default.md', '.gitlab/merge_request_templates/Default.md'],
    ['gitlab/huddle-labels.gitlab-ci.yml', 'huddle-labels.gitlab-ci.yml'],
  ],
};

const SETTINGS_FILE = '.claude/settings.json';
const MARKETPLACE = { source: { source: 'github', repo: 'SrProfessional/Huddle' } };
const PLUGIN = 'huddle@huddle';
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * The project's .claude/settings.json with the marketplace and the enabled plugin (README, Install). Only extraKnownMarketplaces.huddle and
 * enabledPlugins["huddle@huddle"] are set; every other key stays. Returns { text } to write, or { reason } when the file cannot be merged safely.
 */
function mergeSettings(current) {
  let base = {};
  if (current !== null) {
    try { base = JSON.parse(current); } catch { return { reason: 'it is not valid JSON' }; }
    if (!isObject(base)) return { reason: 'it is not a JSON object' };
    for (const key of ['extraKnownMarketplaces', 'enabledPlugins']) if (key in base && !isObject(base[key])) return { reason: `"${key}" is not an object` };
  }
  const merged = { ...base, extraKnownMarketplaces: { ...base.extraKnownMarketplaces, huddle: MARKETPLACE }, enabledPlugins: { ...base.enabledPlugins, [PLUGIN]: true } };
  return { text: `${JSON.stringify(merged, null, 2)}
` };
}

const GITLAB_CI = 'include:\n  - local: huddle-labels.gitlab-ci.yml\n';

function writeAt(root, rel, text) {
  const file = path.join(root, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** The version of the running Huddle (the plugin.json next to this file's package). */
export const installedVersion = () => JSON.parse(readFileSync(PLUGIN_JSON, 'utf8')).version;

const lf = (text) => text.replace(/\r\n/g, '\n');
/** The template in the line ending the file already has: CRLF when every line break of the file is CRLF, LF otherwise. */
const likeFile = (text, current) => (/\r\n/.test(current) && !/(^|[^\r])\n/.test(current) ? lf(text).replace(/\n/g, '\r\n') : lf(text));

/** The .gitignore with `.huddle/` in it (Issue #232: the dashboard is written there). A file that already ignores it is left as it is; the line takes the file's own line ending. */
function withHuddleIgnored(current) {
  if (current === null || current.trim() === '') return '.huddle/\n';
  if (current.split(/\r?\n/).some((l) => ['.huddle', '.huddle/', '/.huddle', '/.huddle/'].includes(l.trim()))) return current;
  const eol = /\r\n/.test(current) && !/(^|[^\r])\n/.test(current) ? '\r\n' : '\n';
  return current + (/\n$/.test(current) ? '' : eol) + '.huddle/' + eol;
}

function readIf(file) {
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

/**
 * The huddle.json to write: the old file's keys, then the answers, then `extra` (answers to the questions of the registry, already checked by
 * `huddle update`). `setup_version` becomes the installed version, except when the repo still has a pending question: the old one stays so the
 * question is not hidden. Throws (naming the field) before anything is written.
 */
function buildConfig(root, answers, extra, registry) {
  const unknown = Object.keys(answers).filter((k) => !ASKED.includes(k));
  if (unknown.length) throw new Error(`setup does not take "${unknown.join('", "')}": huddle.json never holds secrets or unknown keys`);
  const old = readIf(path.join(root, 'huddle.json'));
  let base = {};
  if (old !== null) {
    try { base = JSON.parse(old); } catch (e) { throw new Error(`huddle.json is not valid JSON: ${e.message}`); }
  }
  const given = Object.fromEntries(Object.entries(noStaging(answers)).filter(([, v]) => v !== undefined && v !== null));
  // Issue #166: the Coach. A new repo gets the key `coach`; a repo that already has `ai_manager` (the older name) keeps that key.
  const login = given.coach ?? given.ai_manager;
  delete given.coach;
  delete given.ai_manager;
  if (login !== undefined) given['ai_manager' in base && !('coach' in base) ? 'ai_manager' : 'coach'] = login;
  const config = { $schema: SCHEMA_URL, ...base, ...given, ...noStaging(extra) };
  if (old === null || pendingQuestions(config, registry).length === 0) config.setup_version = installedVersion();
  const errors = validate(JSON.parse(readFileSync(SCHEMA_FILE, 'utf8')), config);
  if (!config.coach && !config.ai_manager) errors.push({ path: 'coach', message: 'is required (or "ai_manager" in older repos)' });
  if (errors.length) throw new Error(errors.map((e) => `huddle.json: "${e.path}" ${e.message}`).join('\n'));
  const staging = stagingBranchError(config.staging_branch, config.default_branch ?? 'main');
  if (staging) throw new Error(staging);
  return config;
}

/**
 * Sets Huddle up in the repo at `root`. `answers`: { platform, host?, project, ai_manager, assignees?, max_open_per_person?, default_branch? }.
 * Returns { written: [paths], skipped: [paths kept as they were], changed: [paths whose text differs], claudeMd: 'created'|'inserted'|'updated', notes: [strings for the Player] }.
 */
/** The line numbers (1-based) of CLAUDE.md, outside the Huddle block, that still say «AI Manager» or the role «developer» (GitLab's member role «Developer» aside). */
function oldRoleLines(text) {
  if (!text) return [];
  const out = [];
  let inBlock = false;
  String(text).replace(/\r\n/g, '\n').split('\n').forEach((line, i) => {
    if (/<!-- huddle:start/.test(line)) inBlock = true;
    const old = /AI Manager/.test(line) || (/\bdevelopers?\b/i.test(line) && !/role Developer|Developer role|Developer or higher/.test(line));
    if (!inBlock && old) out.push(i + 1);
    if (/<!-- huddle:end/.test(line)) inBlock = false;
  });
  return out;
}

/** The one place of the message for a new Player, with the install prompt of the README (Issue #579). It ships with the plugin. */
export const PLAYER_MESSAGE = 'skills/huddle-team/SKILL.md';

/** Issue #586: the note with that message, for the Coach to send. `text`: the file that has it; when it cannot be read, the note says where the steps are. */
export function playersNote({ platform, host, project }, text = readIf(fileURLToPath(new URL(`../../${PLAYER_MESSAGE}`, import.meta.url)))) {
  const message = /````text\n([\s\S]*?)\n````/.exec(lf(text ?? ''))?.[1];
  const settings = 'The .claude/settings.json above does not install Huddle for anyone.';
  if (!message) return `Send every Player the install prompt of https://github.com/SrProfessional/Huddle#install, after the setup's PR/MR is merged. ${settings}`;
  const link = `https://${host || `${platform}.com`}/${project}`;
  return `Send every Player this one message, once, after the setup's PR/MR is merged: before that its prompt would set the project up again. Put the name and translate the lines around the prompt, in the Coach's language; the prompt stays in English, word for word. ${settings}\n\n${message.replaceAll('<project>', () => project).replaceAll('<link>', () => link)}`;
}

export function setup(root, answers = {}, opts = {}) {
  const { dryRun = false, extra = {}, registry = QUESTIONS, fallback = null } = opts;
  // Issue #179: a branch made before Huddle was set up has no huddle.json, but the repo is set up on its default branch. Setup writes only a
  // real file on this branch, so it changes nothing there and says how to bring the file.
  if (!existsSync(path.join(root, 'huddle.json')) && fallback) {
    let there = null;
    try { there = fallback(root); } catch { there = null; }
    if (there) throw new Error(`this branch has no huddle.json: update it from ${there.ref} (git merge ${there.ref}) or run /huddle-update from a branch made from it`);
  }
  const config = buildConfig(root, answers, extra, registry);
  // The managed block goes into CLAUDE.md (Claude Code) and AGENTS.md (OpenAI Codex, Issue #200). Both are built before anything is written,
  // so a file with half a marker stops setup with nothing changed.
  const block = readFileSync(path.join(TEMPLATES, 'CLAUDE.huddle.md'), 'utf8');
  const claude = readIf(path.join(root, 'CLAUDE.md'));
  const agents = readIf(path.join(root, 'AGENTS.md'));
  const claudeText = insertBlock(claude, block, 'CLAUDE.md');
  const agentsText = insertBlock(agents, block, 'AGENTS.md');
  // Issue #147: the notes about creating the labels and installing Huddle are for a first install only; a refresh or an update repeats neither.
  const first = readIf(path.join(root, 'huddle.json')) === null;
  const changed = []; // the files whose text differs from what is there now (with dryRun: nothing is written, this is what would change)
  const put = (rel, text) => {
    if (readIf(path.join(root, rel)) !== text) changed.push(rel);
    if (!dryRun) writeAt(root, rel, text);
  };
  const written = [];
  const skipped = [];
  const notes = [];

  put('huddle.json', `${JSON.stringify(config, null, 2)}\n`);
  written.push('huddle.json');

  // A labels job the project already runs under another name (Issue #70): keep it, add none, and say when it runs an older Huddle.
  const own = OWN_LABELS_JOB[config.platform];
  const existing = findLabelsJob(root, config.platform);
  if (existing) {
    notes.push(`Kept ${existing.file}: it already runs huddle labels, so setup did not add ${own}.`);
    if (existsSync(path.join(root, own))) notes.push(`${own} runs huddle labels too: with both, every event runs the labels job twice. Delete one of them in a PR.`);
    const old = refNote(existing.file, existing.pin, JSON.parse(readFileSync(PLUGIN_JSON, 'utf8')).version);
    if (old) notes.push(old);
  }

  // How the cloud labels job runs (§23): one template per platform, rendered for the mode. `sessions` writes no file.
  const mode = config.labels_job ?? DEFAULT_LABELS_JOB;
  if (!existing) notes.push(modeNote(config.platform, mode, own));

  for (const [from, to] of FILES[config.platform]) {
    if (existing && to === own) continue;
    const template = readFileSync(path.join(TEMPLATES, from), 'utf8');
    const current = readIf(path.join(root, to));
    if (to === own && mode === 'sessions') {
      if (current !== null) notes.push(`${to} is still there but labels_job is "sessions" (the sessions keep the labels right): delete it in a PR so the cloud job stops running. A project that wants the cloud job anyway can set "labels_job": "hourly" in huddle.json (it uses CI minutes).`);
      continue;
    }
    const text = to === own ? renderLabelsJob(config.platform, template, mode) : template;
    // A labels job file that is any rendering of ours (an older mode, or today's template) is ours: it is refreshed, not «edited by the project».
    const ours = (c) => to === own ? LABELS_JOB_MODES.some((m) => { const r = renderLabelsJob(config.platform, template, m); return r !== null && lf(r) === lf(c); }) : false;
    if (current === null) { put(to, text); written.push(to); } else if (current === text) written.push(to);
    else if (lf(current) === lf(text) || ours(current)) { put(to, likeFile(text, current)); written.push(to); } // only the line endings differ (git autocrlf), or another mode: refresh, keep the file's own line endings
    else skipped.push(to);
  }
  if (skipped.length) notes.push(`Kept as they were (edited by the project): ${skipped.join(', ')}. Delete one and run setup again to get the current template.`);

  if (config.platform === 'gitlab' && mode !== 'sessions') {
    const ci = readIf(path.join(root, '.gitlab-ci.yml'));
    if (existing) { /* the project's own job is already in its CI: nothing to include */ } else if (ci === null) { put('.gitlab-ci.yml', GITLAB_CI); written.push('.gitlab-ci.yml'); } else if (!/huddle-labels\.gitlab-ci\.yml/.test(ci)) {
      notes.push('Add this to your existing .gitlab-ci.yml (it was not edited): include:\n  - local: huddle-labels.gitlab-ci.yml');
    }
    notes.push('The Coach creates a project access token with the api scope and stores it as the masked, protected CI variable HUDDLE_TOKEN. Never paste the token in a chat or a file.');
  }

  const merge = mergeSettings(readIf(path.join(root, SETTINGS_FILE)));
  if (merge.text === undefined) {
    skipped.push(SETTINGS_FILE);
    notes.push(`${SETTINGS_FILE} was not edited (${merge.reason}). Add this to it by hand: ${JSON.stringify({ extraKnownMarketplaces: { huddle: MARKETPLACE }, enabledPlugins: { [PLUGIN]: true } })}`);
  } else {
    put(SETTINGS_FILE, merge.text);
    written.push(SETTINGS_FILE);
  }

  // Issue #215: the same for OpenAI Codex, so a set-up repo comes nearly ready there.
  const codex = mergeCodexConfig(readIf(path.join(root, CODEX_FILE)));
  if (codex.text === undefined) {
    skipped.push(CODEX_FILE);
    notes.push(`${CODEX_FILE} was not edited (${codex.reason}). Keep it, or put this in it by hand: ${CODEX_TABLES.replaceAll('\n', ' ')}`);
  } else {
    put(CODEX_FILE, codex.text);
    written.push(CODEX_FILE);
  }

  if (first) notes.push('Run `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" labels` once (the Coach login): it creates the status labels and the `design` label of the Design Issue template when they are missing. Setup itself never calls GitHub or GitLab.');

  if (first) notes.push(playersNote(config));

  // Issue #189: the project's own text in CLAUDE.md (outside the Huddle block) may still use the old role names; say where, so the update PR rewrites them.
  const stale = oldRoleLines(claude);
  if (stale.length) notes.push(`CLAUDE.md still says the old role names outside the Huddle block (lines ${stale.join(', ')}): «AI Manager» is now the Coach and «developer» the Player. Rewrite them in this PR.`);
  put('.gitignore', withHuddleIgnored(readIf(path.join(root, '.gitignore'))));
  written.push('.gitignore');
  put('CLAUDE.md', claudeText);
  written.push('CLAUDE.md');
  put('AGENTS.md', agentsText);
  written.push('AGENTS.md');
  const how = (text) => (text === null || text.trim() === '' ? 'created' : hasBlock(text) ? 'updated' : 'inserted');

  return { written, skipped, changed, claudeMd: how(claude), agentsMd: how(agents), notes };
}
