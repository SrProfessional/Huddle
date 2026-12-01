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
