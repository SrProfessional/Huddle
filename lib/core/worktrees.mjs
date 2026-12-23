// Huddle: which worktrees are finished (docs/design.md §16). Pure logic: git and the file system come in as plain functions, so it runs the same
// on Windows, macOS and Linux and tests need no process.

/** A worktree must be untouched this long before it can be removed: a branch just made from main is clean and «merged» too. Only `mergedReview` skips it. */
export const GRACE_MS = 24 * 3600 * 1000;
/** Issue #574: how many finished folders wait for the next Issue when the person chose no limit. */
const KEPT_WITHOUT_LIMIT = 5;
/** The reason of a worktree that is not in a folder of Huddle: it never counts as the folder of an Issue. */
export const OUTSIDE = 'outside the Claude Code and Codex worktree directories';
export const MISSING = 'its folder is missing (git worktree prune clears it)';

/** The entries of `git worktree list --porcelain`: { path, head, branch (null when detached), detached, locked, bare, prunable }. */
export function parseWorktrees(text) {
  const list = [];
  let current = null;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (line.startsWith('worktree ')) {
      current = { path: line.slice('worktree '.length), head: null, branch: null, detached: false, locked: false, bare: false, prunable: false };
      list.push(current);
    } else if (current) {
      if (line.startsWith('HEAD ')) current.head = line.slice('HEAD '.length);
      else if (line.startsWith('branch ')) current.branch = line.slice('branch '.length).replace(/^refs\/heads\//, '');
      else if (line === 'detached') current.detached = true;
      else if (line === 'bare') current.bare = true;
      else if (line === 'locked' || line.startsWith('locked ')) current.locked = true;
      else if (line === 'prunable' || line.startsWith('prunable ')) current.prunable = true;
    }
  }
  return list;
}

/**
 * The entries of `git ls-files -v -s -z`: { path, mode, oid, hidden }. `hidden`: marked skip-worktree or assume-unchanged, so `git status` never says it was
 * edited. A line that does not fit throws: the caller keeps the folder.
 */
export function parseIndex(text) {
  return String(text ?? '').split('\0').filter(Boolean).map((line) => {
    const m = /^([A-Za-z?]) (\d{6}) ([0-9a-f]{40,64}) \d\t([^]+)$/.exec(line);
    if (!m) throw new Error('git ls-files gave a line that cannot be read');
    return { path: m[4], mode: m[2], oid: m[3], hidden: m[1] === 'S' || m[1] !== m[1].toUpperCase() };
  });
}

/**
 * One form for a path, to compare what git prints (`D:/x`) with what Node gives (`D:\x`): forward slashes, no trailing slash, and lower case on
 * Windows and macOS, whose default file systems ignore case. Linux keeps the case.
 */
export function normalizePath(p, { platform = process.platform } = {}) {
  let n = String(p).replaceAll('\\', '/');
  if (n.length > 1) n = n.replace(/\/+$/, '');
  return platform === 'win32' || platform === 'darwin' ? n.toLowerCase() : n;
}

/**
 * Decides every worktree but the main one (the first entry). Returns [{ path, remove, reason }]; `reason` says why a worktree stays.
 *   worktrees   parseWorktrees() of the repo; the first is the main worktree
 *   cwd         where the command runs: that worktree stays
 *   codexRoot   the configured Codex worktrees directory, when known
 *   platform    process.platform
 *   canonical   path -> real path (fs.realpathSync, falling back to the path itself); default: as is
 *   baseFound   false when no default branch could be resolved: then nothing is removed
 *   folderExists(worktree)  whether its folder is still there; default: what git says (not prunable). A worktree with another one inside stays: deleting
 *                           it would delete the inner one too, and git does not say so when the folder of the inner one is ignored.
 *   only        decide only the worktree at this path; `worktrees` is still the whole list, so the ones inside it are seen
 *   isClean(path), hasProtectedIgnored(path), isMerged(head), touchedAt(path) -> ms | null, now (ms)
 *   mergedReview(worktree)  Issue #566: true when its branch's PR/MR was merged at exactly this HEAD and no live session works in it: it goes without the
 *                           24 hours. A text says why it stays although it was merged; false (the default) leaves it to the rules above. It is asked
 *                           only about a clean worktree on a branch whose last touch is known, that those rules would keep.
 *   localOnly(path)         Issue #577: a text naming the files in it that exist nowhere else and `isClean` does not see, or null. It reads the folder, so it
 *                           is asked last, only about a worktree that would go: its text is always the reason that is said.
 * A folder is in `.claude/worktrees/` when it is directly under it, or when its path there is the name of its branch (`fix/login`).
 * The cheap checks come first, so git is not asked about a worktree that stays anyway.
 */
export function planClean({ worktrees, cwd, codexRoot, platform = process.platform, canonical = (p) => p, baseFound, isClean,
  hasProtectedIgnored = () => false, isMerged, mergedReview = () => false, localOnly = () => null, folderExists = (w) => !w.prunable, only = null, touchedAt, now }) {
  const lexical = (p) => normalizePath(p, { platform });
  const norm = (p) => lexical(canonical(p));
  const [main] = worktrees;
  if (!main) return [];
  const codexBase = codexRoot && `${norm(codexRoot)}/`;
  const codexAlias = codexRoot && `${lexical(codexRoot)}/`;
  const here = norm(cwd);
  const inside = (child, parent) => child === parent || child.startsWith(parent.endsWith('/') ? parent : `${parent}/`);
  const places = worktrees.map((w) => ({ w, at: norm(w.path) }));
  const bases = places.map(({ at }) => `${at}/.claude/worktrees/`); // of every worktree: a session inside one may have made another in its folder
  return places.slice(1).filter(({ w }) => only === null || w.path === only).map(({ w, at }) => {
    const keep = (reason) => ({ path: w.path, remove: false, reason });
    if (w.bare) return keep('bare');
    const inClaude = bases.some((base) => at.startsWith(base) && (!at.slice(base.length).includes('/') || at.slice(base.length) === lexical(w.branch ?? '')));
    const raw = lexical(w.path);
    const rawBase = codexBase && [codexAlias, codexBase].find((root) => raw.startsWith(root));
    const inCodex = rawBase && at === codexBase + raw.slice(rawBase.length) && at !== codexBase;
    if (!inClaude && !inCodex) return keep(OUTSIDE);
    if (inside(here, at)) return keep('current worktree');
    if (w.locked) return keep('locked');
    if (w.prunable) return keep(MISSING);
    const inner = places.find((other) => other.w !== w && other.at.startsWith(`${at}/`) && folderExists(other.w));
    if (inner) return keep(`another worktree is inside it: ${inner.w.path}`);
    if (!baseFound) return keep('default branch not found, so nothing can be called merged');
    const go = () => { const local = localOnly(w.path); return local ? keep(local) : { path: w.path, remove: true }; };
    const touched = touchedAt(w.path);
    const known = touched !== null && touched !== undefined;
    const recent = !known || now - touched < GRACE_MS;
    const why = (reason) => keep(recent ? 'touched less than 24 hours ago' : reason);
    const mayGoEarly = known && Boolean(w.branch && w.head);
    if (recent && !mayGoEarly) return why();
    if (!isClean(w.path)) return why('uncommitted changes');
    if (inCodex && hasProtectedIgnored(w.path)) return why('ignored local files or unknown ignore status');
    if (!recent && w.head && isMerged(w.head)) return go();
    const early = mayGoEarly && mergedReview(w);
    if (early === true) return go();
    return early ? keep(early) : why('not merged');
  });
}

/**
 * Issue #574: which finished folders stay on the disk for the next Issue: the paths, a Set. `finished`: [{ path, at }], `at` when it was finished (ms); `active`: how
 * many other folders of Issues there are; `limit`: the number of `huddle limit`, null for none; `low`: the disk is almost full, so none stays. The newest ones
 * stay, for 24 hours, and never more than fit in the limit next to the active ones.
 */
export function keptForNext({ finished, active, limit, low, now }) {
  const room = low ? 0 : limit === null ? KEPT_WITHOUT_LIMIT : Math.max(0, limit - active);
  return new Set(finished.filter((f) => now - f.at < GRACE_MS).sort((a, b) => b.at - a.at).slice(0, room).map((f) => f.path));
}

/**
 * Issue #574: what `git ls-files -o --directory` lists (`others`: every file and folder that git does not track, ignored or not) in two parts: `packages`, the
 * installed packages of a project folder that git tracks, and `leftovers`, all the rest. `tracked` is the Set of the tracked paths. A `node_modules` that is a link
 * (git lists it with no final slash) or that belongs to a build is a leftover.
 */
export function splitOthers(others, tracked) {
  const isPackages = (entry) => {
    const parts = entry.split('/');
    const at = parts.indexOf('node_modules');
    return at >= 0 && at < parts.length - 1 && tracked.has([...parts.slice(0, at), 'package.json'].join('/'));
  };
  return { packages: others.filter(isPackages), leftovers: others.filter((entry) => !isPackages(entry)) };
}
