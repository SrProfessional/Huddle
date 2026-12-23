// Issue #569, docs/design.md §24: the number of `huddle limit` is what holds work back, and nothing else does it in silence. Each active Issue and each running
// review counts one, whatever its effort. Canned adapters for GitHub and GitLab; the size of the machine and the shared folder are always faked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { realContext } from '../../lib/cli/main.mjs';
import { loadConfig } from '../../lib/cli/config.mjs';
import { limitState, limitText, limitWarning, notSavedText, usableMemory } from '../../lib/core/limit.mjs';
import { diagnose } from '../../lib/core/unstick.mjs';
import { checkStep } from '../../lib/core/steps.mjs';
import { harness, request, CONFIG, GITLAB_CONFIG } from './harness.mjs';

const GB = 1024 ** 3;
const FILE = '/home/.huddle/limit.json';
const body = ({ effort = 3, files, deps = '- None' }) => `## Depends on\n\n${deps}\n\n## Effort\n\n${effort}\n\n## Allowed files\n\n${files.map((f) => `- \`${f}\``).join('\n')}\n`;

/** ana's machine: 10 cores and 16 GB (5 recommended). `limit`: what she chose there (undefined: nothing). */
function machine({ limit, me = 'ana', cores = 10, memory = 16 * GB, config = {}, gitlab = false, setup } = {}) {
  const h = harness({ gitlab, setup, config: { ...(gitlab ? GITLAB_CONFIG : CONFIG), max_open_per_person: 50, ...config }, wrap: (a) => ({ ...a, me: async () => me }) });
  Object.assign(h.ctx, { updateCachePath: '/home/.huddle/u.json', sharedDir: '/home/.huddle', hardware: () => ({ cores, memory }), replaceFile: h.ctx.writeFile });
  if (limit !== undefined) h.ctx.writeFile(FILE, JSON.stringify({ limit }));
  const cli = async (...args) => { h.out.length = 0; h.err.length = 0; const code = await run(args, h.ctx); return { code, out: h.text(), err: h.errText() }; };
  return { ...h, cli, json: async (...args) => JSON.parse((await cli(...args, '--json')).out) };
}
/** `n` ready Issues of ana from #10 on, each large and with a file of its own. */
const ready = (n) => (w) => { for (let i = 0; i < n; i++) w.issue({ number: 10 + i, title: `Free ${i}`, body: body({ files: [`f${i}.mjs`] }), assignees: ['ana'], labels: ['assigned'] }); };
const numbers = (list) => list.map((x) => x.issue);

for (const gitlab of [false, true]) {
  const on = gitlab ? 'gitlab' : 'github';

  test(`[${on}] with 6, six large Issues are active at once and the seventh waits only for room, with how to change it`, async () => {
    const h = machine({ gitlab, limit: 6, setup: ready(7) });
    const r = await h.json('next');
    assert.deepEqual([r.limit, r.used, r.room], [6, 0, 6]);
    assert.deepEqual([r.capacity, r.allowed], [6, 6], 'the older names say the same number');
    assert.deepEqual(numbers(r.start), [10, 11, 12, 13, 14, 15]);
    assert.deepEqual(r.wait.map((w) => [w.issue, w.room]), [[16, true]]);
    assert.match(r.wait[0].why, /waits only for room: up to 6 at once here \(to change it: huddle limit <n>\)/);
    assert.deepEqual(r.start.map((x) => x.effort), Array(6).fill(3), 'the effort stays on each Issue');
    assert.match((await h.cli('next')).out, /^Limit: 6 at once on this computer \(chosen by you\), 0 in use, room for 6\./);
  });

  test(`[${on}] huddle limit 2 with three free Issues: two start and the third waits for room; with none all start`, async () => {
    const h = machine({ gitlab, setup: ready(3) });
    await h.cli('limit', '2');
    let r = await h.json('next');
    assert.deepEqual([numbers(r.start), numbers(r.wait)], [[10, 11], [12]]);
    const { out } = await h.cli('next');
    assert.match(out, /#12 \(effort 3\): waits only for room: .*huddle limit <n>/);
    await h.cli('limit', 'none');
    r = await h.json('next');
    assert.deepEqual([r.limit, r.room, numbers(r.start), r.wait], [null, null, [10, 11, 12], []]);
    assert.match((await h.cli('next')).out, /^Limit: none on this computer \(chosen by you\), 0 in use\./);
  });

  test(`[${on}] what is in review, paused, parked or waits for a file uses no room`, async () => {
    const h = machine({
      gitlab, limit: 2,
      setup: (w) => {
        const mine = (number, files, extra) => w.issue({ number, title: `T${number}`, body: body({ files, deps: extra.deps }), assignees: ['ana'], ...extra });
        mine(1, ['a.mjs'], { labels: ['in progress'] });
        mine(2, ['b.mjs'], { labels: ['in review'], reviews: [50] });
        w.review({ number: 50 });
        mine(3, ['c.mjs'], { labels: ['in progress'] });
        w.comment(3, { id: 900, author: 'SrProfessional', createdAt: '2026-11-22T09:00:00Z', body: '⏸️ Paused by the Coach: later\n<!-- huddle-paused -->' });
        mine(4, ['d.mjs'], { labels: ['needs decision'] });
        mine(5, ['a.mjs'], { labels: ['changes requested from Coach'], reviews: [51] }); // came back, and #1 holds its file
        w.review({ number: 51 });
        (gitlab ? w.reviewComment : w.comment)(51, request(300));
        mine(10, ['z.mjs'], { labels: ['assigned'] });
      },
    });
    const r = await h.json('next');
    assert.deepEqual([r.used, r.room, numbers(r.start), numbers(r.waitsForFiles)], [1, 1, [10], [5]]);
  });

  test(`[${on}] the labels pass and huddle next agree, also when there is no room: a shared file is said before the room`, async () => {
    const h = machine({
      gitlab, limit: 1,
      setup: (w) => {
        w.issue({ number: 1, title: 'Runs', body: body({ files: ['a.mjs'] }), assignees: ['ana'], labels: ['in progress'] });
        w.issue({ number: 2, title: 'Runs too', body: body({ files: ['b.mjs'] }), assignees: ['ana'], labels: ['in progress'] });
        w.issue({ number: 10, title: 'Shares', body: body({ files: ['a.mjs'] }), assignees: ['ana'], labels: ['assigned'] });
        w.issue({ number: 11, title: 'Only room', body: body({ files: ['c.mjs'] }), assignees: ['ana'], labels: ['assigned'] });
      },
    });
    const r = await h.json('next');
    const why = Object.fromEntries(r.wait.map((w) => [w.issue, w.why]));
    assert.match(why[10], /shares a\.mjs with #1/);
    assert.match(why[11], /waits only for room: one at a time here/);
    assert.match(r.over, /2 at work here and the limit is 1/);
    assert.equal(r.room, 0);
    await h.cli('labels', '--no-assign');
    assert.deepEqual([h.world.labelsOf(10), h.world.labelsOf(11)], [['blocked'], ['assigned']]);
  });
}

test('a pass on one machine never judges the limit of another person: the board is the same whatever this machine chose', async () => {
  const boards = [];
  for (const limit of [1, null]) {
    const h = machine({
      limit, me: 'SrProfessional', config: { capacity: 1, capacity_per_person: { luis: 1 } },
      setup: (w) => {
        for (const n of [1, 2, 3]) w.issue({ number: n, title: 'Runs', body: body({ files: [`r${n}.mjs`] }), assignees: ['luis'], labels: ['in progress'] });
        w.issue({ number: 10, title: 'Shares', body: body({ files: ['r3.mjs'] }), assignees: ['luis'], labels: ['assigned'] });
        w.issue({ number: 11, title: 'Free', body: body({ files: ['x.mjs'] }), assignees: ['luis'], labels: ['assigned'] });
      },
    });
    assert.equal((await h.cli('labels')).code, 0);
    boards.push([h.world.labelsOf(10), h.world.labelsOf(11)]);
  }
  assert.deepEqual(boards, [[['blocked'], ['assigned']], [['blocked'], ['assigned']]]);
});

test('huddle unstick reads no limit either: an Issue that waits only for room is not stuck', () => {
  const it = (number, labels, file) => ({ number, title: 'T', body: body({ files: [file] }), assignees: ['ana'], labels, reviews: [] });
  const open = [...[1, 2, 3].map((n) => it(n, ['in progress'], `r${n}.mjs`)), it(10, ['assigned'], 'x.mjs')];
  assert.deepEqual(diagnose({ open, team: ['ana'] }).filter((f) => f.issue === 10), []);
});

test('capacity, capacity_per_person and review_capacity stay valid, limit nothing, and doctor says so in one line', async () => {
  const old = { capacity: 1, capacity_per_person: { ana: 1 }, review_capacity: 1 };
  const h = machine({ config: old, setup: ready(6) });
  assert.deepEqual(numbers((await h.json('next')).start), [10, 11, 12, 13, 14], 'the recommended 5 of this machine');
  const lines = (await h.cli('doctor')).out.split('\n').filter((l) => /capacity/.test(l));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /capacity, capacity_per_person and review_capacity in huddle\.json no longer limit anything.*huddle limit/);
  const clean = machine({ setup: ready(1) });
  assert.doesNotMatch((await clean.cli('doctor')).out, /capacity/);
  const load = (extra) => loadConfig('/r', () => JSON.stringify({ ...CONFIG, ...extra }));
  assert.equal(load(old).review_capacity, 1);
  assert.throws(() => load({ capacity: 0 }), /capacity/);
});

test('huddle capacity is huddle limit under its old name', async () => {
  const h = machine();
  assert.match((await h.cli('capacity', '4')).out, /: 4 \(chosen by you/);
  assert.equal((await h.json('limit')).limit, 4);
  assert.deepEqual(await h.json('capacity'), await h.json('limit'));
  const bad = await h.cli('capacity', '0');
  assert.deepEqual([bad.code, /^huddle capacity: «0» is not allowed/.test(bad.err)], [2, true]);
  assert.equal((await h.json('capacity', 'reset')).chosen, false);
});

test('a step for the person never holds the huddle limit command', () => {
  assert.notDeepEqual(checkStep({ do: 'Run huddle limit 3', see: 'a number', else: 'tell me' }), []);
});

// --- the Coach's reviews ----------------------------------------------------------------------------------------------------------------

const reviews = (n) => (w) => { for (let i = 0; i < n; i++) { w.issue({ number: 40 + i, title: `R${i}`, body: body({ files: [`r${i}.mjs`] }), assignees: ['ana'], labels: ['in review'], reviews: [60 + i] }); w.review({ number: 60 + i, head: `aa${i}` }); } };

test('queue --json gives the limit, the reviews that run and the room left; effort counts for nothing', async () => {
  const h = machine({ me: 'SrProfessional', limit: 6, setup: reviews(7) });
  let r = await h.json('queue');
  assert.deepEqual([r.limit, r.used, r.room], [6, 0, 6]);
  r = JSON.parse((await h.cli('queue', '--json', '--reviewing', '60,61,99')).out);
  assert.deepEqual([r.used, r.room], [2, 4], '#99 no longer waits: its review ended');
  assert.match(r.waitsForRoom, /1 of these 7 reviews waits only for room.*huddle limit <n>/);
  assert.match((await h.cli('queue')).out, /1 of these 7 reviews waits only for room: up to 6 at once here \(to change it: huddle limit <n>\)/);
});

test('with room for every review, or no limit, the queue says nothing about room', async () => {
  const h = machine({ me: 'SrProfessional', limit: 2, setup: reviews(2) });
  assert.equal((await h.json('queue')).waitsForRoom, undefined);
  assert.doesNotMatch((await h.cli('queue')).out, /room/);
  await h.cli('limit', 'none');
  const r = await h.json('queue');
  assert.deepEqual([r.limit, r.used, r.room, r.waitsForRoom], [null, 0, null, undefined]);
});

test('--reviewing takes a list of PR/MR numbers, only next to --json or alone', async () => {
  const h = machine({ me: 'SrProfessional', setup: reviews(1) });
  assert.equal((await h.cli('queue', '--reviewing', '60')).code, 0);
  for (const args of [['--reviewing'], ['--reviewing', 'x'], ['--reviewing', '1', '--reviewing', '2'], ['--wait', '--reviewing', '1'], ['--reviewing', '--json']]) {
    assert.equal((await h.cli('queue', ...args)).code, 2, args.join(' '));
  }
});

// --- max_open_per_person --------------------------------------------------------------------------------------------------------------

const capped = (w) => {
  w.issue({ number: 1, title: 'Runs', body: body({ files: ['a.mjs'] }), assignees: ['ana'], labels: ['in progress'] });
  w.issue({ number: 2, title: 'Runs', body: body({ files: ['b.mjs'] }), assignees: ['luis'], labels: ['in progress'] });
  w.issue({ number: 20, title: 'Nobody has it', body: body({ files: ['c.mjs'] }), labels: ['ready'] });
};

test('max_open_per_person still limits the assignment, and next and queue name it when it is what holds the work', async () => {
  const h = machine({ config: { max_open_per_person: 1 }, setup: capped });
  await h.cli('labels');
  assert.deepEqual(h.world.assigneesOf(20), []);
  for (const command of ['next', 'queue']) {
    const r = await h.json(command);
    assert.deepEqual([r.heldByOpenCap.max, r.heldByOpenCap.issues], [1, [20]], command);
    assert.match((await h.cli(command)).out, /#20 is ready but nobody gets it: .*max_open_per_person.*huddle\.json/, command);
  }
  const free = machine({ config: { max_open_per_person: 2 }, setup: capped });
  assert.equal((await free.json('next')).heldByOpenCap, undefined, 'someone has room: the next labels pass gives it');
  const unset = machine({ config: { max_open_per_person: undefined }, setup: capped });
  assert.equal((await unset.json('queue')).heldByOpenCap, undefined);
});

// --- huddle limit itself ----------------------------------------------------------------------------------------------------------------

test('a number above the recommended one, and none, are saved with one plain warning; the others say nothing', async () => {
  const h = machine();
  for (const [value, saved] of [['12', 12], ['none', null]]) {
    const { code, out } = await h.cli('limit', value);
    assert.equal(code, 0);
    assert.match(out, /this computer may get slow, and each Issue uses disk\./);
    const s = await h.json('limit');
    assert.deepEqual([s.limit, s.chosen, s.warning], [saved, true, undefined]);
    assert.match((await h.json('limit', value)).warning, /may get slow/);
  }
  for (const value of ['5', '2', 'reset']) assert.doesNotMatch((await h.cli('limit', value)).out, /slow/, value);
  assert.equal(limitWarning({ limit: 5, recommended: 5 }), null);
});

test('a choice that cannot be saved is said in a plain sentence, without the words of the system', async () => {
  const h = machine();
  h.ctx.replaceFile = () => { throw Object.assign(new Error("ENOSPC: no space left on device, open '/home/.huddle/limit.json.1.tmp'"), { code: 'ENOSPC' }); };
  const { code, out, err } = await h.cli('limit', '3');
  assert.deepEqual([code, out], [1, '']);
  assert.equal(err, 'huddle limit: your choice could not be saved in the .huddle folder of your home folder: the disk is full. Nothing changed.');
  assert.doesNotMatch(notSavedText(new Error('odd words')), /odd words/);
});

test('memory that cannot be read is never «0 GB», under 1 GB is said so, and one core is «1 core»', () => {
  for (const memory of [0, undefined, NaN]) {
    const s = limitState(null, { cores: 8, memory });
    assert.deepEqual([s.limit, s.memoryGb], [2, null]);
    assert.match(limitText(s), /8 cores and memory that could not be read: the lowest number/);
    assert.doesNotMatch(limitText(s), /\b0 GB/);
  }
  assert.match(limitState(null, { cores: 1, memory: GB / 2 }).reason, /^1 core and less than 1 GB of memory: /);
  assert.match(limitState(null, { cores: 2, memory: 4 * GB }).reason, /^2 cores and 4 GB/);
});

test('inside a container its own memory counts, and the real ctx reads it', () => {
  assert.equal(usableMemory({ total: 64 * GB, constrained: 6 * GB }), 6 * GB);
  for (const constrained of [0, undefined, 64 * GB, 2 ** 63]) assert.equal(usableMemory({ total: 64 * GB, constrained }), 64 * GB, String(constrained));
  const before = process.constrainedMemory;
  process.constrainedMemory = () => 1024;
  try { assert.equal(realContext(process.cwd(), []).hardware().memory, 1024); } finally { process.constrainedMemory = before; }
});
