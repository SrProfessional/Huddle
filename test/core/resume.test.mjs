// Issue #453: the next reset of the usage limit and the one-shot resume that follows it (docs/design.md §26). Pure functions, fakes only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RESUME_DELAY_MS, parseReset, resumeAtOf, cronOf, promptFor, setReset, setScheduled, planResume, resumeText } from '../../lib/core/resume.mjs';

const local = (...p) => new Date(...p).getTime(); // local time: the tests do not depend on the machine's time zone
const NOW = local(2026, 11, 1, 23, 30); // 2026-12-01 23:30
const RESET = local(2026, 11, 2, 2, 0); // the next 2:00
const KEY = 'claude:s1';

test('the resume is one minute after the reset', () => {
  assert.equal(RESUME_DELAY_MS, 60000);
  assert.equal(resumeAtOf(RESET), RESET + 60000);
});

test('the cron of a time is its minute, hour, day and month in local time', () => {
  assert.equal(cronOf(local(2026, 11, 2, 2, 1)), '1 2 2 12 *');
  assert.equal(cronOf(local(2026, 0, 31, 23, 59)), '59 23 31 1 *');
});

test('a reset time is read from epoch seconds, epoch milliseconds, an ISO date or the limit message', () => {
  assert.equal(parseReset(String(RESET / 1000), NOW), RESET);
  assert.equal(parseReset(RESET, NOW), RESET);
  assert.equal(parseReset(new Date(RESET).toISOString(), NOW), RESET);
  assert.equal(parseReset('Limit reached · resets 2am (Europe/Madrid)', NOW), RESET);
  assert.equal(parseReset('resets at 2:00 AM', NOW), RESET);
  assert.equal(parseReset('resets 2:30pm', NOW), local(2026, 11, 2, 14, 30));
});

test('a time of day with no date is the next one after now; today when it is still ahead', () => {
  assert.equal(parseReset('resets 11:45pm', NOW), local(2026, 11, 1, 23, 45));
  assert.equal(parseReset('resets 11pm', NOW), local(2026, 11, 2, 23, 0));
  assert.equal(parseReset('resets 12am', NOW), local(2026, 11, 2, 0, 0));
});

test('what is not a time, or a time already past, is unknown', () => {
  for (const bad of ['', 'soon', 'resets 25pm', null, undefined, {}, 'resets 13am']) assert.equal(parseReset(bad, NOW), null, String(bad));
  assert.equal(parseReset(new Date(NOW - 1000).toISOString(), NOW), null);
  assert.equal(parseReset(String((NOW - 1000) / 1000), NOW), null);
});

test('the resume prompt runs /huddle-watch for Coach or Both and /huddle-play for a Player; with no role there is none', () => {
  assert.match(promptFor('coach'), /^\/huddle-watch\b/);
  assert.match(promptFor('both'), /^\/huddle-watch\b/);
  assert.match(promptFor('player'), /^\/huddle-play\b/);
  assert.equal(promptFor(null), null);
  assert.equal(promptFor('other'), null);
  for (const r of ['coach', 'both', 'player']) assert.doesNotMatch(promptFor(r), /role (coach|player|both)/);
});

test('one reset time is kept per machine; a new one replaces it', () => {
  let s = setReset(null, RESET, NOW, 'manual');
  assert.deepEqual({ resetAt: s.resetAt, source: s.source, setAt: s.setAt }, { resetAt: RESET, source: 'manual', setAt: NOW });
  s = setReset(s, RESET + 3600000, NOW + 1, 'message');
  assert.equal(s.resetAt, RESET + 3600000);
  assert.equal(s.source, 'message');
});

test('nothing is scheduled while the reset time is unknown, and it says so', () => {
  const p = planResume({ state: null, key: KEY, role: 'coach', now: NOW });
  assert.equal(p.action, 'none');
  assert.equal(p.resetAt, null);
  assert.match(p.reason, /reset time is unknown/);
  assert.match(resumeText(p), /^no resume scheduled: .*reset time is unknown/);
});

test('with a known reset and a role, the first plan is to schedule one resume at reset + 1 minute', () => {
  const p = planResume({ state: setReset(null, RESET, NOW, 'manual'), key: KEY, role: 'coach', now: NOW });
  assert.equal(p.action, 'schedule');
  assert.equal(p.resumeAt, RESET + 60000);
  assert.equal(p.cron, '1 2 2 12 *');
  assert.match(p.prompt, /^\/huddle-watch/);
  assert.equal(p.replace, null);
  assert.deepEqual(p.tools, { create: 'CronCreate', delete: 'CronDelete' });
});

test('once scheduled for that time it is kept; a new reset time replaces it and names the old job, never keeping two', () => {
  let s = setReset(null, RESET, NOW, 'manual');
  s = setScheduled(s, KEY, { for: RESET + 60000, job: 'job-1' });
  const kept = planResume({ state: s, key: KEY, role: 'player', now: NOW });
  assert.equal(kept.action, 'keep');
  assert.equal(kept.job, 'job-1');
  s = setReset(s, RESET + 7200000, NOW, 'message');
  const moved = planResume({ state: s, key: KEY, role: 'player', now: NOW });
  assert.equal(moved.action, 'replace');
  assert.equal(moved.replace, 'job-1');
  assert.equal(moved.resumeAt, RESET + 7200000 + 60000);
  assert.match(moved.prompt, /^\/huddle-play/);
  s = setScheduled(s, KEY, { for: moved.resumeAt, job: 'job-2' });
  assert.equal(Object.keys(s.scheduled).length, 1);
  assert.equal(s.scheduled[KEY].job, 'job-2');
});

test('another session of the machine keeps its own scheduled resume', () => {
  let s = setReset(null, RESET, NOW, 'manual');
  s = setScheduled(s, 'claude:other', { for: RESET + 60000, job: 'o-1' });
  const p = planResume({ state: s, key: KEY, role: 'coach', now: NOW });
  assert.equal(p.action, 'schedule');
  assert.equal(p.replace, null);
  assert.equal(s.scheduled['claude:other'].job, 'o-1');
});

test('no role, or a reset time already past, schedules nothing and says why', () => {
  const s = setReset(null, RESET, NOW, 'manual');
  const noRole = planResume({ state: s, key: KEY, role: null, now: NOW });
  assert.equal(noRole.action, 'none');
  assert.match(noRole.reason, /no Huddle role/);
  const past = planResume({ state: s, key: KEY, role: 'coach', now: RESET + 120000 });
  assert.equal(past.action, 'none');
  assert.match(past.reason, /already past/);
});

test('the status line says when the resume is scheduled and when the limit resets', () => {
  let s = setReset(null, RESET, NOW, 'manual');
  s = setScheduled(s, KEY, { for: RESET + 60000, job: 'job-1' });
  const p = planResume({ state: s, key: KEY, role: 'coach', now: NOW });
  assert.match(resumeText(p), /^resume scheduled at \d{4}-\d\d-\d\d 02:01 \(limit resets at \d{4}-\d\d-\d\d 02:00\)$/);
  const waiting = planResume({ state: setReset(null, RESET, NOW, 'manual'), key: KEY, role: 'coach', now: NOW });
  assert.match(resumeText(waiting), /^no resume scheduled yet: .*limit resets at .* 02:00/);
});
