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
const envFor = (tmp) => {
  const empty = path.join(tmp, 'empty.gitconfig');
  fs.writeFileSync(empty, '');
  return { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com', GIT_CONFIG_GLOBAL: empty, GIT_CONFIG_NOSYSTEM: '1' };
};

test('real git: clean removes finished worktrees but preserves ignored local data in Codex', () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'huddle-clean-')));
  const ENV = { ...envFor(tmp), TMPDIR: tmp, TMP: tmp, TEMP: tmp, CODEX_HOME: path.join(tmp, 'codex') };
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

    const dry = spawnSync(process.execPath, [BIN, 'clean', '--dry-run'], { cwd: app, env: ENV, encoding: 'utf8' });
    assert.equal(dry.status, 0, dry.stderr);
    assert.ok(dry.stdout.includes(`would remove ${codexDone}`));
    for (const dir of [codexLocal, codexIgnoredFile]) assert.ok(dry.stdout.includes(`kept ${dir}: ignored local files`), dry.stdout);

    const r = spawnSync(process.execPath, [BIN, 'clean'], { cwd: app, env: ENV, encoding: 'utf8' });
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
  assert.match(owned, /\/huddle-tmp-[a-f0-9]+-Aa012z$/);
  const prefix = path.basename(owned).slice(0, -6);
  const marker = h.ctx.readFile(path.join(owned, '.huddle-temp'));
  assert.equal(marker, prefix);
  const fresh = path.join(tempRoot, `${prefix}Fr012z`);
  const missingMarker = path.join(tempRoot, `${prefix}No012z`);
  const other = path.join(tempRoot, 'huddle-tmp-other-Ot012z');
  const unrelated = path.join(tempRoot, 'another-program');
  const checkout = path.join(tempRoot, `${prefix}Git12z`);
  const link = path.join(tempRoot, `${prefix}Lk012z`);
  scratch.set(owned, { marker, touchedAt: 0 });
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
  assert.deepEqual(r.removedDirs, [owned]);
  assert.deepEqual(r.gitCalls(['worktree', 'prune']), []);

  assert.equal(await run(['clean', '--remove-temp-dir', missingMarker], h.ctx), 1);
  assert.equal(await run(['clean', '--remove-temp-dir', checkout], h.ctx), 1);
  assert.equal(await run(['clean', '--remove-temp-dir', link], h.ctx), 1);
  assert.deepEqual(r.removedDirs, [owned]);
  assert.equal(await run(['clean', '--remove-temp-dir', fresh], h.ctx), 0);
  assert.deepEqual(r.removedDirs, [owned, fresh]);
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
