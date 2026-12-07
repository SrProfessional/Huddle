// Issue #470: the findings of `huddle unstick`, from an already-read state. Pure: every test gives a fake Issue set.
import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, FINDINGS } from '../../lib/core/unstick.mjs';

const body = (deps = [], extra = '') => `## Depends on\n\n${deps.length ? deps.map((n) => `- #${n}`).join('\n') : '- None'}\n\n${extra}`;
const issue = (number, o = {}) => ({ number, title: `Issue ${number}`, labels: [], assignees: ['ana'], reviews: [], body: body(o.deps ?? []), ...o });
const merged = { open: false, merged: true };
const run = (open, extra = {}) => diagnose({ open, issues: new Map(), team: ['ana', 'luis'], ...extra });
const ids = (findings, n) => findings.filter((f) => f.issue === n).map((f) => f.id);

test('the seven findings are named, each with a cause, a fix and whether the fix is safe', () => {
  assert.deepEqual(Object.keys(FINDINGS).sort(), ['bad-assignee', 'circle', 'dead-dependency', 'empty-start', 'gone-holder', 'labels', 'stale-decision']);
  assert.deepEqual(Object.entries(FINDINGS).filter(([, v]) => v.safe).map(([k]) => k).sort(), ['empty-start', 'labels', 'stale-decision']);
});

test('nothing stuck gives no finding; an Issue with no «Depends on» section is not managed and never reads as stuck', () => {
  assert.deepEqual(run([issue(1, { labels: ['assigned'] })]), []);
  assert.deepEqual(run([issue(2, { body: 'no sections', labels: ['in progress', 'blocked'] })]), []);
});

test('labels: contradicting labels show, and the fix is `huddle labels --issue <n>` (safe)', () => {
  const stuck = issue(1, { labels: ['assigned', 'blocked'] });
  const [f] = run([stuck]);
  assert.equal(f.id, 'labels');
  assert.equal(f.issue, 1);
  assert.equal(f.safe, true);
  assert.match(f.fix, /huddle labels --issue 1/);
  assert.match(f.cause, /blocked/);
  assert.deepEqual(run([issue(2, { labels: ['assigned'] })]), []);
});

test('labels: a «changes requested» label with no request pending shows', () => {
  assert.deepEqual(ids(run([issue(1, { labels: ['assigned', 'changes requested from Coach'] })], { requests: new Map([[1, null]]) }), 1), ['labels']);
  assert.deepEqual(ids(run([issue(1, { labels: ['changes requested from Coach'] })], { requests: new Map([[1, 'pending']]) }), 1), []);
});

test('stale-decision: «needs decision» with a newer Coach answer shows once, not as a labels finding too', () => {
  const it = issue(3, { labels: ['needs decision'] });
  const found = run([it], { requests: new Map([[3, 'pending']]) });
  assert.deepEqual(ids(found, 3), ['stale-decision']);
  assert.equal(found[0].safe, true);
  assert.deepEqual(run([it], { requests: new Map([[3, null]]) }), []); // still waiting for the answer: not stuck
});

test('dead-dependency: a dependency that is not an Issue, or was closed without a merged PR/MR, shows; an open or merged one does not', () => {
  const issues = new Map([[10, merged], [11, { open: false, merged: false }], [12, { open: true, merged: false }]]);
  const found = run([issue(1, { deps: [10] }), issue(2, { deps: [11] }), issue(3, { deps: [99] }), issue(4, { deps: [12] })], { issues });
  assert.deepEqual(found.map((f) => [f.issue, f.id]), [[2, 'dead-dependency'], [3, 'dead-dependency']]);
  assert.match(found[0].cause, /#11.*closed.*merged/);
  assert.match(found[1].cause, /#99.*not an Issue/);
  assert.equal(found[0].safe, false);
});

test('circle: a circular wait through «Depends on» shows once on the lowest Issue, with the text of the schedule; a chain does not', () => {
  const ring = [issue(5, { deps: [6] }), issue(6, { deps: [7] }), issue(7, { deps: [5] })];
  const found = run(ring);
  const circles = found.filter((f) => f.id === 'circle');
  assert.equal(circles.length, 1);
  assert.equal(circles[0].issue, 5);
  assert.match(circles[0].cause, /#5 → #6 → #7 → #5/);
  assert.match(circles[0].fix, /«Depends on»/);
  assert.equal(circles[0].safe, false);
  assert.deepEqual(run([issue(5, { deps: [6] }), issue(6, { deps: [7] }), issue(7)]).filter((f) => f.id === 'circle'), []);
});

test('empty-start: «in progress» with no branch, no commit and no open PR/MR shows; any of them hides it', () => {
  const it = issue(8, { labels: ['in progress'] });
  const none = { branch: false, commits: false, openPr: false };
  assert.deepEqual(ids(run([it], { work: new Map([[8, none]]) }), 8), ['empty-start']);
  assert.equal(run([it], { work: new Map([[8, none]]) })[0].safe, true);
  for (const has of [{ branch: true }, { commits: true }, { openPr: true }]) assert.deepEqual(run([it], { work: new Map([[8, { ...none, ...has }]]) }), []);
  assert.deepEqual(run([it]), []); // work not read: no claim
  assert.deepEqual(run([issue(9, { labels: ['assigned'] })], { work: new Map([[9, none]]) }), []);
});

test('gone-holder: an Issue held by a session or machine that no longer answers shows, with who', () => {
  const it = issue(12, { labels: ['in progress'] });
  const found = run([it], { holders: new Map([[12, { gone: true, who: 'a session of claude' }]]) });
  assert.deepEqual(ids(found, 12), ['gone-holder']);
  assert.match(found[0].cause, /a session of claude/);
  assert.equal(found[0].safe, false);
  assert.deepEqual(run([it], { holders: new Map([[12, { gone: false, who: 'x' }]]) }), []);
});

test('bad-assignee: an assignee outside the team shows (any case of the login is fine)', () => {
  const found = run([issue(13, { assignees: ['mallory'] }), issue(14, { assignees: ['ANA'] }), issue(15, { assignees: [] })]);
  assert.deepEqual(found.map((f) => [f.issue, f.id]), [[13, 'bad-assignee']]);
  assert.match(found[0].cause, /mallory/);
  assert.equal(found[0].safe, false);
});

test('every finding has id, issue, cause, fix and safe, and they are sorted by Issue number', () => {
  const found = run([issue(20, { assignees: ['mallory'] }), issue(2, { assignees: ['mallory'], labels: ['assigned', 'blocked'] })]);
  assert.deepEqual(found.map((f) => f.issue), [2, 2, 20]);
  for (const f of found) assert.deepEqual(Object.keys(f).sort(), ['cause', 'fix', 'id', 'issue', 'safe']);
});
