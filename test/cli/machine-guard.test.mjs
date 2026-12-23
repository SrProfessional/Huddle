// Issue #570, docs/design.md §24: Huddle warns when the computer is in trouble and starts no new work on a disk that is almost full. Disk, load and memory are
// always faked (`ctx.statfs`, `ctx.loadAverage`, `ctx.availableMemory`), and so is the shared folder: no test reads or fills the real disk to decide anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { run, labelsFiles } from '../../lib/cli/run.mjs';
import { realContext } from '../../lib/cli/main.mjs';
import { computerState, limitState, limitText, tellsAvailable } from '../../lib/core/limit.mjs';
import { schedule } from '../../lib/core/schedule.mjs';
import { heldByOpenCap } from '../../lib/core/issue-status.mjs';
import { stepsBody, stepCloseBody } from '../../lib/core/steps.mjs';
import { harness, request, CONFIG, GITLAB_CONFIG } from './harness.mjs';

const COACH = 'SrProfessional';
const GIB = 1024 ** 3;
const HOUR = 60 * 60 * 1000;
const T0 = Date.parse('2026-12-23T12:00:00Z');
const at = (ms) => new Date(ms).toISOString();
const body = ({ files, deps = '- None', branch }) => `## Depends on\n\n${deps}\n\n${branch ? `## Branch\n\n\`${branch}\`\n\n` : ''}## Allowed files\n\n${files.map((f) => `- \`${f}\``).join('\n')}\n`;
const disk = (gb) => ({ bsize: 4096, blocks: 60_000_000, bavail: (gb * 1e9) / 4096 });
const numbers = (list) => list.map((x) => x.issue);
const HOW = /huddle limit --anyway/;

/** A computer of `me`: 10 cores and 16 GB. `pc` is what it has left and can change between two commands. `rounds`: what the sleeps of a wait do, one after the other; then the loop ends. */
function computer({ pc = {}, me = 'ana', limit, gitlab = false, config = {}, setup, rounds = [], git, session = { tool: 'claude', id: 'S1' } } = {}) {
  const state = { repo: 200, temp: 200, load: 1, available: 8 * GIB, t: T0, ...pc };
  let n = 0;
  const h = harness({ gitlab, setup, config: { ...(gitlab ? GITLAB_CONFIG : CONFIG), max_open_per_person: 50, ...config }, wrap: (a) => ({ ...a, me: async () => me }), sleep: async () => { const next = rounds[n]; n += 1; if (!next) throw new Error('stop'); await next(h, state); } });
  const value = (v) => { if (v instanceof Error) throw v; return v; };
  Object.assign(h.ctx, {
    updateCachePath: '/home/.huddle/u.json', sharedDir: '/home/.huddle', tempRoot: '/tmp', session, now: () => state.t, git, replaceFile: h.ctx.writeFile,
    hardware: () => ({ cores: 10, memory: 16 * GIB }),
    statfs: (dir) => { const v = value(dir === '/tmp' ? state.temp : state.repo); return typeof v === 'number' ? disk(v) : v; },
    loadAverage: () => [value(state.load), 0, 0],
    availableMemory: () => value(state.available),
  });
  if (limit !== undefined) h.ctx.writeFile('/home/.huddle/limit.json', JSON.stringify({ limit }));
  const cli = async (...args) => { h.out.length = 0; h.err.length = 0; const code = await run(args, h.ctx); return { code, out: h.text(), err: h.errText() }; };
  return { ...h, state, slept: () => n, cli, json: async (...args) => JSON.parse((await cli(...args, '--json')).out) };
}
const free = (n, from = 10) => (w) => { for (let i = 0; i < n; i++) w.issue({ number: from + i, title: `Free ${from + i}`, body: body({ files: [`f${from + i}.mjs`] }), assignees: ['ana'], labels: ['assigned'] }); };

// --- the disk --------------------------------------------------------------------------------------------------------------------------

for (const gitlab of [false, true]) {
  const on = gitlab ? 'gitlab' : 'github';
  const came = (w) => {
    w.issue({ number: 1, title: 'Runs', body: body({ files: ['a.mjs'] }), assignees: ['ana'], labels: ['in progress'] });
    w.issue({ number: 2, title: 'Came back', body: body({ files: ['b.mjs'] }), assignees: ['ana'], labels: ['changes requested from Coach'], reviews: [50] });
    w.review({ number: 50 });
    (gitlab ? w.reviewComment : w.comment)(50, request(300));
    w.issue({ number: 3, title: 'Answered', body: body({ files: ['c.mjs'] }), assignees: ['ana'], labels: ['needs decision'] });
    w.comment(3, { id: 1, author: 'ana', body: '❓ Decision for the Coach: which one?', createdAt: '2026-11-05T09:00:00Z' });
    w.comment(3, request(2));
    free(2)(w);
  };

  test(`[${on}] with less than 5 GB free no new Issue starts; what runs, a returned request and an answered decision go on`, async () => {
    const h = computer({ gitlab, limit: 9, pc: { repo: 3.27 }, setup: came });
    const r = await h.json('next');
    assert.deepEqual([numbers(r.start), numbers(r.resume), numbers(r.active)], [[], [2, 3], [1, 2, 3]]);
    assert.deepEqual(r.wait.map((w) => [w.issue, w.disk, w.room]), [[10, true, undefined], [11, true, undefined]]);
    for (const w of r.wait) assert.match(w.why, /^waits for disk space: less than 5 GB is free .*huddle limit --anyway/);
    assert.deepEqual([r.computer.holds, r.computer.freeGb, r.computer.minFreeGb], [true, 3.2, 5]);
    assert.match(r.computer.why, /only 3\.2 GB of disk is free.*no new Issue or review starts.*huddle clean.*24 hours: huddle limit --anyway/);
    const { out } = await h.cli('next');
    assert.match(out, /Disk: only 3\.2 GB of disk is free/);
    assert.match(out, /Start now: nothing\./);
    assert.match(out, /#10 \(effort 2\): waits for disk space/);
  });

  test(`[${on}] the queue says the disk holds the reviews, and leaves a decision alone`, async () => {
    const h = computer({ gitlab, me: COACH, pc: { temp: 1.24 }, setup: reviewAndDecision(gitlab) });
    const r = await h.json('queue');
    assert.equal(r.computer.holds, true);
    assert.deepEqual(r.waiting.map((w) => [w.waits, w.disk]), [['review', true], ['decision', undefined]]);
    const { out } = await h.cli('queue');
    assert.match(out, /only 1\.2 GB of disk is free.*huddle limit --anyway/);
    h.state.temp = 100;
    const fine = await h.json('queue');
    assert.deepEqual([fine.computer.holds, fine.computer.why, fine.waiting[0].disk], [false, undefined, undefined]);
    assert.doesNotMatch((await h.cli('queue')).out, /disk/i);
  });
}
function reviewAndDecision() {
  return (w) => {
    w.issue({ number: 42, title: 'Login form', body: body({ files: ['l.mjs'] }), assignees: ['ana'], labels: ['in review'], reviews: [51] });
    w.review({ number: 51, head: 'a1b2c3d' });
    w.issue({ number: 47, title: 'Which one?', body: body({ files: ['p.mjs'] }), assignees: ['ana'], labels: ['needs decision'] });
    w.comment(47, { id: 1, author: 'ana', body: '❓ Decision for the Coach: which one?', createdAt: '2026-11-10T10:00:00Z' });
  };
}

test('5 GB exactly is enough, and the lower of the two disks counts: the one of the repo or the one of the temporary folder', async () => {
  const h = computer({ pc: { repo: 5, temp: 5 }, setup: free(1) });
  assert.deepEqual(numbers((await h.json('next')).start), [10]);
  for (const pc of [{ repo: 4.99, temp: 90 }, { repo: 90, temp: 4.99 }, { repo: 0, temp: 90 }]) {
    Object.assign(h.state, pc);
    const r = await h.json('next');
    assert.deepEqual([r.start, r.computer.holds], [[], true], JSON.stringify(pc));
    assert.doesNotMatch(r.computer.why, /only 5(\.0)? GB/, 'never «only 5 GB» when 5 GB are asked for');
  }
});

test('what the other harness was offered and did not start waits for the disk too', async () => {
  const codex = computer({ session: { tool: 'codex', id: 'C1' }, setup: free(1) });
  await codex.cli('role', 'player');
  assert.deepEqual(numbers((await codex.json('next')).start), [10]);
  const claude = computer({ setup: free(1) });
  claude.ctx.readFile = codex.ctx.readFile;
  claude.ctx.writeFile = codex.ctx.writeFile;
  assert.match((await claude.json('next')).wait[0].why, /^waits for Codex/);
  claude.state.repo = 2;
  const r = await claude.json('next');
  assert.deepEqual([r.start, r.wait.map((w) => [w.issue, w.disk])], [[], [[10, true]]]);
});

test('huddle limit --anyway lets work start for 24 hours on this machine, and the text still says how little is free', async () => {
  const h = computer({ pc: { repo: 2 }, setup: free(1) });
  const said = await h.cli('limit', '--anyway');
  assert.equal(said.code, 0);
  assert.match(said.out, /New work may start here with the disk almost full until 2026-12-2\d /);
  let r = await h.json('next');
  assert.deepEqual([numbers(r.start), r.computer.holds, r.computer.anywayUntil], [[10], false, '2026-12-24T12:00:00.000Z']);
  assert.match((await h.cli('next')).out, /only 2 GB of disk is free.*starts all the same until/);
  h.state.t = T0 + 24 * HOUR - 1;
  assert.deepEqual(numbers((await h.json('next')).start), [10]);
  h.state.t = T0 + 24 * HOUR;
  r = await h.json('next');
  assert.deepEqual([r.start, r.computer.holds, r.computer.anywayUntil], [[], true, undefined]);
  assert.doesNotMatch((await h.cli('limit')).out, /almost full until/);
});

test('--anyway never erases the chosen number, and choosing a number never erases --anyway', async () => {
  const h = computer({ pc: { repo: 2 }, setup: free(1) });
  await h.cli('limit', '--anyway');
  let s = await h.json('limit');
  assert.deepEqual([s.limit, s.chosen, s.anywayUntil], [5, false, '2026-12-24T12:00:00.000Z'], 'nothing was chosen, and nothing is now');
  for (const [value, limit, chosen] of [['3', 3, true], ['none', null, true], ['reset', 5, false], ['4', 4, true]]) {
    assert.equal((await h.json('limit', value)).anywayUntil, '2026-12-24T12:00:00.000Z', value);
    s = await h.json('limit', '--anyway');
    assert.deepEqual([s.limit, s.chosen], [limit, chosen], value);
    assert.equal((await h.json('next')).computer.holds, false, value);
  }
  assert.equal((await h.cli('capacity', '--anyway')).code, 0, 'the other name of the command takes it too');
  for (const args of [['3', '--anyway'], ['--anyway', '--anyway'], ['--any']]) assert.equal((await h.cli('limit', ...args)).code, 2, args.join(' '));
});

test('--anyway that cannot be saved says so in a plain sentence; a broken or far-off date in the file counts as none', async () => {
  const h = computer({ pc: { repo: 2 }, setup: free(1) });
  const write = h.ctx.replaceFile;
  h.ctx.replaceFile = () => { throw Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' }); };
  const r = await h.cli('limit', '--anyway');
  assert.deepEqual([r.code, r.out], [1, '']);
  assert.match(r.err, /could not be saved .*the disk is full\. Nothing changed\.$/);
  h.ctx.replaceFile = write;
  await h.cli('limit', '--anyway');
  const file = '/home/.huddle/limit-anyway.json';
  assert.ok(h.ctx.readFile(file));
  for (const text of ['{"until":', '{}', '{"until":"soon"}', JSON.stringify({ until: T0 + 25 * HOUR })]) {
    h.ctx.writeFile(file, text);
    assert.equal((await h.json('next')).computer.holds, true, text);
  }
});

// --- a slow computer --------------------------------------------------------------------------------------------------------------------

test('a load above twice the cores, or less than 10% of memory available, warns in one line and stops nothing', async () => {
  const h = computer({ me: COACH, setup: (w) => { free(1)(w); reviewAndDecision()(w); } });
  const player = computer({ setup: free(2) });
  for (const [pc, says] of [
    [{ load: 75.04, available: 8 * GIB }, /load 75 on 10 cores/],
    [{ load: 1, available: 1.5 * GIB }, /9% of its memory available/],
    [{ load: 20.1, available: 0.5 * GIB }, /load 20\.1 on 10 cores and 3% of its memory available/],
  ]) {
    Object.assign(h.state, pc);
    Object.assign(player.state, pc);
    const r = await player.json('next');
    assert.deepEqual([numbers(r.start), r.computer.holds], [[10, 11], false]);
    assert.match(r.computer.slow, says);
    for (const out of [(await player.cli('next')).out, (await h.cli('queue')).out, (await player.cli('status')).out, (await player.cli('doctor')).out]) {
      assert.equal(out.split('\n').filter((l) => says.test(l)).length, 1, out);
    }
    assert.equal((await h.json('queue')).waiting[0].disk, undefined);
  }
  Object.assign(player.state, { load: 20, available: 1.6 * GIB });
  assert.equal((await player.json('next')).computer.slow, undefined, 'twice the cores and 10% are still fine');
});

test('a value that cannot be read counts as fine and never blocks: a refused read, zeros (Windows gives no load), nothing at all', async () => {
  const no = new Error('EPERM');
  for (const pc of [
    { repo: no, temp: no, load: no, available: no },
    { repo: { bsize: 0, blocks: 0, bavail: 0 }, temp: {}, load: 0, available: 0 },
    { repo: { bsize: 4096, blocks: 10, bavail: NaN }, temp: { bsize: 4096, blocks: 0, bavail: 0 }, load: NaN, available: undefined },
  ]) {
    const h = computer({ pc, setup: free(1) });
    const r = await h.json('next');
    assert.deepEqual([numbers(r.start), r.computer.holds, r.computer.slow, r.computer.freeGb], [[10], false, undefined, null]);
    assert.doesNotMatch((await h.cli('next')).out, /disk|slow/i);
    assert.match((await h.cli('doctor')).out, /✔ disk: the free space could not be read; it holds nothing back/);
  }
  const one = computer({ pc: { repo: no, temp: 3 }, setup: free(1) });
  assert.equal((await one.json('next')).computer.holds, true, 'the disk that can be read still counts');
});

test('status and doctor carry the state and the reason', async () => {
  const h = computer({ setup: free(1) });
  for (const command of ['status', 'doctor']) {
    h.state.repo = 87.31;
    const fine = (await h.cli(command)).out;
    assert.deepEqual(fine.split('\n').filter((l) => /disk/.test(l)), ['✔ disk: 87.3 GB free'], command);
    h.state.repo = 1.2;
    assert.match((await h.cli(command)).out, /^⚠ disk: only 1\.2 GB of disk is free.*huddle limit --anyway/m, command);
  }
  const s = await h.json('status');
  assert.deepEqual([s.computer.holds, s.computer.freeGb], [true, 1.2]);
  assert.match(s.computer.why, HOW);
});

test('a computer that says nothing of itself adds nothing to the outputs', async () => {
  const h = harness({ setup: free(1), wrap: (a) => ({ ...a, me: async () => 'ana' }) });
  assert.equal(await run(['next', '--json'], h.ctx), 0);
  assert.equal(JSON.parse(h.text()).computer, undefined);
  assert.equal(computerState({}), null);
});

test('the real computer gives its free disk, and its memory only where Node tells what is available', async () => {
  const out = [];
  const nowhere = path.resolve('no-such-home');
  assert.equal(await run(['status', '--json'], { ...realContext(process.cwd(), out), sharedDir: nowhere, updateCachePath: path.join(nowhere, 'u.json') }), 0);
  const { computer: real } = JSON.parse(out.join('\n'));
  assert.ok(real.freeGb >= 0 && Number.isFinite(real.freeGb));
  const told = tellsAvailable({ platform: process.platform, uv: process.versions.uv });
  assert.equal(real.memoryPercent !== null, told);
  if (told) assert.ok(real.memoryPercent >= 0 && real.memoryPercent <= 100);
});

test('on macOS the available memory is read only from libuv 1.52 on: before, it is just the free pages', () => {
  for (const [uv, told] of [['1.49.1', false], ['1.51.0', false], ['1.52.0', true], ['1.53.0', true], ['2.0.0', true], [undefined, false]]) assert.equal(tellsAvailable({ platform: 'darwin', uv }), told, String(uv));
  for (const platform of ['linux', 'win32']) assert.equal(tellsAvailable({ platform, uv: '1.49.1' }), true);
});

// --- the waits --------------------------------------------------------------------------------------------------------------------------

test("the Player's wait stays quiet while the disk is almost full and wakes once when it has room, also for a start told before", async () => {
  const running = (w) => { w.issue({ number: 1, title: 'Runs', body: body({ files: ['a.mjs'] }), assignees: ['ana'], labels: ['in progress'] }); free(1)(w); };
  const h = computer({ pc: { repo: 2 }, limit: 5, setup: running, rounds: [() => {}, (_, s) => { s.repo = 2.5; }, (_, s) => { s.repo = 40; }] });
  await h.cli('role', 'player');
  const { code, out } = await h.cli('next', '--wait', '--seen', 'start:#10');
  assert.equal(code, 0);
  assert.equal(h.slept(), 3, 'two rounds with little disk told nothing');
  assert.deepEqual(JSON.parse(out).actionable.keys, ['start:#10']);
  const again = computer({ limit: 5, setup: running, rounds: [() => {}, () => {}] });
  await again.cli('role', 'player');
  const quiet = await again.cli('next', '--wait', '--seen', 'start:#10').catch(() => ({ out: '' }));
  assert.doesNotMatch(quiet.out, /actionable/, 'told once: with its key seen and room on the disk it does not wake again');
});

test('a wait with nothing else at work tells the stop for the disk once, and is silent while only the free space changes', async () => {
  const h = computer({ setup: free(1), rounds: [(_, s) => { s.repo = 2; }] });
  await h.cli('role', 'player');
  const { keys, stalled } = JSON.parse((await h.cli('next', '--wait', '--seen', 'start:#10')).out).actionable;
  assert.match(stalled.reasons[0].text, /waits for disk space: less than 5 GB is free/);
  const later = computer({ pc: { repo: 1.5 }, setup: free(1), rounds: [(_, s) => { s.repo = 0.7; }] });
  await later.cli('role', 'player');
  await later.cli('next', '--wait', '--seen', ['start:#10', ...keys].join(',')).catch(() => {});
  assert.equal(later.slept(), 2);
  assert.doesNotMatch(later.text(), /actionable/);
});

test('an empty queue still says so, next to the line of the disk', async () => {
  const h = computer({ me: COACH, pc: { repo: 2 } });
  assert.match((await h.cli('queue')).out, /^Nothing is waiting for the Coach\.\n\nDisk: only 2 GB of disk is free/);
});

test("the Coach's wait starts no review while the disk is almost full, still tells a decision, and wakes once when there is room", async () => {
  const h = computer({ me: COACH, pc: { repo: 2 }, setup: reviewAndDecision(), rounds: [] });
  await h.cli('role', 'coach');
  const first = JSON.parse((await h.cli('queue', '--wait', '300')).out);
  assert.deepEqual([numbers(first.waiting), first.computer.holds], [[47], true], 'the decision, not the review');
  // The session starts the wait again with every key it saw in the queue: the review must not be lost for that.
  const wait = ['queue', '--wait', '300', '--seen', '51@a1b2c3d,#47'];
  await h.cli(...wait).catch(() => {});
  assert.doesNotMatch(h.text(), /waiting/);
  h.state.repo = 50;
  const told = JSON.parse((await h.cli(...wait)).out);
  assert.deepEqual([told.waiting.map((w) => w.pr), told.computer], [[51], undefined]);
  await h.cli(...wait).catch(() => {});
  assert.doesNotMatch(h.text(), /waiting/, 'once');
});

test("a review told before the disk filled up comes back with the room, and one the Coach already reviewed does not", async () => {
  const setup = (w) => {
    reviewAndDecision()(w);
    w.issue({ number: 43, title: 'Reviewed', body: body({ files: ['r.mjs'] }), assignees: ['ana'], labels: ['in review'], reviews: [52] });
    w.review({ number: 52, head: 'bbb2222' });
    w.reviewComment(52, { id: 910, author: COACH, createdAt: '2026-11-10T10:01:00Z', body: 'All good.\nReviewed head: bbb2222' });
  };
  const h = computer({ me: COACH, pc: { repo: 2 }, setup, rounds: [(_, s) => { s.repo = 50; }] });
  await h.cli('role', 'coach');
  const wait = ['queue', '--wait', '300', '--seen', '51@a1b2c3d,52@bbb2222,#47'];
  assert.deepEqual(JSON.parse((await h.cli(...wait)).out).waiting, [], 'first the stop itself');
  assert.deepEqual(JSON.parse((await h.cli(...wait)).out).waiting.map((w) => w.pr), [51]);
});

test('--anyway wakes the wait too, and a conflict is still sent back to its Player while the disk is almost full', async () => {
  const asked = [];
  const setup = (w) => { reviewAndDecision()(w); w.issue({ number: 43, title: 'Conflict', body: body({ files: ['r.mjs'] }), assignees: ['ana'], labels: ['in review'], reviews: [52] }); w.review({ number: 52, head: 'ccc3333', mergeable: 'CONFLICTING' }); };
  const h = computer({ me: COACH, pc: { repo: 2 }, setup, rounds: [async (hh) => {
    asked.push(hh.world.commentsOf(52).length);
    await run(['limit', '--anyway'], { ...hh.ctx, out: () => {} });
  }] });
  await h.cli('role', 'coach');
  assert.deepEqual(JSON.parse((await h.cli('queue', '--wait', '300', '--seen', '#47')).out).waiting, [], 'first the stop itself');
  const { out } = await h.cli('queue', '--wait', '300', '--seen', '#47');
  assert.deepEqual(JSON.parse(out).waiting.map((w) => w.pr), [51]);
  assert.match(h.world.commentsOf(52).map((c) => c.body).join('\n'), /update the branch/i);
  assert.deepEqual(asked, [1], 'in the round with little disk, not later');
});

// --- the Coach's wait says the stop itself, once (review of PR #584) ------------------------------------------------------------------------

const oneReview = (w) => { w.issue({ number: 42, title: 'Login form', body: body({ files: ['l.mjs'] }), assignees: ['ana'], labels: ['in review'], reviews: [51] }); w.review({ number: 51, head: 'a1b2c3d' }); };
const WAIT = ['queue', '--wait', '300'];
/** One run of the wait that goes through `rounds` and then ends: what it printed. */
const quietly = async (h, ...args) => { const before = h.slept(); await h.cli(...WAIT, ...args).catch(() => {}); return { out: h.text(), rounds: h.slept() - before }; };

test("the disk fills up while the Coach's wait runs and a review comes: the session is told once, with the space and how to go on", async () => {
  const h = computer({ me: COACH, pc: { repo: 50 }, rounds: [(hh, s) => { s.repo = 3; oneReview(hh.world); }] });
  await h.cli('role', 'coach');
  const { code, out } = await h.cli(...WAIT);
  assert.equal(code, 0);
  assert.equal(h.slept(), 1);
  const told = JSON.parse(out);
  assert.deepEqual([told.waiting, told.computer.holds, told.computer.freeGb], [[], true, 3], 'the stop, and no review to start');
  assert.match(told.computer.why, /only 3 GB of disk is free.*huddle clean.*huddle limit --anyway/);
  h.state.repo = 2.4;
  assert.equal((await quietly(h)).out, '', 'the wait starts again with no new key: quiet');
  h.world.issue({ number: 43, title: 'Another', body: body({ files: ['m.mjs'] }), assignees: ['ana'], labels: ['in review'], reviews: [52] });
  h.world.review({ number: 52, head: 'bbb2222' });
  assert.equal((await quietly(h)).out, '', 'one more held review is the same stop');
  h.state.repo = 60;
  assert.deepEqual(JSON.parse((await h.cli(...WAIT)).out).waiting.map((w) => w.pr), [51, 52], 'the held reviews still come, once, with the room');
});

test('free space that goes back and forth around 5 GB does not repeat the stop; one that comes after clear room is told again', async () => {
  const h = computer({ me: COACH, pc: { repo: 4.9 }, setup: oneReview });
  await h.cli('role', 'coach');
  assert.equal(JSON.parse((await h.cli(...WAIT)).out).computer.freeGb, 4.9);
  h.state.repo = 5.1;
  assert.equal((await quietly(h)).out, '', 'back above 5 GB, but not by the margin: the review stays held');
  h.state.repo = 6;
  assert.deepEqual(JSON.parse((await h.cli(...WAIT)).out).waiting.map((w) => w.pr), [51]);
  for (const repo of [4.9, 5.1, 4.9]) {
    h.state.repo = repo;
    h.state.t += 5 * 60 * 1000;
    assert.doesNotMatch((await quietly(h, '--seen', '51@a1b2c3d')).out, /"holds": true/, String(repo));
  }
  // The stop is over with 10 GB free, or after an hour with room: the next one is a new stop.
  for (const [repo, minutes] of [[10, 0], [6, 61]]) {
    h.state.repo = repo;
    await quietly(h, '--seen', '51@a1b2c3d');
    h.state.t += minutes * 60 * 1000;
    await quietly(h, '--seen', '51@a1b2c3d');
    h.state.repo = 4;
    assert.equal(JSON.parse((await h.cli(...WAIT, '--seen', '51@a1b2c3d')).out).computer.holds, true, `${repo} GB, ${minutes} minutes`);
  }
});

test('with no review held, or while --anyway runs, the wait says nothing of the disk; when --anyway ends the stop is told', async () => {
  const none = computer({ me: COACH, pc: { repo: 3 }, setup: free(1), rounds: [() => {}, () => {}] });
  await none.cli('role', 'coach');
  assert.deepEqual(await quietly(none), { out: '', rounds: 3 });
  const h = computer({ me: COACH, pc: { repo: 3 }, setup: oneReview });
  await h.cli('role', 'coach');
  await h.cli('limit', '--anyway');
  const review = JSON.parse((await h.cli(...WAIT)).out);
  assert.deepEqual([review.waiting.map((w) => w.pr), review.computer], [[51], undefined]);
  assert.equal((await quietly(h, '--seen', '51@a1b2c3d')).out, '');
  h.state.t += 24 * HOUR;
  assert.equal(JSON.parse((await h.cli(...WAIT, '--seen', '51@a1b2c3d')).out).computer.holds, true);
  await h.cli('limit', '--anyway');
  await quietly(h, '--seen', '51@a1b2c3d');
  h.state.t += 24 * HOUR;
  assert.equal(JSON.parse((await h.cli(...WAIT, '--seen', '51@a1b2c3d')).out).computer.holds, true, 'a stop told before --anyway does not silence the one after it');
});

test('a decision told while the disk holds a review already carries the stop, so it is not told a second time', async () => {
  const h = computer({ me: COACH, pc: { repo: 3 }, setup: reviewAndDecision() });
  await h.cli('role', 'coach');
  const first = JSON.parse((await h.cli(...WAIT)).out);
  assert.deepEqual([numbers(first.waiting), first.computer.holds], [[47], true]);
  assert.equal((await quietly(h, '--seen', '#47')).out, '');
});

test("the detached Codex watch queues the stop once, in words, and tries again when the message could not be queued", async () => {
  for (const resumed of [true, false]) {
    const queued = [];
    let fails = 1;
    const h = computer({ me: COACH, pc: { repo: 50 }, session: { tool: 'codex', id: 'T9' }, rounds: [(hh, s) => { s.repo = 3; oneReview(hh.world); }, () => {}, () => {}] });
    h.ctx.codexThread = 'T9';
    h.ctx.codexQueue = (thread, message) => { if (fails-- > 0) return { queued: false, error: 'busy' }; queued.push([thread, message]); return { queued: true, resumed }; };
    await h.cli('role', 'coach');
    const worker = [...WAIT, '--codex-thread', 'T9'];
    await h.cli(...worker).catch(() => {});
    assert.equal(queued.length, 1, 'the failed one was tried again');
    assert.equal(queued[0][0], 'T9');
    assert.match(queued[0][1], /only 3 GB of disk is free.*huddle limit --anyway.*Run \$huddle-watch/);
    assert.doesNotMatch(queued[0][1], /seen keys: \)/);
    await h.cli(...worker).catch(() => {});
    assert.equal(queued.length, 1, 'a new run of the watch does not repeat it');
  }
});

test('a record that a full disk does not let write never silences the stop', async () => {
  const h = computer({ me: COACH, pc: { repo: 0 }, setup: oneReview });
  await h.cli('role', 'coach');
  const write = h.ctx.writeFile;
  h.ctx.writeFile = (file, text) => { if (/\.(held|disk)$/.test(file)) throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }); return write(file, text); };
  assert.equal(JSON.parse((await h.cli(...WAIT)).out).computer.holds, true);
});

// --- small findings of the review of PR #584 (Issue #571) ------------------------------------------------------------------------------------

test('a disk that moves around 5 GB does not start the same Issue again and again: held work starts with 6 GB free', async () => {
  const h = computer({ pc: { repo: 5.4 }, setup: free(1) });
  const start = async (repo) => { h.state.repo = repo; const r = await h.json('next'); return [numbers(r.start), r.computer.holds]; };
  assert.deepEqual(await start(5.4), [[10], false], 'nothing was held: 5 GB are enough');
  assert.deepEqual(await start(4.9), [[], true]);
  for (const repo of [5.1, 4.9, 5.99]) assert.deepEqual(await start(repo), [[], true], String(repo));
  const r = await h.json('next');
  assert.match(r.computer.why, /only 5\.9 GB of disk is free.*it was under 5 GB.*starts again with 6 GB.*huddle limit --anyway/);
  assert.match(r.wait[0].why, /^waits for disk space: .*6 GB/);
  assert.match((await h.cli('status')).out, /^⚠ disk: only 5\.9 GB/m, 'status says the same as next');
  assert.deepEqual(await start(6), [[10], false]);
  assert.deepEqual(await start(5.4), [[10], false], 'the hold ended, so 5 GB are enough again');
});

test('the waits wake once for work held by a disk that goes back and forth around 5 GB', async () => {
  const running = (w) => { w.issue({ number: 1, title: 'Runs', body: body({ files: ['a.mjs'] }), assignees: ['ana'], labels: ['in progress'] }); free(1)(w); };
  const to = (gb) => (_, s) => { s.repo = gb; };
  const h = computer({ pc: { repo: 4.9 }, limit: 5, setup: running, rounds: [to(5.2), to(4.8), to(5.3), to(6.1)] });
  await h.cli('role', 'player');
  const { out } = await h.cli('next', '--wait', '--seen', 'start:#10');
  assert.equal(h.slept(), 4, 'quiet until there is clear room');
  assert.deepEqual(JSON.parse(out).actionable.keys, ['start:#10']);
});

test('only what holds work keeps the hold: status and doctor save nothing, and --anyway ends it', async () => {
  const h = computer({ pc: { repo: 4.9 }, setup: free(1) });
  await h.cli('status');
  await h.cli('doctor');
  h.state.repo = 5.2;
  assert.deepEqual(numbers((await h.json('next')).start), [10], 'no work was held at 4.9');
  h.state.repo = 4.9;
  await h.cli('next');
  h.state.repo = 5.2;
  assert.equal((await h.json('next')).computer.holds, true);
  await h.cli('limit', '--anyway');
  const r = await h.json('next');
  assert.deepEqual([numbers(r.start), r.computer.holds, r.computer.note], [[10], false, undefined]);
  h.ctx.writeFile = () => { throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' }); };
  h.state.repo = 0;
  h.state.t += 25 * HOUR;
  assert.equal((await h.cli('next')).code, 0, 'a record that a full disk does not let write stops nothing');
});

test('huddle limit --anyway off ends it at once, and huddle limit says whether it is on and until when', async () => {
  const h = computer({ pc: { repo: 2 }, limit: 3, setup: free(1) });
  assert.match((await h.cli('limit')).out, /Go on anyway with the disk almost full: off/);
  await h.cli('limit', '--anyway');
  assert.match((await h.cli('limit')).out, /almost full until 2026-12-2\d .*huddle limit --anyway off/);
  assert.equal((await h.json('next')).computer.holds, false);
  const off = await h.cli('limit', '--anyway', 'off');
  assert.equal(off.code, 0);
  assert.match(off.out, /: 3 \(chosen by you[\s\S]*Go on anyway with the disk almost full: off/);
  assert.equal((await h.json('next')).computer.holds, true);
  const s = await h.json('limit');
  assert.deepEqual([s.limit, s.anywayUntil], [3, undefined]);
  assert.equal((await h.cli('capacity', '--anyway', 'off')).code, 0, 'also when it is off already');
  for (const args of [['off'], ['off', '--anyway'], ['--anyway', 'on'], ['--anyway', '3'], ['--anyway', 'off', 'off']]) assert.equal((await h.cli('limit', ...args)).code, 2, args.join(' '));
});

test('a temporary folder on a disk smaller than 5 GB in total never holds work: it only warns when it is almost full', async () => {
  const small = (totalMb, freeMb) => ({ bsize: 4096, blocks: (totalMb * 1e6) / 4096, bavail: (freeMb * 1e6) / 4096 });
  const h = computer({ pc: { repo: 80, temp: small(2000, 1500) }, setup: (w) => { free(1)(w); } });
  let r = await h.json('next');
  assert.deepEqual([numbers(r.start), r.computer.holds, r.computer.freeGb, r.computer.temp], [[10], false, 80, undefined]);
  assert.doesNotMatch((await h.cli('next')).out, /disk|temporary/i);
  h.state.temp = small(2000, 120);
  r = await h.json('next');
  assert.deepEqual([numbers(r.start), r.computer.holds], [[10], false]);
  assert.match(r.computer.temp, /temporary folder is almost full: 120 MB free of 2 GB/);
  for (const command of ['next', 'queue', 'status', 'doctor']) {
    assert.equal((await h.cli(command)).out.split('\n').filter((l) => /temporary folder is almost full/.test(l)).length, 1, command);
  }
  h.state.repo = 3;
  assert.equal((await h.json('next')).computer.holds, true, 'the disk of the repo still counts');
  Object.assign(h.state, { repo: 80, temp: small(5000, 4000) });
  assert.equal((await h.json('next')).computer.holds, true, 'a disk of 5 GB or more counts as before');
});

// --- «waits for you» uses no room --------------------------------------------------------------------------------------------------------

const LIST = stepsBody({ reason: 'only a person can look', then: 'resume', steps: [{ do: 'Open the page.', see: 'The page.', else: 'Tell me.' }] });
/** Local git of a computer that has the branches: their last commit is from three hours before T0. */
const git = (args) => {
  const line = args.join(' ');
  if (line.startsWith('log -1 --format=%ct')) return `${(T0 - 3 * HOUR) / 1000}\n`;
  if (line.startsWith('rev-list --count')) return '2\n';
  if (line.startsWith('rev-parse')) return 'abc1234\n';
  return '';
};
const waiting = ({ number = 5, files = ['e.mjs'] } = {}) => (w) => {
  w.issue({ number, title: 'Steps', body: body({ files, branch: `b${number}` }), assignees: ['ana'], labels: ['waits for you'] });
  w.comment(number, { id: number * 100, author: 'ana', body: LIST, createdAt: at(T0 - 2 * HOUR) });
};
const close = (w, number = 5, kind = 'done') => w.comment(number, { id: number * 100 + 1, author: COACH, body: stepCloseBody(kind, { n: 1, total: 1, do: 'Open the page.', note: 'x' }), createdAt: at(T0 - HOUR) });

for (const gitlab of [false, true]) {
  const on = gitlab ? 'gitlab' : 'github';

  test(`[${on}] with a limit of 1, an Issue that waits for the person's steps uses no room, holds its files, and is not resumed meanwhile`, async () => {
    const h = computer({ gitlab, limit: 1, git, setup: (w) => { waiting()(w); w.issue({ number: 9, title: 'Shares', body: body({ files: ['e.mjs'] }), assignees: ['ana'], labels: ['assigned'] }); free(2)(w); } });
    const r = await h.json('next');
    assert.deepEqual([r.used, r.room, numbers(r.start), numbers(r.resume)], [0, 1, [10], []]);
    const why = Object.fromEntries(r.wait.map((w) => [w.issue, w.why]));
    assert.match(why[9], /shares e\.mjs with #5/);
    assert.match(why[11], /waits only for room/);
    assert.deepEqual(r.waitsForYou, [{ issue: 5, step: 1, of: 1 }]);
    assert.match((await h.cli('next')).out, /waits for you: #5 \(step 1 of 1\): no room in use while it waits/);
  });

  test(`[${on}] when its steps are done it is the first to take free room, before a blocking request, and take ends the offer`, async () => {
    const h = computer({ gitlab, limit: 1, git, setup: (w) => {
      waiting()(w);
      w.issue({ number: 1, title: 'Runs', body: body({ files: ['a.mjs'] }), assignees: ['ana'], labels: ['in progress'] });
      w.issue({ number: 2, title: 'Came back', body: `${body({ files: ['b.mjs'] })}\n## Severity\n\nblocking\n`, assignees: ['ana'], labels: ['bug', 'changes requested from Coach'], reviews: [50] });
      w.review({ number: 50 });
      (gitlab ? w.reviewComment : w.comment)(50, request(300));
      free(1)(w);
    } });
    close(h.world);
    let r = await h.json('next');
    assert.deepEqual([numbers(r.resume), numbers(r.start)], [[], []]);
    assert.match(r.wait.find((w) => w.issue === 5).why, /^resume later: waits only for room/);
    h.world.issue({ number: 1, state: 'merged' });
    r = await h.json('next');
    assert.deepEqual([r.resume.map((x) => [x.issue, x.kind, x.stepsDone, x.branch]), r.start], [[[5, 'interrupted', true, 'b5']], []]);
    assert.match(r.resume[0].key, /^resume:#5:steps:\d+$/);
    assert.match((await h.cli('next')).out, /#5 Steps \(its steps are done: continue it in/);
    const took = await h.cli('take', '5');
    assert.equal(took.code, 0);
    assert.match(took.out, /The steps of Issue #5 are done/);
    r = await h.json('next');
    assert.deepEqual([numbers(r.resume), r.used], [[], 2], 'it is being worked now; the request that came back counts as before');
  });
}

test("the session that posted the steps gets its own Issue back, and its wait wakes for it once", async () => {
  const h = computer({ limit: 1, git, setup: waiting(), rounds: [(hh) => close(hh.world)] });
  h.ctx.writeFile(labelsFiles(h.ctx).workers, JSON.stringify({ 5: { session: 'S1', tool: 'claude', at: T0 - 2 * HOUR } }));
  await h.cli('role', 'player');
  const woke = JSON.parse((await h.cli('next', '--wait')).out).actionable;
  assert.deepEqual(woke.resume.map((x) => [x.issue, x.stepsDone]), [[5, true]]);
  h.ctx.writeFile(labelsFiles(h.ctx).workers, JSON.stringify({ 5: { session: 'S1', tool: 'claude', at: T0 } }));
  assert.deepEqual((await h.json('next')).resume, [], 'work since then: it runs');
});

test('a list that failed or that ends with none does not bring the Issue back by itself', async () => {
  const failed = computer({ limit: 1, git: (args) => (args[0] === 'log' ? `${T0 / 1000}\n` : git(args)), setup: (w) => { waiting()(w); close(w, 5, 'failed'); } });
  const r = await failed.json('next');
  assert.deepEqual([r.resume, r.used], [[], 1]);
});

// --- small findings of the review of PR #583 ----------------------------------------------------------------------------------------------

test('huddle limit says that Issues, reviews and each repo are counted apart', () => {
  const pc = { cores: 10, memory: 16 * GIB };
  assert.match(limitText(limitState('{"limit":3}', pc)), /not one total for the computer: up to 3 Issues and, apart, up to 3 reviews, in each repo\./);
  assert.match(limitText(limitState('{"limit":1}', pc)), /up to 1 Issue and, apart, up to 1 review, in each repo\./);
  assert.doesNotMatch(limitText(limitState('{"limit":null}', pc)), /one total/);
});

test('one PR that closes two Issues counts as one review', async () => {
  const h = computer({ me: COACH, limit: 2, setup: (w) => {
    for (const n of [40, 41]) w.issue({ number: n, title: `Both ${n}`, body: body({ files: [`r${n}.mjs`] }), assignees: ['ana'], labels: ['in review'], reviews: [60] });
    w.issue({ number: 44, title: 'Other', body: body({ files: ['r44.mjs'] }), assignees: ['ana'], labels: ['in review'], reviews: [61] });
    w.review({ number: 60, head: 'aa0' });
    w.review({ number: 61, head: 'aa1' });
  } });
  const r = JSON.parse((await h.cli('queue', '--json', '--reviewing', '60')).out);
  assert.deepEqual([r.waiting.length, r.used, r.room, r.waitsForRoom], [3, 1, 1, undefined]);
  await h.cli('limit', '1');
  assert.match((await h.json('queue')).waitsForRoom, /^1 of these 2 reviews waits only for room/);
  h.state.repo = 1;
  assert.equal((await h.json('queue')).waitsForRoom, undefined, 'they wait for the disk, not only for room');
});

test('huddle pause speaks of room, not of capacity, and one open Issue is «1 open Issue»', async () => {
  const h = computer({ me: COACH, setup: free(1) });
  const paused = (await h.cli('pause', '10', '--reason', 'later')).out;
  assert.match(paused, /#10 is paused: later\. It uses no room meanwhile/);
  const back = (await h.cli('pause', '10', '--off')).out;
  assert.match(back, /#10 is back in play/);
  assert.doesNotMatch(paused + back, /capacity/);
  const open = [{ number: 1, assignees: ['ana'], labels: ['in progress'], body: body({ files: ['a'] }) }, { number: 2, assignees: [], labels: ['ready'], body: body({ files: ['b'] }) }];
  const why = (max, load) => heldByOpenCap({ open: load, team: ['ana'], max }).why;
  assert.match(why(1, open), /has the 1 open Issue that max_open_per_person allows/);
  assert.match(why(2, [...open, { ...open[0], number: 3 }]), /has the 2 open Issues that max_open_per_person allows/);
});

test('schedule: a held disk is said after a shared file and before the room', () => {
  const it = (number, file) => ({ number, body: body({ files: [file] }) });
  const r = schedule({ active: [it(1, 'a')], candidates: [it(2, 'a'), it(3, 'b')], limit: 1, hold: 'no disk' });
  assert.deepEqual([r.start, r.wait.map((w) => [w.issue, w.disk, /shares/.test(w.why)])], [[], [[2, undefined, true], [3, true, false]]]);
  const editor = { number: 4, body: `${body({ files: ['c'] })}\n## Needs\n\n- Editor: Unity\n` };
  const slot = (extra) => schedule({ active: [{ ...it(1, 'a'), ...extra }], candidates: [editor], limit: 5 }).start.length;
  assert.deepEqual([slot({}), slot({ stepsWait: true })], [0, 1], 'an Issue that waits for the person does not run, so a tool Issue may start');
});
