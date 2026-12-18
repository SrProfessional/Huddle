// Issue #470: the findings of `huddle unstick`, from an already-read state. Pure: every test gives a fake Issue set.
import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, FINDINGS } from '../../lib/core/unstick.mjs';
import { LABELS } from '../../lib/core/issue-status.mjs';
import { labelNames } from '../../lib/cli/config.mjs';

const body = (deps = [], extra = '') => `## Depends on\n\n${deps.length ? deps.map((n) => `- #${n}`).join('\n') : '- None'}\n\n${extra}`;
const issue = (number, o = {}) => ({ number, title: `Issue ${number}`, labels: [], assignees: ['ana'], reviews: [], body: body(o.deps ?? []), ...o });
const merged = { open: false, merged: true };
const run = (open, extra = {}) => diagnose({ open, issues: new Map(), team: ['ana', 'luis'], ...extra });
const ids = (findings, n) => findings.filter((f) => f.issue === n).map((f) => f.id);

test('the nine findings are named, each with a cause, a fix and whether the fix is safe', () => {
  assert.deepEqual(Object.keys(FINDINGS).sort(), ['bad-assignee', 'circle', 'dead-dependency', 'empty-start', 'gone-holder', 'interrupted', 'labels', 'stale-decision', 'waits-for-steps']);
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

// --- Issue #471: applying the fixes ---------------------------------------------------------------------------------------------------

import { TAKES_VALUE, editDepends, fixComment, parseApply } from '../../lib/core/unstick.mjs';

test('parseApply reads «<id>» and «<id>=<value>», and refuses an unknown id or a value for a finding that takes none', () => {
  assert.deepEqual(parseApply('labels'), { id: 'labels', value: null });
  assert.deepEqual(parseApply('dead-dependency=12'), { id: 'dead-dependency', value: '12' });
  assert.deepEqual(parseApply('bad-assignee=ana'), { id: 'bad-assignee', value: 'ana' });
  assert.deepEqual(parseApply('bad-assignee='), { id: 'bad-assignee', value: null });
  assert.equal(parseApply('nope'), null);
  assert.equal(parseApply('labels=3'), null);
  assert.equal(parseApply('toString'), null);
  assert.deepEqual([...TAKES_VALUE].sort(), ['bad-assignee', 'dead-dependency']);
});

test('editDepends changes only «Depends on»: it removes, replaces and says None when nothing is left', () => {
  const b = '## Goal\n\nx #5\n\n## Depends on\n\n- #5\n- #6, #7\n\n## Effort\n\n3\n';
  assert.equal(editDepends(b, { remove: [5] }), '## Goal\n\nx #5\n\n## Depends on\n\n- #6, #7\n\n## Effort\n\n3\n');
  assert.equal(editDepends(b, { remove: [6] }), '## Goal\n\nx #5\n\n## Depends on\n\n- #5\n- #7\n\n## Effort\n\n3\n');
  assert.equal(editDepends(b, { remove: [5, 6, 7], add: 9 }), '## Goal\n\nx #5\n\n## Depends on\n\n- #9\n\n## Effort\n\n3\n');
  assert.equal(editDepends(b, { remove: [5, 6, 7] }), '## Goal\n\nx #5\n\n## Depends on\n\n- None\n\n## Effort\n\n3\n');
  assert.equal(editDepends(b, { remove: [5], add: 6 }), '## Goal\n\nx #5\n\n## Depends on\n\n- #6, #7\n\n## Effort\n\n3\n', 'an Issue already listed is not added twice');
  assert.equal(editDepends('## Depends on\n\n- #5\n', { remove: [5] }), '## Depends on\n\n- None\n');
  assert.equal(editDepends('no section\n', { remove: [5] }), 'no section\n');
  assert.equal(editDepends('## Depends on\r\n\r\n- #5\r\n', { remove: [5] }), '## Depends on\r\n\r\n- None\r\n', 'CRLF');
});

test('fixComment starts with the Unstuck words, names the cause and what was done, and carries a marker', () => {
  const c = fixComment({ id: 'labels', issue: 3, cause: 'its labels do not fit' }, 'ran the labels pass.');
  assert.match(c, /^🔧 Unstuck by the Coach: its labels do not fit\./);
  assert.match(c, /Done: ran the labels pass\./);
  assert.match(c, /<!-- huddle-unstick: labels -->/);
});

// --- Issue #515: abandoned work, and paused Issues ------------------------------------------------------------------------------------

import { resumeComment } from '../../lib/core/unstick.mjs';
import { promptOf } from '../../lib/core/review-requests.mjs';

const files = (...names) => `## Allowed files\n\n${names.map((f) => `- \`${f}\``).join('\n')}\n`;
const left = { branch: 'h21-work', worktree: '/repo/.claude/worktrees/h21-work', uncommitted: true, who: 'a Player session' };

test('interrupted: not safe, names the worktree and the Issues that wait for it, and replaces gone-holder', () => {
  const open = [
    issue(21, { labels: ['in progress'], body: body([], files('a.mjs')) }),
    issue(22, { labels: ['blocked'], body: body([21], files('b.mjs')) }),
    issue(23, { labels: ['blocked'], body: body([], files('a.mjs')) }),
    issue(24, { labels: ['assigned'], body: body([], files('c.mjs')) }),
    issue(25, { labels: ['in progress'], body: body([], files('a.mjs')) }), // already running: it does not wait
    issue(26, { labels: ['paused'], body: body([], files('a.mjs')) }),
  ];
  const found = run(open, { interrupted: new Map([[21, left]]), holders: new Map([[21, { gone: true, who: 'x' }]]), parked: new Map([[26, { kind: 'paused', holds: false }]]) });
  assert.deepEqual(ids(found, 21), ['interrupted']);
  const f = found.find((x) => x.issue === 21);
  assert.equal(f.safe, false);
  assert.match(f.cause, /a Player session left uncommitted changes in \.claude\/worktrees\/h21-work/);
  assert.doesNotMatch(f.cause, /\/repo\//, 'the path of this machine is not put in a comment');
  assert.match(f.cause, /#22, #23 wait for it/);
  assert.match(f.fix, /request to resume/);
});

test('interrupted: work with commits, with or without a worktree, and with nobody waiting', () => {
  const it = issue(21, { labels: ['in progress'] });
  const [withTree] = run([it], { interrupted: new Map([[21, { ...left, uncommitted: false }]]) });
  assert.match(withTree.cause, /left commits with no PR\/MR in \.claude\/worktrees\/h21-work/);
  assert.match(withTree.cause, /no other Issue waits for it/);
  const [bare] = run([it], { interrupted: new Map([[21, { ...left, uncommitted: false, worktree: null }]]) });
  assert.match(bare.cause, /left commits with no PR\/MR on branch h21-work/);
});

test('resumeComment is one comment: what was stuck, what was done and a request that keeps the work', () => {
  const f = { id: 'interrupted', issue: 21, cause: 'it was interrupted' };
  const c = resumeComment(f, 'asked to resume it.', left);
  assert.match(c, /^🔧 Unstuck by the Coach: it was interrupted\./);
  assert.match(c, /<!-- huddle-unstick: interrupted -->/);
  const prompt = promptOf(c);
  assert.match(prompt, /Issue #21/);
  assert.match(prompt, /\.claude\/worktrees\/h21-work/);
  assert.match(prompt, /commit what is there first \(never a secret\)/);
  assert.match(prompt, /never reset, clean, stash or recreate it/);
  assert.match(promptOf(resumeComment(f, 'x', { ...left, uncommitted: false, worktree: null })), /git worktree add \.claude\/worktrees\/h21-work h21-work/);
});

test('labels: a paused or parked Issue the labels pass would not change gets no finding', () => {
  const paused = issue(30, { labels: ['paused'] });
  assert.deepEqual(run([paused], { parked: new Map([[30, { kind: 'paused', holds: false }]]) }), []);
  assert.deepEqual(ids(run([paused]), 30), ['labels'], 'with no pause comment the label is wrong');
});

test('interrupted: no absolute path reaches the cause or the comment, for the main checkout, a custom folder or a Windows path', () => {
  const it = issue(21, { labels: ['in progress'] });
  const cases = [
    [{ worktree: '/Users/ana/code/app', main: true }, /in the main checkout/],
    [{ worktree: '/Users/ana/trees/h21-custom' }, /in the worktree folder «h21-custom»/],
    [{ worktree: 'C:\\Users\\ana\\trees\\h21-custom' }, /in the worktree folder «h21-custom»/],
    [{ worktree: 'C:\\Users\\ana\\app\\.claude\\worktrees\\h21-work' }, /in \.claude\/worktrees\/h21-work/],
  ];
  for (const [where, named] of cases) {
    const [f] = run([it], { interrupted: new Map([[21, { ...left, ...where }]]) });
    const posted = resumeComment(f, 'asked to resume it.', { ...left, ...where });
    assert.match(f.cause, named);
    assert.match(promptOf(posted), named);
    assert.doesNotMatch(`${f.cause}\n${posted}`, /Users|C:/, where.worktree);
  }
});

// Issue #542: an Issue whose session stopped for the person's steps («waits for you», Issue #538) is started, like «in progress».
test('interrupted: an Issue that waits for the person\'s steps is started, so it does not wait for a shared file; one not started still does', () => {
  const open = [
    issue(21, { labels: ['in progress'], body: body([], files('a.mjs')) }),
    issue(23, { labels: ['blocked'], body: body([], files('a.mjs')) }),
    issue(27, { labels: ['waits for you'], body: body([], files('a.mjs')) }),
  ];
  const found = run(open, { interrupted: new Map([[21, left]]) });
  assert.match(found.find((x) => x.issue === 21).cause, /#23 waits for it$/);
  assert.deepEqual(ids(found, 27), [], 'no finding of its own either');
});

test('interrupted: a renamed «waits for you», read back as the core name as the unstick command does, is started too', () => {
  const names = labelNames({ labels: { waits: 'espera tus pasos' } });
  const toCore = new Map(Object.keys(LABELS).map((k) => [names[k], LABELS[k].name]));
  const read = (n) => toCore.get(n) ?? n;
  const open = [
    issue(21, { labels: ['in progress'], body: body([], files('a.mjs')) }),
    issue(27, { labels: ['espera tus pasos'].map(read), body: body([], files('a.mjs')) }),
  ];
  const [f] = run(open, { interrupted: new Map([[21, left]]) });
  assert.match(f.cause, /no other Issue waits for it/);
});

// Issue #549: work that waits on purpose for the person's steps is never offered to be resumed.
const stepList = (current, total = 3) => ({ current, total, steps: Array.from({ length: total }, (_, i) => ({ n: i + 1, do: `Open the page number ${i + 1}` })) });

test('waits-for-steps: a «waits for you» Issue with a pending step waits for the person, with no resume fix, in place of interrupted and gone-holder', () => {
  const it = issue(21, { labels: ['waits for you'] });
  const found = run([it], { steps: new Map([[21, stepList(2)]]), interrupted: new Map([[21, left]]), holders: new Map([[21, { gone: true, who: 'x' }]]) });
  assert.deepEqual(ids(found, 21), ['waits-for-steps']);
  assert.equal(found[0].safe, false);
  assert.match(found[0].cause, /^it waits for the person's step 2 of 3: Open the page number 2/);
  assert.doesNotMatch(found[0].fix, /resume|take it over|give it back/i);
  assert.deepEqual(ids(run([it], { steps: new Map([[21, stepList(1)]]), holders: new Map([[21, { gone: true, who: 'x' }]]) }), 21), ['waits-for-steps']);
});

test('waits-for-steps: with a live session nothing shows; once the list is done, with no list, or with another label, the findings are as today', () => {
  const waits = issue(21, { labels: ['waits for you'] });
  const progress = issue(21, { labels: ['in progress'] });
  assert.deepEqual(ids(run([waits], { steps: new Map([[21, stepList(null)]]), interrupted: new Map([[21, left]]) }), 21), ['interrupted']);
  assert.deepEqual(ids(run([waits], { interrupted: new Map([[21, left]]) }), 21), ['interrupted']);
  assert.deepEqual(ids(run([waits], { steps: new Map([[21, stepList(null)]]), holders: new Map([[21, { gone: true, who: 'x' }]]) }), 21), ['gone-holder']);
  assert.deepEqual(ids(run([progress], { steps: new Map([[21, stepList(2)]]), interrupted: new Map([[21, left]]) }), 21), ['interrupted']);
  assert.deepEqual(run([waits], { steps: new Map([[21, stepList(2)]]), holders: new Map([[21, { gone: false, who: 'x' }]]) }), [], 'a session that still answers: nothing is stuck');
});

test('waits-for-steps: parseApply knows it, and it is never a safe fix', () => {
  assert.deepEqual(parseApply('waits-for-steps'), { id: 'waits-for-steps', value: null });
  assert.equal(FINDINGS['waits-for-steps'].safe, false);
  assert.equal(FINDINGS['waits-for-steps'].nothing, true);
});
