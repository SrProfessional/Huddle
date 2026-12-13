// Issue #528, docs/design.md §19: `decision_timeout_minutes` marks a waiting decision `due` once it waited that long since it was asked,
// and the Coach's watch wakes once for it (key `#<issue>:due`), even when the decision was told before. Canned adapters only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { harness, fakeNow, CONFIG } from './harness.mjs';

const ASKED = Date.parse('2026-11-10T10:00:00Z');
const world = (w) => {
  w.issue({ number: 47, title: 'Which payment provider?', body: '## Depends on\n\nNone.\n', labels: ['needs decision'] });
  w.comment(47, { id: 1, author: 'ana', body: '❓ Decision for the Coach: which one?', createdAt: '2026-11-10T10:00:00Z' });
};
const mk = (minutes, at) => {
  const config = minutes === undefined ? CONFIG : { ...CONFIG, decision_timeout_minutes: minutes };
  const h = harness({ setup: world, config });
  h.ctx.sharedDir = '/shared';
  h.ctx.now = fakeNow(() => h.clock);
  h.clock = at;
  h.ctx.updateCachePath = '/data/huddle-update.json';
  return h;
};
const queue = async (h) => { h.out.length = 0; assert.equal(await run(['queue', '--json'], h.ctx), 0); return JSON.parse(h.text()).waiting.find((w) => w.issue === 47); };
const min = (n) => ASKED + n * 60_000;

test('a decision is due only after the minutes set since it was asked', async () => {
  const h = mk(2, min(1));
  assert.equal((await queue(h)).due, undefined);
  h.clock = min(2);
  const d = await queue(h);
  assert.equal(d.due, true);
  assert.equal(d.askedAt, '2026-11-10T10:00:00Z');
});

test('with the setting absent a decision is never due, however long it waits', async () => {
  const h = mk(undefined, min(60 * 24 * 30));
  const d = await queue(h);
  assert.equal(d.due, undefined);
  assert.equal(d.askedAt, undefined);
});

test('the setting must be an integer of at least 1', async () => {
  for (const bad of [0, -3, 1.5, '2']) {
    const h = mk(bad, min(5));
    h.out.length = 0;
    assert.notEqual(await run(['queue', '--json'], h.ctx), 0, `${JSON.stringify(bad)} is refused`);
  }
});

test('the watch wakes once when a told decision becomes due, and not again', async () => {
  let rounds = 0;
  const h = mk(2, min(1));
  h.ctx.sleep = async () => { rounds += 1; if (rounds === 1) h.clock = min(3); if (rounds > 3) throw new Error('test: stop'); };
  assert.equal(await run(['queue', '--wait', '300', '--seen', '#47'], h.ctx), 0);
  assert.equal(rounds, 1, 'it slept once while the decision was not due');
  assert.equal(JSON.parse(h.text()).waiting.find((w) => w.issue === 47).due, true);
  // The next watch is told the key too: it stays quiet.
  const h2 = mk(2, min(3));
  let n = 0;
  h2.ctx.sleep = async () => { n += 1; if (n >= 2) throw new Error('test: stop'); };
  await run(['queue', '--wait', '300', '--seen', '#47,#47:due'], h2.ctx).catch(() => {});
  assert.equal(n, 2, 'a due decision already told does not wake again');
});

test('with the setting absent a told decision does not wake the watch', async () => {
  const h = mk(undefined, min(600));
  let n = 0;
  h.ctx.sleep = async () => { n += 1; if (n >= 2) throw new Error('test: stop'); };
  await run(['queue', '--wait', '300', '--seen', '#47'], h.ctx).catch(() => {});
  assert.equal(n, 2);
});
