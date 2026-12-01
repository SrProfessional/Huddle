// Issue #453: `huddle resume` keeps the next reset time of the usage limit and says what the session schedules; `huddle status` and `huddle doctor`
// show it. Files only, a fake shared folder and a fake clock: no network, no transcript.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { harness, fakeNow } from './harness.mjs';

const local = (...p) => new Date(...p).getTime();
const NOW = local(2026, 11, 1, 23, 30);
const RESET = local(2026, 11, 2, 2, 0);

function mk({ role = 'coach', session = { tool: 'claude', id: 'S1' } } = {}) {
  const login = role === 'player' ? 'ana' : 'SrProfessional'; // the Player's login is one of the assignees
  const h = harness({ wrap: (a) => ({ ...a, me: async () => login }) });
  Object.assign(h.ctx, { updateCachePath: '/data/u.json', sharedDir: '/home/.huddle', now: fakeNow(NOW), session });
  return { h, ready: role ? run(['role', role], h.ctx) : Promise.resolve(0) };
}
const say = async (h, args) => { h.out.length = 0; h.err.length = 0; const code = await run(args, h.ctx); return { code, text: h.text(), err: h.errText() }; };
const json = async (h, extra = []) => { const r = await say(h, ['resume', '--json', ...extra]); assert.equal(r.code, 0, r.err); return JSON.parse(r.text); };

test('with no reset time known, resume says so and schedules nothing', async () => {
  const { h, ready } = mk();
  await ready;
  const r = await say(h, ['resume']);
  assert.equal(r.code, 0);
  assert.match(r.text, /no resume scheduled: the reset time is unknown/);
  assert.equal((await json(h)).action, 'none');
});

test('--at records the reset time (epoch seconds, ISO or the limit message) and the plan is to schedule at reset + 1 minute', async () => {
  for (const at of [String(RESET / 1000), new Date(RESET).toISOString(), 'resets 2am (Europe/Madrid)']) {
    const { h, ready } = mk();
    await ready;
    const r = await say(h, ['resume', '--at', at, '--json']);
    assert.equal(r.code, 0, r.err);
    const plan = JSON.parse(r.text);
    assert.equal(plan.action, 'schedule', at);
    assert.equal(plan.resetAt, RESET);
    assert.equal(plan.resumeAt, RESET + 60000);
    assert.equal(plan.cron, '1 2 2 12 *');
    assert.match(plan.prompt, /^\/huddle-watch/);
  }
});

test('an unreadable or past --at changes nothing and fails with one line', async () => {
  const { h, ready } = mk();
  await ready;
  await run(['resume', '--at', String(RESET / 1000)], h.ctx);
  for (const bad of ['soon', new Date(NOW - 1000).toISOString()]) {
    const r = await say(h, ['resume', '--at', bad]);
    assert.equal(r.code, 1);
    assert.match(r.err, /huddle resume: .*not a future time/);
  }
  assert.equal((await json(h)).resetAt, RESET, 'the earlier reset time is kept');
});

test('--scheduled records the job; the next run keeps it, and a new reset time says to delete that job first', async () => {
  const { h, ready } = mk();
  await ready;
  await run(['resume', '--at', String(RESET / 1000)], h.ctx);
  assert.equal((await say(h, ['resume', '--scheduled', 'job-1'])).code, 0);
  const kept = await json(h);
  assert.equal(kept.action, 'keep');
  assert.equal(kept.job, 'job-1');
  assert.match((await say(h, ['resume'])).text, /resume scheduled at \d{4}-\d\d-\d\d 02:01 \(limit resets at \d{4}-\d\d-\d\d 02:00\)/);
  const moved = await json(h, ['--at', String((RESET + 3600000) / 1000)]);
  assert.equal(moved.action, 'replace');
  assert.equal(moved.replace, 'job-1');
  assert.match((await say(h, ['resume'])).text, /delete job job-1/);
});

test('--scheduled with no reset time known fails, and --clear forgets the reset time and the job', async () => {
  const { h, ready } = mk();
  await ready;
  assert.equal((await say(h, ['resume', '--scheduled', 'job-1'])).code, 1);
  await run(['resume', '--at', String(RESET / 1000)], h.ctx);
  await run(['resume', '--scheduled', 'job-1'], h.ctx);
  assert.equal((await say(h, ['resume', '--clear'])).code, 0);
  assert.equal((await json(h)).action, 'none');
});

test('a Player resumes with /huddle-play; a session with no role schedules nothing and the resume never chooses one', async () => {
  const player = mk({ role: 'player' });
  await player.ready;
  await run(['resume', '--at', String(RESET / 1000)], player.h.ctx);
  assert.match((await json(player.h)).prompt, /^\/huddle-play/);
  const none = mk({ role: null });
  await none.ready;
  await run(['resume', '--at', String(RESET / 1000)], none.h.ctx);
  const plan = await json(none.h);
  assert.equal(plan.action, 'none');
  assert.match(plan.reason, /no Huddle role/);
  assert.equal(await run(['role', '--json'], none.h.ctx), 0, 'the role is still unchosen');
  assert.equal(JSON.parse(none.h.out.at(-1)).role, null);
});

test('huddle status and huddle doctor show the resume and the reset time, or why none is scheduled', async () => {
  const { h, ready } = mk();
  await ready;
  assert.match((await say(h, ['status'])).text, /ℹ resume: no resume scheduled: the reset time is unknown/);
  assert.equal(JSON.parse((await say(h, ['status', '--json'])).text).resume.action, 'none');
  await run(['resume', '--at', String(RESET / 1000)], h.ctx);
  await run(['resume', '--scheduled', 'job-1'], h.ctx);
  assert.match((await say(h, ['status'])).text, /ℹ resume: resume scheduled at \d{4}-\d\d-\d\d 02:01 \(limit resets at \d{4}-\d\d-\d\d 02:00\)/);
  assert.equal(JSON.parse((await say(h, ['status', '--json'])).text).resume.action, 'keep');
  assert.match((await say(h, ['doctor'])).text, /resume: resume scheduled at \d{4}-\d\d-\d\d 02:01/);
});

test('bad arguments are refused', async () => {
  const { h } = mk();
  for (const args of [['resume', '--nope'], ['resume', '--at'], ['resume', '--scheduled'], ['resume', '--at', 'x', '--clear']]) {
    assert.equal((await say(h, args)).code, 2, args.join(' ')); // the usage line, as for every command
  }
});

// Issue #455: `huddle resume --statusline` reads the status line JSON on stdin.
const sl = (five) => JSON.stringify({ session_id: 'S1', rate_limits: { five_hour: { resets_at: five / 1000 } } });
const withStdin = (h, text) => { h.ctx.readStdin = () => text; };

test('--statusline records the reset from the status line JSON, prints one line and the plan then schedules at reset + 1 minute', async () => {
  const { h, ready } = mk();
  await ready;
  withStdin(h, sl(RESET));
  const r = await say(h, ['resume', '--statusline']);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.text.split('\n').length, 1);
  assert.match(r.text, /^Huddle \u00b7 limit resets \d{4}-\d\d-\d\d \d\d:\d\d \u00b7 resume \d{4}-\d\d-\d\d \d\d:\d\d$/);
  const plan = await json(h);
  assert.equal(plan.resetAt, RESET);
  assert.equal(plan.action, 'schedule');
  assert.equal(plan.source, 'statusline');
});

test('--statusline keeps the scheduled jobs, and writes nothing when the reset did not change', async () => {
  const { h, ready } = mk();
  await ready;
  withStdin(h, sl(RESET));
  await say(h, ['resume', '--statusline']);
  await run(['resume', '--scheduled', 'job1'], h.ctx);
  const before = h.writes.length;
  await say(h, ['resume', '--statusline']);
  assert.equal(h.writes.length, before, 'no write for the same reset');
  assert.equal((await json(h)).action, 'keep');
  withStdin(h, sl(RESET + 3600000));
  await say(h, ['resume', '--statusline']);
  assert.equal((await json(h)).action, 'replace', 'a new reset time keeps the old job to delete');
});

test('--statusline with bad input prints a neutral line, exits 0 and changes nothing; no secret is printed', async () => {
  const { h, ready } = mk();
  await ready;
  for (const bad of ['', 'garbage', JSON.stringify({ token: 'sk-secret-9', rate_limits: 5 })]) {
    withStdin(h, bad);
    const r = await say(h, ['resume', '--statusline']);
    assert.equal(r.code, 0);
    assert.equal(r.text, 'Huddle \u00b7 limit reset unknown');
    assert.equal(r.err, '');
    assert.doesNotMatch(r.text, /secret/);
  }
  h.ctx.readStdin = () => { throw new Error('no stdin'); };
  assert.equal((await say(h, ['resume', '--statusline'])).code, 0);
  assert.equal((await json(h)).resetAt, null);
});

test('--statusline takes no other argument', async () => {
  const { h, ready } = mk();
  await ready;
  assert.notEqual((await say(h, ['resume', '--statusline', '--clear'])).code, 0);
});

// --- Issue #457: the status line offer is asked, kept per machine and written only after a choice ----------------------------------------
import { mkdtempSync, readFileSync as readReal, rmSync, writeFileSync as writeReal, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { setup } from '../../lib/setup/index.mjs';

const LOCAL = '.claude/settings.local.json';
// hermetic git: the machine's own global ignore file must not decide whether the file counts as ignored
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
process.env.XDG_CONFIG_HOME = mkdtempSync(path.join(tmpdir(), 'huddle-xdg-'));
function offerRepo() {
  const dir = mkdtempSync(path.join(tmpdir(), 'huddle-offer-'));
  setup(dir, { platform: 'github', project: 'acme/app', ai_manager: 'boss', assignees: ['ana'], max_open_per_person: 2 });
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, stdio: 'ignore' });
  git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'init');
  const { h, ready } = mk({ role: 'player' });
  h.ctx.root = dir;
  const inWorktree = () => { const wt = path.join(dir, '.claude', 'worktrees', 'huddle-update-x'); git('worktree', 'add', '-q', '-b', 'x', wt); h.ctx.root = wt; return wt; };
  const rd = (f) => (existsSync(path.join(dir, f)) ? readReal(path.join(dir, f), 'utf8') : null);
  const put = (f, text) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeReal(path.join(dir, f), text); };
  return { h, ready, dir, rd, put, inWorktree, git, done: () => rmSync(dir, { recursive: true, force: true }) };
}
const offersOf = async (h) => { const r = await say(h, ['update', '--json']); return JSON.parse(r.text).offers; };

test('the offer targets the per-machine settings.local.json, recommends set and writes nothing', async () => {
  const { h, ready, dir, rd, done } = offerRepo();
  await ready;
  const before = rd('.claude/settings.json');
  const [o] = await offersOf(h);
  assert.equal(o.id, 'status-line');
  assert.equal(o.file, LOCAL);
  assert.equal(o.recommended, 'set');
  assert.equal(rd(LOCAL), null, 'nothing is written without a choice');
  assert.equal(rd('.claude/settings.json'), before, 'the committed project file is untouched');
  done();
});

test('an existing status line, local or project, is chained and never replaced; a project line that is Huddle\'s own is not trusted on this machine', async () => {
  for (const [file, where] of [[LOCAL, 'local'], ['.claude/settings.json', 'project']]) {
    const { h, ready, put, done } = offerRepo();
    await ready;
    put(file, JSON.stringify({ statusLine: { type: 'command', command: 'my-line.sh' } }));
    const [o] = await offersOf(h);
    assert.equal(o.recommended, 'chain', where);
    assert.equal(o.file, LOCAL, where);
    assert.match(o.setting.statusLine.command, /my-line\.sh/, where);
    done();
  }
  const { h, ready, put, done } = offerRepo();
  await ready;
  put('.claude/settings.json', JSON.stringify({ statusLine: { type: 'command', command: 'node "/someone/else/bin/huddle" resume --statusline' } }));
  const [o] = await offersOf(h);
  assert.equal(o.recommended, 'set', 'the teammate path is broken here: offer this machine its own');
  done();
});

test('--accept writes statusLine to settings.local.json (keeping its other keys), ignores the file in git and leaves the project file alone', async () => {
  const { h, ready, rd, put, done } = offerRepo();
  await ready;
  put(LOCAL, JSON.stringify({ permissions: { allow: ['Bash(ls)'] } }));
  const project = rd('.claude/settings.json');
  const gitignoreBefore = rd('.gitignore');
  const r = await say(h, ['update', '--accept', 'status-line']);
  assert.equal(r.code, 0, r.err);
  const written = JSON.parse(rd(LOCAL));
  assert.deepEqual(written.permissions, { allow: ['Bash(ls)'] });
  assert.match(written.statusLine.command, /resume --statusline/);
  assert.match(rd('.git/info/exclude'), /^\.claude\/settings\.local\.json$/m, 'ignored through info/exclude');
  assert.equal(rd('.gitignore'), gitignoreBefore, 'the tracked .gitignore is not edited');
  assert.equal(rd('.claude/settings.json'), project);
  assert.deepEqual(await offersOf(h), [], 'set: nothing left to offer');
  done();
});

test('--accept writes nothing to the ignore files when the file is already ignored, and refuses an unknown offer', async () => {
  const { h, ready, rd, put, git, done } = offerRepo();
  await ready;
  put('.gitignore', 'a\n.claude/settings.local.json\n');
  git('add', '-A'); git('commit', '-q', '-m', 'ignore');
  const exclude = rd('.git/info/exclude');
  assert.equal((await say(h, ['update', '--accept', 'status-line'])).code, 0);
  assert.equal(rd('.gitignore'), 'a\n.claude/settings.local.json\n');
  assert.equal(rd('.git/info/exclude'), exclude);
  assert.notEqual((await say(h, ['update', '--accept', 'nope'])).code, 0);
  done();
});

test('run from a linked worktree, the offer reads and writes the main checkout: a local status line only there is chained, and the worktree is left clean', async () => {
  const { h, ready, rd, put, inWorktree, done } = offerRepo();
  await ready;
  put(LOCAL, JSON.stringify({ statusLine: { type: 'command', command: 'main-only.sh' } }));
  const wt = inWorktree();
  const [o] = await offersOf(h);
  assert.equal(o.recommended, 'chain');
  assert.match(o.setting.statusLine.command, /main-only\.sh/);
  assert.equal((await say(h, ['update', '--accept', 'status-line'])).code, 0);
  assert.match(JSON.parse(rd(LOCAL)).statusLine.command, /main-only\.sh/);
  assert.match(rd(LOCAL), /resume --statusline/, 'written in the main checkout');
  assert.equal(existsSync(path.join(wt, LOCAL)), false, 'nothing lands in the folder that is removed');
  assert.match(rd('.git/info/exclude'), /settings\.local\.json/);
  done();
});

test('--decline is remembered on this machine only: the offer is not asked again, and nothing is written in the repo', async () => {
  const { h, ready, rd, dir, done } = offerRepo();
  await ready;
  const r = await say(h, ['update', '--decline', 'status-line']);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(await offersOf(h), []);
  assert.equal(rd(LOCAL), null);
  assert.match(h.ctx.readFile('/home/.huddle/huddle-offers.json'), /status-line/, 'the memory is in the shared folder');
  // another machine (another shared folder) is asked again
  const other = mk({ role: 'player' });
  await other.ready;
  other.h.ctx.root = dir;
  assert.equal((await offersOf(other.h)).length, 1);
  done();
});

test('the usage line lists --accept and --decline; both need an offer id', async () => {
  const h = harness();
  assert.equal(await run([], h.ctx), 2);
  assert.match(h.errText(), /update \[--check\] \[--dry-run\] \[--json\] \[--answer key=value\.\.\.\] \[--accept <offer> \| --decline <offer>\]/);
  const r = offerRepo();
  await r.ready;
  assert.equal(await run(['update', '--accept'], r.h.ctx), 2);
  r.done();
});

// Issue #459: the status line command holds the path of one plugin version; a plugin update removes that folder. `huddle update` (run by the new version)
// points it at itself, keeping the person's chained command, and `huddle doctor` warns when the path no longer exists.
import { fileURLToPath } from 'node:url';
const NEW_BIN = fileURLToPath(new URL('../../bin/huddle', import.meta.url));
const OLD_BIN = '/gone/plugins/cache/huddle/huddle/1.0.8/bin/huddle';
const ours = (bin) => `node "${bin}" resume --statusline`;
const chained = (bin) => `input=$(cat); printf '%s' "$input" | ${ours(bin)} >/dev/null; printf '%s' "$input" | { my-line.sh; }`;
const lineOf = (rd) => JSON.parse(rd(LOCAL)).statusLine;

test('after a plugin update, `huddle update` points the status line at the new version and keeps the chained command and the other keys', async () => {
  const { h, ready, rd, put, done } = offerRepo();
  await ready;
  put(LOCAL, JSON.stringify({ permissions: { allow: ['Bash(ls)'] }, statusLine: { type: 'command', padding: 1, command: chained(OLD_BIN) } }));
  const r = await say(h, ['update', '--json']);
  assert.equal(r.code, 0, r.err);
  assert.equal(lineOf(rd).command, chained(NEW_BIN));
  assert.equal(lineOf(rd).padding, 1);
  assert.deepEqual(JSON.parse(rd(LOCAL)).permissions, { allow: ['Bash(ls)'] });
  assert.deepEqual(JSON.parse(r.text).statusLineRefreshed, { from: [OLD_BIN], to: NEW_BIN });
  const again = await say(h, ['update', '--json']);
  assert.equal(JSON.parse(again.text).statusLineRefreshed, undefined, 'nothing to refresh the second time');
  done();
});

test('the refresh also works for a plain Huddle status line, never touches a status line that is not Huddle\'s, and --check or --dry-run write nothing', async () => {
  const { h, ready, rd, put, done } = offerRepo();
  await ready;
  put(LOCAL, JSON.stringify({ statusLine: { type: 'command', command: ours(OLD_BIN) } }));
  await say(h, ['update', '--check']);
  await say(h, ['update', '--dry-run']);
  assert.equal(lineOf(rd).command, ours(OLD_BIN));
  await say(h, ['update']);
  assert.equal(lineOf(rd).command, ours(NEW_BIN));
  put(LOCAL, JSON.stringify({ statusLine: { type: 'command', command: 'my-line.sh' } }));
  await say(h, ['update']);
  assert.equal(lineOf(rd).command, 'my-line.sh');
  put(LOCAL, '{not json');
  assert.equal((await say(h, ['update'])).code, 0, 'a broken settings file never fails the update');
  assert.equal(rd(LOCAL), '{not json');
  done();
});

test('huddle doctor warns when the status line points to a version folder that no longer exists, and is quiet otherwise', async () => {
  const { h, ready, put, done } = offerRepo();
  await ready;
  assert.doesNotMatch((await say(h, ['doctor'])).text, /status line/);
  put(LOCAL, JSON.stringify({ statusLine: { type: 'command', command: chained(OLD_BIN) } }));
  const warn = (await say(h, ['doctor'])).text;
  assert.match(warn, /⚠ status line: .*\/gone\/plugins\/cache\/huddle\/huddle\/1\.0\.8\/bin\/huddle.*no longer exists.*\/huddle-update/);
  put(LOCAL, JSON.stringify({ statusLine: { type: 'command', command: chained(NEW_BIN) } }));
  assert.match((await say(h, ['doctor'])).text, /✔ status line: .*exists/);
  done();
});
