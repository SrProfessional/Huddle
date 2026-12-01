// Issue #138, docs/design.md §19: when the Coach opens a session, the hook says in one line what waits for them.
// It informs and never acts: no review, merge, answer or triage, and no write at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { stepsBody } from '../../lib/core/steps.mjs';
import { fakeNow, harness } from './harness.mjs';

const MANAGED = '## Depends on\n\nNone.\n';
const WRITES = new Set(['setLabels', 'ensureLabels', 'assign', 'merge', 'postComment', 'editComment', 'markTaken', 'createIssue', 'updateIssue', 'closeIssue', 'pinIssue']);

function mk({ setup, gitlab = false, me = 'SrProfessional', wrap = (a) => a } = {}) {
  const writes = [];
  const guard = (adapter) => new Proxy(wrap({ ...adapter, me: typeof me === 'function' ? me : async () => me }), {
    get: (a, op) => (WRITES.has(op) ? async () => { writes.push(op); } : a[op]),
  });
  const h = harness({ setup, gitlab, wrap: guard });
  h.writes = writes;
  return h;
}

const world = (w) => {
  w.issue({ number: 42, title: 'Add login form', body: MANAGED, assignees: ['ana'], reviews: [51] });
  w.review({ number: 51 });
  w.issue({ number: 43, title: 'Add logout', body: MANAGED, assignees: ['ana'], reviews: [52] });
  w.review({ number: 52 });
  w.issue({ number: 47, title: 'Which payment provider?', body: MANAGED, labels: ['needs decision'] });
  w.comment(47, { id: 1, author: 'ana', body: '❓ Decision for the Coach: which one?', createdAt: '2026-11-10T10:00:00Z' });
  w.issue({ number: 53, title: 'Login page crashes on Safari', body: 'A raw report', labels: ['bug', 'needs triage'] });
};

const out = (h) => (h.text() ? JSON.parse(h.text()) : null);

test('the Coach: one visible line with the count and the numbers, and the context says to act on nothing until asked', async () => {
  const h = mk({ setup: world });
  assert.equal(await run(['hook'], h.ctx), 0);
  const j = out(h);
  assert.match(j.systemMessage, /Huddle: 4 things wait for the Coach: PRs to review #51, #52; a decision on #47; a bug report to triage #53\./);
  assert.match(j.systemMessage, /\/huddle-review/);
  assert.match(j.systemMessage, /\/huddle-watch/);
  assert.equal(j.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(j.hookSpecificOutput.additionalContext, /PRs to review #51, #52/);
  assert.match(j.hookSpecificOutput.additionalContext, /Review, merge or triage nothing until/i);
  // Issue #437: a waiting decision is asked in the same turn, whatever the first request is (even one that turns the watch off).
  assert.match(j.hookSpecificOutput.additionalContext, /ask each waiting decision.*?same turn.*?whatever the first request/i);
  assert.match(j.hookSpecificOutput.additionalContext, /huddle queue --json/);
  assert.match(j.hookSpecificOutput.additionalContext, /Pending decisions: #n, #m/);
  assert.deepEqual(h.writes, []);
});

test('one item reads in the singular', async () => {
  const h = mk({ setup: (w) => { w.issue({ number: 42, title: 'Add login form', body: MANAGED, assignees: ['ana'], reviews: [51] }); w.review({ number: 51 }); } });
  await run(['hook'], h.ctx);
  assert.match(out(h).systemMessage, /Huddle: 1 thing waits for the Coach: a PR to review #51\./);
});

test('the Coach with nothing waiting: the hook adds nothing', async () => {
  const h = mk({ setup: (w) => w.issue({ number: 5, assignees: ['SrProfessional'], labels: ['in progress'], body: MANAGED }) });
  assert.equal(await run(['hook'], h.ctx), 0);
  assert.equal(h.text(), '');
});

test('a Player with the same open PRs: no Coach line', async () => {
  const h = mk({ setup: world, me: 'ana' });
  assert.equal(await run(['hook'], h.ctx), 0);
  assert.doesNotMatch(h.text(), /wait for the Coach/);
});

test('GitLab says MRs and !', async () => {
  const h = mk({ setup: world, gitlab: true });
  await run(['hook'], h.ctx);
  assert.match(out(h).systemMessage, /MRs to review !51, !52/);
});

test('a failing login or a failing read: the hook still exits 0 and adds nothing', async () => {
  const offline = mk({ setup: world, me: async () => { throw new Error('offline'); } });
  assert.equal(await run(['hook'], offline.ctx), 0);
  assert.doesNotMatch(offline.text(), /wait for the Coach/);
  const broken = mk({ setup: world, wrap: (a) => ({ ...a, openReviews: async () => { throw new Error('502'); } }) });
  assert.equal(await run(['hook'], broken.ctx), 0);
  assert.doesNotMatch(broken.text(), /wait for the Coach/);
});

// Issue #440: a waiting step is asked in the same turn too, and the «only informs» wording goes when the person has something to answer.
const step = { do: 'Open the Editor.', see: 'The project opens.', else: 'Send a screenshot.' };
const withStep = (extra = () => {}) => mk({
  setup: (w) => {
    w.issue({ number: 117, body: MANAGED, labels: ['in progress'], assignees: ['SrProfessional'] });
    w.comment(117, { id: 1, author: 'ana', createdAt: '2026-11-24T10:00:00Z', body: stepsBody({ reason: 'The person has the device.', steps: [step] }) });
    extra(w);
  },
});
const startContext = async (h) => {
  h.ctx.sharedDir = '/shared';
  h.ctx.now = fakeNow('2026-11-24T11:00:00Z');
  assert.equal(await run(['hook'], h.ctx), 0);
  return out(h).hookSpecificOutput.additionalContext;
};

test('only a pending step waits: the start text says to ask it in the same turn', async () => {
  const context = await startContext(withStep());
  assert.match(context, /Run \/huddle-steps/);
  assert.match(context, /ask each waiting decision and each pending step.*?same turn/i);
  assert.match(context, /huddle queue --json/);
  assert.doesNotMatch(context, /only informs/i);
  assert.doesNotMatch(context, /Pending decisions: #n, #m/);
});

test('a step with a review waiting: it asks the step in the same turn and does not say «only informs»', async () => {
  const context = await startContext(withStep((w) => { w.issue({ number: 42, body: MANAGED, assignees: ['ana'], reviews: [51] }); w.review({ number: 51 }); }));
  assert.match(context, /ask each waiting decision and each pending step.*?same turn/i);
  assert.doesNotMatch(context, /only informs/i);
});

test('a decision waiting: the text asks in the same turn and has no «only informs» wording', async () => {
  const h = mk({ setup: world });
  await run(['hook'], h.ctx);
  assert.match(out(h).hookSpecificOutput.additionalContext, /same turn/i);
  assert.doesNotMatch(out(h).hookSpecificOutput.additionalContext, /only informs/i);
});
