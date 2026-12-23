// Huddle: the real wiring of `bin/huddle`: the folder of the repo, the files, the adapter, the clock and the terminal.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, realpathSync, statSync, lstatSync, readdirSync, unlinkSync, linkSync, copyFileSync, mkdtempSync, renameSync, chmodSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { availableParallelism, homedir, tmpdir, totalmem, uptime } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { createPlatform } from '../platform/index.mjs';
import { run, labelsFiles } from './run.mjs';
import { setupStatus } from '../setup/update.mjs';
import { defaultBranchFile } from './config.mjs';
import { isNewer, parseVersion } from '../core/update.mjs';
import { usableMemory } from '../core/limit.mjs';

/** The nearest folder upward from `from` that holds a huddle.json; `from` itself when there is none (the error then names it). */
export function findRoot(from) {
  // Issue #179: the search never climbs out of the git repo. A worktree under .claude/worktrees/ of the main checkout is its own repo top-level:
  // it must not take the main checkout's huddle.json, and a branch with none (made before Huddle was set up) has the top-level as its root, where
  // the config is then read from the default branch.
  let top = null;
  try { top = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: from, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim() || null; } catch { top = null; }
  const stop = top ? path.resolve(top) : null;
  for (let dir = path.resolve(from); ; dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, 'huddle.json'))) return dir;
    if (stop && sameDir(dir, stop)) return dir;
    if (path.dirname(dir) === dir) return path.resolve(from);
  }
}

/** Whether two folders are the same, whatever the case or the short (8.3) form on Windows. */
function sameDir(a, b) {
  const real = (p) => { try { return realpathSync.native(p); } catch { return path.resolve(p); } };
  return real(a).toLowerCase() === real(b).toLowerCase();
}

/** The branch checked out in `cwd`, or null (not a git repo, detached HEAD, git missing). */
export function currentBranch(cwd) {
  try {
    const name = execFileSync('git', ['symbolic-ref', '--short', '-q', 'HEAD'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim();
    return name || null;
  } catch {
    return null;
  }
}

/** Runs git in `cwd` and returns its output; throws when git fails (the error keeps git's message). No shell, so the same call works on Windows, macOS and Linux. */
export function git(args, { cwd, timeoutMs, encoding = 'utf8' } = {}) {
  return execFileSync('git', args, { cwd, encoding, timeout: timeoutMs, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
}

/** The real path of `p` (symlinks resolved: /var is /private/var on macOS), or `p` itself when it cannot be resolved. */
export function realpath(p) {
  try { return realpathSync.native(p); } catch { return p; }
}

/** When a worktree was last touched, in ms: its own HEAD reflog (checkout, commit, merge). null when it cannot be read, which counts as «recent». */
export function touchedAt(worktree, run = git) {
  try {
    // The `.git` file of a linked worktree names its folder: no process to start, for a question `clean` asks many times (Issue #574).
    let link = null;
    try { link = /^gitdir: (.+)$/m.exec(readFileSync(path.join(worktree, '.git'), 'utf8'))?.[1]; } catch { /* the main checkout: a folder */ }
    const dir = path.resolve(worktree, link ?? run(['rev-parse', '--absolute-git-dir'], { cwd: worktree }).trim());
    for (const file of ['logs/HEAD', 'HEAD']) {
      try { return statSync(path.join(dir, file)).mtimeMs; } catch { /* try the next */ }
    }
  } catch { /* not readable */ }
  return null;
}

/** Refuse unreadable directories and linked roots or ownership markers. Do not follow entries inside them. */
function inspectTempDir(dir) {
  try {
    const root = lstatSync(dir);
    if (!root.isDirectory()) return null;
    const markerPath = path.join(dir, '.huddle-temp');
    const markerStat = lstatSync(markerPath);
    if (!markerStat.isFile() || markerStat.size > 64) return null;
    const marker = readFileSync(markerPath, 'utf8');
    let touchedAt = Math.max(root.mtimeMs, root.ctimeMs);
    const stack = [dir];
    while (stack.length) {
      const parent = stack.pop();
      for (const name of readdirSync(parent)) {
        // A checkout inside a scratch directory needs Git's own removal checks.
        if (name.toLowerCase() === '.git') return { marker, containsGit: true };
        const file = path.join(parent, name);
        const stat = lstatSync(file);
        touchedAt = Math.max(touchedAt, stat.mtimeMs, stat.ctimeMs);
        if (stat.isDirectory()) stack.push(file);
      }
    }
    return { marker, touchedAt };
  } catch {
    return null;
  }
}

/**
 * Opens `file` with the system's program (Issue #232: the dashboard in the browser): `explorer.exe` on Windows, `open` on macOS, `xdg-open` elsewhere.
 * The path is one argument of a program, never text for a shell (cmd.exe would read an `&` in a folder name as a second command). Never throws and never
 * waits; a machine with no program to open it only misses the window, the path was printed.
 */
export function openFile(file, platform = process.platform, start = spawn) {
  try {
    const [command, args] = platform === 'win32' ? ['explorer.exe', [file]] : platform === 'darwin' ? ['open', [file]] : ['xdg-open', [file]];
    const child = start(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } catch { /* no program to open it */ }
}

/** Starts `huddle clean --quiet` as a process of its own that outlives the hook (docs/design.md §16). Never throws and never waits. */
export function startClean(cwd, root = pluginRoot()) {
  const child = spawn(process.execPath, [path.join(root, 'bin', 'huddle'), 'clean', '--quiet'], { cwd, detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', () => {}); // a failed start is no reason to break the session
  child.unref();
}

/**
 * Reserves `now` if at least `ms` passed since the last reservation in `file` (Issue #230), atomically across processes and with no lock
 * (fifth review of PR #245). Reservations form a chain of files `<file>.<n>`, each holding its time: the next one is published under the
 * name the last one determines (`<file>.<n+1>`), written in full to a file of this caller's first and then hard-linked into place, which
 * fails for every caller but one. So exactly one caller reserves each step, a loser then reads the winner's time, no caller ever moves or
 * deletes another's reservation, and a full `ms` always separates two reservations, whatever the clock hour. Links older than the one
 * before the last are removed, best effort. True only for the caller that published the new link.
 */
export function reserveWindow(file, now, ms, { beforeLink = () => {} } = {}) {
  const dir = path.dirname(file);
  const base = path.basename(file);
  mkdirSync(dir, { recursive: true });
  const chain = () => readdirSync(dir).map((name) => (name.startsWith(`${base}.`) ? name.slice(base.length + 1) : '')).filter((x) => /^\d+$/.test(x)).map(Number);
  let last = 0;
  try { last = Math.max(0, ...chain()); } catch { return false; } // a folder that cannot be read: nobody pushes, the safe side
  if (last > 0) {
    let at = NaN;
    try { at = Number(readFileSync(path.join(dir, `${base}.${last}`), 'utf8')); } catch { return false; }
    if (!Number.isFinite(at) || now - at < ms) return false;
  }
  const temp = path.join(dir, `${base}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  try {
    writeFileSync(temp, String(now));
    beforeLink(); // a test pauses the caller here (sixth review of PR #245)
    linkSync(temp, path.join(dir, `${base}.${last + 1}`)); // fails (EEXIST) for every caller but one
  } catch {
    return false; // another caller published this step first: its time holds
  } finally {
    try { unlinkSync(temp); } catch { /* already gone */ }
  }
  // Sixth review of PR #245: a caller suspended between choosing and publishing its step may find that name free again (the cleanup
  // below removed it after others moved on). Its link then sits under a newer one: it did not reserve, and the newer one holds.
  try { if (Math.max(...chain()) > last + 1) return false; } catch { return false; }
  try {
    for (const n of chain()) if (n < last) unlinkSync(path.join(dir, `${base}.${n}`));
  } catch { /* an old link left behind costs nothing */ }
  return true;
}

/**
 * Replaces `file` whole (Issue #568): the text goes to a file of this caller's own, which then takes the name in one step. Whoever reads meanwhile gets the
 * old text or the new one, and of two writers the last wins. Windows refuses the step for a moment while another program holds the file, so it is tried
 * again for up to a second. A failure throws, leaves the old file as it was and no temporary one. `mode`: the permissions of the new file, whatever the umask, and it is
 * never readable by others before it has them (Issue #571: the tools' own settings can hold secrets).
 */
export function replaceFile(file, text, { rename = renameSync, waitMs = 20, mode } = {}) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    if (mode === undefined) writeFileSync(temp, text);
    else {
      writeFileSync(temp, text, { mode: 0o600, flag: 'wx' });
      chmodSync(temp, mode);
    }
    for (let tries = 50; ; tries -= 1) {
      try { rename(temp, file); return; } catch (e) {
        if (tries <= 1 || !['EPERM', 'EACCES', 'EBUSY'].includes(e?.code)) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, waitMs);
      }
    }
  } catch (e) {
    try { unlinkSync(temp); } catch { /* it was never written */ }
    throw e;
  }
}

/**
 * Starts `huddle <args>` as a process of its own that outlives this one (Issue #201: the Codex wait). Never throws and never waits.
 * Returns the child's pid (the Player's watch records it as the owner of its claim, Issue #248), or null when it could not start.
 */
export function startDetached(cwd, args, root = pluginRoot()) {
  try {
    const child = spawn(process.execPath, [path.join(root, 'bin', 'huddle'), ...args], { cwd, detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
    return Number.isInteger(child.pid) ? child.pid : null;
  } catch { return null; }
}

/** Whether process `pid` still runs on this machine. A process of another user (EPERM) runs too. */
export function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
}

/**
 * The `codex` command (Issue #201): the one on the PATH (not an npm shim), else the newest one bundled with the OpenAI VS Code extension
 * (`<home>/.vscode*\/extensions/openai.chatgpt-<version>/bin/<platform>/codex[.exe]`), else null.
 */
export function findCodex({
  home = homedir(), platform = process.platform,
  onPath = () => { try { const r = spawnSync(platform === 'win32' ? 'where.exe' : 'which', ['codex'], { windowsHide: true, timeout: 10000, encoding: 'utf8' }); return r.status === 0 ? r.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : null; } catch { return null; } },
  readdir = (d) => readdirSync(d), exists = (f) => existsSync(f),
} = {}) {
  // A program on the PATH, but not an npm shim (.cmd/.ps1): those need a shell, and a shell would not quote the message.
  const found = [onPath() ?? []].flat().find((f) => !/\.(cmd|bat|ps1)$/i.test(f));
  if (found) return found;
  const exe = platform === 'win32' ? 'codex.exe' : 'codex';
  const version = (name) => (name.match(/-(\d+(?:\.\d+)*)/)?.[1] ?? '0').split('.').map(Number);
  const newer = (a, b) => { const x = version(a); const y = version(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0); return 0; };
  for (const editor of ['.vscode', '.vscode-insiders', '.cursor']) {
    const dir = `${home}/${editor}/extensions`;
    let names = [];
    try { names = readdir(dir).filter((n) => n.startsWith('openai.chatgpt-')).sort(newer); } catch { continue; }
    for (const name of names) {
      let plats = [];
      try { plats = readdir(`${dir}/${name}/bin`); } catch { continue; }
      for (const p of plats) { const f = `${dir}/${name}/bin/${p}/${exe}`; if (exists(f)) return f; }
    }
  }
  return null;
}

/** Confirm that an explicit notification endpoint stays on this machine. */
function isLocalCodexEndpoint(endpoint) {
  if (/[\x00-\x1f\x7f]/.test(endpoint)) return false;
  if (endpoint.startsWith('unix://')) {
    const socket = endpoint.slice('unix://'.length);
    return !socket || (path.isAbsolute(socket) && !/^[\\/]{2}/.test(socket));
  }
  const loopback = /^wss?:\/\/(?:127\.0\.0\.1|\[::1\])(?::(\d{1,5}))?\/?$/.exec(endpoint);
  if (!loopback) return false;
  return loopback[1] === undefined || (Number(loopback[1]) > 0 && Number(loopback[1]) <= 65535);
}

/**
 * Queues `message` into Codex session `thread` (`codex queue`); an open Codex chat takes it and answers by itself. Best effort: never throws.
 * Returns { queued, resumed, warning | error }: `codex queue --resume` exits 0 when the message is queued even if it could not resume the
 * session (it warns «could not resume thread…»), so «queued» and «woken» are told apart from its output (Issue #248).
 */
export function codexQueue(thread, message, { env = process.env, find = findCodex, spawn = spawnSync } = {}) {
  const endpoint = env.HUDDLE_CODEX_REMOTE;
  const tokenEnv = env.HUDDLE_CODEX_REMOTE_AUTH_TOKEN_ENV;
  if (endpoint !== undefined && !isLocalCodexEndpoint(endpoint)) {
    return { queued: false, resumed: false, error: 'HUDDLE_CODEX_REMOTE must be a local Unix socket or a WebSocket on 127.0.0.1 or [::1]' };
  }
  let token;
  if (tokenEnv !== undefined) {
    token = env[tokenEnv];
    if (!endpoint?.startsWith('ws') || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(tokenEnv) || !token || /\s/.test(token)) {
      return { queued: false, resumed: false, error: 'HUDDLE_CODEX_REMOTE_AUTH_TOKEN_ENV requires a local WebSocket and the name of an environment variable containing a non-empty token without whitespace' };
    }
  }
  const bin = find();
  if (!bin) return { queued: false, resumed: false, error: 'the codex command was not found' };
  const args = ['queue', '--thread', thread, '--message', message, '--resume'];
  if (endpoint) args.push('--remote', endpoint);
  if (tokenEnv) args.push('--remote-auth-token-env', tokenEnv);
  const redact = (text) => token ? text.replaceAll(token, '[redacted]') : text;
  try {
    const r = spawn(bin, args, { env, windowsHide: true, timeout: 60000, encoding: 'utf8' });
    const lines = [r.stderr ?? '', r.stdout ?? ''].join('\n').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (r.status !== 0) return { queued: false, resumed: false, error: redact(lines[0] || `codex queue ended with ${r.status ?? r.signal ?? r.error?.code}`) };
    const warning = lines.find((l) => /could not resume/i.test(l));
    return warning ? { queued: true, resumed: false, warning: redact(warning) } : { queued: true, resumed: true };
  } catch (e) { return { queued: false, resumed: false, error: redact(String(e?.message ?? e)) }; }
}

/**
 * Starts the labels pass of the session start (docs/design.md §22) as a process of its own that outlives the hook. Its count goes to `countFile`, which the next
 * hook or notice reads. Never throws and never waits.
 */
export function startLabels(cwd, args, countFile, root = pluginRoot()) {
  const child = spawn(process.execPath, [path.join(root, 'bin', 'huddle'), ...args], { cwd, detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, HUDDLE_LABELS_COUNT_FILE: countFile } });
  child.on('error', () => {});
  child.unref();
}

/** True when this CLI runs from an installed plugin (Claude Code's plugin cache or marketplaces folder, or CLAUDE_PLUGIN_ROOT set). No network. */
export function isInstalledPlugin(file = fileURLToPath(import.meta.url), env = process.env) {
  if (env.CLAUDE_PLUGIN_ROOT) return true;
  return /[\\/]plugins[\\/](cache|marketplaces)[\\/]/.test(file);
}

/** Codex hooks get PLUGIN_ROOT; commands from its chat may only get CODEX_THREAD_ID. */
export const toolOf = (env = process.env) => (env.PLUGIN_ROOT || env.CODEX_THREAD_ID ? 'codex' : 'claude');

/**
 * Issue #438: the newest version of this plugin installed next to the running one (`<cache>/huddle/huddle/<version>/`), or null. A background watch
 * compares it with its own version and ends when a plugin update left it running old code. No network.
 */
export function latestInstalledVersion(root = pluginRoot(), { readdir = readdirSync, read = (f) => readFileSync(f, 'utf8') } = {}) {
  try {
    const parent = path.dirname(root);
    if (!/[\\/]plugins[\\/]cache[\\/]/.test(`${parent}${path.sep}`)) return null;
    let best = null;
    for (const name of readdir(parent)) {
      let v;
      try { v = JSON.parse(read(path.join(parent, name, '.claude-plugin', 'plugin.json')))?.version; } catch { continue; }
      if (!best || isNewer(v, best)) best = parseVersion(v) && !parseVersion(v).pre ? v : best;
    }
    return best;
  } catch { return null; }
}

/** The folder of the running plugin: CLAUDE_PLUGIN_ROOT, else the folder this file sits in (a clone). */
export function pluginRoot(env = process.env, file = fileURLToPath(import.meta.url)) {
  return env.CLAUDE_PLUGIN_ROOT || path.resolve(path.dirname(file), '..', '..');
}

const onPath = (command) => { try { return spawnSync(process.platform === 'win32' ? 'where.exe' : 'which', [command], { windowsHide: true, timeout: 10000 }).status === 0; } catch { return false; } };
/**
 * The person's own settings file of each tool installed on this machine (Issue #571), null for one that is not: { codex, claude }. A session that runs in the tool, its
 * command, or for Claude Code its settings file says that it is. The `.claude` folder alone says nothing: Huddle makes it too.
 */
function capFiles({ codexHome, claudeSettings, tool }) {
  const claude = Boolean(process.env.CLAUDECODE) || existsSync(claudeSettings) || onPath('claude');
  return { codex: tool === 'codex' || findCodex() ? path.join(codexHome, 'config.toml') : null, claude: claude ? claudeSettings : null };
}

/**
 * The version that `claude --version` says (Issue #571), or null: no such command (an npm shim on Windows needs a shell, so it counts as none), too slow, a failure or any
 * other answer. No shell, no input, and it is told to use no network.
 */
export function claudeVersion({ command = 'claude', timeoutMs = 3000, run: start = spawnSync } = {}) {
  try {
    const env = { ...process.env, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1' };
    const r = start(command, ['--version'], { env, timeout: timeoutMs, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 });
    return r.status === 0 && !r.error ? /^\s*v?(\d{1,6}\.\d{1,6}\.\d{1,6})(?=\s|$)/.exec(r.stdout)?.[1] ?? null : null;
  } catch { return null; }
}

/** The update cache: in the plugin's own data folder when Claude Code gives one, else under the Claude Code config folder. Never in the repo. */
export function updateCachePath(env = process.env, home = homedir()) {
  const dir = env.CLAUDE_PLUGIN_DATA || env.CLAUDE_CONFIG_DIR || path.join(home, '.claude');
  return path.join(dir, 'huddle-update.json');
}

/** Claude Code's list of installed plugins (Issue #143): where the update notice reads the scope Huddle is installed in. */
export function installedPluginsPath(env = process.env, home = homedir()) {
  return path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'plugins', 'installed_plugins.json');
}

/**
 * The hook ends the process as soon as its output is flushed: a `gh`/`glab` child that is still running (a slow progress read that was dropped)
 * must not keep Node alive past the hook timeout. Other commands end by themselves.
 */
export function endProcess(argv, code, proc = process) {
  if (argv[0] !== 'hook') return;
  proc.stdout.write('', () => proc.exit(code));
}

/**
 * The real `ctx` every command gets. Exported so a test can check it has the same shape as the fakes (Issue #69).
 * `now()` returns a Date: progress reads it as a Date, the update notice reads its milliseconds.
 */
export function realContext(cwd, out) {
  const tool = toolOf();
  const codexThread = process.env.CODEX_THREAD_ID || null;
  const session = { tool, id: tool === 'codex' ? codexThread : process.env.CLAUDE_CODE_SESSION_ID || null };
  const codexHome = process.env.CODEX_HOME || path.join(homedir(), '.codex');
  const claudeSettings = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(homedir(), '.claude'), 'settings.json');
  return {
    pluginInstalled: isInstalledPlugin(),
    platform: process.platform,
    root: findRoot(cwd),
    readFile: (file) => { try { return readFileSync(file, 'utf8'); } catch { return null; } },
    fileMtime: (file) => { try { return statSync(file).mtimeMs; } catch { return null; } },
    writeFile: (file, text) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); },
    replaceFile: (file, text, options) => replaceFile(file, text, options), // whole, for a file that several sessions write (Issue #568)
    // An exclusive create (the Player's watch lock, Issue #248): false when the file already exists, so only one caller gets it.
    createExclusive: (file, text) => { mkdirSync(path.dirname(file), { recursive: true }); try { writeFileSync(file, text, { flag: 'wx' }); return true; } catch (e) { if (e?.code === 'EEXIST') return false; throw e; } },
    copyFile: (from, to) => { mkdirSync(path.dirname(to), { recursive: true }); copyFileSync(from, to); }, // Issue #232: the dashboard's scripts
    openFile: (file) => openFile(file),
    removeFile: (file) => { try { unlinkSync(file); } catch { /* already gone */ } },
    fetch: (url, opts) => fetch(url, opts),
    now: () => new Date(),
    pluginRoot: pluginRoot(),
    tool,
    updateCachePath: updateCachePath(),
    installedPluginsPath: installedPluginsPath(),
    createPlatform,
    out: (s) => out.push(s),
    err: (s) => process.stderr.write(`${s}\n`),
    sleep,
    currentBranch: () => currentBranch(cwd),
    cwd,
    git,
    // Issue #179: the default branch's copy of a file, read from git, for a branch that has none (huddle.json, the CLAUDE.md block).
    fileFallback: (name) => defaultBranchFile(name, (args) => git(args, { cwd, timeoutMs: 5000 })),
    configFallback: () => defaultBranchFile('huddle.json', (args) => git(args, { cwd, timeoutMs: 5000 })),
    realpath,
    touchedAt,
    codexWorktrees: path.resolve(codexHome, 'worktrees'),
    isDirectory: (dir) => { try { return lstatSync(dir).isDirectory(); } catch { return false; } },
    tempRoot: tmpdir(),
    makeTempDir: mkdtempSync,
    tempEntries: (dir) => readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink()).map((entry) => entry.name),
    inspectTempDir,
    rm: (dir) => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }), // retries: Windows holds files a moment after a process ends
    startClean: () => startClean(cwd),
    startDetached: (args) => startDetached(cwd, args),
    pid: process.pid, // the Player's watch records it as the owner of its claim (Issue #248)
    isAlive,
    hardware: () => ({ cores: availableParallelism(), memory: usableMemory({ total: totalmem(), constrained: process.constrainedMemory() }) }), // Issues #568 and #569: the size of this machine, or of its container; the memory in bytes
    bootTime: () => Date.now() - uptime() * 1000, // Issue #304: a session or a pid older than this is gone with the restart
    reserveWindow: (file, now, ms) => reserveWindow(file, now, ms),
    codexThread, // set by OpenAI Codex for the commands its agent runs (Issue #201)
    // Issue #211: the watch's files in one tool-neutral folder, and the session that runs this command (Codex first: a Codex launched from
    // Claude Code inherits CLAUDE_CODE_SESSION_ID).
    sharedDir: path.join(homedir(), '.huddle'),
    // Issue #215: is there a Codex on this machine, and is Huddle installed in it (its plugin cache under CODEX_HOME)?
    codexState: () => {
      const codex = findCodex();
      if (!codex) return { codex: null, installed: false };
      return { codex, installed: existsSync(path.join(codexHome, 'plugins', 'cache', 'huddle')) };
    },
    session,
    // Issue #209: the person's language. A tool-neutral file (Claude Code and Codex read the same one), Claude Code's own setting, the locale.
    languageFile: path.join(homedir(), '.huddle', 'language.json'),
    claudeSettingsPath: claudeSettings,
    capFiles: () => capFiles({ codexHome, claudeSettings, tool }), // Issue #571: a fake without it never reaches a settings file
    claudeVersion: () => claudeVersion(),
    locale: (() => { try { return Intl.DateTimeFormat().resolvedOptions().locale; } catch { return null; } })(),
    codexNoNetwork: process.env.CODEX_SANDBOX_NETWORK_DISABLED === '1', // Codex's sandbox with no network (Issue #202)
    codexQueue: (thread, message) => codexQueue(thread, message),
    latestInstalledVersion: () => latestInstalledVersion(),
    startLabels: (args) => startLabels(cwd, args, labelsFiles({ updateCachePath: updateCachePath(), root: findRoot(cwd) }).count),
    labelsCountFile: process.env.HUDDLE_LABELS_COUNT_FILE || null, // set only for the pass the hook started
    setupStatus: (root) => setupStatus(root),
  };
}

// SessionStart supplies JSON on stdin. A hook rerun from a command tool may have an unused open stdin instead.
async function hookSessionId(input) {
  if (input.isTTY || input.readableEnded) return null;
  let body = '';
  return new Promise((resolve) => {
    const collect = (chunk) => { body += chunk; };
    const finish = (id = null) => {
      clearTimeout(timer);
      input.off('data', collect);
      input.off('end', parse);
      input.off('error', fail);
      input.pause();
      resolve(id);
    };
    const fail = () => finish();
    const parse = () => {
      try {
        const data = JSON.parse(body);
        const id = data?.session_id;
        finish(data?.hook_event_name === 'SessionStart' && typeof id === 'string' && id.trim() ? id : null);
      } catch { finish(); }
    };
    const timer = setTimeout(fail, 500);
    input.setEncoding('utf8');
    input.once('end', parse);
    input.once('error', fail);
    input.on('data', collect);
  });
}

export async function main(argv, cwd = process.cwd()) {
  const out = [];
  const ctx = realContext(cwd, out);
  if (argv[0] === 'hook') {
    const id = await hookSessionId(process.stdin);
    if (id) {
      ctx.session.id = id;
      if (ctx.tool === 'codex') ctx.codexThread = id;
    }
  }
  // `wait` must show its answer when it ends, and every other command prints at the end too: flush once, in order.
  const code = await run(argv, ctx);
  if (out.length) process.stdout.write(`${out.join('\n')}\n`);
  return code;
}
