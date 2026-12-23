// docs/design.md §16: which worktrees are finished. Pure logic: git and the file system are replaced by plain functions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GRACE_MS, keptForNext, normalizePath, parseIndex, parseWorktrees, planClean, splitOthers } from '../../lib/core/worktrees.mjs';

const HOUR = 3600 * 1000;
const NOW = Date.parse('2026-11-11T12:00:00Z');
const MAIN = '/home/ana/app';
const wt = (name, extra = {}) => ({ path: `${MAIN}/.claude/worktrees/${name}`, head: `sha-${name}`, branch: name, detached: false, locked: false, bare: false, prunable: false, ...extra });
const main = { path: MAIN, head: 'sha-main', branch: 'main', detached: false, locked: false, bare: false, prunable: false };

/** A world where everything is finished; a test breaks one thing. */
function plan(worktrees, over = {}) {
  return planClean({
    worktrees: [main, ...worktrees], cwd: MAIN, platform: 'linux', now: NOW, baseFound: true,
    isClean: () => true, isMerged: () => true, touchedAt: () => NOW - 48 * HOUR, ...over,
  });
}
const byPath = (result) => Object.fromEntries(result.map((r) => [r.path, r]));

test('parseWorktrees reads branches, detached heads, locks, bare and prunable entries, paths with spaces and CRLF', () => {
  const text = [
    'worktree D:/My Projects/app', 'HEAD aaa', 'branch refs/heads/main', '',
    'worktree D:/My Projects/app/.claude/worktrees/h1', 'HEAD bbb', 'branch refs/heads/h1', 'locked', '',
    'worktree D:/My Projects/app/.claude/worktrees/rev-h1', 'HEAD ccc', 'detached', '',
    'worktree D:/My Projects/app/.claude/worktrees/gone', 'HEAD ddd', 'branch refs/heads/gone', 'prunable gitdir file points to non-existent location', '',
    'worktree D:/bare.git', 'bare', '',
  ].join('\r\n');
  const list = parseWorktrees(text);
  assert.equal(list.length, 5);
  assert.deepEqual(list[0], { path: 'D:/My Projects/app', head: 'aaa', branch: 'main', detached: false, locked: false, bare: false, prunable: false });
  assert.equal(list[1].locked, true);
  assert.equal(list[2].detached, true);
  assert.equal(list[2].branch, null);
  assert.equal(list[3].prunable, true);
  assert.equal(list[4].bare, true);
});

test('parseWorktrees on an empty text gives no worktrees', () => {
  assert.deepEqual(parseWorktrees(''), []);
});

test('a finished worktree (merged, clean, old, inside .claude/worktrees) is removed', () => {
  const [r] = plan([wt('h1')]);
  assert.equal(r.remove, true);
});

test('the main worktree is never listed for removal', () => {
  const result = plan([wt('h1')]);
  assert.ok(!result.some((r) => r.path === MAIN), 'only candidates are reported');
});

test('each check alone keeps the worktree, with its reason', () => {
  const cases = [
    ['uncommitted changes', { isClean: () => false }],
    ['not merged', { isMerged: () => false }],
    ['touched less than 24 hours ago', { touchedAt: () => NOW - 2 * HOUR }],
  ];
  for (const [reason, over] of cases) {
    const [r] = plan([wt('h1')], over);
    assert.equal(r.remove, false, reason);
    assert.match(r.reason, new RegExp(reason), reason);
  }
  const [locked] = plan([wt('h1', { locked: true })]);
  assert.match(locked.reason, /locked/);
  const [bare] = plan([wt('h1', { bare: true })]);
  assert.equal(bare.remove, false);
});

test('a worktree outside <main>/.claude/worktrees is never touched', () => {
  const other = { ...wt('x'), path: '/home/ana/elsewhere/x' };
  const nested = { ...wt('x'), path: `${MAIN}/.claude/worktrees/a/b` };
  const sibling = { ...wt('x'), path: `${MAIN}/.claude/worktrees-old/x` };
  for (const w of [other, nested, sibling]) {
    const [r] = plan([w]);
    assert.equal(r.remove, false, w.path);
    assert.match(r.reason, /outside/);
  }
});

test('the worktree the command runs in is kept, also from a folder inside it', () => {
  const here = wt('h1');
  for (const cwd of [here.path, `${here.path}/lib/cli`]) {
    const [r] = plan([here], { cwd });
    assert.equal(r.remove, false);
    assert.match(r.reason, /current/);
  }
});

test('a prefix of a name is not the worktree: h1 does not protect h10', () => {
  const result = byPath(plan([wt('h1'), wt('h10')], { cwd: wt('h1').path }));
  assert.equal(result[wt('h1').path].remove, false);
  assert.equal(result[wt('h10').path].remove, true);
});

test('no default branch to compare with: nothing is removed', () => {
  const [r] = plan([wt('h1')], { baseFound: false });
  assert.equal(r.remove, false);
  assert.match(r.reason, /default branch/);
});

test('the cheap checks run first: git is not asked about a worktree that is kept anyway', () => {
  const asked = [];
  plan([wt('h1', { locked: true })], { isClean: (p) => { asked.push(p); return true; }, isMerged: (h) => { asked.push(h); return true; } });
  assert.deepEqual(asked, []);
});

test('a detached review worktree is judged by its commit', () => {
  const rev = wt('rev-h1', { branch: null, detached: true });
  const seen = [];
  const [r] = plan([rev], { isMerged: (head) => { seen.push(head); return true; } });
  assert.equal(r.remove, true);
  assert.deepEqual(seen, ['sha-rev-h1']);
});

test('the grace period is 24 hours', () => {
  assert.equal(GRACE_MS, 24 * HOUR);
  assert.equal(plan([wt('h1')], { touchedAt: () => NOW - 24 * HOUR })[0].remove, true);
  assert.equal(plan([wt('h1')], { touchedAt: () => NOW - 24 * HOUR + 1000 })[0].remove, false);
  assert.equal(plan([wt('h1')], { touchedAt: () => null })[0].remove, false, 'an unknown time is not old');
});

test('Windows: git gives D:/x and Node gives D:\\x in another case, and they are the same place', () => {
  const winMain = 'D:/GitHub/huddle';
  const w = { ...wt('h1'), path: 'D:/GitHub/huddle/.claude/worktrees/h1' };
  const result = planClean({
    worktrees: [{ ...main, path: winMain }, w], cwd: 'd:\\github\\huddle\\.claude\\worktrees\\h1\\lib', platform: 'win32', now: NOW, baseFound: true,
    isClean: () => true, isMerged: () => true, touchedAt: () => 0,
  });
  assert.match(result[0].reason, /current/);
  const other = planClean({
    worktrees: [{ ...main, path: winMain }, w], cwd: 'D:\\GitHub\\huddle', platform: 'win32', now: NOW, baseFound: true,
    isClean: () => true, isMerged: () => true, touchedAt: () => 0,
  });
  assert.equal(other[0].remove, true);
});

test('macOS: /var and /private/var are the same place once resolved, and case does not matter', () => {
  const canonical = (p) => p.replace(/^\/var\//, '/private/var/');
  const m = { ...main, path: '/private/var/folders/x/App' };
  const w = { ...wt('h1'), path: '/private/var/folders/x/App/.claude/worktrees/h1' };
  const result = planClean({
    worktrees: [m, w], cwd: '/var/folders/x/app/.claude/worktrees/h1', platform: 'darwin', canonical, now: NOW, baseFound: true,
    isClean: () => true, isMerged: () => true, touchedAt: () => 0,
  });
  assert.match(result[0].reason, /current/);
});

test('Linux: case counts, so Foo and foo are two places', () => {
  const w = wt('H1');
  const result = plan([w], { cwd: `${MAIN}/.claude/worktrees/h1` });
  assert.equal(result[0].remove, true, 'the current folder is h1, the worktree is H1');
});

test('normalizePath: separators, trailing slash, drive letter and case by platform', () => {
  assert.equal(normalizePath('D:\\A\\B\\', { platform: 'win32' }), 'd:/a/b');
  assert.equal(normalizePath('/Users/Ana/App/', { platform: 'darwin' }), '/users/ana/app');
  assert.equal(normalizePath('/home/Ana/App/', { platform: 'linux' }), '/home/Ana/App');
  assert.equal(normalizePath('/', { platform: 'linux' }), '/');
});

test('clean includes registered Codex worktrees and keeps unfinished or foreign paths', () => {
  const codexRoot = '/home/ana/.codex/worktrees';
  const codex = (name, extra) => wt(name, { path: `${codexRoot}/${name}/app`, ...extra });
  const done = codex('done');
  const dirty = codex('dirty');
  const unmerged = codex('unmerged');
  const locked = codex('locked', { locked: true });
  const fresh = codex('fresh');
  const here = codex('here');
  const elsewhere = wt('foreign', { path: `${codexRoot}-other/foreign/app` });
  const alias = codex('link');
  const insideAlias = codex('link-within-root');
  const outsideAlias = wt('alias-into-root', { path: '/elsewhere/link' });
  const result = byPath(plan([done, dirty, unmerged, locked, fresh, here, elsewhere, alias, insideAlias, outsideAlias], {
    codexRoot,
    cwd: `${here.path}/subdir`,
    canonical: (p) => new Map([[alias.path, '/elsewhere/app'], [insideAlias.path, done.path],
      [outsideAlias.path, done.path]]).get(p) ?? p,
    isClean: (p) => p !== dirty.path,
    isMerged: (head) => head !== unmerged.head,
    touchedAt: (p) => NOW - (p === fresh.path ? 1 : 48) * HOUR,
  }));
  assert.equal(result[done.path].remove, true);
  for (const [worktree, reason] of [[dirty, /uncommitted/], [unmerged, /not merged/], [locked, /locked/],
    [fresh, /24 hours/], [here, /current/], [elsewhere, /outside/], [alias, /outside/],
    [insideAlias, /outside/], [outsideAlias, /outside/]]) {
    assert.match(result[worktree.path].reason, reason);
  }
});

// --- Issue #566: a merged Issue gives its worktree back at once -------------------------------------------------------------------------

/** One worktree touched an hour ago, whose merged PR/MR is known; a test breaks one thing. */
const early = (over = {}, extra = {}, asked = []) => plan([wt('h1', extra)], {
  touchedAt: () => NOW - HOUR, isMerged: () => true, mergedReview: (w) => { asked.push(w.head); return true; }, ...over,
})[0];

test('merged at its own head: removed with no 24-hour wait, also when the merge was a squash', () => {
  assert.equal(early().remove, true);
  assert.equal(early({ isMerged: () => false }).remove, true);
  assert.equal(early({ isMerged: () => false, touchedAt: () => NOW - 48 * HOUR }).remove, true);
});

test('with no merged PR/MR at its head, today\'s rules decide, the 24 hours included', () => {
  assert.match(early({ mergedReview: () => false }).reason, /24 hours/);
  assert.match(early({ mergedReview: undefined }).reason, /24 hours/);
  assert.match(early({ mergedReview: () => false, isMerged: () => false, touchedAt: () => NOW - 48 * HOUR }).reason, /not merged/);
  assert.equal(early({ mergedReview: () => false, touchedAt: () => NOW - 48 * HOUR }).remove, true);
});

test('a reason from mergedReview (a live session) keeps the worktree and is said', () => {
  const r = early({ mergedReview: () => 'a session works in it' });
  assert.equal(r.remove, false);
  assert.equal(r.reason, 'a session works in it');
});

test('the merged PR/MR is not even asked about when anything else keeps the worktree', () => {
  const cases = [
    [{ isClean: () => false }, {}],
    [{ touchedAt: () => null }, {}],
    [{ baseFound: false }, {}],
    [{ cwd: wt('h1').path }, {}],
    [{}, { locked: true }],
    [{}, { prunable: true }],
    [{}, { branch: null, detached: true }],
    [{}, { head: null }],
    [{}, { path: '/home/ana/elsewhere/h1' }],
  ];
  for (const [over, extra] of cases) {
    const asked = [];
    assert.equal(early(over, extra, asked).remove, false, JSON.stringify([Object.keys(over), extra]));
    assert.deepEqual(asked, [], JSON.stringify([Object.keys(over), extra]));
  }
});

test('ignored local files still keep a Codex worktree, merged or not', () => {
  const codexRoot = '/home/ana/.codex/worktrees';
  const r = early({ codexRoot, hasProtectedIgnored: () => true }, { path: `${codexRoot}/h1/app` });
  assert.equal(r.remove, false);
});

// --- a worktree inside another one: deleting the outer folder would delete it too, and `git status` does not show it (its folder is ignored) ---

const innerOf = (outer, extra = {}) => ({ ...wt('b', extra), path: `${outer.path}/.claude/worktrees/b` });

test('a worktree with another one inside is kept, merged an hour ago or older than 24 hours, and the reason names the inner one', () => {
  const a = wt('a');
  for (const hours of [1, 48]) {
    const asked = [];
    const result = byPath(plan([a, innerOf(a)], { touchedAt: () => NOW - hours * HOUR, mergedReview: () => true, isClean: (p) => { asked.push(p); return true; } }));
    assert.equal(result[a.path].remove, false, `${hours} h`);
    assert.match(result[a.path].reason, /another worktree is inside it: .*\/a\/\.claude\/worktrees\/b$/);
    assert.ok(!asked.includes(a.path), 'a cheap check: git is not asked');
  }
});

test('an inner worktree counts by its real path, and only when its folder still exists', () => {
  const a = wt('a');
  const linked = { ...wt('b'), path: '/elsewhere/b' };
  const canonical = (p) => (p === linked.path ? innerOf(a).path : p);
  assert.equal(byPath(plan([a, linked], { canonical }))[a.path].remove, false);
  const gone = innerOf(a, { prunable: true });
  assert.equal(byPath(plan([a, gone]))[a.path].remove, true, 'missing: nothing to lose');
  assert.equal(byPath(plan([a, gone], { folderExists: () => true }))[a.path].remove, false, 'git calls it prunable, but the folder is there');
  assert.equal(byPath(plan([a, { ...wt('a2'), path: `${a.path}2` }]))[a.path].remove, true, 'a longer name is not inside');
});

test('`only` decides one worktree, and still sees the ones inside it', () => {
  const a = wt('a');
  assert.deepEqual(plan([a, wt('c')], { only: a.path }).map((r) => [r.path, r.remove]), [[a.path, true]]);
  assert.deepEqual(plan([a, innerOf(a)], { only: a.path }).map((r) => r.remove), [false]);
});

// --- Issue #577: a file found nowhere else keeps the folder ------------------------------------------------------------------------------

test('a file found nowhere else keeps a worktree that would go, by both ways of removing, and is the reason that is said', () => {
  const localOnly = () => 'files found nowhere else: .env';
  assert.deepEqual(plan([wt('h1')], { localOnly })[0], { path: wt('h1').path, remove: false, reason: localOnly() });
  assert.deepEqual(early({ localOnly }), { path: wt('h1').path, remove: false, reason: localOnly() });
  const codexRoot = '/home/ana/.codex/worktrees';
  assert.equal(early({ codexRoot, localOnly }, { path: `${codexRoot}/h1/app` }).reason, localOnly(), 'a hidden edit counts there too');
});

test('the folder is only read when every other check lets it go', () => {
  const asked = [];
  const localOnly = (p) => { asked.push(p); return null; };
  for (const over of [{ isClean: () => false }, { isMerged: () => false, mergedReview: () => false }, { mergedReview: () => 'a session works in it' }]) early({ localOnly, ...over });
  assert.deepEqual(asked, []);
  assert.equal(early({ localOnly }).remove, true);
  assert.deepEqual(asked, [wt('h1').path]);
});

test('parseIndex reads the tag, the mode, the blob and the path; a line it cannot read is an error, never «nothing hidden»', () => {
  const sha = 'a'.repeat(40);
  assert.deepEqual(parseIndex(`H 100644 ${sha} 0\ta.txt\0h 100755 ${sha} 0\tdir/with space\0S 120000 ${sha} 0\ttab\there\0s 160000 ${sha} 0\tline\nbreak\0`), [
    { path: 'a.txt', mode: '100644', oid: sha, hidden: false },
    { path: 'dir/with space', mode: '100755', oid: sha, hidden: true },
    { path: 'tab\there', mode: '120000', oid: sha, hidden: true },
    { path: 'line\nbreak', mode: '160000', oid: sha, hidden: true },
  ]);
  assert.deepEqual(parseIndex(''), []);
  assert.throws(() => parseIndex('nonsense\0'));
});

test('a finished worktree under the .claude/worktrees of another registered worktree goes like any other; an unfinished one keeps the outer one', () => {
  const a = wt('a');
  const b = innerOf(a);
  const done = byPath(plan([a, b]));
  assert.equal(done[b.path].remove, true);
  assert.match(done[a.path].reason, /another worktree is inside it/, 'the outer one goes in the next run');
  assert.equal(plan([a])[0].remove, true);
  for (const over of [{ isClean: (p) => p !== b.path }, { isMerged: (h) => h !== b.head }, { touchedAt: (p) => NOW - (p === b.path ? 1 : 48) * HOUR }, { localOnly: (p) => (p === b.path ? '.env' : null) }]) {
    assert.deepEqual(plan([a, b], over).map((r) => r.remove), [false, false], String(Object.keys(over)));
  }
  assert.deepEqual(plan([a, { ...b, locked: true }]).map((r) => r.remove), [false, false]);
  const elsewhere = { ...wt('x'), path: '/home/ana/elsewhere/x' };
  const result = byPath(plan([elsewhere, innerOf(elsewhere)]));
  assert.equal(result[innerOf(elsewhere).path].remove, true, 'the outer one may be anywhere, it is registered');
  assert.match(result[elsewhere.path].reason, /outside/);
  assert.match(plan([b])[0].reason, /outside/, 'the outer folder is not a registered worktree');
  assert.match(plan([a, { ...b, path: `${b.path}/deep` }])[1].reason, /outside/, 'not directly under it');
});

test('a worktree inside a Codex one keeps the stricter rule for ignored files', () => {
  const codexRoot = '/home/ana/.codex/worktrees';
  const a = wt('a', { path: `${codexRoot}/a/app` });
  const over = { codexRoot, hasProtectedIgnored: () => true };
  assert.match(byPath(plan([a, innerOf(a)], over))[innerOf(a).path].reason, /ignored local files/);
});

// --- Issue #574: the folder of a finished Issue goes to the next one ------------------------------------------------------------------------

test('the finished folders that stay: the newest, in the room the active ones leave, for 24 hours, and none on an almost full disk', () => {
  const now = 100 * GRACE_MS;
  const finished = [3, 1, 2, 5, 4, 6].map((n) => ({ path: `f${n}`, at: now - n * 1000 }));
  const kept = (over) => [...keptForNext({ finished, active: 1, limit: 4, low: false, now, ...over })].sort();
  assert.deepEqual(kept(), ['f1', 'f2', 'f3']);
  assert.deepEqual(kept({ limit: null, active: 40 }), ['f1', 'f2', 'f3', 'f4', 'f5'], 'no limit: five');
  for (const over of [{ limit: 1 }, { limit: 2, active: 9 }, { low: true }, { low: true, limit: null }]) assert.deepEqual(kept(over), []);
  assert.deepEqual(kept({ finished: [{ path: 'a', at: now - GRACE_MS + 1 }, { path: 'b', at: now - GRACE_MS }] }), ['a']);
});

test('what git does not track in a folder: the installed packages of a tracked project, and the rest', () => {
  const tracked = new Set(['package.json', 'web/package.json', 'docs/a.md']);
  const packages = ['node_modules/', 'web/node_modules/', 'web/node_modules/x/']; // the last one: git tracks something else in that node_modules
  const leftovers = ['.env', 'dist/', 'docs/node_modules/', 'gone/node_modules/', 'web/dist/node_modules/', 'node_modules.log', 'web/node_modules'];
  assert.deepEqual(splitOthers([...packages, ...leftovers], tracked), { packages, leftovers });
  assert.deepEqual(splitOthers(['node_modules'], tracked).leftovers, ['node_modules'], 'a link, not a folder');
});

test('a worktree of a branch with a slash is in the folder when its path is its name, and only then', () => {
  const nested = { ...wt('x'), path: wt('x').path.replace(/x$/, 'fix/login'), branch: 'fix/login' };
  assert.equal(plan([nested])[0].remove, true);
  assert.match(plan([{ ...nested, branch: 'other' }])[0].reason, /outside/);
});
