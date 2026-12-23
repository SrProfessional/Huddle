// Issues #164 and #569: which of a Player's assigned Issues start now and which wait, by files and by how many run at once (docs/design.md §24).
// `schedule` is pure: the CLI gives it the active Issues (in progress or with changes requested) and the candidates (assigned, ready, no stop label,
// not a Design Issue).
import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule } from '../../lib/core/schedule.mjs';

const body = (effort, files = [`src/f${Math.random().toString(36).slice(2)}.mjs`]) => `## Depends on\n\n- None\n\n## Effort\n\n${effort}\n\n## Allowed files\n\n${files.map((f) => `- \`${f}\``).join('\n')}\n`;
const it = (number, effort, extra = {}) => ({ number, body: body(effort, extra.files), blocking: false, ...extra });
const starts = (r) => r.start.map((i) => i.number);
const waits = (r) => r.wait.map((w) => w.issue);

test('the limit fills by number of Issues, oldest first', () => {
  const r = schedule({ active: [], candidates: [it(12, 2), it(10, 3), it(11, 1)], limit: 2 });
  assert.deepEqual(starts(r), [10, 11]);
  assert.deepEqual(waits(r), [12]);
  assert.match(r.wait[0].why, /waits only for room: up to 2 at once here/);
});

test('a smaller later Issue does not pass an older one: the effort holds nothing back', () => {
  const r = schedule({ active: [], candidates: [it(10, 3), it(11, 3), it(12, 2)], limit: 2 });
  assert.deepEqual(starts(r), [10, 11]);
  assert.deepEqual(waits(r), [12]);
});

test('blocking bugs go first', () => {
  const r = schedule({ active: [], candidates: [it(10, 3), it(20, 3, { blocking: true })], limit: 1 });
  assert.deepEqual(starts(r), [20]);
  assert.deepEqual(waits(r), [10]);
});

test('active Issues use room, one each', () => {
  const r = schedule({ active: [it(5, 3)], candidates: [it(10, 2), it(11, 1)], limit: 2 });
  assert.deepEqual(starts(r), [10]);
  assert.match(r.wait[0].why, /waits only for room: up to 2 at once here/);
});

test('two Issues that share an allowed file never run at once', () => {
  const r = schedule({ active: [it(5, 1, { files: ['api/users.mjs'] })], candidates: [it(10, 1, { files: ['api/users.mjs', 'api/x.mjs'] }), it(11, 1, { files: ['web/a.tsx'] })], capacity: 5 });
  assert.deepEqual(starts(r), [11]);
  assert.match(r.wait.find((w) => w.issue === 10).why, /shares api\/users\.mjs with #5/);
  const among = schedule({ active: [], candidates: [it(10, 1, { files: ['a.mjs'] }), it(11, 1, { files: ['a.mjs'] })], capacity: 5 });
  assert.deepEqual(starts(among), [10]);
  assert.match(among.wait[0].why, /shares a\.mjs with #10/);
});

test('an Issue whose effort is above the limit is an Issue like any other', () => {
  const alone = schedule({ active: [], candidates: [it(10, 3), it(11, 1)], limit: 1 });
  assert.deepEqual(starts(alone), [10]);
  assert.deepEqual(waits(alone), [11]);
  const busy = schedule({ active: [it(5, 1)], candidates: [it(10, 3)], limit: 2 });
  assert.deepEqual(starts(busy), [10]);
  assert.deepEqual(busy.wait, []);
});

test('nothing to do: empty lists', () => {
  assert.deepEqual(schedule({ active: [], candidates: [], limit: 5 }), { start: [], wait: [], used: 0, limit: 5 });
});

test('a wait for a shared file says which Issue and file (Issue #250), and a wait for room carries no clash', () => {
  const r = schedule({ active: [it(5, 1, { files: ['a.mjs'] })], candidates: [it(10, 1, { files: ['a.mjs'] })], capacity: 5 });
  assert.deepEqual(r.wait[0].clash, { with: 5, file: 'a.mjs' });
  const room = schedule({ active: [it(5, 3)], candidates: [it(10, 3)], limit: 1 });
  assert.equal(room.wait[0].clash, undefined);
});
