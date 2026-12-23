// Issue #574, docs/design.md §16: `huddle worktree <branch>` gives an Issue the folder of a finished one, and `huddle clean` keeps a few of those. The risk is
// to lose work or to pass one Issue's files to the next, so nearly everything here is real git and real files in a temporary folder. The platform is a fake.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { run, labelsFiles } from '../../lib/cli/run.mjs';
import { realContext } from '../../lib/cli/main.mjs';
import { lockFolders, sharePackages } from '../../lib/core/packages.mjs';
import { collectUsage, projectFolder } from '../../lib/usage/index.mjs';
import { CONFIG } from './harness.mjs';

const WINDOWS = process.platform === 'win32';
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const SECRET = 'FAKE_KEY=not-a-real-value';
const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
const dep = (version = '1.0.0') => ({ version, integrity: `sha512-${version}` });
const DEPS = { 'node_modules/a': dep(), 'node_modules/b': dep() };
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const has = (...p) => fs.existsSync(path.join(...p));
const disk = (gb) => () => ({ blocks: 1e9, bavail: (gb * 1e9) / 4096, bsize: 4096 });

/** Every path under `dir` with its content or link: to see that nothing changed. The `.git` file of a worktree counts too. */
const snapshot = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).map((e) => {
  const f = path.join(e.parentPath, e.name);
  return `${path.relative(dir, f)} ${e.isSymbolicLink() ? fs.readlinkSync(f) : e.isFile() ? read(f) : ''}`;
}).sort();

const put = (root, rel, text = 'x') => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
const lock = (packages) => json({ lockfileVersion: 3, packages: { '': { name: 'app' }, ...packages } });
const install = (root, dir = '', packages = DEPS) => {
  for (const key of Object.keys(packages)) { put(root, path.join(dir, key, 'index.js'), `// ${key}\n`); put(root, path.join(dir, key, 'package.json'), '{}'); }
  put(root, path.join(dir, 'node_modules/.package-lock.json'), json({ lockfileVersion: 3, packages }));
};
const newFolder = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'hw-')));
const remove = (dir) => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
// The git of the tests and the one of Huddle, which runs in this process, never read the settings of the machine: with core.autocrlf=true, the default of Git for
// Windows, only Huddle's converted the line endings, so each saw edits that the other did not. No real computer has that (Issue #599).
const SETTINGS = newFolder();
process.env.GIT_CONFIG_GLOBAL = put(SETTINGS, 'empty.gitconfig', '');
process.env.GIT_CONFIG_NOSYSTEM = '1';
test.after(() => remove(SETTINGS));
const gitIn = () => {
  const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };
  return (cwd, ...args) => { const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' }); assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
};

/** The repo every test starts from, made once and copied: an origin and a main checkout, both with one commit. */
let template = null;
function makeTemplate() {
  const tmp = newFolder();
  const git = gitIn();
  const app = path.join(tmp, 'app');
  for (const d of ['o.git', 'app', 't', 'shared']) fs.mkdirSync(path.join(tmp, d));
  git(path.join(tmp, 'o.git'), 'init', '--bare', '-b', 'main');
  git(app, 'init', '-b', 'main');
  fs.appendFileSync(path.join(app, '.git', 'config'), '[maintenance]\n\tauto = false\n[gc]\n\tauto = 0\n'); // nothing of git runs behind a test
  put(app, 'huddle.json', JSON.stringify(CONFIG));
  put(app, '.gitignore', 'node_modules\ndist/\n.env*\n*.log\n.claude/worktrees/\n');
  for (const dir of ['', 'web/']) { put(app, `${dir}package.json`, '{}'); put(app, `${dir}package-lock.json`, lock(DEPS)); }
  git(app, 'add', '-A');
  git(app, 'commit', '-m', 'first');
  git(app, 'remote', 'add', 'origin', '../o.git');
  git(app, 'push', '-u', 'origin', 'main');
  put(tmp, 'o.git/objects/info/alternates', '../../app/.git/objects\n'); // so a push is only a new sha in a file: this file makes many
  return tmp;
}
test.after(() => { if (template) remove(template); });

/** A throwaway repo with an origin, a main checkout and a fake platform. Everything, also ~/.huddle, is in one temporary folder. */
async function inRepo(fn, config = CONFIG) {
  template ??= makeTemplate();
  const tmp = newFolder();
  try {
    fs.cpSync(template, tmp, { recursive: true });
    const git = gitIn();
    const app = path.join(tmp, 'app');
    const shared = path.join(tmp, 'shared');
    if (config !== CONFIG) { put(app, 'huddle.json', JSON.stringify(config)); git(app, 'commit', '-am', 'config'); git(app, 'push', 'origin', 'main'); }

    const at = (name) => path.join(app, '.claude', 'worktrees', name);
    const reviews = [];
    const tip = (name) => read(app, '.git/refs/heads', name).trim();
    const pushMain = () => { for (const ref of ['o.git/refs/heads/main', 'app/.git/refs/remotes/origin/main']) put(tmp, ref, `${tip('main')}\n`); };
    const touch = (dir, ago) => { const t = new Date(Date.now() - ago); fs.utimesSync(path.join(read(dir, '.git').replace('gitdir: ', '').trim(), 'logs', 'HEAD'), t, t); };
    /** A folder with one commit on its own branch, packages installed. */
    const work = (name, { dir = at(name), files = {} } = {}) => {
      git(app, 'worktree', 'add', '-b', name, dir, 'main');
      for (const [rel, text] of Object.entries({ [`${name.replaceAll('/', '-')}.txt`]: name, ...files })) put(dir, rel, text);
      git(dir, 'add', '-f', '-A');
      git(dir, 'commit', '-m', name);
      install(dir); install(dir, 'web');
      return dir;
    };
    /** Its PR is merged, `merged` ms ago, at the head it has now; the folder was last touched `ago` ms ago. */
    const merge = (name, { dir = at(name), ago = 2 * HOUR, merged = HOUR } = {}) => {
      git(app, 'merge', '--no-ff', '-m', `merge ${name}`, name);
      pushMain();
      reviews.unshift({ number: reviews.length + 1, base: 'main', head: name, body: `Closes #${reviews.length + 101}`, sha: tip(name), mergedAt: merged === null ? null : new Date(Date.now() - merged).toISOString() });
      touch(dir, ago);
      return dir;
    };
    const finish = (name, opts = {}) => { work(name, opts); return merge(name, opts); };
    const started = [];
    const out = [];
    const err = [];
    const context = (cwd = app) => Object.assign(realContext(cwd, out), {
      err: (s) => err.push(s), tempRoot: path.join(tmp, 't'), sharedDir: shared, updateCachePath: path.join(shared, 'huddle-update.json'), codexWorktrees: path.join(tmp, 'codex'),
      session: { tool: 'claude', id: null }, bootTime: () => 0, hardware: () => ({ cores: 8, memory: 64 * 1024 ** 3 }), statfs: disk(100), loadAverage: () => [1], availableMemory: () => 32 * 1024 ** 3,
      platform: WINDOWS ? 'win32' : 'linux', cloneFile: (from, to) => fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL),
      startDetached: (args) => { started.push(args); return 1; }, startClean: () => { throw new Error('not from here'); }, sleep: () => new Promise((r) => { setTimeout(r, 5); }),
      createPlatform: async () => ({ mergedReviews: async (base) => reviews.filter((r) => r.base === base), reviewHead: async (n) => reviews.find((r) => r.number === n).sha, issueState: async () => ({ open: false }) }),
    });
    const command = async (args, { cwd, change = () => {} } = {}) => {
      out.length = 0; err.length = 0;
      const ctx = context(cwd);
      change(ctx);
      const code = await run(args, ctx);
      const text = [...out, ...err].join('\n');
      assert.ok(!text.includes('FAKE_KEY'), 'the content of a file is never said');
      return { code, text, lines: out.join('\n').split('\n') };
    };
    const ask = async (branch, opts) => { const r = await command(['worktree', branch], opts); assert.equal(r.code, 0, r.text); return r; };
    const clean = async (opts = {}) => { const r = await command(['clean', ...(opts.args ?? [])], opts); assert.equal(r.code, 0, r.text); return r; };
    const limit = (n) => put(shared, 'limit.json', JSON.stringify({ limit: n }));
    const folders = () => git(app, 'worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).slice(1).map((l) => path.basename(l)).sort();
    await fn({ tmp, app, shared, git, put, lock, install, at, work, merge, finish, touch, reviews, started, context, command, ask, clean, limit, folders });
  } finally { remove(tmp); }
}

/** The new folder has nothing but the files of the base and, when `packages`, what is installed. */
function onlyTheBase({ app, git }, dir, branch, base = 'origin/main') {
  assert.equal(git(dir, 'symbolic-ref', '--short', 'HEAD'), branch);
  assert.equal(git(dir, 'rev-parse', 'HEAD'), git(app, 'rev-parse', base), 'it starts from the up-to-date base');
  assert.equal(git(dir, 'status', '--porcelain'), '');
  const others = git(dir, 'ls-files', '-o', '--directory').split('\n').filter(Boolean);
  assert.deepEqual(others.filter((f) => !/^(web\/)?node_modules\/$/.test(f)), [], 'nothing of the previous Issue');
}

// --- what must never happen: work lost, or one Issue's files in the next one's folder ------------------------------------------------------

/** What keeps a merged folder from being reused: each changes it after its merge. `keeps`: `clean` must keep it too; `both`: also as a folder of three days ago. */
const NEVER = {
  'a head that moved after the merge': { keeps: true, both: true, change: ({ git, put }, dir) => { put(dir, 'more.txt'); git(dir, 'add', '-A'); git(dir, 'commit', '-m', 'not pushed'); } },
  'an uncommitted change': { keeps: true, change: ({ put }, dir) => put(dir, 'web/package.json', '{"a":1}') },
  'a staged change': { keeps: true, change: ({ git, put }, dir) => { put(dir, 'staged.txt'); git(dir, 'add', 'staged.txt'); } },
  'an untracked file': { keeps: true, both: true, change: ({ put }, dir) => put(dir, 'notes/idea.txt') },
  'an environment file found nowhere else': { keeps: true, both: true, change: ({ put }, dir) => put(dir, 'web/.env.local', SECRET) },
  'an environment file that differs from the main checkout\'s': { keeps: true, change: ({ app, put }, dir) => { put(app, '.env', 'FAKE_KEY=other'); put(dir, '.env', SECRET); } },
  'an edit hidden from git status': { keeps: true, both: true, change: ({ git, put }, dir) => { git(dir, 'update-index', '--skip-worktree', 'huddle.json'); put(dir, 'huddle.json', '{}'); } },
  'a file hidden from git status, not edited: the next edit of it would not be seen': { change: ({ git }, dir) => git(dir, 'update-index', '--assume-unchanged', 'huddle.json') },
  'a merge that is not finished': { change: ({ git, put }, dir) => put(git(dir, 'rev-parse', '--absolute-git-dir'), 'MERGE_HEAD', `${git(dir, 'rev-parse', 'HEAD')}\n`) },
  'a lock of the person': { keeps: true, change: ({ app, git }, dir) => git(app, 'worktree', 'lock', dir) },
  'a detached head': { change: ({ git, touch }, dir) => { git(dir, 'checkout', '--detach'); touch(dir, 2 * HOUR); } },
  'another worktree inside it': { keeps: true, change: ({ git, put }, dir) => { git(dir, 'worktree', 'add', '-b', `inner-${path.basename(dir)}`, '.claude/worktrees/inner', 'main'); put(dir, '.claude/worktrees/inner/work.txt', 'not committed'); } },
};
test('never reused, whatever its age: a merged folder that still has something of its own', () => inRepo(async (repo) => {
  const cases = Object.entries(NEVER).flatMap(([why, { change, keeps, both }], i) => (both ? [2 * HOUR, 72 * HOUR] : [2 * HOUR]).map((ago) => {
    const dir = repo.finish(`old${i}h${ago / HOUR}`, { ago });
    change(repo, dir);
    repo.touch(dir, ago);
    return { why: `${why}, ${ago / HOUR} hours old`, dir, keeps, before: snapshot(dir) };
  }));
  const { text } = await repo.ask('next');
  for (const { why, dir, before } of cases) { assert.ok(has(dir), `${why}: ${text}`); assert.deepEqual(snapshot(dir), before, why); }
  assert.match(text, /^Folder: new /);
  assert.doesNotMatch(text, /was reused/, 'none of them was even tried');
  onlyTheBase(repo, repo.at('next'), 'next');
  const cleaned = await repo.clean();
  for (const { why, dir, before } of cases.filter((c) => c.keeps)) { assert.ok(has(dir), `${why}: ${cleaned.text}`); assert.deepEqual(snapshot(dir), before, why); }
}));

test('never reused: a folder whose PR/MR was not merged, also when git calls it merged', () => inRepo(async (repo) => {
  repo.work('open');
  repo.git(repo.app, 'worktree', 'add', '-b', 'fresh', repo.at('fresh'), 'main'); // an ancestor of the base and clean: a session is about to start in it
  repo.reviews.push({ number: 9, base: 'main', head: 'fresh', body: 'Closes #9', sha: 'f'.repeat(40), mergedAt: new Date(Date.now() - HOUR).toISOString() }); // an older PR of a branch with that name
  for (const n of ['open', 'fresh']) repo.touch(repo.at(n), 72 * HOUR);
  assert.match((await repo.ask('next')).text, /^Folder: new /);
  assert.deepEqual(repo.folders(), ['fresh', 'next', 'open']);
  // The platform does not answer: nobody can tell what was merged.
  repo.finish('old');
  const offline = await repo.ask('later', { change: (ctx) => { ctx.createPlatform = async () => { throw new Error('offline'); }; } });
  assert.match(offline.text, /^Folder: new /);
  assert.ok(has(repo.at('old')));
}));

test('never reused: a folder of Codex\'s own worktrees', () => inRepo(async (repo) => {
  const dir = path.join(repo.tmp, 'codex', 'ab12', 'app');
  repo.finish('old', { dir });
  fs.rmSync(path.join(dir, 'web/node_modules'), { recursive: true }); // it would keep the folder by the older rule of Codex
  assert.match((await repo.ask('next')).text, /^Folder: new /);
  assert.ok(has(dir, 'old.txt'));
}));

test('never reused: a folder with a live session in it', () => inRepo(async (repo) => {
  const { app, shared, context, touch, reviews } = repo;
  const dir = repo.finish('old');
  const issue = 101;
  const files = labelsFiles({ ...context(), root: app });
  const isNew = async (name, opts) => { assert.match((await repo.ask(name, opts)).text, /^Folder: new /, name); assert.ok(has(dir, 'old.txt'), name); };
  await isNew('inside', { cwd: dir }); // the folder this command runs in
  touch(dir, 5 * MINUTE); reviews[0].mergedAt = new Date(Date.now() - MINUTE).toISOString();
  await isNew('recent');
  touch(dir, 2 * HOUR); reviews[0].mergedAt = new Date(Date.now() - HOUR).toISOString();
  fs.writeFileSync(files.waitBeats, JSON.stringify({ [issue]: { at: Date.now(), pid: process.pid } }));
  await isNew('waiting');
  fs.rmSync(files.waitBeats);
  fs.writeFileSync(files.workers, JSON.stringify({ [issue]: { session: 'other', tool: 'codex', at: Date.now() - MINUTE } }));
  await isNew('marked', { change: (ctx) => { ctx.session.id = 'mine'; } });
  fs.rmSync(files.workers);
  touch(dir, 30 * MINUTE); // checked out again after its merge: the Issue was taken up again and nothing is committed yet
  await isNew('again');
  touch(dir, 2 * HOUR);
  assert.match((await repo.ask('free')).text, /^Folder: reused /);
  assert.ok(fs.readdirSync(shared).every((f) => !f.endsWith('.lock')), 'no lock is left');
}));

test('a change that arrives between the check and the move goes back whole, and the Issue gets a new folder', () => inRepo(async (repo) => {
  const dir = repo.finish('old');
  repo.put(dir, 'dist/app.js', 'built');
  for (const [i, late] of [(d) => repo.put(d, 'late.txt', 'work'), (d) => repo.put(d, '.env', SECRET), (d) => { repo.put(d, 'c.txt', 'c'); repo.git(d, 'add', '-A'); repo.git(d, 'commit', '-m', 'late'); }].entries()) {
    let before;
    const { text } = await repo.ask(`next${i}`, { change: (ctx) => {
      const { git } = ctx;
      ctx.git = (a, o) => { if (a[1] === 'move' && !before) { late(dir); before = snapshot(dir); } return git(a, o); };
    } });
    assert.match(text, /^Folder: new .*old/, text);
    assert.deepEqual(snapshot(dir), before, 'nothing in it was touched');
    onlyTheBase(repo, repo.at(`next${i}`), `next${i}`);
    for (const f of ['late.txt', '.env']) fs.rmSync(path.join(dir, f), { force: true });
  }
}));

test('two sessions that ask at the same time never get the same folder', () => inRepo(async (repo) => {
  const { app, at, put, context, folders } = repo;
  const names = ['n1', 'n2', 'n3'];
  put(repo.finish('old'), 'old.log', 'log');
  const outs = await Promise.all(names.map(async (n) => {
    const ctx = context(); const lines = [];
    ctx.out = (s) => lines.push(s);
    const { rm } = ctx;
    ctx.rm = async (d) => { await new Promise((r) => { setTimeout(r, 30); }); return rm(d); };
    assert.equal(await run(['worktree', n], ctx), 0);
    return lines.join('\n');
  }));
  assert.equal(outs.filter((t) => /^Folder: reused /.test(t)).length, 1, outs.join('\n'));
  assert.deepEqual(folders(), names);
  for (const n of names) onlyTheBase(repo, at(n), n);
  assert.ok(!has(app, '.claude/worktrees/old'));
}));

test('two real processes at the same time: each gets its own folder', () => inRepo(async (repo) => {
  const { tmp, app, shared, put, reviews, folders, at } = repo;
  for (const n of ['a', 'b']) repo.finish(n);
  const url = (rel) => JSON.stringify(pathToFileURL(path.resolve(import.meta.dirname, '../..', rel)).href);
  const script = put(tmp, 'ask.mjs', `import { run } from ${url('lib/cli/run.mjs')};
import { realContext } from ${url('lib/cli/main.mjs')};
const reviews = ${JSON.stringify(reviews)};
const out = [];
const shared = ${JSON.stringify(shared)};
const code = await run(['worktree', process.argv[2]], Object.assign(realContext(process.cwd(), out), { sharedDir: shared, updateCachePath: shared + '/u.json', session: { tool: 'claude', id: null }, startDetached: () => 1,
  createPlatform: async () => ({ mergedReviews: async () => reviews, reviewHead: async (n) => reviews.find((r) => r.number === n).sha }) }));
console.log(out.join('\\n'));
process.exitCode = code;`);
  const names = ['p1', 'p2', 'p3', 'p4'];
  const texts = await Promise.all(names.map(async (n) => {
    const child = spawn(process.execPath, [script, n], { cwd: app, stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    child.stdout.on('data', (d) => { text += d; });
    const [code] = await once(child, 'close');
    assert.equal(code, 0, text);
    return text;
  }));
  assert.equal(texts.filter((t) => t.startsWith('Folder: reused ')).length, 2, texts.join('\n'));
  assert.deepEqual(folders(), names);
  for (const n of names) onlyTheBase(repo, at(n), n);
}));

test('a folder that clean is deleting, or another session is taking, is left alone; a lock of a dead process is not', () => inRepo(async (repo) => {
  const { shared, app, finish } = repo;
  const dir = finish('old');
  let file;
  await repo.ask('probe', { change: (ctx) => { const { createExclusive } = ctx; ctx.createExclusive = (f, t) => { file ??= f; return createExclusive(f, t); }; } });
  assert.ok(file.startsWith(shared));
  repo.git(app, 'worktree', 'move', repo.at('probe'), repo.at('probe2'));
  finish('old2');
  fs.writeFileSync(file, JSON.stringify({ pid: process.pid, at: Date.now() }));
  assert.match((await repo.ask('busy')).text, /^Folder: new .*another session/);
  assert.match((await repo.clean({ change: (ctx) => { ctx.statfs = disk(1); } })).text, /old2: another session/);
  assert.ok(has(repo.at('old2'), 'old2.txt'));
  fs.writeFileSync(file, JSON.stringify({ pid: 99999999, at: Date.now() }));
  assert.match((await repo.ask('free')).text, /^Folder: reused /);
  assert.ok(!has(file) && !has(dir));
  // A shared folder that cannot be written: no lock, so nothing is taken.
  finish('old3');
  assert.match((await repo.ask('nolock', { change: (ctx) => { ctx.createExclusive = () => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); }; } })).text, /^Folder: new /);
  assert.ok(has(repo.at('old3'), 'old3.txt'));
}));

// --- when something fails -----------------------------------------------------------------------------------------------------------------

test('a move that fails leaves the folder as it was, and the Issue gets a new one', () => inRepo(async (repo) => {
  const dir = repo.finish('old');
  repo.put(dir, 'dist/app.js', 'built');
  const before = snapshot(dir);
  const { text } = await repo.ask('next', { change: (ctx) => {
    const { git } = ctx;
    ctx.git = (a, o) => { if (a[1] === 'move') throw new Error('fatal: failed to move: Permission denied\nmore'); return git(a, o); };
  } });
  assert.match(text, /^Folder: new .*old could not be moved: fatal: failed to move: Permission denied/);
  assert.deepEqual(snapshot(dir), before);
  assert.equal(repo.git(dir, 'symbolic-ref', '--short', 'HEAD'), 'old');
  onlyTheBase(repo, repo.at('next'), 'next');
}));

test('a move that the system really refuses', { skip: (WINDOWS || process.getuid?.() === 0) && 'needs folder permissions' }, () => inRepo(async (repo) => {
  const dir = repo.finish('old');
  const before = snapshot(dir);
  fs.mkdirSync(repo.at('feat'));
  fs.chmodSync(path.dirname(dir), 0o555);
  try { assert.match((await repo.ask('feat/next')).text, /^Folder: new .*old could not be moved/); } finally { fs.chmodSync(path.dirname(dir), 0o755); }
  assert.deepEqual(snapshot(dir), before);
  onlyTheBase(repo, repo.at('feat/next'), 'feat/next');
}));

for (const [why, broken] of Object.entries({
  'its old files cannot be deleted': (ctx) => { ctx.rm = async () => { throw Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' }); }; },
  'something stays behind although the deletion said nothing': (ctx) => { ctx.rm = async () => {}; },
  'git cannot switch it to the new branch': (ctx) => { const { git } = ctx; ctx.git = (a, o) => { if (a[0] === 'switch' && a.includes('next')) throw new Error('fatal: no'); return git(a, o); }; },
})) {
  test(`when ${why}, the folder goes back to its place and branch, and the Issue gets a new one`, () => inRepo(async (repo) => {
    const dir = repo.finish('old');
    repo.put(dir, 'dist/app.js', 'built');
    const { text } = await repo.ask('next', { change: broken });
    assert.match(text, /^Folder: new .*old/);
    assert.deepEqual(repo.folders(), ['next', 'old']);
    assert.equal(repo.git(dir, 'symbolic-ref', '--short', 'HEAD'), 'old');
    assert.equal(repo.git(dir, 'status', '--porcelain'), '');
    onlyTheBase(repo, repo.at('next'), 'next');
    assert.ok(!has(repo.at('next'), 'dist'));
  }));
}

test('a run that was killed after the move is taken up again by the next one', () => inRepo(async (repo) => {
  repo.finish('old');
  repo.git(repo.app, 'worktree', 'move', repo.at('old'), repo.at('next'));
  repo.put(repo.at('next'), 'dist/app.js', 'built');
  assert.match((await repo.ask('next')).text, /^Folder: reused /);
  assert.deepEqual(repo.folders(), ['next']);
  onlyTheBase(repo, repo.at('next'), 'next');
}));

test('a hook of the project that fails after git switched the branch does not fail the Issue', { skip: WINDOWS && 'a shell script' }, () => inRepo(async (repo) => {
  fs.chmodSync(repo.put(repo.app, '.git/hooks/post-checkout', '#!/bin/sh\nexit 1\n'), 0o755);
  assert.match((await repo.ask('one')).text, /^Folder: new /);
  onlyTheBase(repo, repo.at('one'), 'one');
  fs.rmSync(path.join(repo.app, '.git/hooks/post-checkout'));
  repo.finish('old');
  fs.chmodSync(repo.put(repo.app, '.git/hooks/post-checkout', '#!/bin/sh\nexit 1\n'), 0o755);
  assert.match((await repo.ask('two')).text, /^Folder: reused /);
  onlyTheBase(repo, repo.at('two'), 'two');
}));

// --- the switch: from there on the folder is not as it was, and a failure or a kill must neither lose it nor hand it over half made ---------------

/** The base moves on after `old` was finished: the switch has a file to change, one to write in a new folder and one to delete. */
function moveBase({ app, git, put }) {
  put(app, 'big.bin', 'new '.repeat(5000)); put(app, 'fresh/new.txt', 'new');
  git(app, 'rm', '-q', 'gone.txt');
  git(app, 'add', '-A'); git(app, 'commit', '-m', 'later'); git(app, 'push', 'origin', 'main');
}
const finishOld = (repo) => repo.finish('old', { files: { 'big.bin': 'old '.repeat(5000), 'gone.txt': 'gone' } });
const isSwitch = (a, branch) => a.includes('switch') && a.includes(branch) && !a.includes('--discard-changes');
const isWayBack = (a) => a.includes('--discard-changes') || a.includes('reset') || a.includes('restore');
const adminOf = (dir) => read(dir, '.git').replace('gitdir: ', '').trim();
const noteFile = (dir) => path.join(adminOf(dir), 'huddle-reuse.json');
const isAsItWas = (repo, dir, before) => {
  assert.deepEqual(snapshot(dir), before);
  assert.equal(repo.git(dir, 'symbolic-ref', 'HEAD'), 'refs/heads/old');
  assert.equal(repo.git(dir, 'status', '--porcelain'), '');
  assert.ok(!has(noteFile(dir)));
};
/** A `git switch` to `branch` that leaves the tree half made, as a full disk does. */
const FULL = {
  'after HEAD moved': (dir, real) => { real(); fs.writeFileSync(path.join(dir, 'big.bin'), 'new new'); return ''; },
  'before HEAD moved': (dir) => { fs.writeFileSync(path.join(dir, 'big.bin'), 'new new'); put(dir, 'fresh/new.txt', ''); throw new Error('error: unable to write file big.bin: No space left on device'); },
};

test('a hook that changes a tracked file: the reuse is undone, the folder is as it was, and the Issue gets a new one', { skip: WINDOWS && 'a shell script' }, () => inRepo(async (repo) => {
  const dir = finishOld(repo);
  moveBase(repo);
  const before = snapshot(dir);
  fs.chmodSync(put(repo.app, '.git/hooks/post-checkout', '#!/bin/sh\necho changed >> big.bin\n'), 0o755);
  assert.match((await repo.ask('next')).text, /^Folder: new .*the one of old could not be used/);
  isAsItWas(repo, dir, before);
  assert.equal(repo.git(repo.at('next'), 'symbolic-ref', 'HEAD'), 'refs/heads/next');
  fs.rmSync(path.join(repo.app, '.git/hooks/post-checkout'));
  assert.match((await repo.ask('later')).text, /^Folder: reused /, 'it is still a finished folder');
  onlyTheBase(repo, repo.at('later'), 'later');
}));

for (const [when, broken] of Object.entries(FULL)) {
  const full = (repo, { alsoBack = false } = {}) => (ctx) => {
    const { git } = ctx;
    ctx.git = (a, o) => {
      if (isSwitch(a, 'next')) return broken(repo.at('next'), () => git(a, o));
      if (alsoBack && isWayBack(a)) throw new Error('error: unable to write file: No space left on device');
      return git(a, o);
    };
  };

  test(`a disk that fills up during the switch, ${when}: undone, and the Issue gets a new folder`, () => inRepo(async (repo) => {
    const dir = finishOld(repo);
    moveBase(repo);
    const before = snapshot(dir);
    assert.match((await repo.ask('next', { change: full(repo) })).text, /^Folder: new .*the one of old could not be used/);
    isAsItWas(repo, dir, before);
    onlyTheBase(repo, repo.at('next'), 'next');
    assert.deepEqual(repo.folders(), ['next', 'old']);
  }));

  test(`the way back fails too, ${when}: the Issue still gets a new folder, and the next run repairs the other one`, () => inRepo(async (repo) => {
    finishOld(repo);
    moveBase(repo);
    assert.match((await repo.ask('next', { change: full(repo, { alsoBack: true }) })).text, /^Folder: new .*the one of old could not be used/);
    onlyTheBase(repo, repo.at('next'), 'next');
    assert.deepEqual(repo.folders(), ['next', 'old']);
    assert.match((await repo.ask('later')).text, /^Folder: reused .*the one of old/);
    onlyTheBase(repo, repo.at('later'), 'later');
  }));
}

test('nothing at all can be put back: a clear error, and no later run calls that folder a good one', () => inRepo(async (repo) => {
  finishOld(repo);
  moveBase(repo);
  const change = (ctx) => {
    const { git } = ctx;
    ctx.git = (a, o) => {
      if (isSwitch(a, 'next')) return FULL['after HEAD moved'](repo.at('next'), () => git(a, o));
      if (isWayBack(a) || (a[0] === 'symbolic-ref' && a.includes('refs/heads/old'))) throw new Error('error: No space left on device');
      return git(a, o);
    };
  };
  for (let i = 0; i < 2; i++) {
    const r = await repo.command(['worktree', 'next'], { change });
    assert.equal(r.code, 1, r.text);
    assert.match(r.text, /worktrees.old.*next.*not as a new one/);
    assert.doesNotMatch(r.text, /nothing was changed/);
  }
  assert.match((await repo.ask('next')).text, /^Folder: reused /);
  onlyTheBase(repo, repo.at('next'), 'next');
  assert.deepEqual(repo.folders(), ['next']);
}));

test('a tag with the name of a branch does not stop the reuse', () => inRepo(async (repo) => {
  finishOld(repo);
  moveBase(repo);
  for (const tag of ['next', 'old']) repo.git(repo.app, 'tag', tag, 'main~1');
  assert.match((await repo.ask('next')).text, /^Folder: reused /);
  const dir = repo.at('next');
  assert.equal(repo.git(dir, 'symbolic-ref', 'HEAD'), 'refs/heads/next');
  assert.equal(repo.git(dir, 'rev-parse', 'HEAD'), repo.git(repo.app, 'rev-parse', 'origin/main'));
  assert.equal(repo.git(dir, 'status', '--porcelain'), '');
}));

/** The folder that a run killed in the middle of `git switch` leaves at the new path: some files of the new base, git's lock, and the note with a dead process. */
async function killed(repo, { moved = false } = {}) {
  finishOld(repo);
  moveBase(repo);
  const target = repo.at('next');
  let dead = false;
  await repo.command(['worktree', 'next'], { change: (ctx) => {
    const { git } = ctx;
    ctx.git = (a, o) => {
      if (dead) throw new Error('killed');
      if (!isSwitch(a, 'next')) return git(a, o);
      dead = true;
      if (moved) git(a, o);
      else { fs.writeFileSync(path.join(target, 'big.bin'), 'new new'); put(target, 'fresh/new.txt', 'new'); fs.rmSync(path.join(target, 'gone.txt')); put(adminOf(target), 'index.lock', ''); }
      throw new Error('killed');
    };
  } });
  assert.ok(has(target, 'big.bin'), 'it stays at the new path');
  const note = JSON.parse(fs.readFileSync(noteFile(target), 'utf8'));
  fs.writeFileSync(noteFile(target), JSON.stringify({ ...note, pid: 99999999 }));
  return target;
}
const everything = (dir) => [snapshot(dir), has(adminOf(dir), 'index.lock'), read(adminOf(dir), 'HEAD')];

for (const moved of [false, true]) {
  test(`a run killed during the switch, ${moved ? 'after' : 'before'} HEAD moved, is finished by the next one`, () => inRepo(async (repo) => {
    const dir = await killed(repo, { moved });
    if (moved) {
      const before = everything(dir);
      assert.match((await repo.ask('other')).text, /^Folder: new /);
      assert.deepEqual(everything(dir), before, 'another Issue leaves it: a session of this one may be in it');
      repo.git(repo.app, 'worktree', 'remove', '--force', repo.at('other'));
    }
    assert.match((await repo.ask('next')).text, /^Folder: reused .*the one of old/);
    onlyTheBase(repo, dir, 'next');
    assert.equal(read(dir, 'big.bin'), read(repo.app, 'big.bin'));
    assert.ok(!has(noteFile(dir)) && !has(adminOf(dir), 'index.lock'));
    assert.deepEqual(repo.folders(), ['next']);
    assert.ok(has(dir, 'node_modules/a/index.js'), 'the packages stay');
  }));
}

for (const way of ['the switch', 'the way back']) {
  test(`a real kill in the middle of git switch, in ${way}, is finished by the next run`, { skip: WINDOWS && 'no process groups' }, () => inRepo(async (repo) => {
    const { tmp, app, git, shared, reviews, at } = repo;
    const slow = { '.gitattributes': 'slow.txt filter=slow\n', 'slow.txt': 'slow' };
    const back = way === 'the way back';
    repo.finish('old', { files: { 'big.bin': 'old '.repeat(5000), 'gone.txt': 'gone', ...(back && slow) } });
    if (back) { git(app, 'rm', '-q', ...Object.keys(slow)); fs.chmodSync(put(app, '.git/hooks/post-checkout', '#!/bin/sh\necho changed >> big.bin; echo made > made.txt\n'), 0o755); } // the hook makes the reuse fail
    else for (const [rel, text] of Object.entries(slow)) put(app, rel, text);
    moveBase(repo);
    const flag = path.join(tmp, 'flag');
    git(app, 'config', 'filter.slow.smudge', `touch '${flag}'; sleep 60; cat`);
    const url = (rel) => JSON.stringify(pathToFileURL(path.resolve(import.meta.dirname, '../..', rel)).href);
    const script = put(tmp, 'ask.mjs', `import { run } from ${url('lib/cli/run.mjs')};
import { realContext } from ${url('lib/cli/main.mjs')};
const reviews = ${JSON.stringify(reviews)};
const shared = ${JSON.stringify(shared)};
await run(['worktree', 'next'], Object.assign(realContext(process.cwd(), []), { sharedDir: shared, updateCachePath: shared + '/u.json', session: { tool: 'claude', id: null }, startDetached: () => 1,
  createPlatform: async () => ({ mergedReviews: async () => reviews, reviewHead: async (n) => reviews.find((r) => r.number === n).sha }) }));`);
    const child = spawn(process.execPath, [script], { cwd: app, stdio: 'ignore', detached: true }); // a group of its own: the kill reaches this process, its git and the filter, nothing else
    const closed = once(child, 'close');
    try {
      for (let i = 0; i < 600 && !has(flag); i++) await new Promise((r) => { setTimeout(r, 50); });
      assert.ok(has(flag), 'git is writing the files');
    } finally { process.kill(-child.pid, 'SIGKILL'); }
    await closed;
    assert.ok(has(adminOf(at('next')), 'index.lock'), 'this is the state of a kill');
    git(app, 'config', 'filter.slow.smudge', 'cat');
    fs.rmSync(path.join(app, '.git/hooks/post-checkout'), { force: true });
    assert.match((await repo.ask('next')).text, /^Folder: reused /);
    onlyTheBase(repo, at('next'), 'next');
    assert.deepEqual(repo.folders(), ['next']);
    noNotes(repo);
  }));
}

test('what a killed run left is never discarded when its process lives, there is no note, or something there is not git\'s own', () => inRepo(async (repo) => {
  const dir = await killed(repo);
  const first = fs.readFileSync(noteFile(dir), 'utf8');
  const refused = async (why, reason) => {
    const before = everything(dir);
    const r = await repo.command(['worktree', 'next']);
    assert.equal(r.code, 1, `${why}: ${r.text}`);
    assert.ok(r.text.includes(dir), `${why}: the error says which folder: ${r.text}`);
    assert.match(r.text, reason, why);
    assert.match((await repo.ask(`other${why.length}`)).text, /^Folder: new /, `${why}: another Issue does not take it either`);
    assert.deepEqual(everything(dir), before, `${why}: nothing was touched`);
  };
  fs.writeFileSync(noteFile(dir), JSON.stringify({ ...JSON.parse(first), pid: process.pid }));
  await refused('its process lives', /another session/);
  fs.rmSync(noteFile(dir));
  await refused('there is no note', /uncommitted changes/);
  fs.writeFileSync(noteFile(dir), '{"pid":');
  await refused('a note that was cut short', /uncommitted changes/);
  fs.writeFileSync(noteFile(dir), first);
  for (const [file, text] of [['notes/idea.txt', 'mine'], ['web/.env', SECRET], ['dist/app.js', 'mine'], ['fresh/new.txt', 'new and mine'], ['web/package.json', '{"mine":1}']]) {
    const old = has(dir, file) ? read(dir, file) : null;
    put(dir, file, text);
    await refused(`a file of somebody, ${file}`, new RegExp(file.replaceAll('.', '\\.')));
    if (old === null) fs.rmSync(path.join(dir, file.split('/')[0] === 'web' ? file : file.split('/')[0]), { recursive: true }); else put(dir, file, old);
  }
  assert.match((await repo.ask('next')).text, /^Folder: reused /, 'and without them it is taken');
}));

/** Runs `huddle worktree <branch>` in a process of its own, which kills itself (a real SIGKILL) at `point` of KILLS. The platform answers. */
async function killAt(repo, point, branch = 'next') {
  const url = (rel) => JSON.stringify(pathToFileURL(path.resolve(import.meta.dirname, '../..', rel)).href);
  const script = put(repo.tmp, 'kill.mjs', `import fs from 'node:fs';
import path from 'node:path';
import { run } from ${url('lib/cli/run.mjs')};
import { realContext } from ${url('lib/cli/main.mjs')};
const reviews = ${JSON.stringify(repo.reviews)};
const shared = ${JSON.stringify(repo.shared)};
const target = ${JSON.stringify(repo.at(branch))};
const ctx = Object.assign(realContext(process.cwd(), []), { sharedDir: shared, updateCachePath: shared + '/u.json', session: { tool: 'claude', id: null }, startDetached: () => 1,
  createPlatform: async () => ({ mergedReviews: async () => reviews, reviewHead: async (n) => reviews.find((r) => r.number === n).sha }) });
const { git, rm } = ctx;
const kill = () => { process.kill(process.pid, 'SIGKILL'); for (;;) {} };
const admin = () => fs.readFileSync(path.join(target, '.git'), 'utf8').replace('gitdir: ', '').trim();
const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(target, rel)), { recursive: true }); fs.writeFileSync(path.join(target, rel), text); };
const kinds = { move: (a) => a[1] === 'move' && a[3] === target, away: (a) => a[1] === 'move' && a[2] === target, switch: (a) => a.includes('switch') && a.includes(${JSON.stringify(branch)}), back: (a) => a.includes('--discard-changes'), drop: (a) => a[0] === 'branch' };
const [when, kind] = ${JSON.stringify(point)}.split(' ');
const fails = ['back', 'drop', 'away'].includes(kind);
ctx.rm = async (dir) => { if (kind === 'sweep') { if (when === 'after') await rm(dir); kill(); } return rm(dir); };
ctx.git = (a, o) => {
  const is = kinds[kind]?.(a);
  if (is && when === 'before') kill();
  if (is && when === 'during') {
    if (a[1] === 'move') { fs.mkdirSync(path.dirname(a[3]), { recursive: true }); fs.renameSync(a[2], a[3]); } // git renames the folder first, and then notes its new place
    else { // some files are written, git's own list of them is not
      put('big.bin', kind === 'back' ? 'old '.repeat(5000) : 'new new');
      if (kind === 'back') { put('gone.txt', 'gone'); put('old.txt', 'ol'); fs.rmSync(path.join(target, 'fresh'), { recursive: true }); } else { put('fresh/new.txt', 'new'); fs.rmSync(path.join(target, 'gone.txt')); }
      fs.writeFileSync(path.join(admin(), 'index.lock'), '');
    }
    kill();
  }
  const r = git(a, o);
  if (is && when === 'after') kill();
  if (fails && kinds.switch(a)) fs.appendFileSync(path.join(target, 'big.bin'), 'changed'); // not as a new one: the reuse is undone
  return r;
};
await run(['worktree', ${JSON.stringify(branch)}], ctx);`);
  const child = spawn(process.execPath, [script], { cwd: repo.app, stdio: ['ignore', 'ignore', 'inherit'] });
  const [, signal] = await once(child, 'close');
  assert.equal(signal, 'SIGKILL', `${point}: it was killed there`);
}
const KILLS = ['before move', 'during move', 'after move', 'before sweep', 'after sweep', 'before switch', 'during switch', 'after switch',
  'before back', 'during back', 'after back', 'after drop', 'before away', 'during away', 'after away'];
const offline = (ctx) => {
  const { git } = ctx;
  ctx.createPlatform = async () => { throw new Error('offline'); };
  ctx.git = (a, o) => { if (a[0] === 'fetch') throw new Error('fatal: no network'); return git(a, o); };
};
const noNotes = (repo) => assert.deepEqual((has(repo.app, '.git/worktrees') ? fs.readdirSync(path.join(repo.app, '.git/worktrees')) : []).filter((n) => has(repo.app, '.git/worktrees', n, 'huddle-reuse.json')), [], 'no note is left');

for (const point of KILLS) {
  test(`a run killed ${point === 'after drop' ? 'after the new branch was dropped' : point} is finished by the next one, also when the platform does not answer`, { skip: WINDOWS && 'no SIGKILL' }, () => inRepo(async (repo) => {
    const dir = finishOld(repo);
    put(dir, 'dist/app.js', 'built');
    moveBase(repo);
    await killAt(repo, point);
    const { text } = await repo.ask('next', { change: offline });
    assert.match(text, /^Folder: new /);
    assert.doesNotMatch(text, /already exists|half way/);
    onlyTheBase(repo, repo.at('next'), 'next');
    assert.deepEqual(repo.folders(), ['next', 'old']);
    assert.equal(repo.git(dir, 'symbolic-ref', 'HEAD'), 'refs/heads/old');
    assert.equal(repo.git(dir, 'status', '--porcelain'), '');
    assert.equal(read(dir, 'big.bin'), 'old '.repeat(5000));
    noNotes(repo);
    if (!point.startsWith('during')) return;
    assert.match((await repo.ask('later')).text, /^Folder: reused .*the one of old/, 'and with the platform it is a finished folder like any other');
    onlyTheBase(repo, repo.at('later'), 'later');
  }));
}

test('a run killed right after the move: what somebody wrote there meanwhile goes back with the folder, and nothing is discarded', { skip: WINDOWS && 'no SIGKILL' }, () => inRepo(async (repo) => {
  const dir = finishOld(repo);
  moveBase(repo);
  await killAt(repo, 'after move');
  put(repo.at('next'), 'mine.txt', 'mine'); put(repo.at('next'), 'big.bin', 'mine too'); put(repo.at('next'), 'web/.env', SECRET);
  const before = snapshot(repo.at('next'));
  assert.match((await repo.ask('next', { change: offline })).text, /^Folder: new /);
  assert.deepEqual(snapshot(dir), before);
  onlyTheBase(repo, repo.at('next'), 'next');
}));

test('a killed run whose old place is taken by something else: the folder goes to a free one next to it, and nothing is written into the other', { skip: WINDOWS && 'no SIGKILL' }, () => inRepo(async (repo) => {
  const dir = finishOld(repo);
  moveBase(repo);
  await killAt(repo, 'after switch');
  put(dir, 'cache/x', 'a program that still runs there');
  assert.match((await repo.ask('next', { change: offline })).text, /^Folder: new /);
  assert.deepEqual(repo.folders(), ['next', 'old-2']);
  assert.equal(repo.git(repo.at('old-2'), 'status', '--porcelain'), '');
  assert.deepEqual(snapshot(dir).map((l) => l.split(' ')[0]), ['cache', 'cache/x']);
  noNotes(repo);
}));

test('a way back that was killed: a file that came later is not discarded, and the line of another Issue names the folder', { skip: WINDOWS && 'no SIGKILL' }, () => inRepo(async (repo) => {
  finishOld(repo);
  moveBase(repo);
  await killAt(repo, 'after back');
  const dir = repo.at('next');
  put(dir, 'big.bin', 'mine, written after the kill');
  const before = everything(dir);
  const { lines } = await repo.ask('other', { change: offline });
  assert.ok(lines[0].includes(` ${dir} is still half way from an earlier run, and was left as it is: big.bin is not from git.`), lines[0]);
  assert.deepEqual(everything(dir), before);
}));

test('clean does not make git forget a folder that was killed inside its move', { skip: WINDOWS && 'no SIGKILL' }, () => inRepo(async (repo) => {
  finishOld(repo);
  repo.finish('older', { ago: 72 * HOUR, merged: 71 * HOUR });
  await killAt(repo, 'during move');
  assert.match((await repo.clean()).text, /removed .*older/);
  assert.match((await repo.ask('next', { change: offline })).text, /^Folder: new /);
  assert.deepEqual(repo.folders(), ['next', 'old']);
}));

for (const [branch, file] of [['next', 'dist/report.html'], ['other', 'local.log']]) {
  test(`a folder that this run left half way is not reused by it, asked for ${branch}: ${file} is still there, and the platform answers`, { skip: WINDOWS && 'no SIGKILL' }, () => inRepo(async (repo) => {
    finishOld(repo);
    moveBase(repo);
    await killAt(repo, 'before switch');
    const dir = repo.at('next');
    put(dir, file, 'mine');
    const before = everything(dir);
    const r = await repo.command(['worktree', branch]);
    assert.ok(has(dir, file), `the file is still there: ${r.text}`);
    assert.deepEqual(everything(dir), before);
    assert.doesNotMatch(r.text, /Folder: reused/);
    assert.ok(r.text.includes(`${file} is not from git`), r.text);
    assert.equal(r.code, branch === 'next' ? 1 : 0, r.text);
    if (branch === 'other') { assert.match(r.text, /^Folder: new .*still half way/); onlyTheBase(repo, repo.at('other'), 'other'); }
  }));
}

test('clean does not remove a folder that was left half way, and says why; when it is right again it goes like any other', { skip: WINDOWS && 'no SIGKILL' }, () => inRepo(async (repo) => {
  repo.finish('old', { files: { 'big.bin': 'old '.repeat(5000), 'gone.txt': 'gone' }, ago: 72 * HOUR, merged: 71 * HOUR });
  moveBase(repo);
  await killAt(repo, 'before switch');
  const dir = repo.at('next');
  put(dir, 'dist/report.html', 'mine');
  repo.touch(dir, 72 * HOUR);
  const before = everything(dir);
  assert.match((await repo.ask('other')).text, /still half way.*dist\/report\.html is not from git/);
  const { text } = await repo.clean(); // the one that `huddle worktree` starts when it ends
  assert.ok(has(dir, 'dist/report.html'), `the file is still there: ${text}`);
  assert.deepEqual(everything(dir), before);
  assert.ok(text.includes(`kept ${dir}: a run of huddle worktree stopped half way in it`), text);
  fs.rmSync(path.join(dir, 'dist'), { recursive: true });
  await repo.ask('other2');
  assert.deepEqual(repo.folders(), ['other', 'other2']);
}));

/** A folder left half way, with somebody's file in it, that somebody then deletes; and a finished one that is old enough to be removed. */
async function deletedHalfWay(repo) {
  repo.finish('older', { ago: 72 * HOUR, merged: 71 * HOUR });
  finishOld(repo);
  moveBase(repo);
  await killAt(repo, 'during switch');
  put(repo.at('next'), 'mine.txt', 'mine');
  assert.equal((await repo.command(['worktree', 'next'])).code, 1);
  remove(repo.at('next'));
}

test('a half-way folder that somebody deleted does not hold git worktree prune back: after the next clean its Issue gets a new folder', { skip: WINDOWS && 'no SIGKILL' }, () => inRepo(async (repo) => {
  await deletedHalfWay(repo);
  put(repo.at('old'), 'cache/x', 'a program that still runs there'); // something else at the place it had is not that folder
  assert.match((await repo.clean()).text, /removed .*older/);
  noNotes(repo);
  assert.match((await repo.ask('next')).text, /^Folder: new /);
  onlyTheBase(repo, repo.at('next'), 'next');
}));

test('a half-way folder that cannot be looked for now is not one that is gone: git does not forget it', { skip: (WINDOWS || process.getuid?.() === 0) && 'needs folder permissions' }, () => inRepo(async (repo) => {
  await deletedHalfWay(repo);
  const admins = path.join(repo.app, '.git/worktrees');
  const name = fs.readdirSync(admins).find((n) => has(admins, n, 'huddle-reuse.json'));
  const file = path.join(admins, name, 'huddle-reuse.json');
  const first = JSON.parse(fs.readFileSync(file, 'utf8'));
  const closed = path.join(repo.tmp, 'closed');
  put(closed, 'wt/x');
  fs.symlinkSync(path.join(repo.tmp, 'not-mounted'), path.join(repo.app, '.claude/disk'));
  const cases = {
    'no permission to look there': { home: path.join(closed, 'wt', 'old') },
    'a disk that is not mounted': { home: path.join(repo.tmp, 'volumes', 'disk', 'old') },
    'a link to a disk that is not mounted': { home: path.join(repo.app, '.claude/disk/old') },
    'its process lives': { pid: process.pid },
  };
  fs.chmodSync(closed, 0o000);
  try {
    for (const [i, [why, change]] of Object.entries(cases).entries()) {
      fs.writeFileSync(file, JSON.stringify({ ...first, ...change }));
      if (i) repo.finish(`older${i}`, { ago: 72 * HOUR, merged: 71 * HOUR });
      assert.match((await repo.clean()).text, /removed .*older/, why);
      assert.ok(has(file), `${why}: git still knows it`);
    }
  } finally { fs.chmodSync(closed, 0o700); }
  fs.writeFileSync(file, JSON.stringify(first));
  put(repo.at('next'), 'mine.txt', 'mine'); // at the place git has, with no .git file: it may be that folder without it
  repo.finish('older4', { ago: 72 * HOUR, merged: 71 * HOUR });
  assert.match((await repo.clean()).text, /removed .*older4/);
  assert.ok(has(file), 'a folder that lost its .git file: git still knows it');
  remove(repo.at('next'));
  repo.finish('last', { ago: 72 * HOUR, merged: 71 * HOUR });
  await repo.clean();
  noNotes(repo);
}));

test('a folder killed inside its move to a free place next to its old one is found there, and clean does not make git forget it', { skip: WINDOWS && 'no SIGKILL' }, () => inRepo(async (repo) => {
  const dir = finishOld(repo);
  moveBase(repo);
  await killAt(repo, 'after switch');
  put(dir, 'cache/x', 'a program that still runs there');
  await killAt(repo, 'during away');
  assert.ok(has(repo.at('old-2'), 'big.bin') && !has(repo.at('next')), 'it was moved, and git does not know it yet');
  repo.finish('older', { ago: 72 * HOUR, merged: 71 * HOUR });
  assert.match((await repo.clean()).text, /removed .*older/);
  assert.match((await repo.ask('next', { change: offline })).text, /^Folder: new /);
  assert.deepEqual(repo.folders(), ['next', 'old-2']);
  assert.equal(repo.git(repo.at('old-2'), 'status', '--porcelain'), '');
  noNotes(repo);
}));

test('a branch whose own folder is gone gets a new one, but not by making git forget a folder that was killed inside its move', { skip: WINDOWS && 'no SIGKILL' }, () => inRepo(async (repo) => {
  finishOld(repo);
  remove(repo.work('mine'));
  await killAt(repo, 'during move');
  const file = `${labelsFiles({ ...repo.context(), root: repo.app }).toolSlot}.folders.lock`;
  const kept = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  fs.writeFileSync(file, JSON.stringify({ run: 'x', pid: process.pid, at: Date.now() })); // another session takes a folder all the time
  const r = await repo.command(['worktree', 'mine'], { change: (ctx) => { ctx.sleep = async () => {}; } });
  assert.equal(repo.folders().length, 2, `git still knows both: ${r.text}`);
  assert.equal(r.code, 1, r.text);
  assert.match(r.text, /the folder of mine, is not there any more.*another session/);
  if (kept === null) fs.rmSync(file); else fs.writeFileSync(file, kept);
  assert.match((await repo.ask('mine', { change: offline })).text, /^Folder: new /);
  assert.deepEqual(repo.folders(), ['mine', 'old']);
}));

test('without the platform nothing more is trusted: a live process, a file that is not git\'s own and a folder with no note stay as they are', { skip: WINDOWS && 'no SIGKILL' }, () => inRepo(async (repo) => {
  finishOld(repo);
  moveBase(repo);
  await killAt(repo, 'during switch');
  const dir = repo.at('next');
  const first = fs.readFileSync(noteFile(dir), 'utf8');
  const refused = async (reason) => {
    const before = everything(dir);
    const r = await repo.command(['worktree', 'next'], { change: offline });
    assert.equal(r.code, 1, r.text);
    assert.match(r.text, reason);
    assert.deepEqual(everything(dir), before);
    return r.text;
  };
  fs.writeFileSync(noteFile(dir), JSON.stringify({ ...JSON.parse(first), pid: process.pid }));
  assert.doesNotMatch(await refused(/another session is making it now/), /already exists/, 'Huddle left it half way, and says so');
  fs.writeFileSync(noteFile(dir), first);
  put(dir, 'mine.txt', 'mine');
  assert.doesNotMatch(await refused(/half way.*mine\.txt is not from git/), /already exists/);
  assert.match((await repo.ask('other', { change: offline })).text, /^Folder: new .*half way.*mine\.txt is not from git/, 'another Issue gets its folder, and the line names the one that stays');
  fs.rmSync(path.join(dir, 'mine.txt'));
  fs.rmSync(noteFile(dir));
  await refused(/next already exists and was left as it is/);
}));

test('a killed run whose folder somebody works in already is left to them', () => inRepo(async (repo) => {
  const dir = await killed(repo, { moved: true });
  put(dir, 'mine.txt', 'mine');
  const before = everything(dir);
  const r = await repo.command(['worktree', 'next']);
  assert.equal(r.code, 1);
  assert.match(r.text, /mine\.txt/);
  assert.deepEqual(everything(dir), before);
  repo.git(dir, 'add', 'mine.txt'); fs.rmSync(path.join(dir, 'mine.txt')); // now only git's index has it
  assert.match((await repo.command(['worktree', 'next'])).text, /mine\.txt/);
  assert.equal(repo.git(dir, 'show', ':mine.txt'), 'mine');
  put(dir, 'mine.txt', 'mine');
  repo.git(dir, 'add', '-A'); repo.git(dir, 'commit', '-m', 'mine');
  assert.match((await repo.ask('next')).text, /next already has its own/);
  assert.equal(read(dir, 'mine.txt'), 'mine');
}));

test('a folder that cannot be taken at the new path: the error says which one and why', () => inRepo(async (repo) => {
  repo.work('open');
  repo.git(repo.app, 'worktree', 'move', repo.at('open'), repo.at('next'));
  const r = await repo.command(['worktree', 'next']);
  assert.equal(r.code, 1);
  assert.match(r.text, /next already exists.*the folder of open.*(no merged|not merged)/);
  assert.ok(has(repo.at('next'), 'open.txt'));
}));

// --- the line of the packages tells the truth ----------------------------------------------------------------------------------------------

test('a reused folder names the scripts of the project that did not run there, as a new one does', () => inRepo(async (repo) => {
  const { app, git, install } = repo;
  put(app, 'package.json', json({ scripts: { postinstall: 'node gen.mjs', prepare: 'husky' } }));
  put(app, 'package-lock.json', lock(DEPS)); git(app, 'commit', '-am', 'scripts');
  const dir = repo.finish('old');
  put(dir, 'dist/client.js', 'what postinstall made');
  const said = /did not run here: postinstall, prepare of the root folder\.$/;
  const reused = await repo.ask('next');
  assert.match(reused.lines[0], /^Folder: reused /);
  assert.match(reused.lines[1], /already installed in the root folder, web; nothing to install; /);
  assert.match(reused.lines[1], said);
  install(app); install(app, 'web');
  const old = new Date(Date.now() - HOUR);
  fs.utimesSync(path.join(app, 'node_modules/.package-lock.json'), old, old);
  assert.match((await repo.ask('other')).lines[1], said, 'the same words');
  assert.doesNotMatch((await repo.command(['packages', repo.at('next')])).text, /did not run/, 'asked later, by a session that may have run them, it says nothing of them');
}));

test('kept packages with a link of a full path that leads out of the folder are not called installed', () => inRepo(async (repo) => {
  const { app, at } = repo;
  const link = (dir, name, to) => { put(dir, `${to}/index.js`, 'x'); fs.symlinkSync(path.join(dir, to), path.join(dir, 'node_modules', name), 'junction'); };
  const dir = repo.finish('old');
  link(dir, 'ws', 'web');
  fs.rmSync(path.join(dir, 'web/index.js'));
  const { lines } = await repo.ask('next');
  assert.match(lines[0], /^Folder: reused /);
  assert.match(lines[1], /already installed in web; still to install: the root folder/);
  assert.ok(!has(at('next'), 'node_modules') && has(at('next'), 'web/node_modules/a/index.js') && has(at('next'), 'web/package.json'));
  // With another folder that has them, they are shared again. A link out of the repo is not followed when its folder goes.
  repo.install(app); repo.install(app, 'web');
  put(repo.at('next'), 'two.txt'); repo.git(at('next'), 'add', '-A'); repo.git(at('next'), 'commit', '-m', 'two');
  repo.install(at('next'));
  put(repo.tmp, 'far/keep.txt', 'keep');
  fs.symlinkSync(path.join(repo.tmp, 'far'), path.join(at('next'), 'node_modules/far'), 'junction');
  repo.merge('next');
  assert.match((await repo.ask('third')).lines[1], /reused in the root folder \(2, from the main checkout\).*already installed in web; nothing to install/);
  assert.equal(read(repo.tmp, 'far/keep.txt'), 'keep');
}));

test('the packages of a workspace go with the ones of its project', () => inRepo(async (repo) => {
  const { app, git, at } = repo;
  put(app, 'packages/ui/package.json', '{}'); git(app, 'add', '-A'); git(app, 'commit', '-m', 'ui');
  const dir = repo.finish('old');
  put(dir, 'packages/ui/node_modules/x/index.js');
  fs.symlinkSync(path.join(dir, 'web'), path.join(dir, 'packages/ui/node_modules/web'), 'junction');
  assert.match((await repo.ask('next')).lines[1], /already installed in web; still to install: the root folder \(no other folder/);
  for (const f of ['node_modules', 'packages/ui/node_modules']) assert.ok(!has(at('next'), f), f);
}));

// --- what the person gets ------------------------------------------------------------------------------------------------------------------

test('a finished folder is reused: the packages stay, everything else of the previous Issue goes, and the branch starts from the newest base', () => inRepo(async (repo) => {
  const { app, tmp, git, put, at, folders, started } = repo;
  const dir = repo.finish('old', { files: { 'gone/package.json': '{}' } });
  put(app, '.env', SECRET); put(dir, '.env', SECRET); // the same as the main checkout's: it does not keep the folder, and it does not go to the next Issue
  for (const f of ['dist/app.js', 'dist/node_modules/x/index.js', 'web/dist/a/b.js', 'run.log', 'web/data.log', 'node_modules/.cache/tool/x', 'web/node_modules/.vite/x', 'gone/node_modules/x/index.js']) put(dir, f);
  fs.mkdirSync(path.join(dir, 'empty', 'deep'), { recursive: true });
  git(dir, 'init', 'dist/clone'); // an ignored repo: `git clean -f` would leave it
  // Someone else pushed meanwhile: `gone/` left the base, `*.log` is no longer ignored.
  const other = path.join(tmp, 'other');
  git(tmp, 'clone', path.join(tmp, 'o.git'), other);
  git(other, 'rm', '-r', 'gone');
  put(other, '.gitignore', 'node_modules\ndist/\n.env*\n.claude/worktrees/\n'); put(other, 'new.txt', 'new');
  git(other, 'add', '-A'); git(other, 'commit', '-m', 'later'); git(other, 'push', 'origin', 'main');

  const { lines } = await repo.ask('next');
  assert.equal(lines.length, 2, lines.join('\n'));
  assert.ok(lines[0].startsWith(`Folder: reused ${at('next')} (`), lines[0]);
  assert.match(lines[0], /of old.*next starts from origin\/main at [0-9a-f]{7,}/);
  assert.match(lines[1], /^Installed packages: already installed in the root folder, web; nothing to install\.$/);
  assert.deepEqual(folders(), ['next'], 'one folder on disk, with the name of its branch');
  onlyTheBase(repo, at('next'), 'next');
  assert.equal(git(at('next'), 'rev-parse', 'HEAD'), git(other, 'rev-parse', 'HEAD'));
  assert.ok(has(at('next'), 'node_modules/a/index.js') && has(at('next'), 'web/node_modules/b/index.js'));
  for (const f of ['.env', 'dist', 'run.log', 'node_modules/.cache', 'web/node_modules/.vite', 'gone', 'empty', 'old.txt']) assert.equal(has(at('next'), f), f === 'old.txt', f);
  assert.ok(!has(dir));
  assert.ok(git(app, 'rev-parse', 'old'), 'the local branch stays');
  assert.equal(spawnSync('git', ['config', 'branch.next.merge'], { cwd: app, encoding: 'utf8' }).stdout, '', 'it does not follow the base');
  assert.equal(read(app, '.env'), SECRET);
  assert.deepEqual(started, [['clean']], 'what is above the limit goes in a process of its own');
}));

// Every other test reads no setting of the machine; this one has the one of Git for Windows, for Huddle's git and the person's, on every system (Issue #599).
test('with core.autocrlf=true a finished folder is reused and is as a new one, and one with something of its own stays whole', () => inRepo(async (repo) => {
  const { app, git, put, at } = repo;
  git(app, 'config', 'core.autocrlf', 'true');
  put(app, 'conf.txt', 'one\ntwo\n'); git(app, 'add', '-A'); git(app, 'commit', '-m', 'conf');
  const own = ['an uncommitted change', 'an untracked file', 'an environment file found nowhere else', 'an edit hidden from git status'];
  const kept = own.map((why, i) => { const dir = repo.finish(`own${i}`); NEVER[why].change(repo, dir); return { why, dir, before: snapshot(dir) }; });
  repo.finish('old');
  assert.equal(read(at('old'), 'conf.txt'), 'one\r\ntwo\r\n', 'git converted it');
  put(app, 'conf.txt', 'one\nthree\n'); git(app, 'commit', '-am', 'later'); git(app, 'push', 'origin', 'main');
  assert.match((await repo.ask('next')).text, /^Folder: reused .*of old/);
  assert.equal(read(at('next'), 'conf.txt'), 'one\r\nthree\r\n');
  onlyTheBase(repo, at('next'), 'next');
  assert.match((await repo.ask('other')).text, /^Folder: new /);
  const { text } = await repo.clean();
  for (const { why, dir, before } of kept) { assert.ok(has(dir), `${why}: ${text}`); assert.deepEqual(snapshot(dir), before, why); }
}));

test('Issues in a row use one folder; two at once use two, and no more after several', () => inRepo(async (repo) => {
  await repo.ask('i1');
  const end = (name) => { repo.put(repo.at(name), `${name}.txt`, name); repo.git(repo.at(name), 'add', '-A'); repo.git(repo.at(name), 'commit', '-m', name); repo.merge(name); };
  for (let i = 1; i < 4; i++) { end(`i${i}`); assert.match((await repo.ask(`i${i + 1}`)).text, /^Folder: reused /); await repo.clean(); assert.deepEqual(repo.folders(), [`i${i + 1}`]); }
  await repo.ask('j1');
  for (let i = 1; i < 3; i++) { end(`j${i}`); await repo.clean(); await repo.ask(`j${i + 1}`); assert.deepEqual(repo.folders(), ['i4', `j${i + 1}`]); }
}));

test('the session that worked the finished Issue takes its folder at once', () => inRepo(async (repo) => {
  const dir = repo.finish('old', { ago: MINUTE, merged: MINUTE / 2 });
  fs.writeFileSync(labelsFiles({ ...repo.context(), root: repo.app }).workers, JSON.stringify({ 101: { session: 'mine', tool: 'claude', at: Date.now() } }));
  assert.match((await repo.ask('next', { change: (ctx) => { ctx.session.id = 'mine'; } })).text, /^Folder: reused /);
  assert.ok(!has(dir));
}));

/** The base asks for another version of `a` in the root folder, after `old` was finished with the one before. */
const NEWER = { ...DEPS, 'node_modules/a': dep('2.0.0') };
const newerLock = ({ app, git, put, lock }) => { put(app, 'package-lock.json', lock(NEWER)); git(app, 'commit', '-am', 'a 2.0.0'); git(app, 'push', 'origin', 'main'); };
/** Every file of the packages of the root folder, but the time of the list. */
const rootPackages = (dir) => snapshot(path.join(dir, 'node_modules'));

test('a changed lock file that no other folder has installed: the packages stay and the line says that they must be installed again', () => inRepo(async (repo) => {
  repo.finish('old');
  newerLock(repo);
  const { lines } = await repo.ask('next');
  assert.match(lines[1], /already installed in web; still to install: the root folder \(.*another lock file\)/);
  assert.ok(has(repo.at('next'), 'node_modules/a/index.js'));
}));

test('a changed lock file that another folder has installed: the right packages take the place of the old ones', () => inRepo(async (repo) => {
  const { app, at, put, install } = repo;
  const dir = repo.finish('old');
  put(dir, 'node_modules/only-old/index.js', 'x');
  newerLock(repo);
  install(app, '', NEWER); put(app, 'node_modules/a/index.js', '// a, version 2');
  const { lines } = await repo.ask('next');
  assert.match(lines[0], /^Folder: reused /);
  assert.equal(lines[1], 'Installed packages: reused in the root folder (2, from the main checkout), sharing the disk; already installed in web; nothing to install.');
  assert.deepEqual(rootPackages(at('next')), rootPackages(app));
  onlyTheBase(repo, at('next'), 'next');
}));

test('the old packages of the workspaces go with the ones of their project, also one that the new lock file no longer has', () => inRepo(async (repo) => {
  const { app, git, at, put, install, lock } = repo;
  for (const n of ['ui', 'api']) put(app, `packages/${n}/package.json`, '{}');
  git(app, 'add', '-A'); git(app, 'commit', '-m', 'workspaces');
  const dir = repo.finish('old');
  install(dir, '', { ...DEPS, 'packages/ui/node_modules/x': dep() });
  put(dir, 'packages/api/node_modules/stray/index.js', 'not in the list of npm');
  const next = { ...NEWER, 'packages/api/node_modules/y': dep() };
  put(app, 'package-lock.json', lock(next)); git(app, 'commit', '-am', 'newer');
  git(app, 'push', 'origin', 'main');
  install(app, '', next);
  assert.match((await repo.ask('next')).lines[1], /reused in the root folder \(3, from the main checkout\).*already installed in web; nothing to install/);
  assert.ok(!has(at('next'), 'packages/ui/node_modules'));
  assert.deepEqual(fs.readdirSync(path.join(at('next'), 'packages/api/node_modules')), ['y']);
  assert.ok(has(at('next'), 'web/node_modules/a/index.js'), 'the ones of another project stay');
}));

test('the right packages are whole but cannot take the place of the old ones: those come back, with the ones of the workspaces', () => inRepo(async (repo) => {
  const { app, at, git, put, install, lock } = repo;
  git(app, 'worktree', 'add', '-b', 'one', at('one'), 'main');
  const dir = at('one');
  install(dir, '', { ...DEPS, 'packages/ui/node_modules/x': dep() });
  for (const root of [app, dir]) put(root, 'package-lock.json', lock(NEWER));
  install(app, '', NEWER);
  const before = snapshot(dir);
  let placing = 0;
  const share = (renameSync) => sharePackages({ target: dir, sources: [{ path: app, name: 'the main checkout' }], folders: lockFolders(['package-lock.json']), path, now: Date.now, pid: process.pid, isAlive: () => true,
    moved: true, old: ['node_modules/', 'packages/ui/node_modules/'], clone: (pairs) => { for (const [from, to] of pairs) fs.copyFileSync(from, to); }, fs: { ...fs, renameSync } });
  const [r] = share((from, to) => {
    if (to === path.join(dir, 'node_modules') && !/\.old-/.test(from)) { placing += 1; throw Object.assign(new Error('x'), { code: 'EBUSY' }); }
    fs.renameSync(from, to);
  });
  assert.deepEqual([r.state, r.reason, placing], ['install', 'the install that is there is of another lock file', 1]);
  assert.deepEqual(snapshot(dir), before);
  assert.equal(share(fs.renameSync)[0].state, 'reused');
  assert.ok(!has(dir, 'packages/ui/node_modules'));
}));

test('when the right packages cannot be shared after all, the old ones are there, whole', () => inRepo(async (repo) => {
  const { app, at, put, install } = repo;
  const dir = repo.finish('old');
  newerLock(repo);
  install(app, '', NEWER);
  const before = rootPackages(dir);
  let n = 0;
  const { lines } = await repo.ask('next', { change: (ctx) => { ctx.cloneFile = (from, to) => { n += 1; if (n === 3) throw Object.assign(new Error('x'), { code: 'EIO' }); fs.copyFileSync(from, to); }; } });
  assert.match(lines[1], /already installed in web; still to install: the root folder \(/);
  assert.equal(n, 3);
  assert.deepEqual(rootPackages(at('next')), before);
  onlyTheBase(repo, at('next'), 'next');
  // By hand, in a folder that a session works in, a node_modules that is there is never touched.
  put(at('next'), 'node_modules/mine.js', 'mine');
  assert.match((await repo.command(['packages', at('next')])).text, /still to install: the root folder \(the install that is there is of another lock file\)/);
  assert.equal(read(at('next'), 'node_modules/mine.js'), 'mine');
}));

test('a new folder gets its installed packages from another one, and starts from the staging branch when there is one', () => inRepo(async (repo) => {
  const { app, git, put, at, install } = repo;
  git(app, 'switch', '-c', 'staging'); put(app, 's.txt', 's'); git(app, 'add', '-A'); git(app, 'commit', '-m', 's'); git(app, 'push', '-u', 'origin', 'staging');
  install(app); install(app, 'web');
  const { lines } = await repo.ask('one');
  assert.ok(lines[0].startsWith(`Folder: new ${at('one')}`), lines[0]);
  assert.match(lines[0], /one starts from origin\/staging/);
  assert.match(lines[1], /reused in the root folder \(2, from the main checkout\), web/);
  onlyTheBase(repo, at('one'), 'one', 'origin/staging');
}, { ...CONFIG, staging_branch: 'staging' }));

test('offline: the folder starts from what is known, and the line says so', () => inRepo(async (repo) => {
  const { text } = await repo.ask('next', { change: (ctx) => { const { git } = ctx; ctx.git = (a, o) => { if (a[0] === 'fetch') throw new Error('no network'); return git(a, o); }; } });
  assert.match(text, /^Folder: new .*origin could not be read/);
}));

test('a branch that exists is checked out as it is, never moved; one that has its folder changes nothing', () => inRepo(async (repo) => {
  const { app, git, at } = repo;
  const dir = repo.work('started');
  const head = git(dir, 'rev-parse', 'HEAD');
  const before = snapshot(dir);
  assert.match((await repo.ask('started')).text, /^Folder: started already has its own, .*nothing was changed/i);
  assert.deepEqual(snapshot(dir), before);
  git(app, 'push', 'origin', 'started');
  git(app, 'worktree', 'remove', dir);
  repo.finish('old');
  assert.match((await repo.ask('started')).text, /^Folder: reused .*started was already there/);
  assert.equal(git(dir, 'rev-parse', 'HEAD'), head);
  assert.ok(!has(dir, 'old.txt'));
  // Only on origin, and its folder deleted by hand.
  fs.rmSync(dir, { recursive: true });
  git(app, 'worktree', 'prune'); git(app, 'branch', '-D', 'started');
  assert.match((await repo.ask('started')).text, /^Folder: new /);
  assert.equal(git(dir, 'rev-parse', 'HEAD'), head);
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', '@{u}'), 'origin/started');
  fs.rmSync(dir, { recursive: true });
  assert.match((await repo.ask('started')).text, /^Folder: new /, 'git still lists the folder that is gone');
  assert.equal(git(at('started'), 'rev-parse', 'HEAD'), head);
}));

test('an Issue taken up again after its merge: the clean that follows leaves its folder, although it is still at the merged head', () => inRepo(async (repo) => {
  repo.finish('again');
  repo.git(repo.app, 'worktree', 'remove', '--force', repo.at('again'));
  fs.writeFileSync(labelsFiles({ ...repo.context(), root: repo.app }).workers, JSON.stringify({ 101: { session: 'mine', tool: 'claude', at: Date.now() } }));
  const change = (ctx) => { ctx.session.id = 'mine'; ctx.statfs = disk(1); };
  assert.match((await repo.ask('again', { change })).text, /again was already there/);
  assert.match((await repo.clean({ change })).text, /kept .*again: merged, but it was used again after that/);
  assert.match((await repo.ask('next', { change })).text, /^Folder: new /);
  assert.deepEqual(repo.folders(), ['again', 'next']);
}));

test('a folder that is in the way is never written into', () => inRepo(async (repo) => {
  const dir = repo.finish('old');
  repo.put(repo.at('next'), 'mine.txt', 'mine');
  const r = await repo.command(['worktree', 'next']);
  assert.equal(r.code, 1);
  assert.match(r.text, /already exists/);
  assert.deepEqual(snapshot(repo.at('next')), ['mine.txt mine']);
  assert.ok(has(dir, 'old.txt'));
}));

test('a name that is no branch, or not an Issue\'s one, is refused', () => inRepo(async (repo) => {
  for (const name of ['a..b', 'a b', '../x', 'main', 'x.lock', '@{-1}']) { const r = await repo.command(['worktree', name]); assert.equal(r.code, 1, name); assert.deepEqual(repo.folders(), []); }
  for (const args of [[], ['a', 'b'], ['--force']]) { const r = await repo.command(['worktree', ...args]); assert.equal(r.code, 2); assert.match(r.text, /^Usage: huddle .*\| worktree <branch>/); }
}));

// --- how many finished folders stay --------------------------------------------------------------------------------------------------------

test('clean keeps finished folders for the next Issues, the newest ones, and never more than the limit with the active ones', () => inRepo(async (repo) => {
  repo.work('active');
  for (let i = 1; i <= 6; i++) repo.finish(`f${i}`, { ago: 20 * HOUR - i * HOUR, merged: 19 * HOUR - i * HOUR });
  repo.limit(null);
  const dry = await repo.clean({ args: ['--dry-run'] });
  assert.match(dry.text, /would remove .*f1/);
  assert.equal(repo.folders().length, 7);
  const { text } = await repo.clean();
  assert.deepEqual(repo.folders(), ['active', 'f2', 'f3', 'f4', 'f5', 'f6'], 'no limit: five finished ones');
  assert.match(text, /kept .*f6: finished, kept for the next Issue/);
  assert.match(text, /1 removed, 5 kept|1 removed, 6 kept/);
  repo.limit(3);
  await repo.clean({ args: ['--quiet'] });
  assert.deepEqual(repo.folders(), ['active', 'f5', 'f6']);
  repo.limit(1);
  await repo.clean();
  assert.deepEqual(repo.folders(), ['active']);
}));

test('a finished folder that no Issue took in 24 hours is removed; the time counts from its merge', () => inRepo(async (repo) => {
  repo.finish('late', { ago: 72 * HOUR, merged: HOUR }); // it waited days for its review
  repo.finish('old', { ago: 72 * HOUR, merged: 25 * HOUR });
  repo.finish('recent', { ago: 23.5 * HOUR, merged: 23 * HOUR });
  repo.finish('unknown', { ago: 25 * HOUR, merged: null });
  await repo.clean();
  assert.deepEqual(repo.folders(), ['late', 'recent']);
}));

test('with less than 5 GB free every finished folder goes, also after huddle limit --anyway', () => inRepo(async (repo) => {
  for (const anyway of [false, true]) {
    if (anyway) await repo.command(['limit', '--anyway']);
    repo.work(`active${anyway}`); repo.finish(`f${anyway}`);
    await repo.clean({ change: (ctx) => { ctx.statfs = disk(5.1); } });
    assert.ok(has(repo.at(`f${anyway}`)));
    await repo.clean({ change: (ctx) => { ctx.statfs = disk(4.9); } });
    assert.ok(!has(repo.at(`f${anyway}`)));
    assert.ok(has(repo.at(`active${anyway}`)), 'work that is not finished stays');
  }
}));

test('a finished folder that could not be reused is not kept for it', () => inRepo(async (repo) => {
  const dir = repo.finish('old');
  repo.git(dir, 'update-index', '--skip-worktree', 'huddle.json');
  await repo.clean();
  assert.deepEqual(repo.folders(), []);
}));

test('a team that turned the automatic cleaning off starts none here either', () => inRepo(async (repo) => {
  await repo.ask('one');
  assert.deepEqual(repo.started, []);
}, { ...CONFIG, clean_worktrees: false }));

test('a team that turned the automatic cleaning off gets a new folder for each Issue, and the line says why', () => inRepo(async (repo) => {
  const dir = finishOld(repo);
  const before = snapshot(dir);
  const { text } = await repo.ask('next');
  assert.match(text, /^Folder: new .* No finished folder was reused: clean_worktrees is false in huddle\.json, so Huddle leaves the finished ones alone\./);
  assert.deepEqual(snapshot(dir), before);
  assert.deepEqual(repo.folders(), ['next', 'old']);
}, { ...CONFIG, clean_worktrees: false }));

test('a team that turned the automatic cleaning off after a run was killed: that folder goes back to its place, and is not reused', { skip: WINDOWS && 'no SIGKILL' }, () => inRepo(async (repo) => {
  finishOld(repo);
  moveBase(repo);
  await killAt(repo, 'during switch');
  put(repo.app, 'huddle.json', JSON.stringify({ ...CONFIG, clean_worktrees: false }));
  assert.match((await repo.ask('next')).text, /^Folder: new .*clean_worktrees is false/);
  assert.deepEqual(repo.folders(), ['next', 'old']);
  noNotes(repo);
}));

test('the space of a worktree is said as a maximum: its packages may be shared with another folder', () => inRepo(async (repo) => {
  repo.finish('old');
  const { text } = await repo.clean({ change: (ctx) => { ctx.statfs = disk(1); } });
  assert.match(text, /removed .*old \(gave back up to about \d+ [kM]B\)/);
  assert.match(text, /1 removed, 0 kept\. Gave back up to about \d+ [kM]B\.$/);
}));

// --- names -----------------------------------------------------------------------------------------------------------------------------------

test('a branch with a slash: its folder is reused, given and cleaned like any other', () => inRepo(async (repo) => {
  repo.finish('fix/one');
  assert.match((await repo.ask('feat/two')).text, /^Folder: reused /);
  onlyTheBase(repo, repo.at('feat/two'), 'feat/two');
  repo.put(repo.at('feat/two'), 'two.txt'); repo.git(repo.at('feat/two'), 'add', '-A'); repo.git(repo.at('feat/two'), 'commit', '-m', 'two');
  repo.merge('feat/two');
  await repo.clean({ change: (ctx) => { ctx.statfs = disk(1); } });
  assert.deepEqual(repo.folders(), []);
}));

test('the cost of an Issue stays its own after its folder went to another one', () => inRepo(async (repo) => {
  const { app, tmp, put, at } = repo;
  const claude = path.join(tmp, 'claude'); const codex = path.join(tmp, 'codex-home');
  const day = '2026-12-20T10:00:00Z';
  const session = (cwd, n, branch) => {
    put(claude, path.join('projects', projectFolder(cwd), `s${n}.jsonl`), JSON.stringify({ type: 'assistant', cwd, requestId: `r${n}`, timestamp: day, message: { model: 'm', usage: { input_tokens: n } } }));
    put(codex, `sessions/${n}.jsonl`, [{ type: 'session_meta', payload: { cwd: app, git: { branch: 'main' } } }, { type: 'turn_context', payload: { cwd: path.join(cwd, 'web') } },
      { type: 'event_msg', timestamp: day, payload: { info: { last_token_usage: { input_tokens: n } } } }, { type: 'turn_context', payload: { cwd } },
      { type: 'event_msg', timestamp: day, payload: { info: { last_token_usage: { input_tokens: n + 1 } } } }].map((l) => JSON.stringify(l)).join('\n'));
    return branch;
  };
  repo.finish('one'); session(at('one'), 10);
  await repo.ask('fix/two'); repo.put(at('fix/two'), 't.txt'); repo.git(at('fix/two'), 'add', '-A'); repo.git(at('fix/two'), 'commit', '-m', 't');
  session(at('fix/two'), 100);
  repo.merge('fix/two');
  await repo.ask('three'); session(at('three'), 1000);
  const issues = { one: 1, 'fix/two': 2, three: 3 };
  const cost = async () => {
    const rows = await collectUsage({ root: app, worktrees: [app, at('three')], checkoutBranches: new Map([[app, 'main'], [at('three'), 'three']]), claudeConfigDir: claude, codexHome: codex, issueForBranch: async (b) => issues[b] ?? null });
    return Object.fromEntries(rows.map((r) => [`${r.tool} ${r.issue}`, r.input]));
  };
  const got = await cost();
  assert.equal(got['Claude Code 1'], 10); assert.equal(got['Claude Code 2'], 100);
  assert.equal(got['Codex 1'], 21); assert.equal(got['Codex 2'], 201); assert.equal(got['Codex 3'], 2001);
  repo.git(app, 'pack-refs', '--all');
  assert.deepEqual(await cost(), got, 'also when git keeps its branches in one file');
}));

test('a tracked path that is not valid UTF-8 keeps the folder, in clean too', () => inRepo(async (repo) => {
  const { app, git, touch, reviews } = repo;
  const dir = repo.finish('old');
  const raw = (args, input) => { const r = spawnSync('git', args, { cwd: dir, input }); assert.equal(r.status, 0, String(r.stderr)); return String(r.stdout).trim(); };
  const name = Buffer.from([0x66, 0xff, 0x2e, 0x74]);
  const oid = raw(['hash-object', '-w', '--stdin'], 'x');
  raw(['update-index', '-z', '--index-info'], Buffer.concat([Buffer.from(`100644 ${oid}\t`), name, Buffer.from([0])]));
  git(dir, '-c', 'user.name=T', 'commit', '-m', 'odd name');
  raw(['update-index', '-z', '--skip-worktree', '--stdin'], Buffer.concat([name, Buffer.from([0])])); // hidden: git does not say that this disk has no such file
  assert.equal(git(dir, 'status', '--porcelain'), '');
  git(app, 'update-ref', 'refs/remotes/origin/main', git(dir, 'rev-parse', 'HEAD')); // merged; the main checkout cannot hold the name on every disk
  reviews[0].sha = git(dir, 'rev-parse', 'HEAD');
  for (const ago of [2 * HOUR, 72 * HOUR]) {
    touch(dir, ago); reviews[0].mergedAt = new Date(Date.now() - ago / 2).toISOString();
    const { text } = await repo.clean({ change: (ctx) => { ctx.statfs = disk(1); const run = ctx.git; ctx.git = (a, o) => (a[0] === 'fetch' ? '' : run(a, o)); } });
    assert.match(text, /kept .*old: .*UTF-8/);
    assert.ok(has(dir, 'old.txt'));
  }
  assert.match((await repo.ask('next')).text, /^Folder: new /);
}));

// --- the small findings of the review of PR #581 (`huddle packages`) -------------------------------------------------------------------------

test('a disk that cannot share is known from one file, before any folder is made', () => inRepo(async (repo) => {
  const { app, install, git, at } = repo;
  install(app); install(app, 'web');
  git(app, 'worktree', 'add', '-b', 'one', at('one'), 'main');
  let tries = 0;
  const { text } = await repo.command(['packages', at('one')], { change: (ctx) => { ctx.cloneFile = (from, to) => {
    tries += 1;
    assert.deepEqual(fs.readdirSync(path.dirname(to)), ['.gitignore'], 'no folder yet');
    throw Object.assign(new Error('x'), { code: 'ENOTSUP' });
  }; } });
  assert.match(text, /cannot share files/);
  assert.equal(tries, 2, 'one for each install');
}));

test('the real reason is said when the source changes, or another session fills the folder, during the copy', () => inRepo(async (repo) => {
  const { app, install, git, at, put } = repo;
  const attempt = async (name, during) => {
    fs.rmSync(path.join(app, 'node_modules'), { recursive: true, force: true });
    install(app);
    git(app, 'worktree', 'add', '-b', name, at(name), 'main');
    let n = 0;
    const { text } = await repo.command(['packages', at(name)], { change: (ctx) => { ctx.cloneFile = (from, to) => { n += 1; if (n === 2) during(at(name)); fs.copyFileSync(from, to); }; } });
    assert.doesNotMatch(text, /cannot share|could not be copied|ENOENT/, text);
    return text;
  };
  assert.match(await attempt('gone', () => fs.rmSync(path.join(app, 'node_modules/b'), { recursive: true })), /its install changed during the copy/);
  assert.match(await attempt('aside', () => fs.renameSync(path.join(app, 'node_modules/b'), path.join(app, 'node_modules/.b-Ab12Cd34'))), /its install changed during the copy/);
  assert.match(await attempt('filled', (dir) => put(dir, 'node_modules/mine.js')), /another session (filled|installed)/);
  assert.deepEqual(fs.readdirSync(path.join(at('filled'), 'node_modules')), ['mine.js']);
}));

test('a source with a package that lost its package.json is refused', () => inRepo(async (repo) => {
  const { app, install, git, at } = repo;
  install(app); install(app, 'web');
  fs.rmSync(path.join(app, 'node_modules/b/package.json'));
  git(app, 'worktree', 'add', '-b', 'one', at('one'), 'main');
  const { text } = await repo.command(['packages', at('one')]);
  assert.match(text, /reused in web .*still to install: the root folder \(its install is not complete\)/);
}));

// --- the skills ------------------------------------------------------------------------------------------------------------------------------

test('the skills ask for the folder with the one command, and tell the person its line', () => {
  const skill = (f) => read(import.meta.dirname, '../../skills/huddle-play', f).replace(/\s+/g, ' ');
  for (const f of ['SKILL.md', 'parallel.md']) assert.match(skill(f), /bin\/huddle" worktree <branch>`/, f);
  assert.match(skill('SKILL.md'), /reused or new/);
  assert.match(skill('SKILL.md'), /from the main checkout[^.]*`node "\$\{CLAUDE_PLUGIN_ROOT\}\/bin\/huddle" worktree <branch>`/);
});
