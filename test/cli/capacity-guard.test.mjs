// Issue #240: `huddle next` never offers a start that would put the used points above the capacity, counting an Issue whose review asked
// for changes as active again (docs/design.md §24). Canned adapter only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { harness, request } from './harness.mjs';

const body = (effort, files) => `## Depends on\n\n- None\n\n## Effort\n\n${effort}\n\n## Allowed files\n\n${files.map((f) => `- \`${f}\``).join('\n')}\n`;
const mk = (setup) => {
  const h = harness({ setup, wrap: (a) => ({ ...a, me: async () => 'ana' }) });
  h.ctx.updateCachePath = '/data/u.json';
  return h;
};
const next = async (h) => { h.out.length = 0; assert.equal(await run(['next', '--json'], h.ctx), 0); return JSON.parse(h.text()); };

// Capacity 5: #1 and #2 run (4 points). #3 (2 points) was in review and came back with changes requested: it needs room that is not free.
const sequence = (w) => {
  w.issue({ number: 1, title: 'Runs', body: body(2, ['a.mjs']), assignees: ['ana'], labels: ['in progress'] });
  w.issue({ number: 2, title: 'Runs too', body: body(2, ['b.mjs']), assignees: ['ana'], labels: ['in progress'] });
  w.issue({ number: 3, title: 'Came back', body: body(2, ['c.mjs']), assignees: ['ana'], labels: ['changes requested from Coach'], reviews: [30] });
  w.review({ number: 30 });
  w.comment(30, request(300));
  w.issue({ number: 10, title: 'Ready small', body: body(1, ['d.mjs']), assignees: ['ana'], labels: ['assigned'] });
};

test('an Issue that came back with changes requested and waits for room still holds its points: no new start passes the capacity', async () => {
  const h = mk(sequence);
  const r = await next(h);
  assert.equal(r.used, 3, '#1 + #2 + #3 (active again)');
  assert.deepEqual(r.start, [], '#10 would make it worse');
  assert.deepEqual(r.resume, []);
});

test('over capacity, next starts nothing and says why, in --json and in words', async () => {
  const h = mk(sequence);
  const r = await next(h);
  const why = Object.fromEntries(r.wait.map((w) => [w.issue, w.why]));
  assert.match(why[10], /waits only for room: up to 2 at once here/);
  h.out.length = 0;
  assert.equal(await run(['next'], h.ctx), 0);
  assert.match(h.text(), /Limit: 2 at once on this computer \(the recommended number\), 3 in use, room for 0/);
  assert.match(h.text(), /Start now: nothing\./);
  assert.match(h.text(), /3 at work here and the limit is 2: nothing new starts until there is room/);
});

test('with room, a waiting request holds its points: a start that would leave it no room waits', async () => {
  const h = mk((w) => {
    w.issue({ number: 1, title: 'Runs', body: body(3, ['a.mjs']), assignees: ['ana'], labels: ['in progress'] });
    w.issue({ number: 3, title: 'Came back', body: body(2, ['c.mjs']), assignees: ['ana'], labels: ['changes requested from Coach'], reviews: [30] });
    w.review({ number: 30 });
    w.comment(30, request(300));
    w.issue({ number: 10, title: 'Ready small', body: body(1, ['d.mjs']), assignees: ['ana'], labels: ['assigned'] });
  });
  const r = await next(h);
  assert.deepEqual(r.resume.map((x) => x.issue), [3], '1 + 1 fits');
  assert.deepEqual(r.start, [], '#10 would make 3 of 2');
  assert.equal(r.used, 2);
});

test('a request that waits for a dependency holds its points, so the start round never reads used above capacity', async () => {
  const h = mk((w) => {
    w.issue({ number: 1, title: 'Runs', body: body(3, ['a.mjs']), assignees: ['ana'], labels: ['in progress'] });
    w.issue({ number: 3, title: 'Came back', body: body(2, ['c.mjs']), assignees: ['ana'], labels: ['changes requested from Coach'], reviews: [30] });
    w.review({ number: 30 });
    w.comment(30, request(300));
    w.issue({ number: 10, title: 'Ready', body: body(2, ['d.mjs']), assignees: ['ana'], labels: ['assigned'] });
  });
  const r = await next(h);
  assert.ok(r.used + r.start.reduce((n, s) => n + s.effort, 0) <= r.capacity);
});

// The sequence of Issue #240, step by step on one world: one Issue goes to review, another is offered and started, the first comes back.
test('the sequence: in review, a different Issue is offered and started, then the reviewed one returns: no new start and the overall reason', async () => {
  const h = mk((w) => {
    w.issue({ number: 1, title: 'Runs', body: body(2, ['a.mjs']), assignees: ['ana'], labels: ['in progress'] });
    w.issue({ number: 2, title: 'In review', body: body(2, ['b.mjs']), assignees: ['ana'], labels: ['in review'], reviews: [20] });
    w.review({ number: 20 });
    w.issue({ number: 3, title: 'Runs too', body: body(1, ['c.mjs']), assignees: ['ana'], labels: ['in progress'] });
    w.issue({ number: 10, title: 'Offered', body: body(2, ['d.mjs']), assignees: ['ana'], labels: ['assigned'] });
    w.issue({ number: 11, title: 'Shares a file', body: body(1, ['a.mjs']), assignees: ['ana'], labels: ['assigned'] });
  });
  h.ctx.writeFile('/data/limit.json', '{"limit":3}');
  let r = await next(h);
  assert.equal(r.used, 2, 'the Issue in review holds nothing');
  assert.deepEqual(r.start.map((s) => s.issue), [10], 'a different Issue is offered');
  assert.equal(r.over, null);
  // It is started (the label the session sets), so it now holds its points.
  h.world.issue({ number: 10, title: 'Offered', body: body(2, ['d.mjs']), assignees: ['ana'], labels: ['in progress'] });
  r = await next(h);
  assert.equal(r.used, 3, 'at the limit, not above it, after the offered start');
  assert.deepEqual(r.start, []);
  // The reviewed Issue comes back with changes requested.
  h.world.issue({ number: 2, title: 'In review', body: body(2, ['b.mjs']), assignees: ['ana'], labels: ['changes requested from Coach'], reviews: [20] });
  h.world.comment(20, request(200));
  r = await next(h);
  assert.equal(r.used, 4);
  assert.deepEqual(r.start, [], 'nothing new starts');
  assert.deepEqual(r.resume, []);
  assert.equal(r.over, '4 at work here and the limit is 3: nothing new starts until there is room (to change it: huddle limit <n>)', 'the overall reason is in the JSON');
  const why = Object.fromEntries(r.wait.map((w) => [w.issue, w.why]));
  assert.match(why[2], /resume later: waits only for room/, 'the per-Issue reason stays');
  assert.match(why[11], /shares a\.mjs with #1/, 'a candidate that shares a file says the file, as the board does');
  h.out.length = 0;
  assert.equal(await run(['next'], h.ctx), 0);
  assert.match(h.text(), /Limit: 3 at once on this computer \(chosen by you\), 4 in use, room for 0/);
  assert.match(h.text(), /Over the limit: 4 at work here and the limit is 3: /);
});

test('two running 2-point Issues and a returned 2-point request, no candidate: the overall reason is still there', async () => {
  const h = mk((w) => {
    w.issue({ number: 1, title: 'Runs', body: body(2, ['a.mjs']), assignees: ['ana'], labels: ['in progress'] });
    w.issue({ number: 2, title: 'Runs too', body: body(2, ['b.mjs']), assignees: ['ana'], labels: ['in progress'] });
    w.issue({ number: 3, title: 'Came back', body: body(2, ['c.mjs']), assignees: ['ana'], labels: ['changes requested from Coach'], reviews: [30] });
    w.review({ number: 30 });
    w.comment(30, request(300));
  });
  const r = await next(h);
  assert.equal(r.over, '3 at work here and the limit is 2: nothing new starts until there is room (to change it: huddle limit <n>)');
  h.out.length = 0;
  assert.equal(await run(['next'], h.ctx), 0);
  assert.match(h.text(), /Over the limit: 3 at work here and the limit is 2: /);
});
