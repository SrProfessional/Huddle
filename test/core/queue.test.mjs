// Issue #88, docs/design.md §19: what waits for the Coach. Pure: no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as queue from '../../lib/core/queue.mjs';

const { waitingFor } = queue;

const MANAGED = '## Depends on\n\nNone.\n';
const it = (number, extra = {}) => ({ number, title: `Issue ${number}`, body: MANAGED, labels: [], assignees: [], reviews: [], ...extra });

test('an open Issue with an open non-draft PR and no request waits for review, with its PR', () => {
  const out = waitingFor({ open: [it(42, { reviews: [51] })], openPrs: new Set([51]), requests: new Map() });
  assert.deepEqual(out, [{ issue: 42, title: 'Issue 42', waits: 'review', pr: 51 }]);
});

test('a pending or a taken request is the Player\'s turn: not a review', () => {
  const open = [it(1, { reviews: [11] }), it(2, { reviews: [12] })];
  const requests = new Map([[1, 'pending'], [2, 'taken']]);
  assert.deepEqual(waitingFor({ open, openPrs: new Set([11, 12]), requests }), []);
});

test('a PR that is not open (or is a draft: openPrs lists neither) is not a review', () => {
  assert.deepEqual(waitingFor({ open: [it(1, { reviews: [11] })], openPrs: new Set(), requests: new Map() }), []);
});

test('with several PRs, the one that is open is named', () => {
  const out = waitingFor({ open: [it(1, { reviews: [10, 11] })], openPrs: new Set([11]), requests: new Map() });
  assert.equal(out[0].pr, 11);
});

test('needs decision with no request waits for a decision; once answered (any request state) it does not', () => {
  const open = [it(7, { labels: ['needs decision'] })];
  assert.deepEqual(waitingFor({ open, openPrs: new Set(), requests: new Map() }), [{ issue: 7, title: 'Issue 7', waits: 'decision' }]);
  assert.deepEqual(waitingFor({ open, openPrs: new Set(), requests: new Map([[7, null]]) }).map((x) => x.waits), ['decision']);
  assert.deepEqual(waitingFor({ open, openPrs: new Set(), requests: new Map([[7, 'pending']]) }), []);
  assert.deepEqual(waitingFor({ open, openPrs: new Set(), requests: new Map([[7, 'taken']]) }), []);
});

test('needs triage waits for triage', () => {
  const open = [it(9, { labels: ['bug', 'needs triage'], body: 'A raw report' })];
  assert.deepEqual(waitingFor({ open, openPrs: new Set(), requests: new Map() }), [{ issue: 9, title: 'Issue 9', waits: 'triage' }]);
});

test('review comes from the PR data, not from the «in review» label text', () => {
  assert.deepEqual(waitingFor({ open: [it(1, { labels: ['in review'] })], openPrs: new Set(), requests: new Map() }), []);
  assert.equal(waitingFor({ open: [it(2, { reviews: [3] })], openPrs: new Set([3]), requests: new Map() }).length, 1);
});

test('an Issue with no «Depends on» section is listed for triage and decision, but not for review (the rule of plan: it is not managed)', () => {
  const body = 'No sections at all';
  const open = [it(1, { body, labels: ['needs triage'] }), it(2, { body, labels: ['needs decision'] }), it(3, { body, reviews: [30] })];
  const out = waitingFor({ open, openPrs: new Set([30]), requests: new Map() });
  assert.deepEqual(out.map((x) => [x.issue, x.waits]), [[1, 'triage'], [2, 'decision']]);
});

test('an Issue appears once: triage over decision over review', () => {
  const open = [
    it(1, { labels: ['needs triage', 'needs decision'], reviews: [10] }),
    it(2, { labels: ['needs decision'], reviews: [20] }),
  ];
  const out = waitingFor({ open, openPrs: new Set([10, 20]), requests: new Map() });
  assert.deepEqual(out.map((x) => [x.issue, x.waits]), [[1, 'triage'], [2, 'decision']]);
});

test('the result is sorted by Issue number', () => {
  const open = [it(53, { labels: ['needs triage'] }), it(42, { reviews: [51] }), it(47, { labels: ['needs decision'] })];
  const out = waitingFor({ open, openPrs: new Set([51]), requests: new Map() });
  assert.deepEqual(out.map((x) => x.issue), [42, 47, 53]);
});

test('nothing waiting is an empty list', () => {
  assert.deepEqual(waitingFor({ open: [it(1), it(2, { assignees: ['ana'] })], openPrs: new Set(), requests: new Map() }), []);
  assert.deepEqual(waitingFor({ open: [], openPrs: new Set(), requests: new Map() }), []);
});

test('the defaults are an empty set of PRs and no requests', () => {
  assert.deepEqual(waitingFor({ open: [it(1, { labels: ['needs decision'] })] }).map((x) => x.waits), ['decision']);
});

test('decision details come from the newest decision comment, excluding options from the reason', () => {
  const comments = [
    { body: '❓ Decision for the Coach: Should we use the new provider?\n\n## What is blocked\n\nPayment testing is on hold.\n\nThe staging keys depend on the choice.\n\n**Options:**\n- A. Use the sandbox.\n- B. Wait.\n\n**Recommendation:** Use the sandbox.', createdAt: '2026-11-29T10:00:00Z' },
    { body: '❓ Decision for the Coach: Old question?', createdAt: '2026-11-28T10:00:00Z' },
    { body: 'A newer ordinary comment', createdAt: '2026-11-30T10:00:00Z' },
  ];
  assert.deepEqual(queue.decisionDetails(comments), {
    question: 'Should we use the new provider?',
    why: 'Payment testing is on hold.\n\nThe staging keys depend on the choice.',
    recommendation: 'Use the sandbox.',
    at: '2026-11-29T10:00:00Z',
  });
});

test('older decision comments can put the blocked work in the opening prose', () => {
  assert.deepEqual(queue.decisionDetails([
    { body: '❓ Decision for the Coach:\r\n\r\nThe recovery check needs the desktop app.\r\n\r\nWhich test should run first?\r\n\r\n- A. Test locally.\r\n- B. Wait for the remote host.\r\n\r\nRecommendation: Test locally.\r\n\r\nAlternative: Wait for the remote host.', createdAt: '2026-11-29T10:00:00Z' },
  ]), {
    question: 'Which test should run first?',
    why: 'The recovery check needs the desktop app.',
    recommendation: 'Test locally.',
    at: '2026-11-29T10:00:00Z',
  });
});

test('a separate Why paragraph does not mix into the What is blocked text', () => {
  const at = '2026-11-29T10:00:00Z';
  const both = queue.decisionDetails([
    { body: '❓ Decision for the Coach: Which one?\n\n**What is blocked.** The **sandbox** run is on hold.\n\n**Why:** Keys depend on it.\n\n**Options:**\n- A. Go.\n- B. Wait.', createdAt: at },
  ]);
  assert.equal(both.why, 'The sandbox run is on hold.');
  const only = queue.decisionDetails([
    { body: '❓ Decision for the Coach: Which one?\n\n**Why:** Keys depend on it.\n\n**Options:**\n- A. Go.', createdAt: at },
  ]);
  assert.equal(only.why, 'Keys depend on it.');
});

// Issue #427: a bold options or alternatives heading ends the «What is blocked» section, whatever its punctuation.
test('a bold Options or Alternatives heading ends the reason', () => {
  const at = '2026-12-01T10:00:00Z';
  for (const heading of ['**Options.**', '**Options:**', '**Alternatives.**', '**Alternatives:**', '- **Options.**']) {
    const d = queue.decisionDetails([
      { body: `❓ Decision for the Coach: Which one?\n\n**What is blocked.** The run is on hold.\n\n${heading}\n\nSome text.\n- A. Go.\n- B. Wait.`, createdAt: at },
    ]);
    assert.equal(d.why, 'The run is on hold.', heading);
  }
});

// Issue #431: any bold heading paragraph ends the «What is blocked» section, and an option marked «(Recommended)» is the recommendation.
const REAL_410 = "\u2753 Decision for the Coach: may #410 also touch `test/cli/player-watch-review.test.mjs`?\n\n**What is blocked.** The fix is done and pushed on branch `codex-one-pending-wake` (no PR yet). The new tests in `player-watch.test.mjs` and `codex-watch.test.mjs` pass, and the existing assertions in those two files were updated to the new wake text. The full suite, however, has 3 failures in `test/cli/player-watch-review.test.mjs`, which is not in the Issue's allowed files. They assert the old behaviour the Issue asks to remove:\n\n- two tests expect the wake text \u00ab#60 is finished\u00bb; the wake is now a pointer (\u00abthe board changed (seen keys: done:#60)\u2026\u00bb);\n- one test (\u00aba detached Codex watch keeps polling after a queued wake without resuming\u2026\u00bb) expects two wakes queued back to back while the first is unread, which is exactly the pile-up of #410.\n\n**Evidence.** Codex CLI `0.171.0-alpha.13.2`: `codex queue --help` offers only `--thread`, `--message`, `--resume` and the remote options, so a queued message cannot be listed, replaced or removed. The fix therefore uses a per-thread, per-watch record in `~/.huddle` (cleared when the chat runs `huddle next` or `huddle queue`; ignored after 6 hours).\n\n**Options.**\n1. (Recommended) Widen the allowed files with `test/cli/player-watch-review.test.mjs` and let me apply the 3 small assertion edits (patch ready: 3 changed lines). With them: `node --test` 2206 tests, 2206 pass, 0 fail. Trade-off: one more file in the diff, but the suite stays green and nothing else changes.\n2. Keep the allowed files as they are and have the Coach change that test file separately. Trade-off: this PR cannot go green alone.\n\nNot decided by me because it widens the allowed files (rule 2).";
const REAL_424 = "\u2753 Decision for the Coach: may I widen the allowed files to `test/docs/smoke-test.test.mjs`?\n\n**What is blocked.** The fix and its test are done and pushed on branch `queue-why-one-paragraph` (focused queue tests: 15 pass, 0 fail). The Issue also asks for a CHANGELOG entry under [Unreleased] and a green `npm test`, but `test/docs/smoke-test.test.mjs` line 121 asserts that `## [Unreleased]` is empty (directly followed by `## [1.0.7]`). With the entry, the full suite is 2211 pass, 1 fail; without it, the Issue's requirement is not met. That test file is not in the allowed files.\n\n**Options.**\n- A. Widen the allowed files to that test and relax the assertion so Unreleased may hold entries (the comment on the line above already says work after a release lives there). Trade-off: touches one more file.\n- B. Skip the CHANGELOG entry. Trade-off: drops a stated requirement.\n\n**Recommendation.** A.";

test('the real #410 decision keeps only its What is blocked text and reads the recommended option', () => {
  const d = queue.decisionDetails([{ body: REAL_410, createdAt: '2026-12-01T10:00:00Z' }]);
  assert.match(d.why, /^The fix is done and pushed/);
  assert.match(d.why, /two tests expect the wake text/);
  assert.match(d.why, /pile-up of #410\.$/);
  assert.doesNotMatch(d.why, /Evidence|Codex CLI/);
  assert.match(d.recommendation, /^1\. /);
  assert.match(d.recommendation, /Widen the allowed files/);
  assert.doesNotMatch(d.recommendation, /Trade-off|\(Recommended\)/);
});

test('the real #424 decision stays as it was', () => {
  const d = queue.decisionDetails([{ body: REAL_424, createdAt: '2026-12-01T10:00:00Z' }]);
  assert.match(d.why, /^The fix and its test are done and pushed/);
  assert.match(d.why, /not in the allowed files\.$/);
  assert.equal(d.recommendation, 'A.');
});

test('any bold Word. or Word: paragraph ends the reason, with or without a list marker', () => {
  for (const heading of ['**Evidence.**', '**Trade-offs:**', '- **Impact.**', '**Evidence.** More text']) {
    const d = queue.decisionDetails([
      { body: `❓ Decision for the Coach: Which one?\n\n**What is blocked.** The run is on hold.\n\n${heading}\n\nOther text.`, createdAt: '2026-12-01T10:00:00Z' },
    ]);
    assert.equal(d.why, 'The run is on hold.', heading);
  }
});

test('a Recommendation line wins over an option marked Recommended; the mark may come after the label', () => {
  const at = '2026-12-01T10:00:00Z';
  const line = queue.decisionDetails([
    { body: '❓ Decision for the Coach: Which?\n\n**What is blocked.** Hold.\n\n**Options.**\n1. (Recommended) Go. Trade-off: slower.\n2. Wait.\n\n**Recommendation.** Option 2.', createdAt: at },
  ]);
  assert.equal(line.recommendation, 'Option 2.');
  const mark = queue.decisionDetails([
    { body: '❓ Decision for the Coach: Which?\n\n**What is blocked.** Hold.\n\n**Options.**\n- A. Wait.\n- B. **(Recommended)** Go now. **Trade-off:** slower.', createdAt: at },
  ]);
  assert.equal(mark.recommendation, 'B. Go now.');
  const none = queue.decisionDetails([
    { body: '❓ Decision for the Coach: Which?\n\n**Options.**\n- A. Go.\n- B. Wait.', createdAt: at },
  ]);
  assert.equal(none.recommendation, null);
});
