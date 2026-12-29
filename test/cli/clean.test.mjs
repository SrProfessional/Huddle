// docs/design.md §16: `huddle clean`, and the hook that starts it. A fake `ctx.git` stands in for git; the last test runs the real one in a temporary folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../../lib/cli/run.mjs';
import { loadConfig } from '../../lib/cli/config.mjs';
import { realContext } from '../../lib/cli/main.mjs';
import { CONFIG, harness } from './harness.mjs';

const MAIN = '/home/ana/app';
const wtPath = (name) => `${MAIN}/.claude/worktrees/${name}`;
const entry = (p, branch, head) => [`worktree ${p}`, `HEAD ${head}`, branch ? `branch refs/heads/${branch}` : 'detached', ''].join('\n');

/** A repo in memory: `worktrees` are names under .claude/worktrees; `dirty` and `merged` are sets of names. Records every git call and every folder removed. */
function repo({ names = ['done'], dirty = [], trackedDeps = [], merged = names, failRemove = [], failFetch = false, base = 'origin/main', notARepo = false } = {}) {
  const calls = [];
  const removedDirs = [];
  const fail = (m, status = 1) => Object.assign(new Error(m), { status });
  const list = [entry(MAIN, 'main', 'sha-main'), ...names.map((n) => entry(wtPath(n), n, `sha-${n}`))].join('\n');
  const git = (args, opts = {}) => {
    calls.push({ args, cwd: opts.cwd });
    if (notARepo) throw fail('fatal: not a git repository');
    const [a, b] = args;
    if (a === 'worktree' && b === 'list') return list;
    if (a === 'fetch') { if (failFetch) throw fail('could not resolve host'); return ''; }
    if (a === 'symbolic-ref') throw fail('no origin/HEAD');
    if (a === 'rev-parse') { if (args.at(-1) === `${base}^{commit}`) return 'sha-base\n'; throw fail('bad ref'); }
    if (a === 'ls-files' && b === '-v') return ''; // the index, with its hidden files (Issue #577): the tests below use a real one
    if (a === 'ls-files') return trackedDeps.some((n) => opts.cwd === wtPath(n)) ? 'node_modules/index.js\n' : '';
    if (a === 'status') return dirty.some((n) => opts.cwd === wtPath(n)) ? ' M file.js\n' : '';
    if (a === 'merge-base') { if (merged.some((n) => args[2] === `sha-${n}`)) return ''; throw fail('not an ancestor'); }
    if (a === 'worktree' && b === 'remove') { if (failRemove.some((n) => args.at(-1) === wtPath(n))) throw fail('error: Permission denied\nsecond line'); return ''; }
    if (a === 'worktree' && b === 'prune') return '';
    throw fail(`unexpected git ${args.join(' ')}`);
  };
  return { git, calls, removedDirs, rm: (dir) => { removedDirs.push(dir); calls.push({ rm: dir }); }, gitCalls: (what) => calls.filter((c) => c.args?.[0] === what[0] && (!what[1] || c.args[1] === what[1])) };
}

function setup(over = {}, config = CONFIG) {
  const r = repo(over);
  const h = harness({ config });
  h.ctx.createPlatform = async () => { throw new Error('clean must not need a platform'); };
  Object.assign(h.ctx, { cwd: MAIN, platform: 'linux', now: () => Date.parse('2026-11-11T12:00:00Z'), git: r.git, rm: r.rm, touchedAt: () => 0, realpath: (p) => p });
  return { h, r };
}

test('clean removes the finished worktree and keeps the others, saying why', async () => {
  const { h, r } = setup({ names: ['done', 'wip', 'unmerged'], dirty: ['wip'], merged: ['done', 'wip'] });
  assert.equal(await run(['clean'], h.ctx), 0);
  assert.match(h.text(), new RegExp(`removed ${wtPath('done')}`));
  assert.match(h.text(), new RegExp(`kept ${wtPath('wip')}: uncommitted changes`));
  assert.match(h.text(), new RegExp(`kept ${wtPath('unmerged')}: not merged`));
  assert.match(h.text(), /1 removed, 2 kept/);
  assert.deepEqual(r.gitCalls(['worktree', 'remove']).map((c) => c.args.at(-1)), [wtPath('done')]);
});

test('clean never needs a login or a platform', async () => {
  const { h } = setup();
  assert.equal(await run(['clean'], h.ctx), 0);
});

test('clean --dry-run says what it would do and removes nothing', async () => {
  const { h, r } = setup();
  assert.equal(await run(['clean', '--dry-run'], h.ctx), 0);
  assert.match(h.text(), new RegExp(`would remove ${wtPath('done')}`));
  assert.deepEqual(r.removedDirs, []);
  assert.deepEqual(r.gitCalls(['worktree', 'remove']), []);
  assert.deepEqual(r.gitCalls(['worktree', 'prune']), []);
});

test('clean --quiet prints nothing, and still removes', async () => {
  const { h, r } = setup();
  assert.equal(await run(['clean', '--quiet'], h.ctx), 0);
  assert.equal(h.text(), '');
  assert.equal(h.errText(), '');
  assert.equal(r.gitCalls(['worktree', 'remove']).length, 1);
});

test('node_modules goes first, git never gets --force, and the worktrees are pruned at the end', async () => {
  const { h, r } = setup();
  await run(['clean'], h.ctx);
  const order = r.calls.filter((c) => c.rm || (c.args?.[0] === 'worktree' && ['remove', 'prune'].includes(c.args[1])));
  assert.equal(order[0].rm, path.join(wtPath('done'), 'node_modules'));
  assert.deepEqual(order[1].args.slice(0, 2), ['worktree', 'remove']);
  assert.deepEqual(order[2].args.slice(0, 2), ['worktree', 'prune']);
  for (const c of r.calls) assert.ok(!c.args?.includes('--force') && !c.args?.includes('-f'), 'no --force');
});

test('a worktree that cannot be removed is kept with the first line of the error, and the next one is still tried', async () => {
  const { h, r } = setup({ names: ['a', 'b'], failRemove: ['a'] });
  assert.equal(await run(['clean'], h.ctx), 0);
  assert.match(h.text(), new RegExp(`kept ${wtPath('a')}: could not remove: error: Permission denied`));
  assert.doesNotMatch(h.text(), /second line/);
  assert.match(h.text(), new RegExp(`removed ${wtPath('b')}`));
  assert.equal(r.gitCalls(['worktree', 'remove']).length, 2);
});

test('fetch runs once before judging; a failed fetch does not stop it; --no-fetch never fetches', async () => {
  const ok = setup();
  await run(['clean'], ok.h.ctx);
  assert.equal(ok.r.gitCalls(['fetch']).length, 1);
  const firstJudge = ok.r.calls.findIndex((c) => c.args?.[0] === 'merge-base');
  assert.ok(ok.r.calls.findIndex((c) => c.args?.[0] === 'fetch') < firstJudge, 'fetched before judging');

  const offline = setup({ failFetch: true });
  assert.equal(await run(['clean'], offline.h.ctx), 0);
  assert.match(offline.h.text(), /removed/);

  const skip = setup();
  await run(['clean', '--no-fetch'], skip.h.ctx);
  assert.deepEqual(skip.r.gitCalls(['fetch']), []);
});

test('the default branch of huddle.json is the base; with none resolvable, nothing is removed', async () => {
  const custom = setup({ base: 'origin/develop' }, { ...CONFIG, default_branch: 'develop' });
  await run(['clean'], custom.h.ctx);
  assert.match(custom.h.text(), /removed/);

  const none = setup({ base: 'origin/nothing' });
  assert.equal(await run(['clean'], none.h.ctx), 0);
  assert.match(none.h.text(), /default branch not found/);
  assert.deepEqual(none.r.gitCalls(['worktree', 'remove']), []);
});

test('the worktree the command runs in is kept', async () => {
  const { h, r } = setup();
  h.ctx.cwd = `${wtPath('done')}/lib`;
  await run(['clean'], h.ctx);
  assert.match(h.text(), new RegExp(`kept ${wtPath('done')}: current worktree`));
  assert.deepEqual(r.gitCalls(['worktree', 'remove']), []);
});

test('outside a git repo: an error for the person, silence with --quiet', async () => {
  const loud = setup({ notARepo: true });
  assert.equal(await run(['clean'], loud.h.ctx), 1);
  assert.match(loud.h.errText(), /huddle clean: .*not a git repository/);
  const quiet = setup({ notARepo: true });
  assert.equal(await run(['clean', '--quiet'], quiet.h.ctx), 0);
  assert.equal(quiet.h.errText() + quiet.h.text(), '');
});

test('clean refuses what it does not know', async () => {
  const { h } = setup();
  assert.equal(await run(['clean', '--force'], h.ctx), 2);
  assert.match(h.errText(), /Usage:.*clean/);
  const again = setup();
  assert.equal(await run(['clean', 'now'], again.h.ctx), 2);
});

test('the hook starts the clean process once, and not when clean_worktrees is false; its output does not change', async () => {
  const started = [];
  const on = harness();
  on.ctx.startClean = () => started.push('clean');
  assert.equal(await run(['hook'], on.ctx), 0);
  assert.deepEqual(started, ['clean']);
  assert.equal(on.text(), '', 'nothing pending: the hook stays silent as before');

  const off = harness({ config: { ...CONFIG, clean_worktrees: false } });
  off.ctx.startClean = () => started.push('again');
  assert.equal(await run(['hook'], off.ctx), 0);
  assert.deepEqual(started, ['clean']);
});

test('a clean process that cannot start never breaks the hook', async () => {
  const h = harness();
  h.ctx.startClean = () => { throw new Error('spawn failed'); };
  assert.equal(await run(['hook'], h.ctx), 0);
  assert.equal(h.errText(), '');
});

test('clean_worktrees in huddle.json is a boolean, and nothing else', () => {
  const read = (value) => () => JSON.stringify({ ...CONFIG, clean_worktrees: value });
  assert.equal(loadConfig('/repo', read(false)).clean_worktrees, false);
  assert.equal(loadConfig('/repo', read(true)).clean_worktrees, true);
  assert.throws(() => loadConfig('/repo', read('no')), /clean_worktrees/);
});

// --- real git, in a temporary folder: no network, no GitHub -----------------------------------------------------------------------------

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'bin', 'huddle');
// An empty config file of our own (os.devNull is not a usable git config on Windows): the test never reads the machine's git settings.
// It is set for this whole process, because Huddle's own git runs in it too: with the settings of the machine, that one converted the line endings on
// Windows (core.autocrlf=true, the default of Git for Windows) and the git of the test did not, which no real computer has (Issue #599).
const SETTINGS = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-git-'));
process.env.GIT_CONFIG_GLOBAL = path.join(SETTINGS, 'empty.gitconfig');
process.env.GIT_CONFIG_NOSYSTEM = '1';
fs.writeFileSync(process.env.GIT_CONFIG_GLOBAL, '');
test.after(() => fs.rmSync(SETTINGS, { recursive: true, force: true, maxRetries: 5 }));
const envFor = () => ({ ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' });
/** A path as `clean` says it: as git gives it, with `/` also on Windows, where the ones of Node have `\`. Elsewhere, the same path. */
const said = (p) => (path.sep === '\\' ? p.replaceAll('\\', '/') : p);

test('real git: clean removes finished worktrees but preserves ignored local data in Codex', () => {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'huddle-clean-')));
  const ENV = { ...envFor(), TMPDIR: tmp, TMP: tmp, TEMP: tmp, CODEX_HOME: path.join(tmp, 'codex') };
  const git = (cwd, ...args) => {
    const r = spawnSync('git', args, { cwd, env: ENV, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  try {
    const origin = path.join(tmp, 'origin.git');
    const app = path.join(tmp, 'app');
    fs.mkdirSync(origin);
    git(origin, 'init', '--bare', '-b', 'main');
    fs.mkdirSync(app);
    git(app, 'init', '-b', 'main');
    fs.writeFileSync(path.join(app, 'huddle.json'), JSON.stringify(CONFIG));
    fs.writeFileSync(path.join(app, '.gitignore'), 'node_modules\n.claude/worktrees/\nlocal-notes.txt\n');
    git(app, 'add', '-A');
    git(app, 'commit', '-m', 'first');
    git(app, 'remote', 'add', 'origin', origin);
    git(app, 'push', '-u', 'origin', 'main');

    const make = (name, { commit = true, merge = false, codex = false, dependencies = 'directory' } = {}) => {
      const dir = codex ? path.join(ENV.CODEX_HOME, 'worktrees', name, 'app') : path.join(app, '.claude', 'worktrees', name);
      git(app, 'worktree', 'add', dir, '-b', name, 'main');
      if (dependencies === 'directory') {
        fs.mkdirSync(path.join(dir, 'node_modules', 'dep'), { recursive: true });
        fs.writeFileSync(path.join(dir, 'node_modules', 'dep', 'index.js'), 'x');
      } else {
        fs.writeFileSync(path.join(dir, 'node_modules'), 'personal notes in an ignored regular file');
      }
      if (commit) { fs.writeFileSync(path.join(dir, `${name}.txt`), name); git(dir, 'add', '-A'); git(dir, 'commit', '-m', name); }
      if (merge) git(app, 'merge', '--no-ff', '-m', `merge ${name}`, name);
      return dir;
    };
    const old = (dir) => { // 3 days ago: the time of the worktree's own HEAD reflog is what counts
      const log = path.join(git(dir, 'rev-parse', '--absolute-git-dir'), 'logs', 'HEAD');
      const t = new Date(Date.now() - 72 * 3600 * 1000);
      fs.utimesSync(log, t, t);
    };
    const done = make('done', { merge: true });
    const unmerged = make('unmerged');
    const dirty = make('dirty', { merge: true });
    fs.writeFileSync(path.join(dirty, 'notes.txt'), 'not committed');
    const fresh = make('fresh', { commit: false });
    const codexDone = make('codex-done', { merge: true, codex: true });
    const codexLocal = make('codex-local', { merge: true, codex: true });
    const codexIgnoredFile = make('codex-ignored-file', { merge: true, codex: true, dependencies: 'file' });
    fs.writeFileSync(path.join(codexLocal, 'local-notes.txt'), 'not committed');
    for (const d of [done, unmerged, dirty, codexDone, codexLocal, codexIgnoredFile]) old(d);
    git(app, 'push', 'origin', 'main');

    // --no-fetch: the merged branches are pushed already, and this process must never call a real gh.
    const dry = spawnSync(process.execPath, [BIN, 'clean', '--dry-run', '--no-fetch'], { cwd: app, env: ENV, encoding: 'utf8' });
    assert.equal(dry.status, 0, dry.stderr);
    assert.ok(dry.stdout.includes(`would remove ${said(codexDone)}`), dry.stdout);
    for (const dir of [codexLocal, codexIgnoredFile]) assert.ok(dry.stdout.includes(`kept ${said(dir)}: ignored local files`), dry.stdout);

    const r = spawnSync(process.execPath, [BIN, 'clean', '--no-fetch'], { cwd: app, env: ENV, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!fs.existsSync(done), 'the finished worktree is gone, with its node_modules');
    assert.ok(!fs.existsSync(codexDone), 'the ignored root dependency directory is disposable');
    assert.ok(fs.existsSync(path.join(codexLocal, 'local-notes.txt')), 'ignored local data stays');
    for (const kept of [unmerged, dirty, fresh, codexLocal, codexIgnoredFile]) assert.ok(fs.existsSync(path.join(kept, 'node_modules')), `${kept} stays`);
    assert.match(r.stdout, /kept .*unmerged: not merged/);
    assert.match(r.stdout, /kept .*dirty: uncommitted changes/);
    assert.match(r.stdout, /kept .*fresh: touched less than 24 hours ago/);
    assert.equal(git(app, 'worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree ')).length, 6, 'main and five worktrees');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  }
});

// docs/design.md §21: with a staging branch an Issue is finished when it is merged there, so that is the base `clean` judges by.
test('clean with a staging branch judges merged against origin/<staging>, not the default branch', async () => {
  const { h, r } = setup({ names: ['done'], base: 'origin/staging' }, { ...CONFIG, staging_branch: 'staging' });
  assert.equal(await run(['clean'], h.ctx), 0);
  assert.match(h.text(), new RegExp(`removed ${wtPath('done')}`));
  assert.equal(r.gitCalls(['merge-base'])[0].args.at(-1), 'origin/staging');
  assert.ok(!r.calls.some((c) => c.args?.at(-1) === 'origin/main^{commit}'), 'the default branch is not even looked at');
});

test('clean with a staging branch that does not exist keeps everything instead of judging by the default branch', async () => {
  const { h, r } = setup({ names: ['done'], base: 'origin/main' }, { ...CONFIG, staging_branch: 'staging' });
  assert.equal(await run(['clean'], h.ctx), 0);
  assert.equal(r.gitCalls(['worktree', 'remove']).length, 0);
  assert.match(h.text(), /kept/);
});

test('clean without a staging branch still judges by origin/<default branch>', async () => {
  const { h, r } = setup({ names: ['done'] });
  assert.equal(await run(['clean'], h.ctx), 0);
  assert.equal(r.gitCalls(['merge-base'])[0].args.at(-1), 'origin/main');
});

test('clean registers a private temporary directory, lists ownership and age, and removes only eligible directories', async () => {
  const { h, r } = setup({ names: [] });
  const tempRoot = '/private/var/user-temp';
  const scratch = new Map();
  Object.assign(h.ctx, {
    tempRoot,
    makeTempDir: (prefix) => `${prefix}Aa012z`,
    tempEntries: () => [...scratch.keys()].map((p) => path.basename(p)),
    inspectTempDir: (p) => scratch.get(p) ?? null,
    realpath: (p) => p,
  });
  assert.equal(await run(['clean', '--temp-dir'], h.ctx), 0);
  const owned = h.text();
  assert.equal(path.dirname(owned), path.normalize(tempRoot));
  assert.match(path.basename(owned), /^hd-[a-f0-9]{6}-Aa012z$/);
  const prefix = path.basename(owned).slice(0, -6);
  const marker = h.ctx.readFile(path.join(owned, '.huddle-temp'));
  assert.match(marker, /^huddle-tmp-[a-f0-9]{12}-$/, 'the whole id of the repo is in the marker');
  assert.equal(marker.slice(11, 17), prefix.slice(3, 9));
  const older = path.join(tempRoot, `${marker}Ol012z`); // the name Huddle gave before Issue #566
  const fresh = path.join(tempRoot, `${prefix}Fr012z`);
  const missingMarker = path.join(tempRoot, `${prefix}No012z`);
  const other = path.join(tempRoot, 'huddle-tmp-other-Ot012z');
  const unrelated = path.join(tempRoot, 'another-program');
  const checkout = path.join(tempRoot, `${prefix}Git12z`);
  const link = path.join(tempRoot, `${prefix}Lk012z`);
  scratch.set(owned, { marker, touchedAt: 0 });
  scratch.set(older, { marker, touchedAt: 0 });
  scratch.set(fresh, { marker, touchedAt: h.ctx.now() });
  scratch.set(missingMarker, { marker: null, touchedAt: 0 });
  scratch.set(other, { marker: prefix, touchedAt: 0 });
  scratch.set(unrelated, { marker: null, touchedAt: 0 });
  scratch.set(checkout, { marker, touchedAt: 0, containsGit: true });
  scratch.set(link, { marker, touchedAt: 0 });
  h.ctx.realpath = (p) => p === link ? owned : p;

  h.out.length = 0;
  assert.equal(await run(['clean', '--dry-run'], h.ctx), 0);
  assert.ok(h.text().includes(`would remove ${owned}`));
  for (const [p, reason] of [[fresh, '24 hours'], [missingMarker, 'ownership'], [other, 'another repository'], [checkout, 'Git checkout'], [link, 'linked path']]) {
    const line = h.text().split('\n').find((line) => line.startsWith(`kept ${p}:`));
    assert.ok(line?.includes(reason), line ?? p);
  }
  assert.ok(!h.text().includes(unrelated));
  assert.deepEqual(r.removedDirs, []);

  assert.equal(await run(['clean'], h.ctx), 0);
  assert.deepEqual(r.removedDirs, [owned, older]);
  assert.deepEqual(r.gitCalls(['worktree', 'prune']), []);

  assert.equal(await run(['clean', '--remove-temp-dir', missingMarker], h.ctx), 1);
  assert.equal(await run(['clean', '--remove-temp-dir', checkout], h.ctx), 1);
  assert.equal(await run(['clean', '--remove-temp-dir', link], h.ctx), 1);
  assert.deepEqual(r.removedDirs, [owned, older]);
  assert.equal(await run(['clean', '--remove-temp-dir', fresh], h.ctx), 0);
  assert.deepEqual(r.removedDirs, [owned, older, fresh]);
});

test('clean leaves tracked node_modules to git rather than damaging a clean worktree', async () => {
  const { h, r } = setup({ trackedDeps: ['done'] });
  assert.equal(await run(['clean'], h.ctx), 0);
  assert.deepEqual(r.removedDirs, []);
  assert.equal(r.gitCalls(['worktree', 'remove']).length, 1);
});

test('clean checks a Codex worktree again before touching its dependencies', async () => {
  const { h, r } = setup({ names: ['done'] });
  h.ctx.codexWorktrees = '/home/ana/custom-codex/worktrees';
  const codex = `${h.ctx.codexWorktrees}/done/app`;
  let listings = 0;
  h.ctx.git = (args, opts) => {
    if (args[0] === 'worktree' && args[1] === 'list') {
      const lock = ++listings === 1 ? '' : 'locked task resumed\n';
      return `${entry(MAIN, 'main', 'sha-main')}\n${entry(codex, 'done', 'sha-done')}${lock}`;
    }
    return r.git(args, opts);
  };
  assert.equal(await run(['clean'], h.ctx), 0);
  assert.match(h.text(), /kept .*\/done\/app: locked/);
  assert.deepEqual(r.removedDirs, []);
  assert.deepEqual(r.gitCalls(['worktree', 'remove']), []);
});

test('clean keeps a Codex worktree whose ignored local files appeared after planning', async () => {
  const { h, r } = setup({ names: ['done'] });
  h.ctx.codexWorktrees = '/home/ana/custom-codex/worktrees';
  const codex = `${h.ctx.codexWorktrees}/done/app`;
  let checks = 0;
  h.ctx.git = (args, opts) => {
    if (args[0] === 'worktree' && args[1] === 'list') {
      return `${entry(MAIN, 'main', 'sha-main')}\n${entry(codex, 'done', 'sha-done')}`;
    }
    if (args[0] === 'status' && args.includes('--ignored=matching')) {
      return ++checks === 1 ? '' : '!! local-notes.txt\0';
    }
    return r.git(args, opts);
  };
  assert.equal(await run(['clean'], h.ctx), 0);
  assert.equal(checks, 2);
  assert.match(h.text(), /kept .*\/done\/app: ignored local files/);
  assert.deepEqual(r.removedDirs, []);
  assert.deepEqual(r.gitCalls(['worktree', 'remove']), []);
});

test('clean rechecks ignored Codex data after removing the disposable dependencies', async () => {
  const { h, r } = setup({ names: ['done'] });
  h.ctx.codexWorktrees = '/home/ana/custom-codex/worktrees';
  const codex = `${h.ctx.codexWorktrees}/done/app`;
  h.ctx.git = (args, opts) => {
    if (args[0] === 'worktree' && args[1] === 'list') {
      return `${entry(MAIN, 'main', 'sha-main')}\n${entry(codex, 'done', 'sha-done')}`;
    }
    if (args[0] === 'status' && args.includes('--ignored=matching')) {
      return r.removedDirs.length ? '!! local-notes.txt\0' : '';
    }
    return r.git(args, opts);
  };
  assert.equal(await run(['clean'], h.ctx), 0);
  assert.match(h.text(), /kept .*\/done\/app: ignored local files/);
  assert.deepEqual(r.removedDirs, [path.join(codex, 'node_modules')]);
  assert.deepEqual(r.gitCalls(['worktree', 'remove']), []);
});

// --- Issue #566: a merged Issue gives its disk back at once ------------------------------------------------------------------------------

const AT = Date.parse('2026-11-11T12:00:00Z');
const MINUTE = 60 * 1000;

/** One worktree `done` touched an hour ago, whose PR #7 (Closes #5) was merged at its head. `reviews`/`heads` are what the platform answers. */
function merged({ reviews, heads = { 7: 'sha-done' }, touched = AT - 60 * MINUTE, marks, session, waits, failing = false, config = CONFIG, ...over } = {}) {
  const { h, r } = setup(over, config);
  const asked = [];
  reviews ??= [{ number: 7, base: 'main', head: 'done', body: 'Closes #5', mergedAt: '2026-11-11T11:30:00Z', mergeSha: 'm7' }];
  const files = { builders: marks, waits };
  const read = h.ctx.readFile;
  Object.assign(h.ctx, {
    statfs: () => ({ blocks: 1e9, bavail: 1e6, bsize: 4096 }), // little disk: no finished folder is kept for the next Issue (Issue #574, test/cli/worktree-reuse.test.mjs)
    touchedAt: () => touched, session: { tool: 'claude', id: session ?? null }, isAlive: (pid) => pid === 4242,
    measure: (p) => ({ bytes: p.endsWith('node_modules') ? 400e6 : 20e6, newest: 0 }),
    readFile: (p) => (files.builders && /builders/.test(p) ? JSON.stringify(files.builders) : files.waits && /huddle-waits-[a-f0-9]+\.beat$/.test(p) ? JSON.stringify(files.waits) : read(p)),
    createPlatform: async () => {
      if (failing) throw new Error('offline');
      return {
        mergedReviews: async (base, opts) => { asked.push(['mergedReviews', base, opts]); return reviews; },
        reviewHead: async (n) => { asked.push(['reviewHead', n]); if (!heads[n]) throw new Error('no head'); return heads[n]; },
        issueState: async () => ({ open: true, merged: false }),
      };
    },
  });
  return { h, r, asked, removed: () => r.gitCalls(['worktree', 'remove']).map((c) => c.args.at(-1)) };
}

test('a merged Issue gives its worktree back with no 24-hour wait, and clean says how much space', async () => {
  const m = merged();
  assert.equal(await run(['clean'], m.h.ctx), 0);
  assert.deepEqual(m.removed(), [wtPath('done')]);
  assert.match(m.h.text(), new RegExp(`removed ${wtPath('done')} \\(gave back up to about 420 MB\\)`));
  assert.match(m.h.text().split('\n').at(-1), /^1 removed, 0 kept\. Gave back up to about 420 MB\.$/);
  for (const c of m.r.calls) assert.ok(!c.args?.includes('--force') && !c.args?.includes('-f'), 'no --force');
});

test('a squash merge counts too: the head is the merged head, though it is no ancestor of the base', async () => {
  const m = merged({ merged: [] });
  await run(['clean'], m.h.ctx);
  assert.deepEqual(m.removed(), [wtPath('done')]);
});

test('what must be kept stays, although its branch had a merged PR/MR', async () => {
  const pr = (extra) => [{ number: 7, base: 'main', head: 'done', body: 'Closes #5', mergedAt: 'x', mergeSha: 'm', ...extra }];
  const cases = {
    'a new branch with no commit (its head is the tip of the base)': [{ reviews: pr({ head: 'other' }) }, /24 hours/],
    'a head that moved after the merge': [{ heads: { 7: 'sha-older' } }, /24 hours/],
    'uncommitted or untracked files': [{ dirty: ['done'] }, /24 hours|uncommitted/],
    'the merged head cannot be read': [{ heads: {} }, /24 hours/],
    'the platform cannot be read': [{ failing: true }, /24 hours/],
    'when it was touched cannot be read': [{ touched: null }, /24 hours/],
    'touched a few minutes ago by nobody known': [{ touched: AT - 5 * MINUTE }, /session/],
    'another session took the Issue a few minutes ago': [{ marks: { 5: { session: 's2', tool: 'claude', at: AT - 5 * MINUTE } }, session: 's1' }, /session/],
    'a session waits for the Issue': [{ waits: { 5: { at: AT, pid: 4242 } } }, /session/],
  };
  for (const [name, [over, reason]] of Object.entries(cases)) {
    const m = merged(over);
    assert.equal(await run(['clean'], m.h.ctx), 0, name);
    assert.deepEqual(m.removed(), [], name);
    assert.deepEqual(m.r.removedDirs, [], name);
    assert.match(m.h.text(), reason, name);
    assert.doesNotMatch(m.h.text(), /Gave back/i, name);
  }
});

test('the newest merged PR/MR of the branch is the one that counts', async () => {
  const review = (number) => ({ number, base: 'main', head: 'done', body: 'Closes #5', mergedAt: 'x', mergeSha: 'm' });
  const m = merged({ reviews: [review(9), review(7)], heads: { 9: 'sha-newer', 7: 'sha-done' } });
  await run(['clean'], m.h.ctx);
  assert.deepEqual(m.removed(), []);
});

test('the default and the staging branch are never an Issue\'s branch', async () => {
  const m = merged({ names: ['develop'], reviews: [{ number: 7, base: 'staging', head: 'develop', body: '', mergedAt: 'x' }], heads: { 7: 'sha-develop' }, base: 'origin/staging', config: { ...CONFIG, default_branch: 'develop', staging_branch: 'staging' } });
  await run(['clean'], m.h.ctx);
  assert.deepEqual(m.removed(), []);
});

test('a worktree touched after its merge was taken up again: it stays 24 hours from that touch, also for its own session, and then goes (Issue #574)', async () => {
  const again = (hours) => {
    const touched = AT - hours * 60 * MINUTE;
    const reviews = [{ number: 7, base: 'main', head: 'done', body: 'Closes #5', mergedAt: new Date(touched - MINUTE).toISOString(), mergeSha: 'm7' }];
    return merged({ reviews, touched, marks: { 5: { session: 's1', tool: 'claude', at: touched } }, session: 's1', merged: [] }); // a squash merge: not in the base
  };
  const now = again(1);
  await run(['clean'], now.h.ctx);
  assert.deepEqual(now.removed(), []);
  assert.match(now.h.text(), /merged, but it was used again after that/);
  const later = again(25);
  await run(['clean'], later.h.ctx);
  assert.deepEqual(later.removed(), [wtPath('done')]);
});

test('the session that worked the Issue gives its worktree back right after the merge; the automatic clean of the hook waits', async () => {
  const reviews = [{ number: 7, base: 'main', head: 'done', body: 'Closes #5', mergedAt: '2026-11-11T11:59:30Z', mergeSha: 'm7' }]; // after its last commit
  const mine = { marks: { 5: { session: 's1', tool: 'claude', at: AT - MINUTE } }, session: 's1', touched: AT - MINUTE, reviews };
  const m = merged(mine);
  await run(['clean'], m.h.ctx);
  assert.deepEqual(m.removed(), [wtPath('done')]);
  const quiet = merged(mine);
  await run(['clean', '--quiet'], quiet.h.ctx);
  assert.deepEqual(quiet.removed(), []);
});

test('with a staging branch, the PR/MR merged into staging is the one asked about, in one read for every worktree', async () => {
  const names = ['a', 'b', 'wip'];
  const m = merged({
    names, merged: [], base: 'origin/staging', config: { ...CONFIG, staging_branch: 'staging' }, heads: { 1: 'sha-a', 2: 'sha-b' },
    reviews: [{ number: 1, head: 'a', body: '' }, { number: 2, head: 'b', body: '' }],
  });
  await run(['clean'], m.h.ctx);
  assert.deepEqual(m.removed(), [wtPath('a'), wtPath('b')]);
  assert.deepEqual(m.asked.filter((a) => a[0] === 'mergedReviews').map((a) => a[1]), ['staging']);
  assert.deepEqual(m.asked.filter((a) => a[0] === 'reviewHead'), [['reviewHead', 1], ['reviewHead', 2]], 'only the branches with a merged PR/MR');
});

test('--no-fetch asks the platform nothing; a run that removes an old worktree asks once when it was merged', async () => {
  const offline = merged();
  await run(['clean', '--no-fetch'], offline.h.ctx);
  assert.deepEqual([offline.asked, offline.removed()], [[], []]);
  const old = merged({ touched: 0 });
  await run(['clean'], old.h.ctx);
  assert.deepEqual(old.asked.map((a) => a[0]), ['mergedReviews', 'reviewHead'], 'one merged a moment ago may wait for the next Issue (Issue #574)');
  assert.deepEqual(old.removed(), [wtPath('done')]);
});

test('a merged worktree that a session took again while clean ran is kept', async () => {
  const m = merged();
  // The plan sees it idle; it is measured right before the last check, which sees a new touch.
  const measure = m.h.ctx.measure;
  m.h.ctx.measure = (p) => { m.h.ctx.touchedAt = () => AT; return measure(p); };
  await run(['clean'], m.h.ctx);
  assert.deepEqual([m.removed(), m.r.removedDirs], [[], []]);
  assert.match(m.h.text(), /kept .*done: merged, but a session worked in it/);
});

test('looking at a recent worktree never takes git\'s index lock, so a live commit there cannot fail', async () => {
  const m = merged();
  const git = m.h.ctx.git;
  const locks = [];
  m.h.ctx.git = (args, opts) => { if (args[0] === 'status') locks.push(process.env.GIT_OPTIONAL_LOCKS); return git(args, opts); };
  const before = process.env.GIT_OPTIONAL_LOCKS;
  await run(['clean'], m.h.ctx);
  assert.ok(locks.length && locks.every((v) => v === '0'), String(locks));
  assert.equal(process.env.GIT_OPTIONAL_LOCKS, before);
});

test('the space counts what was really deleted: the packages, when git then keeps the folder', async () => {
  const m = merged({ failRemove: ['done'] });
  await run(['clean'], m.h.ctx);
  assert.match(m.h.text(), /0 removed, 1 kept\. Gave back up to about 400 MB\./);
});

test('a size that cannot be read never stops the removal', async () => {
  const m = merged();
  m.h.ctx.measure = () => { throw new Error('EACCES'); };
  await run(['clean'], m.h.ctx);
  assert.deepEqual(m.removed(), [wtPath('done')]);
  assert.match(m.h.text(), /1 removed, 0 kept\.$/);
});

/** A throwaway repo on disk with a real git and a fake platform. Everything lives under one temporary folder of the test, also ~/.huddle and TMPDIR. */
function realRepo(fn) {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'hc-'))); // the long name, as git says it (Windows has short ones too)
  const ENV = envFor();
  const git = (cwd, ...args) => {
    const r = spawnSync('git', args, { cwd, env: ENV, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const app = path.join(tmp, 'app');
  const temp = path.join(tmp, 't');
  for (const d of ['o.git', 'app', 't']) fs.mkdirSync(path.join(tmp, d));
  git(path.join(tmp, 'o.git'), 'init', '--bare', '-b', 'main');
  git(app, 'init', '-b', 'main');
  fs.writeFileSync(path.join(app, 'huddle.json'), JSON.stringify(CONFIG));
  fs.writeFileSync(path.join(app, '.gitignore'), 'node_modules\n.claude/worktrees/\n');
  git(app, 'add', '-A');
  git(app, 'commit', '-m', 'first');
  git(app, 'remote', 'add', 'origin', path.join(tmp, 'o.git'));
  git(app, 'push', '-u', 'origin', 'main');
  const out = [];
  const err = [];
  const context = () => Object.assign(realContext(app, out), {
    err: (s) => err.push(s), tempRoot: temp, sharedDir: path.join(tmp, 'shared'), updateCachePath: path.join(tmp, 'shared', 'huddle-update.json'),
    codexWorktrees: path.join(tmp, 'codex'), session: { tool: 'claude', id: null }, createPlatform: async () => { throw new Error('no platform'); },
    statfs: () => ({ blocks: 1e9, bavail: 1e6, bsize: 4096 }), // little disk: no finished folder is kept for the next Issue (Issue #574, test/cli/worktree-reuse.test.mjs)
    bootTime: () => 0, // a computer on for long: a cloud one that started a minute ago rightly calls a session of before its start dead (Issue #599)
  });
  const done = () => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  return Promise.resolve().then(() => fn({ tmp, app, temp, git, out, err, context })).finally(done);
}

test('real git: only the worktree at its merged head goes early; new, moved, dirty and untracked ones stay', () => realRepo(async ({ app, git, out, context }) => {
  const make = (name, { commit = true } = {}) => {
    const dir = path.join(app, '.claude', 'worktrees', name);
    git(app, 'worktree', 'add', dir, '-b', name, 'main');
    fs.mkdirSync(path.join(dir, 'node_modules', 'dep'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'node_modules', 'dep', 'index.js'), 'x'.repeat(200000));
    if (commit) { fs.writeFileSync(path.join(dir, `${name}.txt`), name); git(dir, 'add', '-A'); git(dir, 'commit', '-m', name); }
    return dir;
  };
  const names = ['done', 'moved', 'dirty', 'untracked', 'busy'];
  const dirs = Object.fromEntries(names.map((n) => [n, make(n)]));
  const heads = Object.fromEntries(names.map((n, i) => [i + 1, git(dirs[n], 'rev-parse', 'HEAD')]));
  for (const n of names) git(app, 'merge', '--no-ff', '-m', `merge ${n}`, n);
  git(app, 'push', 'origin', 'main');
  fs.writeFileSync(path.join(dirs.moved, 'more.txt'), 'after the merge');
  git(dirs.moved, 'add', '-A');
  git(dirs.moved, 'commit', '-m', 'not pushed');
  fs.writeFileSync(path.join(dirs.dirty, 'dirty.txt'), 'edited');
  fs.writeFileSync(path.join(dirs.untracked, 'notes.txt'), 'mine');
  dirs.fresh = make('fresh', { commit: false });
  // An hour ago, but for the one a session just touched.
  for (const [n, dir] of Object.entries(dirs)) {
    const t = new Date(Date.now() - (n === 'busy' ? 1 : 60) * MINUTE);
    fs.utimesSync(path.join(git(dir, 'rev-parse', '--absolute-git-dir'), 'logs', 'HEAD'), t, t);
  }
  const ctx = context();
  ctx.createPlatform = async () => ({
    mergedReviews: async () => names.map((n, i) => ({ number: i + 1, base: 'main', head: n, body: `Closes #${i + 20}` })),
    reviewHead: async (n) => heads[n],
  });
  assert.equal(await run(['clean'], ctx), 0);
  assert.ok(!fs.existsSync(dirs.done), out.join('\n'));
  for (const n of ['moved', 'dirty', 'untracked', 'busy', 'fresh']) assert.ok(fs.existsSync(path.join(dirs[n], 'node_modules', 'dep', 'index.js')), `${n} stays whole`);
  assert.match(out.join('\n'), /1 removed, 5 kept\. Gave back up to about \d+(\.\d+)? (kB|MB)\./);
  assert.equal(git(app, 'rev-parse', 'done'), heads[1], 'the local branch stays');
}));

test('real files: a test run\'s folder goes when the run ends, with the repos its tests made in it', () => realRepo(async ({ app, temp, git, out, err, context }) => {
  assert.equal(await run(['clean', '--temp-dir', '--tests'], context()), 0);
  const dir = out.at(-1);
  assert.match(path.basename(dir), /^hd-[a-f0-9]{6}-[a-zA-Z0-9]{6}$/, 'short: macOS allows 104 bytes for a socket path');
  fs.mkdirSync(path.join(dir, 'left', 'repo'), { recursive: true });
  git(path.join(dir, 'left', 'repo'), 'init');
  fs.writeFileSync(path.join(dir, 'left', 'big'), 'x'.repeat(2e6));
  assert.equal(await run(['clean', '--remove-temp-dir', dir], context()), 0, err.join('\n'));
  assert.ok(!fs.existsSync(dir));
  assert.match(out.at(-1), /gave back about \d+(\.\d+)? MB/i);

  // A worktree of this very repo in there may hold work: never deleted, not even from a test folder.
  assert.equal(await run(['clean', '--temp-dir', '--tests'], context()), 0);
  const held = out.at(-1);
  git(app, 'worktree', 'add', path.join(held, 'base'), '-b', 'base-run', 'main');
  assert.equal(await run(['clean', '--remove-temp-dir', held], context()), 1);
  assert.match(err.join('\n'), /worktree of this repo/);
  assert.ok(fs.existsSync(path.join(held, 'base', 'huddle.json')));

  // A scratch folder that is not for tests keeps today's rule for any checkout.
  assert.equal(await run(['clean', '--temp-dir'], context()), 0);
  const scratch = out.at(-1);
  fs.mkdirSync(path.join(scratch, 'clone'));
  git(path.join(scratch, 'clone'), 'init');
  assert.equal(await run(['clean', '--remove-temp-dir', scratch], context()), 1);
  assert.ok(fs.existsSync(path.join(scratch, 'clone', '.git')));
}));

test('real files: clean takes a test folder left by a stopped run after 24 hours, and nothing Huddle did not create', () => realRepo(async ({ temp, git, out, context }) => {
  const make = async () => { assert.equal(await run(['clean', '--temp-dir', '--tests'], context()), 0); return out.at(-1); };
  const left = await make();
  git(left, 'init');
  const strangers = ['hd-abcdef-Aa012z', `${path.basename(left).slice(0, -6)}Zz012z`, 'huddle-clean-x1', 'playwright-1'].map((n) => path.join(temp, n));
  for (const d of strangers) fs.mkdirSync(d);
  fs.writeFileSync(path.join(strangers[0], '.huddle-temp'), 'not ours');

  assert.equal(await run(['clean', '--no-fetch'], context()), 0);
  assert.ok(fs.existsSync(left), 'a run may still use it');

  const later = context();
  later.now = () => new Date(Date.now() + 25 * 60 * MINUTE);
  assert.equal(await run(['clean', '--no-fetch'], later), 0);
  assert.ok(!fs.existsSync(left), out.join('\n'));
  for (const d of strangers) assert.ok(fs.existsSync(d), `${d} is not Huddle's`);
}));

test('--tests only goes with --temp-dir', async () => {
  for (const args of [['clean', '--tests'], ['clean', '--tests', '--dry-run'], ['clean', '--remove-temp-dir', '/x', '--tests']]) {
    const { h } = setup();
    assert.equal(await run(args, h.ctx), 2, args.join(' '));
  }
});

test('the skills run the tests in a folder of their own, and give the disk back at the end of an Issue', () => {
  const skill = (f) => fs.readFileSync(path.resolve(path.dirname(BIN), '..', 'skills', f), 'utf8');
  const verify = skill('huddle-verify/SKILL.md');
  assert.match(verify, /clean --temp-dir --tests/);
  assert.match(verify, /trap '.*clean --remove-temp-dir "\$T"' EXIT/, 'also when the run failed or was stopped');
  assert.match(verify, /TMPDIR="\$T" TMP="\$T" TEMP="\$T"/);
  assert.match(verify, /run them as before and say so once/);
  for (const f of ['huddle-play/SKILL.md', 'huddle-play/parallel.md', 'huddle-review/SKILL.md']) {
    assert.match(skill(f), /«Test runs leave nothing behind» of `huddle-verify`/, f);
    assert.match(skill(f), /clean` from the main checkout[^\n]*(?:\n[^\n]*)?in one line[^\n]*how much space it gave back/, f);
  }
});

/** The worktree list of `m` with one more worktree inside `done`, from the moment `there()` is true. */
function withInner(m, there = () => true, extra = '') {
  const git = m.h.ctx.git;
  const inner = `${wtPath('done')}/.claude/worktrees/b`;
  m.h.ctx.git = (args, opts) => {
    const text = git(args, opts);
    return args[0] === 'worktree' && args[1] === 'list' && there() ? `${text}\n${entry(inner, 'b', 'sha-b')}${extra}` : text;
  };
  return m;
}

test('a worktree with another one inside is kept by both ways of removing; a missing inner one does not keep it', async () => {
  for (const touched of [AT - 60 * MINUTE, 0]) {
    const m = withInner(merged({ touched }));
    await run(['clean'], m.h.ctx);
    assert.deepEqual([m.removed(), m.r.removedDirs], [[], []]);
    assert.match(m.h.text(), /kept .*\/done: another worktree is inside it/);
    const gone = withInner(merged({ touched }), () => true, 'prunable gitdir file points to non-existent location\n');
    await run(['clean'], gone.h.ctx);
    assert.deepEqual(gone.removed(), [wtPath('done')]);
  }
});

test('an inner worktree added while clean runs keeps the outer one, before and after its packages are deleted', async () => {
  for (const touched of [AT - 60 * MINUTE, 0]) {
    let added = false;
    const m = withInner(merged({ touched }), () => added);
    const measure = m.h.ctx.measure;
    m.h.ctx.measure = (p) => { added = true; return measure(p); }; // after the plan, before the first last check
    await run(['clean'], m.h.ctx);
    assert.deepEqual([m.removed(), m.r.removedDirs], [[], []]);
    assert.match(m.h.text(), /kept .*\/done: another worktree is inside it/);

    const late = merged({ touched });
    withInner(late, () => late.r.removedDirs.length > 0);
    await run(['clean'], late.h.ctx);
    assert.deepEqual(late.removed(), []);
    assert.match(late.h.text(), /kept .*\/done: another worktree is inside it/);
  }
});

test('real git: uncommitted work in a worktree inside a merged one survives, also when the outer one is old', () => realRepo(async ({ app, git, out, context }) => {
  const a = path.join(app, '.claude', 'worktrees', 'a');
  git(app, 'worktree', 'add', a, '-b', 'a', 'main');
  fs.writeFileSync(path.join(a, 'a.txt'), 'a');
  git(a, 'add', '-A');
  git(a, 'commit', '-m', 'a');
  const head = git(a, 'rev-parse', 'HEAD');
  git(app, 'merge', '--no-ff', '-m', 'merge a', 'a');
  git(app, 'push', 'origin', 'main');
  git(a, 'worktree', 'add', '.claude/worktrees/b', '-b', 'b', 'main'); // the relative path of the skills, typed from inside `a`
  const work = path.join(a, '.claude', 'worktrees', 'b', 'work.txt');
  fs.writeFileSync(work, 'not committed');
  assert.equal(git(a, 'status', '--porcelain'), '', 'git does not show it from outside');
  const log = path.join(git(a, 'rev-parse', '--absolute-git-dir'), 'logs', 'HEAD');
  const clean = async (hours) => {
    const t = new Date(Date.now() - hours * 60 * MINUTE);
    fs.utimesSync(log, t, t);
    const ctx = context();
    ctx.createPlatform = async () => ({ mergedReviews: async () => [{ number: 1, base: 'main', head: 'a', body: 'Closes #5' }], reviewHead: async () => head });
    assert.equal(await run(['clean'], ctx), 0);
  };
  for (const hours of [1, 72]) {
    await clean(hours);
    assert.equal(fs.existsSync(work) && fs.readFileSync(work, 'utf8'), 'not committed', `${hours} h: ${out.join('\n')}`);
    assert.match(out.join('\n'), /kept .*a: another worktree is inside it/);
  }
  // Without its .git file git calls the inner one prunable, but its folder and the work are still there.
  fs.rmSync(path.join(path.dirname(work), '.git'));
  await clean(72);
  assert.ok(fs.existsSync(work), out.join('\n'));
  // Its folder really gone: nothing inside to lose.
  fs.rmSync(path.dirname(work), { recursive: true, force: true });
  await clean(1);
  assert.ok(!fs.existsSync(a), out.join('\n'));
}));

// --- Issue #577: a file found nowhere else keeps the folder. Real git; every value in an environment file is made up -----------------------

const SECRET = 'FAKE_KEY=not-a-real-value';

/** Every file under `dir` with its content: to see that nothing in it changed. */
const tree = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const f = path.join(e.parentPath, e.name); return `${path.relative(dir, f)} ${fs.readFileSync(f, 'utf8')}`; }).sort();

/** realRepo with ignored environment files and builds, and `make(name)`: a merged worktree. `clean(hours)` runs it with every worktree touched that long ago. */
const localRepo = (fn) => realRepo(async (r) => {
  const { app, git, out, context } = r;
  fs.appendFileSync(path.join(app, '.git', 'info', 'exclude'), '.env*\ndist/\n*.cache\n');
  const dirs = {};
  const heads = {};
  const put = (root, rel, text = SECRET) => { const file = path.join(root, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
  const make = (name, { at = path.join(app, '.claude', 'worktrees', name), files = {} } = {}) => {
    git(app, 'worktree', 'add', at, '-b', name, 'main');
    for (const [rel, text] of Object.entries({ [`${name}.txt`]: name, ...files })) put(at, rel, text);
    git(at, 'add', '-f', '-A');
    git(at, 'commit', '-m', name);
    git(app, 'merge', '--no-ff', '-m', `merge ${name}`, name);
    git(app, 'push', 'origin', 'main');
    heads[name] = git(at, 'rev-parse', 'HEAD');
    dirs[name] = at;
    return at;
  };
  const clean = async (hours, { args = ['clean'], change = () => {} } = {}) => {
    out.length = 0;
    for (const dir of Object.values(dirs).filter((d) => fs.existsSync(path.join(d, '.git')))) {
      const t = new Date(Date.now() - hours * 60 * MINUTE);
      fs.utimesSync(path.join(git(dir, 'rev-parse', '--absolute-git-dir'), 'logs', 'HEAD'), t, t);
    }
    const names = Object.keys(dirs);
    const ctx = context();
    ctx.createPlatform = async () => ({ mergedReviews: async () => names.map((n, i) => ({ number: i + 1, base: 'main', head: n, body: `Closes #${i + 20}` })), reviewHead: async (n) => heads[names[n - 1]] });
    change(ctx);
    assert.equal(await run(args, ctx), 0);
    const text = out.join('\n');
    assert.ok(!text.includes('FAKE_KEY') && !text.includes('not-a-real-value'), 'the content is never said');
    return text;
  };
  const line = (dir) => out.find((l) => l.startsWith(`kept ${said(dir)}: `)) ?? '';
  await fn({ ...r, put, make, clean, line, dirs });
});

test('real git: an ignored environment file that is missing from the main checkout or differs there keeps the folder; an identical one does not', () => localRepo(async ({ app, put, make, clean, line }) => {
  for (const hours of [1, 72]) {
    const kept = { root: '.env', named: '.env.local', deep: 'apps/web/.env.production', built: 'dist/server/.env' };
    const dirs = Object.fromEntries(['same', 'differs', 'longer', 'builds', ...Object.keys(kept)].map((n) => [n, make(`${n}${hours}`)]));
    for (const [n, rel] of Object.entries(kept)) put(dirs[n], rel);
    put(app, 'same/.env.test');
    put(dirs.same, 'same/.env.test');
    put(app, 'both/.env', 'FAKE_KEY=another-value-xxxx');
    put(dirs.differs, 'both/.env', 'FAKE_KEY=not-a-real-value-x');
    put(dirs.longer, 'both/.env', 'FAKE_KEY=another-value-xxxx\nMORE=1');
    for (const rel of ['dist/app.js', 'x.cache', '.env/bin/python', 'node_modules/dep/.env', 'packages/a/node_modules/dep/.env.example']) put(dirs.builds, rel);
    const text = await clean(hours);
    for (const n of ['same', 'builds']) assert.ok(!fs.existsSync(dirs[n]), `${n} goes: ${text}`);
    for (const [n, rel] of Object.entries(kept)) {
      assert.ok(fs.existsSync(path.join(dirs[n], rel)), `${n} stays: ${text}`);
      assert.ok(line(dirs[n]).includes(`${rel} (not in the main checkout)`), line(dirs[n]));
    }
    for (const n of ['differs', 'longer']) assert.ok(line(dirs[n]).includes('both/.env (differs from the one in the main checkout)'), line(dirs[n]));
  }
}));

test('real git: a tracked environment file does not keep the folder, and several files are all named, up to five', () => localRepo(async ({ put, make, clean, line }) => {
  const tracked = make('tracked', { files: { '.env.example': 'KEY=' } });
  const many = make('many');
  for (let i = 1; i <= 7; i++) put(many, `p${i}/.env`);
  await clean(72);
  assert.ok(!fs.existsSync(tracked));
  for (let i = 1; i <= 5; i++) assert.ok(line(many).includes(`p${i}/.env`), line(many));
  assert.match(line(many), /and 2 more$/);
}));

test('real git: an edited tracked file hidden from git status keeps the folder; a hidden one with no edit, or gone, does not', () => localRepo(async ({ git, put, make, clean, line }) => {
  for (const hours of [1, 72]) {
    const files = { 'conf/settings.json': '{"a":1}\n', '-odd [name].txt': 'x\n' };
    const flags = ['--skip-worktree', '--assume-unchanged'];
    const edited = flags.map((flag, i) => {
      const dir = make(`edited${i}h${hours}`, { files });
      git(dir, 'update-index', flag, 'conf/settings.json');
      put(dir, 'conf/settings.json', '{"a":2}\n');
      assert.equal(git(dir, 'status', '--porcelain'), '', 'git does not show it');
      return dir;
    });
    const untouched = flags.map((flag, i) => {
      const dir = make(`same${i}h${hours}`, { files });
      git(dir, 'update-index', flag, '--', 'conf/settings.json', '-odd [name].txt');
      if (i === 0) fs.rmSync(path.join(dir, 'conf', 'settings.json')); // as a sparse checkout does
      return dir;
    });
    const text = await clean(hours);
    for (const dir of edited) {
      assert.equal(fs.existsSync(dir) && fs.readFileSync(path.join(dir, 'conf', 'settings.json'), 'utf8'), '{"a":2}\n', text);
      assert.ok(line(dir).includes('conf/settings.json (edited, but hidden from git status)'), line(dir));
    }
    for (const dir of untouched) assert.ok(!fs.existsSync(dir), text);
  }
}));

test('real git: a hidden file that differs only by what git converts on commit is not an edit', () => localRepo(async ({ git, put, make, clean, line }) => {
  const files = { '.gitattributes': '*.txt text eol=lf\n', 'a.txt': 'one\ntwo\n', 'b.txt': 'one\n' };
  const same = make('same', { files });
  put(same, 'a.txt', 'one\r\ntwo\r\n');
  const edited = make('edited', { files });
  put(edited, 'a.txt', 'one\r\ntwo\r\n');
  put(edited, 'b.txt', 'two\r\n');
  for (const dir of [same, edited]) git(dir, 'update-index', '--assume-unchanged', 'a.txt', 'b.txt');
  const text = await clean(72);
  assert.ok(!fs.existsSync(same), text);
  assert.ok(line(edited).includes('b.txt (edited') && !line(edited).includes('a.txt'), line(edited));
}));

// The tests above read no setting of the machine; this one has the one of Git for Windows, for Huddle's git and the person's, on every system (Issue #599).
test('real git: with core.autocrlf=true, a finished folder goes, and one with a unique file, an edit or a live session stays whole', () => localRepo(async ({ app, git, put, make, clean, line }) => {
  git(app, 'config', 'core.autocrlf', 'true');
  put(app, 'conf/settings.json', '{\n  "a": 1\n}\n');
  git(app, 'add', '-A'); git(app, 'commit', '-m', 'conf');
  for (const hours of [1, 72]) {
    const changes = {
      unique: [(dir) => put(dir, 'apps/web/.env.local'), /\.env\.local \(not in the main checkout\)$/],
      hidden: [(dir) => { git(dir, 'update-index', '--skip-worktree', 'conf/settings.json'); put(dir, 'conf/settings.json', '{\r\n  "a": 2\r\n}\r\n'); }, /conf\/settings\.json \(edited, but hidden from git status\)$/],
      edited: [(dir) => put(dir, 'conf/settings.json', '{\r\n  "a": 3\r\n}\r\n'), hours > 24 ? /uncommitted changes$/ : /touched less than 24 hours ago$/],
      untracked: [(dir) => put(dir, 'notes.txt', 'mine'), hours > 24 ? /uncommitted changes$/ : /touched less than 24 hours ago$/],
    };
    const gone = make(`gone${hours}`);
    assert.match(fs.readFileSync(path.join(gone, 'conf', 'settings.json'), 'utf8'), /\r\n/, 'git converted it');
    git(gone, 'update-index', '--assume-unchanged', 'conf/settings.json'); // hidden, and only the line endings differ from the commit
    const kept = Object.entries(changes).map(([name, [change, why]]) => { const dir = make(`${name}${hours}`); change(dir); put(dir, 'node_modules/dep/index.js', 'x'); return { dir, why, before: tree(dir) }; });
    const text = await clean(hours);
    assert.ok(!fs.existsSync(gone), text);
    for (const { dir, why, before } of kept) { assert.match(line(dir), why, text); assert.deepEqual(tree(dir), before, dir); }
  }
  const live = make('live');
  const before = tree(live);
  const text = await clean(1 / 60); // a session worked in it a minute ago
  assert.match(line(live), /merged, but a session worked in it/, text);
  assert.deepEqual(tree(live), before);
}));

test('real git: a link is not followed out of the worktree, and a link in the main checkout to the worktree is not a copy', { skip: process.platform === 'win32' && 'links need a privilege on Windows' }, () => localRepo(async ({ tmp, app, git, put, make, clean, line }) => {
  const outside = path.join(tmp, 'outside');
  put(outside, '.env');
  const linked = make('linked');
  fs.symlinkSync(path.join(outside, '.env'), path.join(linked, '.env'));
  fs.symlinkSync(outside, path.join(linked, 'x.cache'));
  fs.symlinkSync('nowhere', path.join(linked, '.env.gone'));
  const inside = make('inside');
  fs.symlinkSync('real.cache', path.join(inside, '.env'));
  put(inside, 'real.cache');
  const lent = make('lent');
  fs.symlinkSync(put(lent, '.env.lent'), path.join(app, '.env.lent'));
  // A tracked link pointed somewhere else, and a tracked file turned into a link: the link itself is the edit.
  const relinked = make('relinked', { files: { 'file.txt': 'x' } });
  fs.symlinkSync('one', path.join(relinked, 'link'));
  git(relinked, 'add', 'link');
  git(relinked, 'commit', '-m', 'link');
  git(app, 'merge', '--no-ff', '-m', 'again', 'relinked');
  git(app, 'push', 'origin', 'main');
  git(relinked, 'update-index', '--skip-worktree', 'link', 'file.txt');
  for (const [name, to] of [['link', 'two'], ['file.txt', path.join(outside, '.env')]]) {
    fs.rmSync(path.join(relinked, name));
    fs.symlinkSync(to, path.join(relinked, name));
  }
  const text = await clean(72);
  assert.ok(!fs.existsSync(linked), text);
  assert.equal(fs.readFileSync(path.join(outside, '.env'), 'utf8'), SECRET, 'what the link leads to stays');
  assert.ok(line(inside).includes('.env (not in the main checkout)'), text);
  assert.ok(line(lent).includes('.env.lent (not in the main checkout)'), text);
  assert.match(line(relinked), /file\.txt \(edited.*link \(edited/);
}));

test('real git: an environment file that is a named pipe is never read, and keeps the folder', { skip: process.platform === 'win32' && 'no named pipes on disk', timeout: 60000 }, () => localRepo(async ({ app, put, make, clean, line }) => {
  const dir = make('piped');
  put(app, '.env', '');
  assert.equal(spawnSync('mkfifo', [path.join(dir, '.env')]).status, 0);
  await clean(72);
  assert.match(line(dir), /\.env \(differs/);
}));

test('real git: a check that fails keeps the folder', () => localRepo(async ({ make, put, clean, line }) => {
  const dir = make('done');
  for (const hours of [1, 72]) {
    const text = await clean(hours, { change: (ctx) => { const git = ctx.git; ctx.git = (a, o) => { if (a[0] === 'ls-files' && a[1] === '-v') throw new Error(SECRET); return git(a, o); }; } });
    assert.ok(fs.existsSync(dir), text);
    assert.match(line(dir), /could not check it for files found nowhere else/);
  }
  if (process.platform !== 'win32' && process.getuid() !== 0) {
    const closed = path.dirname(put(dir, 'dist/closed/.env'));
    fs.chmodSync(closed, 0);
    try { await clean(72); } finally { fs.chmodSync(closed, 0o755); }
    assert.match(line(dir), /could not check it for files found nowhere else/);
  }
}));

test('real git: an environment file or a hidden edit that appears while clean runs is seen by the last check, before and after the packages go', () => localRepo(async ({ git, put, make, clean, line }) => {
  const appear = [(dir) => put(dir, '.env'), (dir) => { git(dir, 'update-index', '--skip-worktree', 'huddle.json'); put(dir, 'huddle.json', '{}'); }];
  for (const hours of [1, 72]) for (const [i, change] of appear.entries()) for (const late of [false, true]) {
    const dir = make(`w${hours}${i}${late}`);
    const dep = put(dir, 'node_modules/dep/index.js', 'x');
    const text = await clean(hours, { change: (ctx) => {
      let done = false;
      const { rm } = ctx;
      ctx.measure = (p) => { if (!late && !done && said(p).startsWith(said(dir))) { done = true; change(dir); } return { bytes: 1, newest: 0 }; };
      ctx.rm = async (p) => { await rm(p); if (late && said(p).startsWith(said(dir))) change(dir); };
    } });
    assert.match(line(dir), i ? /huddle\.json \(edited/ : /\.env \(not in/, text);
    assert.equal(fs.existsSync(dep), !late);
  }
}));

test('real git: a finished worktree inside a finished one goes, and the outer one in the next run; an unfinished inner one keeps it', () => localRepo(async ({ git, app, put, make, clean, line }) => {
  for (const hours of [1, 72]) {
    const outer = make(`outer${hours}`);
    const inner = make(`inner${hours}`, { at: path.join(outer, '.claude', 'worktrees', 'inner') });
    const env = put(inner, '.env');
    await clean(hours);
    assert.ok(fs.existsSync(env));
    assert.match(line(inner), /\.env \(not in the main checkout\)/);
    assert.match(line(outer), /another worktree is inside it/);
    fs.rmSync(env);
    const first = await clean(hours);
    assert.ok(!fs.existsSync(inner), first);
    const second = await clean(hours);
    assert.ok(!fs.existsSync(outer), second);
    assert.equal(git(app, 'worktree', 'list').split('\n').length, 1);
  }
}));

test('real git: a finished worktree with submodules is kept whole, with the reason: git would refuse it after its packages were deleted (Issue #586)', () => localRepo(async ({ tmp, app, git, put, make, clean, line }) => {
  const lib = path.join(tmp, 'lib');
  fs.mkdirSync(lib);
  git(lib, 'init', '-b', 'main'); put(lib, 'lib.txt', 'lib'); git(lib, 'add', '-A'); git(lib, 'commit', '-m', 'lib');
  const add = (dir) => git(dir, '-c', 'protocol.file.allow=always', 'submodule', 'add', lib, 'vendor/lib');
  const filled = path.join(app, '.claude', 'worktrees', 'filled');
  git(app, 'worktree', 'add', filled, '-b', 'filled', 'main');
  add(filled);
  git(filled, 'commit', '-m', 'submodule');
  git(app, 'merge', '--no-ff', '-m', 'merge filled', 'filled'); git(app, 'push', 'origin', 'main');
  const empty = make('empty'); // it has the submodule of the base, never filled here: git does remove it
  const gone = make('gone');
  git(gone, '-c', 'protocol.file.allow=always', 'submodule', 'update', '--init');
  git(gone, 'rm', '-q', 'vendor/lib'); git(gone, 'commit', '-m', 'no submodule'); // git keeps its copy in the folder's own git folder, and still refuses
  git(app, 'merge', '--no-ff', '-m', 'merge gone', 'gone'); git(app, 'push', 'origin', 'main');
  const plain = make('plain');
  for (const dir of [filled, empty, gone, plain]) put(dir, 'node_modules/dep/index.js', 'x');
  for (const args of [['clean', '--dry-run'], ['clean']]) {
    const text = await clean(72, { args });
    assert.match(line(gone), /it has submodules, and git does not remove a worktree with those/, text);
    // Not one that `make` made, so its last touch is of now.
    assert.match(line(filled), /touched less than 24 hours ago/);
  }
  const t = new Date(Date.now() - 72 * 60 * MINUTE);
  fs.utimesSync(path.join(git(filled, 'rev-parse', '--absolute-git-dir'), 'logs', 'HEAD'), t, t);
  await clean(72);
  assert.match(line(filled), /it has submodules/);
  for (const dir of [filled, gone]) {
    assert.ok(fs.existsSync(path.join(dir, 'node_modules/dep/index.js')), `${dir} is whole`);
    assert.equal(spawnSync('git', ['worktree', 'remove', dir], { cwd: app }).status, 128, 'git does refuse it');
  }
  for (const dir of [empty, plain]) assert.ok(!fs.existsSync(dir), `${dir} goes`);
}));
