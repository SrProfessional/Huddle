// Issue #157: `huddle queue --wait` is the Coach's watch with no Claude tokens: a Node loop that runs the labels pass and reads the queue
// each round, and ends only when something new waits. Canned adapter and a fake sleep: no test calls a real platform or really waits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { stepsBody } from '../../lib/core/steps.mjs';
import { harness } from './harness.mjs';

const MANAGED = '## Depends on\n\nNone.\n';
const review = (w) => { w.issue({ number: 42, title: 'Add login form', body: MANAGED, assignees: ['ana'], reviews: [51] }); w.review({ number: 51, head: 'a1b2c3d' }); };
const decision = (w) => {
  w.issue({ number: 47, title: 'Which payment provider?', body: MANAGED, labels: ['needs decision'] });
  w.comment(47, { id: 1, author: 'ana', body: '❓ Decision for the Coach: which one?', createdAt: '2026-11-10T10:00:00Z' });
};
const STOP = new Error('test: stop the loop');

/** A harness whose sleep counts the rounds and, after `rounds`, runs `then` (to change the world) or ends the loop. */
function looping({ setup, rounds = 1, then, me } = {}) {
  let n = 0;
  const h = harness({
    setup,
    wrap: me ? (a) => ({ ...a, me: async () => me }) : undefined,
    sleep: async () => { n += 1; if (then && n === rounds) return then(h); if (n >= rounds) throw STOP; },
  });
  h.ctx.updateCachePath = '/data/huddle-update.json';
  h.rounds = () => n;
  return h;
}

test('an unseen item ends the wait at once and prints only the new items', async () => {
  const h = looping({ setup: (w) => { review(w); decision(w); } });
  assert.equal(await run(['queue', '--wait', '300'], h.ctx), 0);
  const out = JSON.parse(h.text());
  assert.deepEqual(out.waiting.map((w) => w.issue), [42, 47]);
  assert.equal(out.waiting[0].head, 'a1b2c3d');
  assert.equal(h.rounds(), 0);
});

test('the queue comes first: with something new it wakes at once, without the slow labels pass (on a real project 15 s against 4m46s)', async () => {
  const calls = [];
  const h = harness({ setup: (w) => { review(w); decision(w); }, wrap: (a) => new Proxy(a, { get: (t, p) => (typeof t[p] === 'function' ? (...args) => { calls.push(String(p)); return t[p](...args); } : t[p]) }) });
  h.ctx.updateCachePath = '/data/huddle-update.json';
  assert.equal(await run(['queue', '--wait', '300'], h.ctx), 0);
  assert.equal(JSON.parse(h.text()).waiting.length, 2);
  assert.ok(!calls.includes('listClosedIssues') && !calls.includes('setLabels'), `no labels pass before waking: ${calls.join(', ')}`);
});

test('seen items do not wake it; a new commit on a seen PR does', async () => {
  const h = looping({ setup: (w) => { review(w); decision(w); }, rounds: 1, then: (hh) => { hh.world.review({ number: 51, head: 'ffff000' }); } });
  assert.equal(await run(['queue', '--wait', '300', '--seen', '51@a1b2c3d,#47'], h.ctx), 0);
  assert.equal(h.rounds(), 1, 'it slept once on the seen items');
  const out = JSON.parse(h.text());
  assert.deepEqual(out.waiting.map((w) => [w.issue, w.head]), [[42, 'ffff000']]);
});

test('nothing new: it keeps waiting, and runs the labels pass each round', async () => {
  const h = looping({ setup: (w) => { decision(w); w.issue({ number: 60, title: 'Ready one', body: MANAGED }); }, rounds: 2 });
  await run(['queue', '--wait', '300', '--seen', '#47'], h.ctx).catch(() => {});
  assert.equal(h.rounds(), 2);
  assert.deepEqual(h.world.labelsOf(60), ['assigned'], 'the labels pass ran: the ready Issue got its label and was assigned');
  assert.doesNotMatch(h.text(), /waiting/);
});

test('--wait-off leaves a stop mark; the loop ends with stopped at its next round, and a new --wait clears an old mark', async () => {
  const h = looping({ setup: decision, rounds: 1, then: async (hh) => { await run(['queue', '--wait-off'], hh.ctx); } });
  assert.equal(await run(['queue', '--wait', '300', '--seen', '#47'], h.ctx), 0);
  assert.match(h.text(), /"stopped": ?true/);
  const again = looping({ setup: (w) => { review(w); } });
  await run(['queue', '--wait-off'], again.ctx);
  assert.equal(await run(['queue', '--wait', '300'], again.ctx), 0);
  assert.equal(JSON.parse(again.text().split('\n').slice(1).join('\n')).waiting[0].issue, 42, 'an old mark does not stop a new watch');
});

test('another login is refused', async () => {
  const h = looping({ setup: review, me: 'ana' });
  assert.equal(await run(['queue', '--wait', '300'], h.ctx), 1);
  assert.match(h.text(), /Coach only/);
});

test('bad intervals and arguments are exit 2', async () => {
  for (const args of [['queue', '--wait', '60'], ['queue', '--wait', '4000'], ['queue', '--wait', 'abc'], ['queue', '--seen', '#1'], ['queue', '--wait', '300', '--seen']]) {
    const h = looping({ setup: review });
    assert.equal(await run(args, h.ctx), 2, args.join(' '));
  }
  const dflt = looping({ setup: review });
  assert.equal(await run(['queue', '--wait'], dflt.ctx), 0, 'the interval is optional (default 120)');
});

const heldReview = (w) => {
  review(w);
  w.issue({ number: 42, title: 'Held review', body: '## Depends on\n\n- #47\n', assignees: ['ana'], reviews: [51] });
};
const closedBlocker = (w) => w.issue({ number: 47, body: MANAGED, state: 'closed-by-hand' });

test('a decision hold keeps a review out of the dispatch and wakes the same previously seen head once released, across watch runs', async () => {
  const h = looping({ setup: (w) => {
    heldReview(w);
    decision(w);
    w.reviewComment(51, { id: 910, author: 'SrProfessional', createdAt: '2026-11-10T10:01:00Z', body: 'Static review only.\nReviewed head: a1b2c3d' });
  } });
  assert.equal(await run(['queue', '--wait', '300'], h.ctx), 0);
  assert.deepEqual(JSON.parse(h.text()).waiting.map(({ issue }) => issue), [47]);
  h.out.length = 0;
  closedBlocker(h.world);
  assert.equal(await run(['queue', '--wait', '300', '--seen', '51@a1b2c3d,#47'], h.ctx), 0);
  assert.deepEqual(JSON.parse(h.text()).waiting.map(({ issue }) => issue), [42]);
  h.out.length = 0;
  await run(['queue', '--wait', '300', '--seen', '51@a1b2c3d,#47'], h.ctx);
  assert.equal(h.rounds(), 1, 'the released head is only reported once');
});

test('a human step hold prevents review and automatic branch-update requests while it is open', async () => {
  const h = looping({ setup: (w) => {
    heldReview(w);
    w.review({ number: 51, head: 'a1b2c3d', mergeable: 'CONFLICTING' });
    w.issue({ number: 47, body: MANAGED, assignees: ['SrProfessional'] });
    w.comment(47, { id: 911, author: 'SrProfessional', createdAt: '2026-11-10T10:00:00Z', body: stepsBody({
      reason: 'Only the Coach has the device',
      steps: [{ do: 'Open the Editor.', see: 'The Editor is visible.', else: 'Send the error to the Coach.' }],
    }) });
  }, then: (hh) => {
    closedBlocker(hh.world);
    hh.world.review({ number: 51, head: 'a1b2c3d' });
  } });
  assert.equal(await run(['queue', '--wait', '300', '--seen', 'step:#47:1'], h.ctx), 0);
  assert.equal(h.rounds(), 1);
  assert.deepEqual(JSON.parse(h.text()).waiting.map(({ issue }) => issue), [42]);
  assert.equal(h.world.commentsOf(51).length, 0, 'no update request was posted while held');
});

// Issue #537: a step that starts waiting for the person wakes the watch once, with the key `step:#<issue>:<step>`.
const STEP = (what) => ({ do: what, see: 'The Editor is visible.', else: 'Send the error to the Coach.' });
const stepsIssue = (w) => w.issue({ number: 70, title: 'Needs the tablet', body: MANAGED, assignees: ['SrProfessional'], labels: ['in progress'] });
const postSteps = (w) => w.comment(70, { id: 970, author: 'ana', createdAt: '2026-11-02T09:00:00Z', body: stepsBody({
  reason: 'Only the Coach has the tablet',
  steps: [STEP('Open the Editor.'), STEP('Press Play.')],
}) });

test('a step list posted while the watch runs wakes it once, with the step key', async () => {
  const h = looping({ setup: (w) => { stepsIssue(w); decision(w); }, then: (hh) => postSteps(hh.world) });
  assert.equal(await run(['queue', '--wait', '300', '--seen', '#47'], h.ctx), 0);
  assert.equal(h.rounds(), 1, 'it slept once before the list was posted');
  const out = JSON.parse(h.text());
  assert.equal(out.waiting.length, 1);
  assert.deepEqual([out.waiting[0].waits, out.waiting[0].issue, out.waiting[0].step, out.waiting[0].of, out.waiting[0].do], ['step', 70, 1, 2, 'Open the Editor.']);
});

test('a step already told (--seen step:#<issue>:<step>) does not wake the watch', async () => {
  const h = looping({ setup: (w) => { stepsIssue(w); postSteps(w); decision(w); }, rounds: 2 });
  await run(['queue', '--wait', '300', '--seen', '#47,step:#70:1'], h.ctx).catch(() => {});
  assert.equal(h.rounds(), 2);
  assert.doesNotMatch(h.text(), /waiting/);
});

test('when the told step is marked done and the next one waits, the watch wakes once more', async () => {
  const h = looping({ setup: (w) => { stepsIssue(w); postSteps(w); }, then: async (hh) => { await run(['steps', '70', '--done'], hh.ctx); hh.out.length = 0; } });
  assert.equal(await run(['queue', '--wait', '300', '--seen', 'step:#70:1'], h.ctx), 0);
  assert.equal(h.rounds(), 1);
  const out = JSON.parse(h.text());
  assert.deepEqual(out.waiting.map((w) => [w.waits, w.issue, w.step]), [['step', 70, 2]]);
});

test('a told step key is dropped once its step no longer waits, so a later list that reaches that step wakes the watch once', async () => {
  const one = (id, createdAt, what) => (w) => w.comment(70, { id, author: 'ana', createdAt, body: stepsBody({ reason: 'Only the Coach has the tablet', steps: [STEP(what)] }) });
  let n = 0;
  const h = harness({
    setup: (w) => { stepsIssue(w); one(970, '2026-11-02T09:00:00Z', 'Open the Editor.')(w); },
    sleep: async () => {
      n += 1;
      if (n === 1) { await run(['steps', '70', '--done'], h.ctx); h.out.length = 0; return; }
      if (n === 2) { one(971, '2026-11-06T09:00:00Z', 'Press Play.')(h.world); return; }
      throw STOP;
    },
  });
  h.ctx.updateCachePath = '/data/huddle-update.json';
  assert.equal(await run(['queue', '--wait', '300', '--seen', 'step:#70:1'], h.ctx), 0);
  assert.equal(n, 2, 'quiet while the told step waited and after it closed; woke after the new list');
  const out = JSON.parse(h.text());
  assert.deepEqual(out.waiting.map((w) => [w.waits, w.issue, w.step, w.do]), [['step', 70, 1, 'Press Play.']]);
});

test('the review, decision and triage keys are unchanged next to a step', async () => {
  const h = looping({ setup: (w) => { review(w); decision(w); stepsIssue(w); postSteps(w); } });
  assert.equal(await run(['queue', '--wait', '300', '--seen', 'step:#70:1'], h.ctx), 0);
  assert.deepEqual(JSON.parse(h.text()).waiting.map((w) => w.issue), [42, 47]);
});

test('in Codex the step key is in the message, and a step already delivered is not queued again', async () => {
  const messages = [];
  const h = looping({ setup: (w) => { stepsIssue(w); postSteps(w); }, rounds: 3 });
  h.ctx.codexQueue = (thread, message) => { messages.push(message); return { queued: true, resumed: false }; };
  await run(['queue', '--wait', '300', '--codex-thread', 'watch-thread'], h.ctx).catch(() => {});
  assert.equal(h.rounds(), 3);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /seen keys: step:#70:1\)/);
});

test('a Codex notice queued without resuming keeps the Coach watch alive and is not queued twice', async () => {
  const messages = [];
  const h = looping({ setup: review, rounds: 2 });
  h.ctx.codexQueue = (thread, message) => {
    messages.push({ thread, message });
    return { queued: true, resumed: false };
  };
  await run(['queue', '--wait', '300', '--codex-thread', 'watch-thread'], h.ctx);
  assert.equal(h.rounds(), 2);
  assert.equal(messages.length, 1);
  h.out.length = 0;
  await run(['status', '--json'], h.ctx);
  assert.match(JSON.parse(h.text()).watch.note, /Codex could not resume/);
});

test('a failed Codex queue operation retries before passing the review to the chat', async () => {
  const h = looping({ setup: review, rounds: 2 });
  let attempts = 0;
  h.ctx.codexQueue = () => {
    attempts += 1;
    return attempts === 1 ? { queued: false, error: 'temporary failure' } : { queued: true, resumed: true };
  };
  assert.equal(await run(['queue', '--wait', '300', '--codex-thread', 'watch-thread'], h.ctx), 0);
  assert.equal(h.rounds(), 1);
  assert.equal(attempts, 2);
  assert.deepEqual(JSON.parse(h.text()).waiting.map(({ issue }) => issue), [42]);
});
