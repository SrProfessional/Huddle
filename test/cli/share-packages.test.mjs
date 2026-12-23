// Issue #576, docs/design.md §16: `huddle packages` fills the node_modules of a new worktree with copies that share the disk. Real git and real files in
// temporary folders. Most disks of a CI cannot clone, so the clone is a fake that copies; the last tests use a disk that refuses, and the real one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { run } from '../../lib/cli/run.mjs';
import { realContext } from '../../lib/cli/main.mjs';

const WINDOWS = process.platform === 'win32';
const HOUR = 3600 * 1000;
const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
const dep = (version = '1.0.0', extra = {}) => ({ version, integrity: `sha512-${version}`, ...extra });
const DEPS = { 'node_modules/@s/b': dep(), 'node_modules/a': dep(), 'node_modules/a/node_modules/c': dep('3.0.0') };

/** A throwaway repo with a main checkout; `fn` gets the tools to install in it and to start worktrees. Everything lives in one temporary folder. */
async function inRepo(fn) {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'hp-')));
  try {
    const empty = path.join(tmp, 'empty.gitconfig');
    fs.writeFileSync(empty, '');
    const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: empty, GIT_CONFIG_NOSYSTEM: '1' };
    const app = path.join(tmp, 'app');
    fs.mkdirSync(app);
    const git = (cwd, ...args) => { const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
    const put = (root, rel, text, mode) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); if (mode) fs.chmodSync(f, mode); return f; };
    const lock = (root, dir = '', packages = DEPS) => put(root, path.join(dir, 'package-lock.json'), json({ lockfileVersion: 3, packages: { '': { name: 'app' }, ...packages } }));
    /** What npm leaves: the packages, and its own list of them at the end. An hour old, unless `at` says otherwise. */
    const install = (root, dir = '', packages = DEPS, { at = Date.now() - HOUR } = {}) => {
      for (const key of Object.keys(packages)) if (key.includes('node_modules/') && !packages[key].link) put(root, path.join(dir, key, 'index.js'), `// ${key}\n`);
      const marker = put(root, path.join(dir, 'node_modules/.package-lock.json'), json({ lockfileVersion: 3, packages }));
      fs.utimesSync(marker, new Date(at), new Date(at));
    };
    const commit = () => { git(app, 'add', '-A'); git(app, 'commit', '-m', 'work'); };
    const start = (name) => { const dir = path.join(app, '.claude', 'worktrees', name); git(app, 'worktree', 'add', '-b', name, dir); return dir; };
    git(app, 'init', '-b', 'main');
    put(app, '.gitignore', 'node_modules\n.claude/worktrees/\n');
    const packages = async (dir, over = {}, args = []) => {
      const out = [];
      const ctx = Object.assign(realContext(dir, out), { err: (s) => out.push(`ERR ${s}`), cloneFile: (from, to) => fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL) }, over);
      assert.equal(await run(['packages', ...args], ctx), 0, out.join('\n'));
      assert.equal(out.length, 1, out.join('\n'));
      assert.doesNotMatch(out[0], /\n/);
      return out[0];
    };
    await fn({ tmp, app, git, put, lock, install, commit, start, packages });
  } finally { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); }
}
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const has = (...p) => fs.existsSync(path.join(...p));
/** Every path under `dir` with its content or link, to see that nothing changed. */
function snapshot(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).map((e) => {
    const f = path.join(e.parentPath, e.name);
    return `${path.relative(dir, f)} ${e.isSymbolicLink() ? fs.readlinkSync(f) : e.isFile() ? read(f) : ''} ${fs.lstatSync(f).mode}`;
  }).sort();
}

test('a new worktree gets the packages of the root and of subfolders, and what it changes stays its own', () => inRepo(async ({ app, git, put, lock, install, commit, start, packages }) => {
  lock(app); lock(app, 'apps/web', { 'node_modules/w': dep() });
  commit();
  install(app); install(app, 'apps/web', { 'node_modules/w': dep() });
  const before = snapshot(path.join(app, 'node_modules'));
  const one = start('one');
  const line = await packages(one);
  assert.match(line, /reused in the root folder \(3, from the main checkout\), apps\/web \(1, from the main checkout\)/);
  assert.doesNotMatch(line, /still to install/i);
  assert.deepEqual(snapshot(path.join(one, 'node_modules')), before);
  assert.equal(git(one, 'status', '--porcelain'), '');
  assert.ok(!fs.lstatSync(path.join(one, 'node_modules')).isSymbolicLink(), 'never a link to a live folder');

  put(one, 'node_modules/a/index.js', 'changed');
  put(one, 'node_modules/new/index.js', 'added');
  fs.rmSync(path.join(one, 'node_modules/@s'), { recursive: true });
  assert.deepEqual(snapshot(path.join(app, 'node_modules')), before, 'the source is as it was');
}));

test('from another worktree when the main checkout has none, and by the folder given', () => inRepo(async ({ app, lock, install, commit, start, packages }) => {
  lock(app); commit();
  const one = start('one'); const two = start('two');
  install(one);
  assert.match(await packages(app, {}, [path.join('.claude', 'worktrees', 'two')]), /root folder \(3, from the worktree one\)/);
  assert.ok(has(two, 'node_modules/a/index.js'));
  assert.ok(!has(app, 'node_modules'), 'only the folder it was given');
}));

test('another lock file: nothing is copied, and no folder changes', () => inRepo(async ({ app, lock, install, commit, start, packages }) => {
  lock(app); commit(); install(app);
  const before = snapshot(path.join(app, 'node_modules'));
  const one = start('one');
  fs.appendFileSync(path.join(one, 'package-lock.json'), '\n'); // one byte
  assert.match(await packages(one), /still to install: the root folder \(.*another lock file/i);
  assert.ok(!has(one, 'node_modules'));
  assert.deepEqual(snapshot(path.join(app, 'node_modules')), before);
}));

test('an install that is not complete, or may still be running, is never a source', () => inRepo(async ({ app, put, lock, install, commit, start, packages }) => {
  lock(app); put(app, 'package.json', json({ name: 'app' })); commit();
  const one = start('one');
  const nm = path.join(app, 'node_modules');
  const refused = async (why, over) => {
    const line = await packages(one, over);
    assert.match(line, /still to install: the root folder/i, why);
    assert.ok(!has(one, 'node_modules'), why);
    fs.rmSync(nm, { recursive: true, force: true });
    return line;
  };
  install(app); fs.rmSync(path.join(nm, '.package-lock.json'));
  assert.match(await refused('npm writes its list at the end'), /not complete/);
  install(app, '', { ...DEPS, 'node_modules/a': dep('0.9.0') });
  await refused('installed for an older lock file');
  install(app); fs.rmSync(path.join(nm, 'a/node_modules/c'), { recursive: true });
  await refused('a package is gone');
  install(app); put(app, 'node_modules/new/index.js', 'x');
  await refused('npm install new is running: its list is still the old one');
  install(app); put(app, 'node_modules/.a-Ab12Cd34/index.js', 'x');
  await refused('npm put an old package aside');
  install(app); put(app, 'package.json', json({ scripts: { postinstall: 'x' } })); fs.utimesSync(path.join(nm, '.package-lock.json'), new Date(), new Date());
  await refused('npm runs the project\'s own scripts after its list');
  install(app);
  const cloneFile = (from, to) => { fs.copyFileSync(from, to); if (from.endsWith('index.js')) put(app, 'node_modules/a/late.js', 'x'); };
  assert.match(await refused('an install started during the copy', { cloneFile }), /changed/);
}));

test('links, executable files and workspaces are kept; caches of tools are not copied', { skip: WINDOWS && 'links and modes need another system' }, () => inRepo(async ({ app, put, lock, install, commit, start, packages }) => {
  const deps = { ...DEPS, 'node_modules/ws': { resolved: 'packages/ws', link: true }, 'packages/ws': { version: '1.0.0' }, 'packages/ws/node_modules/a': dep('2.0.0') };
  lock(app, '', deps); put(app, 'packages/ws/package.json', '{}'); commit();
  put(app, 'node_modules/a/cli.js', '#!/usr/bin/env node\n', 0o755);
  fs.mkdirSync(path.join(app, 'node_modules/.bin'));
  fs.symlinkSync('../a/cli.js', path.join(app, 'node_modules/.bin/a'));
  fs.symlinkSync('../packages/ws', path.join(app, 'node_modules/ws'));
  put(app, 'node_modules/.cache/tool/x', 'cache'); put(app, 'node_modules/.vite/deps/x', 'cache');
  install(app, '', deps);
  const one = start('one');
  assert.match(await packages(one), /reused in the root folder \(5,/);
  assert.equal(fs.readlinkSync(path.join(one, 'node_modules/.bin/a')), '../a/cli.js');
  assert.equal(fs.realpathSync.native(path.join(one, 'node_modules/ws')), path.join(one, 'packages/ws'), 'its own workspace, not the source\'s');
  assert.equal(fs.statSync(path.join(one, 'node_modules/a/cli.js')).mode & 0o777, 0o755);
  assert.ok(has(one, 'packages/ws/node_modules/a/index.js'));
  assert.ok(!has(one, 'node_modules/.cache') && !has(one, 'node_modules/.vite'));

  const two = start('two');
  fs.symlinkSync(path.join(app, 'packages/ws'), path.join(app, 'node_modules/.bin/abs'));
  fs.rmSync(path.join(one, 'node_modules'), { recursive: true });
  assert.match(await packages(two), /still to install/i, 'an absolute link would lead into the source');
  assert.ok(!has(two, 'node_modules') && !has(two, 'packages/ws/node_modules'));
}));

test('a node_modules that is a link is no source, and one that is there is never touched', { skip: WINDOWS && 'links need another system' }, () => inRepo(async ({ tmp, app, put, lock, install, commit, start, packages }) => {
  lock(app); commit(); install(app);
  const one = start('one');
  put(one, 'node_modules/mine.js', 'mine');
  assert.match(await packages(one), /still to install: the root folder \(.*not complete/i);
  assert.deepEqual(fs.readdirSync(path.join(one, 'node_modules')), ['mine.js']);
  const two = start('two');
  await packages(two);
  assert.match(await packages(two), /already installed in the root folder/);
  fs.rmSync(path.join(two, 'node_modules'), { recursive: true });
  fs.renameSync(path.join(app, 'node_modules'), path.join(tmp, 'elsewhere'));
  fs.symlinkSync(path.join(tmp, 'elsewhere'), path.join(app, 'node_modules'));
  assert.match(await packages(two), /still to install/i);
  assert.ok(!has(two, 'node_modules'));
}));

for (const code of ['ENOTSUP', 'ENOSYS', 'EXDEV', 'ENOTTY', 'ENOSPC']) {
  test(`a clone that fails with ${code} leaves nothing behind and does not fail the Issue`, () => inRepo(async ({ app, lock, install, commit, start, packages }) => {
    lock(app); commit(); install(app);
    const one = start('one');
    let n = 0;
    const cloneFile = (from, to) => { if (n++ < 2) return fs.copyFileSync(from, to); throw Object.assign(new Error(`${code}: no`), { code }); };
    const line = await packages(one, { cloneFile });
    assert.match(line, /still to install: the root folder/i);
    if (code !== 'ENOSPC') assert.match(line, /cannot share/);
    assert.ok(!has(one, 'node_modules'));
    assert.ok(has(app, 'node_modules/a/index.js'));
  }));
}

test('the real clone never makes a plain copy: it shares the disk or copies nothing', () => inRepo(async ({ app, lock, install, commit, start, packages }) => {
  lock(app); commit(); install(app);
  const one = start('one');
  const line = await packages(one, { cloneFile: undefined });
  if (has(one, 'node_modules')) assert.match(line, /reused in the root folder/);
  else assert.match(line, /still to install: the root folder \(.*cannot share/i);
}));

test('no lock file, another package manager, and a folder that is no repo: one line, never an error', () => inRepo(async ({ tmp, app, put, commit, start, packages }) => {
  put(app, 'a.txt', 'a'); commit();
  assert.match(await packages(start('one')), /no lock file/i);
  put(app, 'yarn.lock', '#'); put(app, 'node_modules/a/index.js', 'x'); commit();
  const two = start('two');
  assert.match(await packages(two), /still to install: the root folder \(.*npm/i);
  assert.ok(!has(two, 'node_modules'));
  assert.match(await packages(app, {}, [path.join(tmp, 'nowhere')]), /install as usual/);
}));

test('a wrong argument prints the usage', async () => {
  for (const args of [['--all'], ['a', 'b']]) {
    const err = [];
    assert.equal(await run(['packages', ...args], { root: '/repo', err: (s) => err.push(s), out: () => {} }), 2);
    assert.match(err.join('\n'), /^Usage: huddle .*\| packages \[<folder>\]/);
  }
});
