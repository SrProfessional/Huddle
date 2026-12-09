// Issue #502: which harness's Player watch an Issue goes to. Pure.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WOKE_GRACE_MS, harnessWaitText, keepsPlace, offeredTo, routeFor, routingRequirement } from '../../lib/core/player-route.mjs';

const claude = { tool: 'claude', since: 100 };
const codex = { tool: 'codex', since: 200 };

test('an Issue that requires a harness goes only to that harness\'s watch, whatever the spelling; with none running it goes to nobody', () => {
  assert.equal(routeFor({ required: ['Codex'], watches: [claude, codex] }), 'codex');
  assert.equal(routeFor({ required: ['claude-code'], watches: [claude, codex] }), 'claude');
  assert.equal(routeFor({ required: ['Codex'], watches: [claude] }), null);
  assert.equal(routeFor({ required: ['Codex'], watches: [claude], self: 'claude' }), null);
  assert.equal(routeFor({ required: ['Cursor'], watches: [claude, codex], self: 'claude' }), null);
});

test('an Issue any harness may build goes to the watch running longest, and to the other when that one stops', () => {
  assert.equal(routeFor({ required: [], watches: [codex, claude] }), 'claude');
  assert.equal(routeFor({ required: [], watches: [codex] }), 'codex');
  assert.equal(routeFor({ required: ['Codex', 'Claude Code'], watches: [codex, claude] }), 'claude');
});

test('a resume goes to the harness that worked on it, only while its watch runs and the Issue allows it', () => {
  assert.equal(routeFor({ required: [], watches: [claude, codex], worker: 'codex' }), 'codex');
  assert.equal(routeFor({ required: [], watches: [claude], worker: 'codex' }), 'claude');
  assert.equal(routeFor({ required: ['Claude Code'], watches: [claude, codex], worker: 'codex' }), 'claude');
  assert.equal(routeFor({ required: [], watches: [codex], worker: 'claude', self: 'claude' }), 'codex');
});

test('the session that asks counts as the newest watch while it has none yet', () => {
  assert.equal(routeFor({ required: [], watches: [], self: 'codex' }), 'codex');
  assert.equal(routeFor({ required: [], watches: [codex], self: 'claude' }), 'codex');
  assert.equal(routeFor({ required: ['Claude Code'], watches: [codex], self: 'claude' }), 'claude');
});

test('an unreadable requirement line is routed as «any», so one session still explains it (Issue #494)', () => {
  assert.deepEqual(routingRequirement('## Required harness\n\n- Codex\n'), ['Codex']);
  assert.deepEqual(routingRequirement('## Required harness\n\n- Claude Code, Codex\n'), []);
  assert.deepEqual(routingRequirement('## Effort\n\n1\n'), []);
});

test('a watch that ended to wake its session keeps its place for a while, never across a restart', () => {
  const woke = { at: 1000, since: 10 };
  assert.equal(keepsPlace(woke, { now: 1000 + WOKE_GRACE_MS - 1 }), true);
  assert.equal(keepsPlace(woke, { now: 1000 + WOKE_GRACE_MS }), false);
  assert.equal(keepsPlace(woke, { now: 2000, bootAt: 1500 }), false);
  assert.equal(keepsPlace(null, { now: 2000 }), false);
});

test('the wait text names the harness', () => {
  assert.equal(harnessWaitText(['Codex']), 'Codex');
  assert.equal(harnessWaitText(['Codex', 'Cursor']), 'Codex or Cursor');
});

test('what a harness was already offered stays with it, over seniority and the worker, only if the Issue allows it (#505)', () => {
  assert.equal(routeFor({ watches: [claude, codex], offered: 'codex' }), 'codex');
  assert.equal(routeFor({ watches: [claude], offered: 'codex', worker: 'claude', self: 'claude' }), 'codex');
  assert.equal(routeFor({ required: ['Claude Code'], watches: [claude], offered: 'codex' }), 'claude');
});

test('an offer counts while it is recent and its harness is still there (#505)', () => {
  const records = { codex: { at: 1000, issues: [20] } };
  assert.equal(offeredTo(20, records, { present: ['codex'], now: 2000 }), 'codex');
  assert.equal(offeredTo(21, records, { present: ['codex'], now: 2000 }), null);
  assert.equal(offeredTo(20, records, { present: ['claude'], now: 2000 }), null);
  assert.equal(offeredTo(20, records, { present: ['codex'], now: 1000 + WOKE_GRACE_MS }), null);
  assert.equal(offeredTo(20, records, { present: ['codex'], now: 2000, bootAt: 1500 }), null);
});
