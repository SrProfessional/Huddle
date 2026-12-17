import test from 'node:test';
import assert from 'node:assert/strict';
import { dependsOn, LABELS, statusOf, plan } from '../../lib/core/issue-status.mjs';

const body = (deps) => `## Goal\n\nSomething.\n\n## Depends on\n\n${deps}\n\n## Branch\n\n\`x\`\n`;
const closed = new Map([[40, { open: false, merged: true }], [41, { open: true, merged: false }], [9, { open: false, merged: false }]]);

test('reads the issue numbers of the «Depends on» section only', () => {
  assert.deepEqual(dependsOn(body('- #40: its API.\n- #41: the order (see #99 in the text).')), [40, 41], 'a #N inside a note is not a dependency (Issue #99)');
  assert.deepEqual(dependsOn(body('- None: it can start now.')), []);
  assert.deepEqual(dependsOn('## Goal\n\nUses #40.\n\n## Branch\n'), null, 'no section: not managed');
  assert.deepEqual(dependsOn(body('- #40\n- #40')), [40], 'no repeats');
  assert.deepEqual(dependsOn(body('- #40').replace(/\n/g, '\r\n')), [40], 'CRLF');
});

test('ready, assigned or blocked', () => {
  assert.deepEqual(statusOf({ deps: [40], assigned: false, issues: closed }), { label: LABELS.ready.name, waiting: [] });
  assert.deepEqual(statusOf({ deps: [40], assigned: true, issues: closed }), { label: LABELS.assigned.name, waiting: [] });
  assert.deepEqual(statusOf({ deps: [40, 41], assigned: true, issues: closed }), { label: LABELS.blocked.name, waiting: [41] });
  assert.deepEqual(statusOf({ deps: [], assigned: false, issues: closed }), { label: LABELS.ready.name, waiting: [] });
});

test('a dependency closed without being completed, or that does not exist, still blocks', () => {
  assert.deepEqual(statusOf({ deps: [9], assigned: false, issues: closed }).waiting, [9]);
  assert.deepEqual(statusOf({ deps: [12345], assigned: false, issues: closed }).waiting, [12345]);
});

test('the plan only changes what is wrong, and leaves other labels alone', () => {
  const open = [
    { number: 50, body: body('- #40'), assignees: [], labels: ['bug'] },
    { number: 51, body: body('- #41'), assignees: [], labels: [LABELS.blocked.name] },
    { number: 52, body: body('- #40'), assignees: ['a'], labels: [LABELS.ready.name] },
    { number: 53, body: '## Goal\n\nNo section.\n', assignees: [], labels: [LABELS.ready.name] },
  ];
  const p = plan({ open, issues: closed });
  assert.deepEqual(p.map((x) => [x.number, x.add, x.remove]), [
    [50, LABELS.ready.name, []],
    [52, LABELS.assigned.name, [LABELS.ready.name]],
  ]);
  assert.ok(!p.some((x) => x.number === 53), 'an issue without «Depends on» is not managed');
});

// Issue #99: a line of «Depends on» means the Issues it starts with; the rest is a note.
test('dependsOn reads only the leading #N run of each line', () => {
  assert.deepEqual(dependsOn(body('- #12 (see PR #34)')), [12]);
  assert.deepEqual(dependsOn(body('- #12, #13')), [12, 13]);
  assert.deepEqual(dependsOn(body('- #12 and #13 (PR #34)')), [12, 13]);
  assert.deepEqual(dependsOn(body('- #209 (migration 071, PR #407: …)')), [209]);
  assert.deepEqual(dependsOn(body('* #5 #6')), [5, 6]);
  assert.deepEqual(dependsOn(body('- None')), []);
  assert.deepEqual(dependsOn(body('Only a note, see PR #34')), []);
  assert.deepEqual(dependsOn(body('- #1\n- #2 (PR #3)\n- #1')), [1, 2]);
  assert.deepEqual(dependsOn(body('- #12 and also #13')), [12], 'the word «also» ends the run');
});

// Issue #538: «waits for you» takes the place of «in progress» while the Issue's step list waits for the person. `steps`: Map(number -> true when a step
// waits, false when the list is finished); an Issue not in it has no list. Without `steps` (null) the label on the Issue decides, so a caller that did not read
// the steps (huddle unstick) never proposes to change it.
test('waits for you: a status label like the others, with a colour and a description', () => {
  assert.equal(LABELS.waits.name, 'waits for you');
  assert.match(LABELS.waits.color, /^[0-9a-f]{6}$/);
  assert.match(LABELS.waits.description, /^Huddle: /);
});

test('waits for you replaces in progress while a step waits for the person, and goes back when the list is done', () => {
  const started = (number, labels, extra = {}) => ({ number, body: body('- #40'), assignees: ['a'], labels, reviews: [], ...extra });
  const open = [
    started(60, [LABELS.progress.name]),
    started(61, [LABELS.waits.name]),
    started(62, [LABELS.waits.name]),
    started(63, [LABELS.progress.name]),
  ];
  const steps = new Map([[60, true], [61, false], [62, true], [63, false]]);
  const p = plan({ open, issues: closed, steps });
  assert.deepEqual(p.map((x) => [x.number, x.add, x.remove]), [
    [60, LABELS.waits.name, [LABELS.progress.name]],
    [61, LABELS.progress.name, [LABELS.waits.name]],
  ], '#62 already shows it; #63 has a finished list and stays in progress');
});

test('waits for you never sits on a paused, blocked or reviewed Issue, and a hand-added one is reverted', () => {
  const it = (number, labels, extra = {}) => ({ number, body: body('- #40'), assignees: ['a'], labels, reviews: [], ...extra });
  const open = [
    it(70, [LABELS.progress.name]),
    it(71, [LABELS.waits.name], { body: body('- #41') }),
    it(72, [LABELS.waits.name], { reviews: [900] }),
    it(73, [LABELS.progress.name, LABELS.waits.name]),
    it(74, [LABELS.waits.name]),
  ];
  const steps = new Map([[70, true], [71, true], [72, true]]);
  const p = plan({ open, issues: closed, steps, openPrs: new Set([900]), parked: new Map([[70, { kind: 'paused', holds: false }]]) });
  assert.deepEqual(p.map((x) => [x.number, x.add, x.remove]), [
    [70, LABELS.paused.name, [LABELS.progress.name]],
    [71, LABELS.blocked.name, []],
    [72, LABELS.review.name, [LABELS.waits.name]],
    [73, null, [LABELS.waits.name]],
    [74, LABELS.assigned.name, [LABELS.waits.name]],
  ], '#71 keeps its start label next to «blocked», as «in progress» does; #73 and #74 have no list: the label was put by hand');
});

test('a started Issue that shows waits for you and then waits for a dependency keeps its start, and comes back in progress', () => {
  const open = [{ number: 80, body: body('- #41'), assignees: ['a'], labels: [LABELS.waits.name], reviews: [] }];
  assert.deepEqual(plan({ open, issues: closed, steps: new Map([[80, false]]) }).map((x) => [x.number, x.add, x.remove]), [[80, LABELS.blocked.name, []]]);
  const merged = new Map([...closed, [41, { open: false, merged: true }]]);
  open[0].labels = [LABELS.waits.name, LABELS.blocked.name];
  assert.deepEqual(plan({ open, issues: merged, steps: new Map([[80, false]]) }).map((x) => [x.number, x.add, x.remove]), [[80, LABELS.progress.name, [LABELS.waits.name, LABELS.blocked.name]]]);
});

test('without the steps read, plan leaves waits for you as it is', () => {
  const open = [{ number: 90, body: body('- #40'), assignees: ['a'], labels: [LABELS.waits.name], reviews: [] }];
  assert.deepEqual(plan({ open, issues: closed }), []);
});
