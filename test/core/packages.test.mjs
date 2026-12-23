// Issue #576, docs/design.md §16: which installed packages a new worktree may start with. Pure rules; the files are in test/cli/share-packages.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { installProblem, installScripts, lockFolders, packageFolders, packagesText } from '../../lib/core/packages.mjs';

const lockOf = (packages, extra = {}) => ({ lockfileVersion: 3, packages: { '': { name: 'app' }, ...packages }, ...extra });
const hiddenOf = (packages) => ({ lockfileVersion: 3, packages });
const dep = (version = '1.0.0', extra = {}) => ({ version, integrity: `sha512-${version}`, ...extra });

test('the folders with a lock file: the root first, then by name; one inside node_modules is not the project\'s', () => {
  assert.deepEqual(lockFolders(['apps/web/package-lock.json', 'package-lock.json', 'api/npm-shrinkwrap.json', 'api/package-lock.json', 'node_modules/x/package-lock.json', 'src/a.js']),
    [{ dir: '', lock: 'package-lock.json' }, { dir: 'api', lock: 'npm-shrinkwrap.json' }, { dir: 'apps/web', lock: 'package-lock.json' }], 'npm reads the shrinkwrap first');
  assert.deepEqual(lockFolders(['yarn.lock', 'web/pnpm-lock.yaml', 'bun.lock']), [{ dir: '', lock: null }, { dir: 'web', lock: null }], 'another package manager');
  assert.deepEqual(lockFolders([]), []);
});

test('an install is complete only when it is exactly what the lock file asks for', () => {
  const lock = lockOf({ 'node_modules/a': dep(), 'node_modules/b': dep('2.0.0', { dev: true }) });
  const all = { 'node_modules/a': dep(), 'node_modules/b': dep('2.0.0', { dev: true }) };
  assert.equal(installProblem(lock, hiddenOf(all)), null);
  const bad = (packages, l = lock) => assert.equal(typeof installProblem(l, hiddenOf(packages)), 'string');
  bad({ 'node_modules/a': dep() }); // installed with --omit=dev
  bad({ ...all, 'node_modules/a': dep('1.0.1') }); // installed for an older lock file
  bad({ ...all, 'node_modules/a': dep('1.0.0', { integrity: 'sha512-other' }) });
  bad({ ...all, 'node_modules/a': { ...dep(), link: true } });
  bad({ ...all, 'node_modules/c': dep() }); // npm install --no-save c
  bad(all, { lockfileVersion: 1, dependencies: {} }); // an old lock file cannot be compared
  assert.equal(typeof installProblem(lock, null), 'string');
  assert.equal(typeof installProblem(null, hiddenOf(all)), 'string');
  const gitDep = (sha) => ({ version: '1.0.0', resolved: `git+ssh://git@example.com/a.git#${sha}` });
  bad({ 'node_modules/g': gitDep('aaa') }, lockOf({ 'node_modules/g': gitDep('bbb') })); // the same version, another commit
});

test('an optional package may be missing: npm calls that install complete', () => {
  const lock = lockOf({ 'node_modules/a': dep(), 'node_modules/win': dep('1.0.0', { optional: true, os: ['win32'] }), 'node_modules/d': dep('1.0.0', { devOptional: true }) });
  assert.equal(installProblem(lock, hiddenOf({ 'node_modules/a': dep(), 'node_modules/d': dep() })), null);
  assert.equal(typeof installProblem(lock, hiddenOf({ 'node_modules/a': dep() })), 'string', 'devOptional is needed for development');
});

test('the node_modules of an install: the root one last, those of its workspaces, and none outside the project', () => {
  assert.deepEqual(packageFolders({ 'packages/a': {}, 'packages/a/node_modules/x': {}, 'packages/a/node_modules/x/node_modules/y': {}, 'node_modules/z': {} }), ['packages/a/node_modules', 'node_modules']);
  assert.deepEqual(packageFolders({}), ['node_modules']);
  assert.equal(packageFolders({ '../shared/node_modules/x': {} }), null);
});

test('the scripts npm runs at the end of an install, which a reuse does not run', () => {
  assert.deepEqual(installScripts({ scripts: { test: 'x', postinstall: 'patch-package', prepare: 'husky' } }), ['postinstall', 'prepare']);
  assert.deepEqual(installScripts({}), []);
  assert.deepEqual(installScripts(null), []);
});

test('one line says what was reused, what must still be installed and what did not run', () => {
  const none = { dir: 'apps/api', state: 'install', reason: 'no other folder has them installed' };
  const root = { dir: '', state: 'reused', from: 'the main checkout', count: 444, scripts: [] };
  const line = packagesText([root, { ...root, dir: 'apps/web', count: 1, scripts: ['postinstall'] }, none]);
  assert.doesNotMatch(line, /\n/);
  assert.match(line, /reused in the root folder \(444, from the main checkout\), apps\/web \(1, from the main checkout\)/);
  assert.match(line, /still to install: apps\/api \(no other folder has them installed\)/i);
  assert.match(line, /did not run here: postinstall of apps\/web/i);
  assert.match(packagesText([{ dir: '', state: 'present' }]), /already installed in the root folder/);
  assert.match(packagesText([]), /no lock file/i);
  const many = packagesText(Array.from({ length: 8 }, (_, i) => ({ ...none, dir: `p${i}` })));
  assert.match(many, /p4 .* and 3 more/);
  assert.doesNotMatch(many, /p5/);
});
