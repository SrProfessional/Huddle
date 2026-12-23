// Huddle: a new worktree starts with the packages another folder of the repo has installed (docs/design.md §16, Issue #576). The file system comes in as
// `fs` (Node's own) and the copies as `clone([[from, to], ...])`, which must share the disk (copy-on-write) or throw: this module never makes a plain copy.
//
// Only npm: it writes `node_modules/.package-lock.json`, the list of what it installed, at the end, so a complete install can be told from one that is not.

const LOCKS = ['npm-shrinkwrap.json', 'package-lock.json']; // npm reads the first one it finds
const OTHER_LOCKS = ['yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb'];
export const LOCK_FILES = [...LOCKS, ...OTHER_LOCKS];
const MARKER = '.package-lock.json';
export const TOOL_CACHES = new Set(['.cache', '.vite', '.vite-temp']); // in node_modules, but written by tools while they run: not packages
const RETIRED = /^\..+-[A-Za-z0-9]{8}$/; // where npm puts a package aside while it replaces it
const SCRIPTS = ['preinstall', 'install', 'postinstall', 'prepublish', 'preprepare', 'prepare', 'postprepare']; // of the project itself, run by `npm install`
/** npm runs the project's own scripts after it wrote its list, so a list this new may belong to an install that still runs. */
export const SCRIPTS_MS = 2 * 60 * 1000;
const CANNOT_CLONE = new Set(['ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'ENOTTY', 'EINVAL', 'EXDEV']);
const TEMP = /^\.huddle-packages-(\d+)-\w+$/; // the folder a copy is made in: the process that makes it, and a random part
const NAMED = 5; // how many folders the line names

const OSASCRIPT = '/usr/bin/osascript';
/** Reads pairs of paths from the standard input (each ends in a NUL) and calls the system's clonefile(2) on each. 1 is CLONE_NOFOLLOW. Nothing else. */
const MAC_SCRIPT = `ObjC.import('Foundation');
ObjC.bindFunction('clonefile', ['int', ['char *', 'char *', 'int']]);
function run() {
  const data = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
  const paths = $.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding).js.split('\\0');
  for (let i = 0; i + 1 < paths.length; i += 2) if ($.clonefile(paths[i], paths[i + 1], 1) !== 0) return 'failed ' + i / 2;
  return 'ok ' + (paths.length - 1) / 2;
}`;

/**
 * The `clone` of macOS. Node has no copy-on-write copy there (libuv answers ENOSYS, also on APFS), so the system's own clonefile makes it, through osascript:
 * it shares the disk or fails, and never makes a plain copy. `spawn` is Node's spawnSync. All the calls together get `limitMs`. An error with `final` says that
 * another try would not do better.
 */
export function macClone({ spawn, limitMs = 90 * 1000, clock = Date.now }) {
  const end = clock() + limitMs;
  const fail = (code, final) => { throw Object.assign(new Error(code), { code, final }); };
  return (pairs) => {
    const left = end - clock();
    if (left <= 0) fail('ETIMEDOUT', true);
    const input = pairs.flat().map((file) => `${file}\0`).join('');
    const r = spawn(OSASCRIPT, ['-l', 'JavaScript', '-e', MAC_SCRIPT], { input, timeout: Math.ceil(left), killSignal: 'SIGKILL', encoding: 'utf8', cwd: '/', windowsHide: true });
    if (r.error?.code === 'ETIMEDOUT') fail('ETIMEDOUT', true);
    const said = String(r.stdout ?? '').trim();
    if (!r.error && r.status === 0 && said === `ok ${pairs.length}`) return;
    if (!r.error && r.status === 0 && /^failed \d+$/.test(said)) fail('ENOTSUP', false);
    fail('NO_OSASCRIPT', true);
  };
}

/** The project folders among `files` (paths of git, relative to the worktree) that have a lock file: [{ dir ('' is the root), lock }], outer ones first. `lock` is null when only another package manager's is there. */
export function lockFolders(files) {
  const found = new Map();
  for (const file of files) {
    const parts = file.split('/');
    const name = parts.pop();
    if (!LOCK_FILES.includes(name) || parts.includes('node_modules')) continue;
    const dir = parts.join('/');
    found.set(dir, [...(found.get(dir) ?? []), name]);
  }
  const depth = (dir) => (dir ? dir.split('/').length : 0);
  return [...found].map(([dir, names]) => ({ dir, lock: LOCKS.find((l) => names.includes(l)) ?? null }))
    .sort((a, b) => depth(a.dir) - depth(b.dir) || (a.dir < b.dir ? -1 : 1));
}

/**
 * Why the install that npm described in `hidden` (node_modules/.package-lock.json) is not all of what `lock` asks for, or null when it is.
 * The same lock file next to it is not enough: a pull may have changed the file with no install after it. An optional
 * package may be missing: npm leaves out one for another system, or one that did not build here, and calls the install complete.
 */
export function installProblem(lock, hidden) {
  const wanted = lock?.packages;
  const have = hidden?.packages;
  if (!wanted || !have) return 'its install cannot be checked';
  for (const [key, w] of Object.entries(wanted)) {
    if (key === '') continue;
    const h = have[key];
    if (!h) {
      if (w.optional) continue;
      return 'its install is not complete';
    }
    const differs = (field) => w[field] !== undefined && h[field] !== undefined && w[field] !== h[field];
    if (w.version !== h.version || Boolean(w.link) !== Boolean(h.link) || differs('integrity') || (!w.integrity && differs('resolved'))) return 'its install is of another lock file';
  }
  return Object.keys(have).every((key) => wanted[key]) ? null : 'its install has packages that are not in the lock file';
}

/** The node_modules folders of one install, relative to the project: those of its workspaces, then its own. null when one is outside the project. */
export function packageFolders(packages) {
  const found = new Set();
  for (const key of Object.keys(packages)) {
    const parts = key.split('/');
    const at = parts.indexOf('node_modules');
    if (at < 0) continue;
    if (parts.includes('..') || parts[0] === '') return null;
    found.add(parts.slice(0, at + 1).join('/'));
  }
  found.delete('node_modules');
  return [...found].sort().concat('node_modules');
}

/** Which of the project folders `dirs` (a Set) the packages at `entry`, a path with a node_modules in it, belong to: the closest one above, or else the folder they are in. */
export function projectOf(entry, dirs) {
  const parts = entry.split('/');
  const own = parts.slice(0, parts.indexOf('node_modules'));
  for (let n = own.length; n >= 0; n--) if (dirs.has(own.slice(0, n).join('/'))) return own.slice(0, n).join('/');
  return own.join('/');
}

/** The scripts of the project itself that `npm install` runs after installing, and a reuse does not. */
export const installScripts = (pkg) => SCRIPTS.filter((s) => pkg?.scripts?.[s]);

/** The one line of the start of an Issue. */
export function packagesText(results) {
  if (!results.length) return 'Installed packages: no lock file in this project, so there is nothing to reuse.';
  const name = (r) => r.dir || 'the root folder';
  const some = (list, text) => `${list.slice(0, NAMED).map(text).join(', ')}${list.length > NAMED ? ` and ${list.length - NAMED} more` : ''}`;
  const of = (state) => results.filter((r) => r.state === state);
  const [reused, present, install] = [of('reused'), of('present'), of('install')];
  const silent = results.filter((r) => r.scripts?.length);
  return `Installed packages: ${[
    reused.length && `reused in ${some(reused, (r) => `${name(r)} (${r.count}, from ${r.from})`)}, sharing the disk`,
    present.length && `already installed in ${some(present, name)}`,
    install.length ? `still to install: ${some(install, (r) => `${name(r)} (${r.reason})`)}` : 'nothing to install',
    silent.length && `did not run here: ${some(silent, (r) => `${r.scripts.join(', ')} of ${name(r)}`)}`,
  ].filter(Boolean).join('; ')}.`;
}

/** A reason to leave this source alone; `rank` tells the most useful one to say when no source fits, and `final` that no other source can do better. */
class Refused extends Error {
  constructor(reason, rank, final = false) { super(reason); this.rank = rank; this.final = final; }
}
const refuse = (reason, rank = 2, final = false) => { throw new Refused(reason, rank, final); };
const FILLED = 'another session filled it first';
const CHANGED = 'its install changed during the copy';
/** What the person reads when the copy failed with `code`. */
const copyProblem = (code) => {
  if (code === 'NO_OSASCRIPT') return 'osascript, the macOS program that makes the copy, is missing or blocked';
  if (code === 'ETIMEDOUT') return 'the copy took too long';
  return CANNOT_CLONE.has(code) ? 'this computer cannot share files between these folders' : `they could not be copied: ${code ?? 'unknown error'}`;
};

/**
 * Fills each project folder of the worktree `target` that has no node_modules from the first of `sources` ([{ path, name }], other worktrees of the repo) with
 * the same lock file and a complete install of it. Returns [{ dir, state: 'reused' | 'present' | 'install', from, count, scripts, reason }]. Each
 * install is copied to a temporary folder in the project and renamed to its place when it is whole, so a node_modules is never there half filled; a copy that
 * cannot be finished is taken away, and one of a run that was killed goes with the next run. Nothing else changes. `now()` is the time in ms, `isAlive(pid)`
 * says whether a process of this computer runs. `moved`: the target was the folder of another Issue a moment ago (Issue #574), so what is installed there
 * came with it and the scripts of the project did not run for this one. `old` (only then): every `.../node_modules/` in it that git does not track. Packages of another lock file among
 * them give their place to the right ones when a source has those (Issue #586); a node_modules that is not in `old` is never touched.
 */
export function sharePackages({ target, sources, folders, fs, path, clone, now, pid, isAlive, moved = false, old = [] }) {
  const dirs = new Set(folders.map((f) => f.dir));
  const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
  const lstat = (file) => fs.lstatSync(file, { throwIfNoEntry: false });

  const remove = (folder) => { try { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5 }); } catch { /* a temporary folder left here is taken away by the next run */ } };
  /** The temporary folders of runs that were killed: only by our own name, and only when that process is gone. */
  const sweep = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const owner = e.isDirectory() && TEMP.exec(e.name)?.[1];
      if (owner && !isAlive(Number(owner))) remove(path.join(dir, e.name));
    }
  };

  /** The folder `rel` of the worktree `root`; refused when a link on the way leads somewhere else. */
  const inside = (root, rel) => {
    const real = path.join(fs.realpathSync.native(root), rel);
    if (fs.realpathSync.native(real) !== real) refuse('a folder on the way is a link');
    return real;
  };

  /** What is in the install at `project`: the entries to copy, the packages seen, and a signature that changes when an install touches it. */
  const list = (project, roots) => {
    const entries = [];
    const seen = new Set();
    const sign = [];
    // `packages`: the entries of this folder are packages (a node_modules or a scope in it)
    const walk = (rel, { packages, root }) => {
      const dir = path.join(project, rel);
      const stat = fs.lstatSync(dir);
      if (!stat.isDirectory()) refuse('its node_modules is a link');
      const found = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !(root && TOOL_CACHES.has(e.name))).sort((a, b) => (a.name < b.name ? -1 : 1));
      sign.push(rel, stat.ino, root ? '' : stat.mtimeMs, ...found.map((e) => e.name)); // a tool's cache changes the time of the root one
      entries.push({ rel, type: 'dir' });
      for (const e of found) {
        const at = `${rel}/${e.name}`;
        const isPackage = packages && !e.name.startsWith('.') && !e.name.startsWith('@') && (e.isDirectory() || e.isSymbolicLink());
        if (packages && RETIRED.test(e.name)) refuse('its install is not complete');
        if (isPackage) seen.add(at);
        if (isPackage && e.isDirectory() && !lstat(path.join(project, at, 'package.json'))?.isFile()) refuse('its install is not complete');
        if (e.isDirectory()) walk(at, { packages: packages ? e.name.startsWith('@') : e.name === 'node_modules' && seen.has(rel) });
        else if (e.isSymbolicLink()) {
          const link = fs.readlinkSync(path.join(project, at));
          if (path.isAbsolute(link)) refuse('it has a link with a full path'); // it would lead into the source
          entries.push({ rel: at, type: 'link', link });
        } else if (!e.isFile()) refuse('it has something that is not a file');
        else if (at !== `node_modules/${MARKER}`) entries.push({ rel: at, type: 'file' });
      }
    };
    for (const rel of roots) walk(rel, { packages: true, root: true });
    return { entries, seen, sign: JSON.stringify(sign) };
  };

  /** The node_modules of the project `dir` that may be replaced, relative to it, its own one first; none when git tracks something in one. */
  const replaceable = (dir) => {
    const own = old.filter((entry) => projectOf(entry, dirs) === dir).map((entry) => entry.slice(dir ? dir.length + 1 : 0).replace(/\/$/, ''));
    const whole = own.includes('node_modules') && own.every((rel) => rel.split('/').indexOf('node_modules') === rel.split('/').length - 1);
    return whole ? ['node_modules', ...own.filter((rel) => rel !== 'node_modules').sort()] : [];
  };

  /**
   * Copies the install of `source` to the project folder `to`. Returns how many packages it has; throws Refused when this source cannot be used. `was`: the node_modules
   * folders there that it replaces. They leave only when the copy is whole, and come back when it cannot take their place.
   */
  const reuse = (source, { dir, lock }, to, was) => {
    const theirs = path.join(source.path, dir);
    const lockFile = path.join(theirs, lock);
    if (!lstat(lockFile)?.isFile() || !lstat(path.join(theirs, 'node_modules'))) refuse('no other folder of this repo has them installed', 0);
    const from = inside(source.path, dir);
    const lockBytes = fs.readFileSync(lockFile);
    if (!lockBytes.equals(fs.readFileSync(path.join(to, lock)))) refuse('the other folders have them for another lock file', 1);
    const marker = path.join(from, 'node_modules', MARKER);
    const markerStat = lstat(marker);
    if (!markerStat?.isFile()) refuse('its install is not complete');
    if (installScripts(readJson(path.join(from, 'package.json'))).length && now() - markerStat.mtimeMs < SCRIPTS_MS) refuse('its install may still be running');
    const markerBytes = fs.readFileSync(marker);
    const hidden = readJson(marker);
    const problem = installProblem(readJson(lockFile), hidden);
    if (problem) refuse(problem);
    const roots = packageFolders(hidden.packages);
    if (!roots) refuse('it has packages outside the project');
    for (const rel of roots) { inside(from, path.dirname(rel)); inside(to, path.dirname(rel)); }
    const before = list(from, roots);
    const wanted = Object.keys(hidden.packages).filter((key) => key.includes('node_modules/'));
    if (wanted.length !== before.seen.size || !wanted.every((key) => before.seen.has(key))) refuse('its install is not complete');

    const filled = () => roots.some((rel) => !was.includes(rel) && lstat(path.join(to, rel)));
    if (filled()) refuse(FILLED, 3);
    const looks = () => JSON.stringify([...was, ...was.slice(0, 1).map((rel) => `${rel}/${MARKER}`)].map((rel) => { const s = lstat(path.join(to, rel)); return s ? [s.ino, s.mtimeMs] : null; }));
    const first = looks();
    const changed = () => {
      try { return list(from, roots).sign !== before.sign || !fs.readFileSync(lockFile).equals(lockBytes) || !fs.readFileSync(marker).equals(markerBytes); }
      catch { return true; } // an install at work: a package is aside, or gone
    };

    const placed = [];
    const aside = [];
    const temp = fs.mkdtempSync(path.join(to, `.huddle-packages-${pid}-`));
    try {
      fs.writeFileSync(path.join(temp, '.gitignore'), '*\n'); // git never sees this folder, also when the run is killed
      if (!shares.has(source.path)) clone([[marker, path.join(temp, 'probe')]]); // one file first: a disk that cannot share is known before any folder is made
      shares.add(source.path);
      for (const rel of roots) fs.mkdirSync(path.join(temp, path.dirname(rel)), { recursive: true });
      const files = [];
      for (const { rel, type, link } of before.entries) {
        const file = path.join(temp, rel);
        if (type === 'dir') fs.mkdirSync(file);
        else if (type === 'link') fs.symlinkSync(link, file);
        else files.push([path.join(from, rel), file]);
      }
      const copied = path.join(temp, 'node_modules', MARKER);
      clone([...files, [marker, copied]]);
      // An install that started meanwhile: the copy is worth nothing.
      if (changed()) refuse(CHANGED, 3);
      fs.utimesSync(copied, new Date(), new Date()); // npm trusts its list only when no package is newer
      if (looks() !== first) refuse(FILLED, 3); // an install that started there meanwhile
      const away = was.length ? fs.mkdtempSync(path.join(temp, '.old-')) : null; // a name that no workspace has
      for (const rel of was) { // the root one first: a run killed here leaves nothing that counts as installed
        const kept = path.join(away, String(aside.length));
        fs.renameSync(path.join(to, rel), kept);
        aside.push([kept, path.join(to, rel)]);
      }
      for (const rel of roots) { // the root one last: without it, nothing counts as installed
        fs.renameSync(path.join(temp, rel), path.join(to, rel));
        placed.push(rel);
      }
    } catch (e) {
      for (const rel of placed) fs.renameSync(path.join(to, rel), path.join(temp, rel)); // back, whole, and away with the rest
      for (const [kept, place] of aside.reverse()) fs.renameSync(kept, place);
      if (e instanceof Refused) throw e;
      if (filled()) refuse(FILLED, 3);
      if (!e.final && shares.has(source.path) && changed()) refuse(CHANGED, 3); // a file that went away, not a disk that cannot share
      refuse(copyProblem(e.code), 3, e.final);
    } finally {
      remove(temp);
    }
    return wanted.length;
  };

  const shares = new Set(); // the sources that shared one file with this folder
  let stopped = null; // why no other copy is tried in this run
  return folders.map((folder) => {
    const { dir, lock } = folder;
    if (!lock) return { dir, state: 'install', reason: 'Huddle reuses only what npm installed' };
    try {
      const to = inside(target, dir);
      sweep(to);
      const mine = path.join(to, 'node_modules');
      let was = [];
      let stays = null; // why the install that is there is not the right one
      if (lstat(mine)) {
        const problem = installProblem(readJson(path.join(to, lock)), readJson(path.join(mine, MARKER)));
        if (!problem) return { dir, state: 'present', scripts: moved ? installScripts(readJson(path.join(to, 'package.json'))) : [] };
        stays = /another lock file/.test(problem) ? 'the install that is there is of another lock file' : 'the install that is there is not complete';
        was = replaceable(dir);
        if (!was.length) return { dir, state: 'install', reason: stays };
      }
      let best = new Refused('no other folder of this repo has them installed', 0);
      for (const source of sources) {
        if (stopped) return { dir, state: 'install', reason: stays ?? stopped };
        try {
          const count = reuse(source, folder, to, was);
          return { dir, state: 'reused', from: source.name, count, scripts: installScripts(readJson(path.join(to, 'package.json'))) };
        } catch (e) {
          const why = e instanceof Refused ? e : new Refused(`the other folder could not be read: ${e.code ?? 'unknown error'}`, 2);
          if (why.rank > best.rank) best = why;
          if (why.final) stopped = why.message;
        }
      }
      return { dir, state: 'install', reason: stays ?? best.message };
    } catch (e) {
      return { dir, state: 'install', reason: e instanceof Refused ? e.message : `it could not be read: ${e.code ?? 'unknown error'}` };
    }
  });
}
