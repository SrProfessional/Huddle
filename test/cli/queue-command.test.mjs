// Issue #88, docs/design.md §19: `huddle queue [--json]` lists what waits for the Coach, and never writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { stepsBody } from '../../lib/core/steps.mjs';
import { harness, request, fakeNow, CONFIG, GITLAB_CONFIG } from './harness.mjs';

const MANAGED = '## Depends on\n\nNone.\n';
const WRITES = new Set(['setLabels', 'ensureLabels', 'assign', 'merge', 'postComment', 'editComment', 'markTaken', 'createIssue', 'updateIssue', 'closeIssue', 'pinIssue', 'createMilestone', 'updateMilestone', 'setIssueMilestone']);

/** The adapter (its `reviewHead` is the real one, on the fake gh/glab), with every write recorded and refused. */
function mk(setup, opts = {}) {
  const writes = [];
  const wrap = (adapter) => new Proxy(adapter, {
    get: (a, op) => (WRITES.has(op) ? async (...args) => { writes.push(op); throw new Error(`queue called ${String(op)}`); } : a[op]),
  });
  const h = harness({ setup, wrap, ...opts });
  h.writes = writes;
  return h;
}

const world = (w) => {
  w.issue({ number: 42, title: 'Add login form', body: MANAGED, assignees: ['ana'], reviews: [51] });
  w.review({ number: 51, head: 'a1b2c3d' });
  w.issue({ number: 47, title: 'Which payment provider?', body: MANAGED, labels: ['needs decision'] });
  w.comment(47, { id: 1, author: 'ana', body: '❓ Decision for the Coach: which one?', createdAt: '2026-11-10T10:00:00Z' });
  w.issue({ number: 53, title: 'Login page crashes on Safari', body: 'A raw report', labels: ['bug', 'needs triage'] });
  w.issue({ number: 60, title: 'Being changed', body: MANAGED, assignees: ['luis'], reviews: [61] });
  w.review({ number: 61 });
  w.comment(61, { id: 2, author: 'SrProfessional', body: '## Prompt for Claude Code\n\n```text\nFix it\n```', createdAt: '2026-11-10T11:00:00Z' });
  w.issue({ number: 70, title: 'Old', body: MANAGED, state: 'merged' });
};

test('queue prints what waits, with the PR, sorted by Issue number', async () => {
  const h = mk(world);
  h.ctx.now = fakeNow('2026-11-30T10:00:00Z');
  assert.equal(await run(['queue'], h.ctx), 0);
  assert.equal(h.text(), [
    'Waiting for the Coach:',
    '  #42  review    PR #51   Add login form',
    '  #47  decision           Which payment provider?',
    '    Area: No milestone · Age: 20d',
    '    Question: which one?',
    '  #53  triage             Login page crashes on Safari',
  ].join('\n'));
  assert.deepEqual(h.writes, []);
});

test('a pending request is the Player\'s turn: its Issue is not listed, and a closed Issue never is', async () => {
  const h = mk(world);
  await run(['queue'], h.ctx);
  assert.doesNotMatch(h.text(), /#60|#70/);
});

test('an answered decision is not listed', async () => {
  const h = mk((w) => {
    world(w);
    w.comment(47, { id: 3, author: 'SrProfessional', body: '## Prompt for Claude Code\n\n```text\nUse Stripe\n```', createdAt: '2026-11-10T12:00:00Z', taken: false });
  });
  await run(['queue'], h.ctx);
  assert.doesNotMatch(h.text(), /#47/);
});

test('nothing waiting says so, and exits 0', async () => {
  const h = mk((w) => w.issue({ number: 1, title: 'Working', body: MANAGED, assignees: ['ana'], labels: ['in progress'] }));
  assert.equal(await run(['queue'], h.ctx), 0);
  assert.equal(h.text(), 'Nothing is waiting for the Coach.');
});

test('--json prints the items; pr and head only for review', async () => {
  const h = mk(world);
  h.ctx.now = fakeNow('2026-11-30T10:00:00Z');
  assert.equal(await run(['queue', '--json'], h.ctx), 0);
  assert.deepEqual(JSON.parse(h.text()), {
    limit: 2,
    used: 0,
    room: 2,
    waiting: [
      { issue: 42, title: 'Add login form', waits: 'review', pr: 51, head: 'a1b2c3d', effort: 2, merge: 'clean' },
      { issue: 47, title: 'Which payment provider?', waits: 'decision', milestone: null, heldWork: [], question: 'which one?', why: null, recommendation: null, ageMs: 1_728_000_000 },
      { issue: 53, title: 'Login page crashes on Safari', waits: 'triage' },
    ],
    unlinked: [],
    mergedWithoutClosing: [],
  });
});

test('if the head of one PR cannot be read, that item has head null, one line says why on stderr, and the queue still exits 0 (best effort)', async () => {
  const h = mk((w) => {
    world(w);
    w.issue({ number: 44, title: 'Second', body: MANAGED, assignees: ['luis'], reviews: [52] });
    w.review({ number: 52, head: 'b2c3d4e' });
  }, { wrap: (a) => ({ ...a, reviewHead: async (n) => { if (n === 51) throw new Error('rate limited\nmore'); return a.reviewHead(n); } }) });
  assert.equal(await run(['queue', '--json'], h.ctx), 0);
  const waiting = JSON.parse(h.text()).waiting;
  assert.deepEqual(waiting.filter((x) => x.waits === 'review').map((x) => [x.issue, x.head]), [[42, null], [44, 'b2c3d4e']]);
  assert.equal(h.errText(), 'huddle queue: could not read the head of PR #51 (Issue #42): rate limited');
});

test('in text output a head that cannot be read is also one line on stderr, and the list is still printed', async () => {
  const h = mk(world, { wrap: (a) => ({ ...a, reviewHead: async () => { throw new Error('offline'); } }) });
  assert.equal(await run(['queue'], h.ctx), 0);
  assert.match(h.text(), /#42  review    PR #51   Add login form/);
  assert.match(h.errText(), /could not read the head of PR #51 \(Issue #42\): offline/);
});

test('the head of each review item is read once, and decision and triage items never ask for one', async () => {
  const asked = [];
  const h = mk(world, { wrap: (a) => ({ ...a, reviewHead: async (n) => { asked.push(n); return a.reviewHead(n); } }) });
  await run(['queue', '--json'], h.ctx);
  assert.deepEqual(asked, [51]);
});

test('--json with nothing waiting is an empty list', async () => {
  const h = mk(() => {});
  assert.equal(await run(['queue', '--json'], h.ctx), 0);
  assert.deepEqual(JSON.parse(h.text()), { limit: 2, used: 0, room: 2, waiting: [], unlinked: [], mergedWithoutClosing: [] });
});

test('the renamed labels of huddle.json are understood', async () => {
  const h = mk((w) => w.issue({ number: 5, title: 'Q', body: MANAGED, labels: ['question'] }), { config: { ...CONFIG, labels: { decision: 'question' } } });
  await run(['queue', '--json'], h.ctx);
  assert.deepEqual(JSON.parse(h.text()).waiting.map((x) => x.waits), ['decision']);
  assert.deepEqual(contextOf(JSON.parse(h.text()).waiting[0]), {
    issue: 5, title: 'Q', milestone: null, heldWork: [], question: null, why: null, recommendation: null, ageMs: null,
  });
});

test('on GitLab the reference reads MR !n', async () => {
  const h = mk((w) => {
    w.issue({ number: 42, title: 'Add login form', body: MANAGED, assignees: ['ana'], reviews: [51] });
    w.review({ number: 51 });
  }, { gitlab: true, config: GITLAB_CONFIG });
  assert.equal(await run(['queue'], h.ctx), 0);
  assert.match(h.text(), /#42  review    MR !51   Add login form/);
});

test('a platform error is one clear line and exit 1', async () => {
  const h = harness({ wrap: (a) => ({ ...a, listOpenIssues: async () => { throw new Error('offline'); } }) });
  assert.equal(await run(['queue'], h.ctx), 1);
  assert.equal(h.errText(), 'huddle queue: offline');
  assert.equal(h.text(), '');
});

test('a bad flag or an extra argument is the usage line and exit 2, and nothing is read', async () => {
  for (const args of [['queue', '--bogus'], ['queue', '5'], ['queue', '--json', '--x']]) {
    const h = mk(world);
    assert.equal(await run(args, h.ctx), 2, args.join(' '));
    assert.match(h.errText(), /Usage: huddle .*queue/);
    assert.equal(h.text(), '');
  }
});

test('without huddle.json it fails with the same «not found» error as the other commands', async () => {
  const h = harness({ file: null });
  assert.equal(await run(['queue'], h.ctx), 1);
  assert.match(h.errText(), /huddle\.json not found/);
});

test('it makes no write call at all: the fake gh got only reads', async () => {
  const h = mk(world);
  await run(['queue', '--json'], h.ctx);
  assert.deepEqual(h.writes, []);
  const mutating = h.calls().filter((c) => /\b(edit|create|merge|comment|close|reopen|delete)\b/.test(c.args.join(' ')) || c.args.includes('-X'));
  assert.deepEqual(mutating, []);
});

const contextOf = ({ issue, title, milestone, heldWork, question, why, recommendation, ageMs }) =>
  ({ issue, title, milestone, heldWork, question, why, recommendation, ageMs });

for (const gitlab of [false, true]) {
  const platform = gitlab ? 'GitLab' : 'GitHub';
  const fixture = () => {
    const h = mk((w) => {
      w.issue({ number: 10, title: 'Choose payments', milestone: 'Checkout', labels: ['needs decision'], body: MANAGED });
      w.comment(10, { id: 1, author: 'ana', createdAt: '2026-11-29T10:00:00Z', body: '❓ Decision for the Coach:\n\n**Question:** Which account should we use?\n\n**What is blocked:** Payment testing needs an account.\n\n**Recommendation:** Use the sandbox.' });
      w.issue({ number: 20, title: 'Validate selector', assignees: ['SrProfessional'], body: MANAGED });
      w.comment(20, { id: 2, author: 'ana', createdAt: '2026-11-30T08:00:00Z', body: stepsBody({ reason: 'Only the creator can see the buttons.', steps: [{ do: 'Open the test chat.', see: 'Two buttons appear.', else: 'Report the visible text.' }] }) });
      w.issue({ number: 31, title: 'Test payments', body: '## Depends on\n\n- #10' });
      w.issue({ number: 32, title: 'Finish recovery', body: '## Depends on\n\n- #20' });
    }, { gitlab });
    h.ctx.now = fakeNow('2026-11-30T10:00:00Z');
    return h;
  };

  test(`${platform}: queue JSON carries the context for decisions and pending steps`, async () => {
    const h = fixture();
    assert.equal(await run(['queue', '--json'], h.ctx), 0);
    const { waiting, steps } = JSON.parse(h.text());
    assert.deepEqual(contextOf(waiting[0]), {
      issue: 10, title: 'Choose payments', milestone: 'Checkout', heldWork: [{ issue: 31, title: 'Test payments' }],
      question: 'Which account should we use?', why: 'Payment testing needs an account.', recommendation: 'Use the sandbox.', ageMs: 86_400_000,
    });
    assert.deepEqual(contextOf(steps[0]), {
      issue: 20, title: 'Validate selector', milestone: null, heldWork: [{ issue: 32, title: 'Finish recovery' }],
      question: 'Open the test chat.', why: 'Only the creator can see the buttons.', recommendation: null, ageMs: 7_200_000,
    });
    const commentReads = (issue) => h.calls().filter(({ args }) => args.some((arg) => arg.includes('/issues/' + issue + '/') && /\/(?:comments|notes)(?:\?|$)/.test(arg)));
    assert.equal(commentReads(10).length, 1, 'reuse the decision comment reads');
    assert.equal(commentReads(20).length, 1, 'reuse the pending step comment reads');
    assert.equal(commentReads(31).length + commentReads(32).length, 0, 'held titles come from the Issue listing');
  });

  test(`${platform}: queue text prints the context in each item's block`, async () => {
    const h = fixture();
    assert.equal(await run(['queue'], h.ctx), 0);
    const [decision, step] = h.text().split('\n\n');
    for (const part of ['#10', 'Choose payments', 'Checkout', '#31 Test payments', 'Which account should we use?', 'Payment testing needs an account.', 'Use the sandbox.', '1d']) assert.ok(decision.includes(part), part);
    for (const part of ['#20', 'Validate selector', 'No milestone', '#32 Finish recovery', 'Open the test chat.', 'Only the creator can see the buttons.', '2h']) assert.ok(step.includes(part), part);
    assert.doesNotMatch(step, /recommendation/i);
  });
}
