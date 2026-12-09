// Issue #513: a lock left behind is taken over by one run only, also by the wait beats and the main checkout, and in one attempt. With fakes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, labelsFiles } from '../../lib/cli/run.mjs';
import { harness, CONFIG } from './harness.mjs';

const T0 = Date.parse('2026-12-08T12:00:00Z');
const DEAD = 998;
const OTHER = 999;
const stale = JSON.stringify({ pid: DEAD, at: T0 - 60000 });
const live = JSON.stringify({ pid: OTHER, at: T0 });

function build(setup) {
  const h = harness({ setup, config: { ...CONFIG, staging_branch: 'staging' }, wrap: (a) => ({ ...a, me: async () => 'ana' }) });
  const onDisk = h.ctx.readFile; // the exclusive create sees the disk, not what a test makes a run read
  Object.assign(h.ctx, {
    sharedDir: '/home/.huddle', updateCachePath: '/data/u.json', pid: 100, now: () => T0, isAlive: (p) => p !== DEAD,
    createExclusive: (p, text) => { if (onDisk(p)) return false; h.ctx.writeFile(p, text); return true; },
    removeFile: (p) => h.ctx.writeFile(p, ''),
  });
  return h;
}

/** Another run takes the lock over right after this one has read it. */
function takenAfterTheRead(ctx, lock, text) {
  const read = ctx.readFile;
  let taken = false;
  ctx.readFile = (p) => {
    const seen = read(p);
    if (!taken && p === lock) { taken = true; ctx.writeFile(lock, text); }
    return seen;
  };
  return () => read(lock);
}

test('a takeover left behind by a dead run does not make the next attempt fail, however deep', async () => {
  for (const left of [['', '.take'], ['', '.take', '.take.take']]) {
    const h = build();
    const lock = labelsFiles(h.ctx).playerLock;
    for (const suffix of left) h.ctx.writeFile(lock + suffix, stale);
    assert.equal(await run(['next', '--wait-off'], h.ctx), 0, h.errText()); // it does not retry
    for (const suffix of left) assert.equal(h.ctx.readFile(lock + suffix), '', `${suffix || 'the lock'} is released`);
  }
});

test('while one run clears a takeover left behind, no other run removes it', async () => {
  const h = build();
  const lock = labelsFiles(h.ctx).playerLock;
  h.ctx.writeFile(lock, stale);
  h.ctx.writeFile(`${lock}.take`, stale);
  h.ctx.writeFile(`${lock}.take.take`, live);
  assert.equal(await run(['next', '--wait-off'], h.ctx), 1);
  assert.equal(h.ctx.readFile(lock), stale);
  assert.equal(h.ctx.readFile(`${lock}.take`), stale);
});

const waiting = () => {
  const h = build((w) => w.issue({ number: 5, title: 'Five', body: '## Depends on\n\n- None\n', assignees: ['ana'], labels: ['in progress'] }));
  h.ctx.sleep = async () => { throw new Error('stop'); };
  const file = labelsFiles(h.ctx).waitBeats;
  const wait = () => run(['wait', '5'], h.ctx).catch((e) => { if (e.message !== 'stop') throw e; });
  return { h, file, lock: `${file}.lock`, wait };
};

test('the wait beats: a lock left behind is taken over', async () => {
  const { h, file, lock, wait } = waiting();
  h.ctx.writeFile(lock, String(DEAD));
  await wait();
  assert.equal(JSON.parse(h.ctx.readFile(file))['5'].pid, 100);
  assert.equal(h.ctx.readFile(lock), '');
});

test('the wait beats: a run that found the lock stale does not remove the one another run has taken since', async () => {
  const { h, file, lock, wait } = waiting();
  h.ctx.writeFile(lock, String(DEAD));
  const held = takenAfterTheRead(h.ctx, lock, String(OTHER));
  await wait();
  assert.equal(held(), String(OTHER));
  assert.equal(h.ctx.readFile(file), null, 'nothing is written without the lock');
});

test('the wait beats: only the run that holds the takeover removes a lock left behind', async () => {
  const { h, file, lock, wait } = waiting();
  h.ctx.writeFile(lock, String(DEAD));
  h.ctx.writeFile(`${lock}.take`, live);
  await wait();
  assert.equal(h.ctx.readFile(lock), String(DEAD));
  assert.equal(h.ctx.readFile(file), null);
});

/** `steps 7 --return` up to the checkout lock; `ran` says whether it got in (its first Git command after it). */
function returning() {
  const h = build();
  const git = [];
  h.ctx.git = (args) => {
    if (args.join(' ') === 'worktree list --porcelain') return 'worktree /repo\nHEAD abc123\nbranch refs/heads/staging\n';
    git.push(args.join(' '));
    throw new Error('offline');
  };
  const slot = labelsFiles(h.ctx).toolSlot;
  h.ctx.writeFile(slot, JSON.stringify({ 7: { title: 'Tool', login: 'ana', returnPending: true } }));
  return { h, lock: `${slot}.checkout.lock`, ran: () => git.length > 0, giveBack: () => run(['steps', '7', '--return'], h.ctx) };
}

test('the main checkout: a lock left behind is taken over', async () => {
  const { h, lock, ran, giveBack } = returning();
  h.ctx.writeFile(lock, stale);
  await giveBack();
  assert.equal(ran(), true, h.text());
  assert.equal(h.ctx.readFile(lock), '');
});

test('the main checkout: a run that found the lock stale does not remove the one another run has taken since', async () => {
  const { h, lock, ran, giveBack } = returning();
  h.ctx.writeFile(lock, stale);
  const held = takenAfterTheRead(h.ctx, lock, live);
  assert.equal(await giveBack(), 1);
  assert.equal(ran(), false);
  assert.equal(held(), live);
  assert.match(h.text(), /another process is using the main checkout/);
});

test('the main checkout: only the run that holds the takeover removes a lock left behind', async () => {
  const { h, lock, ran, giveBack } = returning();
  h.ctx.writeFile(lock, stale);
  h.ctx.writeFile(`${lock}.take`, live);
  assert.equal(await giveBack(), 1);
  assert.equal(ran(), false);
  assert.equal(h.ctx.readFile(lock), stale);
});

test('the main checkout: a long Git action keeps its lock while its process lives', async () => {
  const { h, lock, ran, giveBack } = returning();
  const old = JSON.stringify({ pid: OTHER, at: T0 - 60 * 60 * 1000 });
  h.ctx.writeFile(lock, old);
  assert.equal(await giveBack(), 1);
  assert.equal(ran(), false);
  assert.equal(h.ctx.readFile(lock), old);
});
