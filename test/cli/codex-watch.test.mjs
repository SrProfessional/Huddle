// Issue #212: the Coach's watch in OpenAI Codex. `queue --wait --codex` starts the watch as a process of its own tagged with the Codex
// session and returns at once; when something waits, that process queues a message into the Codex chat. «always» works in Codex too.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { labelsFiles, run } from '../../lib/cli/run.mjs';
import { latestInstalledVersion } from '../../lib/cli/main.mjs';
import { stepsBody } from '../../lib/core/steps.mjs';
import { CONFIG, harness } from './harness.mjs';

const MANAGED = '## Depends on\n\n- None\n';
function mk({ setup, session = { tool: 'codex', id: 'T9' }, rounds = 1 } = {}) {
  let n = 0;
  const h = harness({ config: { ...CONFIG, assignees: [...CONFIG.assignees, 'SrProfessional'] }, setup: setup ?? ((w) => w.issue({ number: 5, body: MANAGED })), wrap: (a) => ({ ...a, me: async () => 'SrProfessional' }), sleep: async () => { n += 1; if (n >= rounds) throw new Error('stop'); } });
  Object.assign(h.ctx, { updateCachePath: '/data/huddle-update.json', sharedDir: '/home/.huddle', session, codexThread: session.tool === 'codex' ? session.id : null, now: () => Date.parse('2026-11-20T21:00:00Z') });
  return h;
}
const review = (w) => { w.issue({ number: 42, title: 'Add login form', body: MANAGED, assignees: ['ana'], reviews: [51] }); w.review({ number: 51, head: 'aaa' }); };

test('queue --wait --codex starts the watch as a process of its own with the session, and returns at once', async () => {
  const started = [];
  const h = mk();
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  h.ctx.startDetached = (args) => started.push(args);
  assert.equal(await run(['queue', '--wait', '300', '--seen', '51@x', '--codex'], h.ctx), 0);
  assert.equal(started.length, 1);
  assert.deepEqual(started[0].slice(0, -1), ['queue', '--wait', '300', '--seen', '51@x', '--codex-thread', 'T9', '--coach-run']);
  assert.ok(started[0].at(-1), 'the child receives the claimed run');
  assert.match(h.text(), /watch waits in the background/);
});

test('queue --wait --codex refuses outside Codex, and with no network', async () => {
  const h = mk({ session: { tool: 'claude', id: 'S1' } });
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  h.ctx.startDetached = () => assert.fail('nothing starts');
  assert.equal(await run(['queue', '--wait', '300', '--codex'], h.ctx), 1);
  assert.match(h.errText(), /CODEX_THREAD_ID/);
  const n = mk();
  assert.equal(await run(['role', 'coach'], n.ctx), 0);
  n.ctx.codexNoNetwork = true;
  n.ctx.startDetached = () => assert.fail('nothing starts');
  assert.equal(await run(['queue', '--wait', '300', '--codex'], n.ctx), 1);
  assert.match(n.errText(), /no network/);
});

test('the detached watch queues a message into the Codex chat when something waits', async () => {
  const queued = [];
  const h = mk({ setup: review });
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  h.ctx.codexQueue = (thread, message) => queued.push({ thread, message });
  assert.equal(await run(['queue', '--wait', '300', '--codex-thread', 'T9'], h.ctx), 0);
  assert.equal(queued.length, 1);
  assert.equal(queued[0].thread, 'T9');
  assert.match(queued[0].message, /Huddle's watch: the board changed \(seen keys: 51@aaa\).*\$huddle-watch/);
});

test('the detached watch queues a message when a step starts waiting for the person (Issue #537)', async () => {
  const queued = [];
  const h = mk({ setup: (w) => {
    w.issue({ number: 70, title: 'Needs the tablet', body: MANAGED, assignees: ['SrProfessional'], labels: ['in progress'] });
    w.comment(70, { id: 970, author: 'ana', createdAt: '2026-11-20T20:00:00Z', body: stepsBody({ reason: 'Only the Coach has the tablet', steps: [{ do: 'Open the Editor.', see: 'The Editor is visible.', else: 'Send the error to the Coach.' }] }) });
  } });
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  h.ctx.codexQueue = (thread, message) => queued.push({ thread, message });
  assert.equal(await run(['queue', '--wait', '300', '--codex-thread', 'T9'], h.ctx), 0);
  assert.equal(queued.length, 1);
  assert.match(queued[0].message, /Huddle's watch: the board changed \(seen keys: step:#70:1\).*\$huddle-watch/);
});

test('in Codex, «always» asks the session to start the watch the Codex way', async () => {
  const h = mk();
  h.ctx.tool = 'codex';
  h.ctx.pluginRoot = '/plugin';
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  assert.equal(await run(['queue', '--always'], h.ctx), 0);
  h.out.length = 0;
  assert.equal(await run(['hook'], h.ctx), 0);
  const ctxText = JSON.parse(h.text()).hookSpecificOutput.additionalContext;
  assert.match(ctxText, /start the watch/);
  assert.match(ctxText, /every subsequent turn and watch wake/);
  assert.match(ctxText, /--codex --ensure/);
});

test('in Codex, «always» names the session that already holds the watch and does not ask to start it', async () => {
  const claude = mk({ session: { tool: 'claude', id: 'S1' } });
  assert.equal(await run(['role', 'coach'], claude.ctx), 0);
  await run(['queue', '--always'], claude.ctx);
  await run(['queue', '--wait', '300'], claude.ctx).catch(() => {});
  const codex = mk();
  codex.ctx.readFile = claude.ctx.readFile;
  codex.ctx.writeFile = claude.ctx.writeFile;
  codex.ctx.tool = 'codex';
  codex.ctx.pluginRoot = '/plugin';
  assert.equal(await run(['role', 'coach'], codex.ctx), 0);
  assert.equal(await run(['hook'], codex.ctx), 0);
  const out = JSON.parse(codex.text());
  assert.doesNotMatch(out.hookSpecificOutput?.additionalContext ?? '', /start the watch exactly/);
  assert.match(out.systemMessage ?? '', /already runs in Claude Code/);
});

test('a Codex Coach turn restarts a dead always watch even with a fresh last check', async () => {
  const h = mk();
  Object.assign(h.ctx, { pid: 42, isAlive: (pid) => pid === 42 || pid === 84 });
  const files = labelsFiles(h.ctx);
  const at = h.ctx.now() - 10_000;
  h.ctx.writeFile(files.watchOwner, JSON.stringify({ tool: 'codex', session: 'T9', pid: 20, at }));
  h.ctx.writeFile(files.watchBeat, JSON.stringify({ at, every: 300 }));
  const launches = [];
  h.ctx.startDetached = (args) => { launches.push(args); return 84; };
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  assert.equal(await run(['queue', '--always'], h.ctx), 0);
  h.out.length = 0;
  assert.equal(await run(['status', '--json'], h.ctx), 0);
  const { watch } = JSON.parse(h.text());
  assert.equal(watch.state, 'stale');
  assert.equal(watch.reason, 'process-exited');
  assert.equal(watch.lastCheckAt, at);
  h.out.length = 0;
  assert.equal(await run(['queue', '--wait', '--codex', '--ensure'], h.ctx), 0);
  assert.match(h.text(), /restart.*last check 10 seconds ago.*process exited/i);
  assert.equal(await run(['queue', '--wait', '--codex', '--ensure'], h.ctx), 0);
  const other = mk({ session: { tool: 'codex', id: 'T10' } });
  Object.assign(other.ctx, { readFile: h.ctx.readFile, writeFile: h.ctx.writeFile, isAlive: h.ctx.isAlive,
    startDetached: () => assert.fail('a second Coach must not start a duplicate') });
  assert.equal(await run(['role', 'coach'], other.ctx), 0);
  assert.equal(await run(['queue', '--wait', '--codex', '--ensure'], other.ctx), 0);
  assert.match(other.text(), /already runs in Codex/);
  assert.equal(launches.length, 1);
  assert.equal(launches[0][2], '300', 'recovery keeps the configured interval');
});

test('always recovery does not start an off watch or use a Player-only role', async () => {
  const h = mk();
  h.ctx.startDetached = () => assert.fail('the caller cannot rearm');
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  assert.equal(await run(['queue', '--wait', '--codex', '--ensure'], h.ctx), 0);
  assert.equal(await run(['queue', '--always'], h.ctx), 0);
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  assert.equal(await run(['queue', '--wait', '--codex', '--ensure'], h.ctx), 1);
});

test('the Codex always watch keeps checking after it successfully wakes the Coach', async () => {
  const h = mk({ setup: review });
  const sent = [];
  let checks = 0;
  const launches = [];
  Object.assign(h.ctx, {
    pid: 42, isAlive: (pid) => pid === 42 || pid === 84,
    startDetached: (args) => { launches.push(args); return 84; },
    codexQueue: (thread, message) => { sent.push({ thread, message }); return { queued: true, resumed: true }; },
  });
  h.ctx.sleep = async () => {
    checks++;
    if (checks === 1) {
      h.world.issue({ number: 43, title: 'Second change', body: MANAGED, assignees: ['ana'], reviews: [52] });
      h.world.review({ number: 52, head: 'bbb' });
    } else {
      h.ctx.writeFile(labelsFiles(h.ctx).watchStop, '1');
    }
  };
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  assert.equal(await run(['queue', '--always'], h.ctx), 0);
  assert.equal(await run(['queue', '--wait', '300', '--codex'], h.ctx), 0);
  h.ctx.pid = 84;
  assert.equal(await run(launches[0], h.ctx), 0);
  assert.equal(checks, 2, 'the watch keeps polling after successful delivery');
  assert.deepEqual(sent.map(({ thread, message }) => [thread, message.match(/seen keys: (.*?)\)/)?.[1]]), [['T9', '51@aaa'], ['T9', '52@bbb']]);
});

for (const [result, replacement] of [['published', 'R1'], ['replaced', 'R2'], ['stopped', null]]) {
  test(`a managed Coach worker waits for the parent launch before acting on a ${result} run`, async () => {
    const h = mk({ setup: review });
    const files = labelsFiles(h.ctx);
    const lock = `${files.watchOwner}.lock`;
    const at = h.ctx.now();
    h.ctx.pid = 84;
    h.ctx.isAlive = (pid) => pid === 42 || pid === 84;
    h.ctx.writeFile(lock, JSON.stringify({ pid: 42, at }));
    let slept = 0;
    h.ctx.sleep = async () => {
      assert.equal(++slept, 1, 'wait only until the competing launch has finished');
      if (replacement) h.ctx.writeFile(files.watchOwner, JSON.stringify({ tool: 'codex', session: 'T9', pid: 84, at, run: replacement }));
      else h.ctx.writeFile(files.watchStop, '1');
      h.ctx.writeFile(lock, '');
    };
    let notices = 0;
    h.ctx.codexQueue = () => { notices++; return { queued: true, resumed: true }; };
    assert.equal(await run(['role', 'coach'], h.ctx), 0);
    assert.equal(await run(['queue', '--wait', '--codex-thread', 'T9', '--coach-run', 'R1'], h.ctx), 0);
    assert.equal(slept, 1);
    assert.equal(notices, result === 'published' ? 1 : 0);
    assert.equal(Boolean(h.ctx.readFile(files.watchBeat)), result === 'published');
    if (result === 'replaced') assert.equal(JSON.parse(h.ctx.readFile(files.watchOwner)).run, 'R2');
    if (result === 'stopped') assert.equal(h.ctx.readFile(files.watchStop), '1');
  });
}

test('a newly created lock with an unfinished payload is left alone until it is old enough to recover', async () => {
  const h = mk();
  const { watchOwner } = labelsFiles(h.ctx);
  const lock = `${watchOwner}.lock`;
  const at = h.ctx.now();
  let now = at;
  let starts = 0;
  h.ctx.writeFile(lock, '');
  Object.assign(h.ctx, {
    now: () => now,
    pid: 42,
    isAlive: () => true,
    fileMtime: (file) => file === lock ? at : null,
    createExclusive: (file, text) => {
      if (h.ctx.readFile(file) !== null) return false;
      h.ctx.writeFile(file, text);
      return true;
    },
    removeFile: (file) => h.ctx.writeFile(file, null),
    startDetached: () => { starts++; return 84; },
  });
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  assert.equal(await run(['queue', '--wait', '--codex'], h.ctx), 1);
  assert.equal(starts, 0);
  assert.equal(h.ctx.readFile(lock), '', 'the process creating the lock still owns it');
  now += 11_000;
  assert.equal(await run(['queue', '--wait', '--codex'], h.ctx), 0);
  assert.equal(starts, 1, 'a malformed lock left behind can still be recovered');
});

// Issue #410: the Coach's watch holds at most one unread wake in a Codex chat, and its text is a pointer to the current state.
test('the Coach watch queues one unread wake; later changes queue nothing until the chat reads the queue, then exactly one more', async () => {
  const sent = [];
  let round = 0;
  const h = mk({
    setup: review,
    rounds: 99,
  });
  h.ctx.sleep = async () => {
    round += 1;
    if (round === 4) throw new Error('stop');
    if (round === 3) assert.equal(await run(['queue', '--json', '--wake-read'], h.ctx), 0); // the skill's first read, from the wake
    h.world.issue({ number: 60 + round, title: `Change ${round}`, body: MANAGED, assignees: ['ana'], reviews: [70 + round] });
    h.world.review({ number: 70 + round, head: `h${round}` });
  };
  h.ctx.codexQueue = (thread, message) => { sent.push({ thread, message }); return { queued: true, resumed: false }; };
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  await run(['queue', '--wait', '300', '--codex-thread', 'T9'], h.ctx); // ends when the test's sleep throws «stop»
  assert.equal(round, 4);
  assert.equal(sent.length, 2, 'one wake while unread (rounds 1 to 3), one after the read');
  for (const { message } of sent) {
    assert.match(message, /the board changed.*\$huddle-watch.*current state/i);
    assert.doesNotMatch(message, /\d+ items? waits?/, 'no stale count');
    assert.match(message, /seen keys: /);
  }
});

// Issue #415: only the skill's own first read (`--wake-read`) clears the unread record; any other queue run from the thread keeps it.
test('an unrelated huddle queue from the Codex thread keeps the unread Coach wake; the skill start clears it; then exactly one more wake', async () => {
  const sent = [];
  let round = 0;
  const h = mk({ setup: review, rounds: 99 });
  h.ctx.sleep = async () => {
    round += 1;
    if (round === 6) throw new Error('stop');
    if (round === 3) assert.equal(await run(['queue', '--json'], h.ctx), 0); // unrelated check of the board
    if (round === 5) assert.equal(await run(['queue', '--json', '--wake-read'], h.ctx), 0); // the skill starts from the wake
    h.world.issue({ number: 60 + round, title: `Change ${round}`, body: MANAGED, assignees: ['ana'], reviews: [70 + round] });
    h.world.review({ number: 70 + round, head: `h${round}` });
  };
  h.ctx.codexQueue = (thread, message) => { sent.push({ thread, message }); return { queued: true, resumed: false }; };
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  await run(['queue', '--wait', '300', '--codex-thread', 'T9'], h.ctx);
  assert.equal(round, 6);
  assert.equal(sent.length, 2, 'one wake kept unread through the unrelated queue (rounds 1 to 5), one after the skill start');
});

// Issue #417: with `--wait`, `--wake-read` is ignored (design §19): the wait starts as without it and never clears the unread record.
for (const cmd of ['queue', 'next']) {
  test(`${cmd} --wait --wake-read starts the wait as without the flag and keeps the unread wake`, async () => {
    const sent = [];
    const errs = [];
    let round = 0;
    const h = mk({ setup: review, rounds: 99 });
    h.ctx.err = (m) => errs.push(m);
    h.ctx.sleep = async () => {
      round += 1;
      if (round === 4) throw new Error('stop');
      h.world.issue({ number: 60 + round, title: `Change ${round}`, body: MANAGED, assignees: ['ana'], reviews: [70 + round] });
      h.world.review({ number: 70 + round, head: `h${round}` });
    };
    h.ctx.codexQueue = (thread, message) => { sent.push({ thread, message }); return { queued: true, resumed: false }; };
    assert.equal(await run(['role', cmd === 'queue' ? 'coach' : 'player'], h.ctx), 0);
    await run([cmd, '--wait', '300', '--wake-read', '--codex-thread', 'T9'], h.ctx);
    assert.ok(!errs.some((m) => /^Usage:/.test(m)), 'no usage error');
    assert.ok(round >= 1, 'the wait started');
    assert.ok(sent.length <= 1, 'the flag did not clear the unread record, so no second wake');
  });
}

// Issue #438: the Coach's Codex watch never keeps the watch with a closed chat or an old version.
const NOW = Date.parse('2026-11-20T21:00:00Z');
const GONE = 'failed to queue session message: thread/queue/add failed: no rollout found for thread id 01a21dcc-30';

test('#438: the Coach watch stops and frees the watch when its Codex chat is gone, and huddle status says so', async () => {
  const sent = [];
  const h = mk({ setup: review, rounds: 5 });
  h.ctx.pid = 101;
  h.ctx.isAlive = () => true;
  h.ctx.codexQueue = (thread) => { sent.push(thread); return { queued: false, resumed: false, error: GONE }; };
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  assert.equal(await run(['queue', '--wait', '300', '--codex-thread', 'T9'], h.ctx), 0);
  assert.equal(sent.length, 1);
  assert.equal(h.ctx.readFile(labelsFiles(h.ctx).watchOwner), '');
  h.out.length = 0;
  await run(['status'], h.ctx);
  assert.match(h.text(), /watch: .*its Codex chat is gone/);
});

test('#445: the Coach watch stops after the same delivery error twice in a row', async () => {
  const sent = [];
  const h = mk({ setup: review, rounds: 5 });
  h.ctx.pid = 101;
  h.ctx.isAlive = () => true;
  h.ctx.codexQueue = (thread) => { sent.push(thread); return { queued: false, resumed: false, error: 'codex queue ended with 1' }; };
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  assert.equal(await run(['queue', '--wait', '300', '--codex-thread', 'T9'], h.ctx), 0);
  assert.equal(sent.length, 2, 'the first failure is retried, the same one again ends it');
  assert.equal(h.ctx.readFile(labelsFiles(h.ctx).watchOwner), '');
});

test('#438: a new Coach session takes over, with no question, a Codex watch whose last delivery failed', async () => {
  const h = mk({ setup: () => {}, rounds: 1 });
  h.ctx.pid = 200;
  h.ctx.isAlive = () => true;
  const files = labelsFiles(h.ctx);
  h.ctx.writeFile(files.watchOwner, JSON.stringify({ tool: 'codex', session: 'OLD', pid: 50, at: NOW - 60000, every: 300 }));
  h.ctx.writeFile(files.watchBeat, JSON.stringify({ at: NOW - 60000, every: 300, lastError: 'could not queue the message into the Codex session (no rollout found); trying again next round', errorAt: NOW - 1000 }));
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  await run(['queue', '--wait', '300', '--codex-thread', 'T9'], h.ctx).catch(() => {});
  assert.doesNotMatch(h.text(), /already runs/);
  assert.equal(JSON.parse(h.ctx.readFile(files.watchOwner)).session, 'T9');
});

test('#438: a Coach watch that sees a newer installed version exits before its round and frees the watch', async () => {
  const h = mk({ setup: review, rounds: 5 });
  h.ctx.pid = 101;
  h.ctx.isAlive = () => true;
  Object.assign(h.ctx, { pluginRoot: '/plugin', latestInstalledVersion: () => '1.0.8', codexQueue: () => assert.fail('no round runs') });
  h.ctx.writeFile('/plugin/.claude-plugin/plugin.json', JSON.stringify({ version: '1.0.6' }));
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  assert.equal(await run(['queue', '--wait', '300', '--codex-thread', 'T9'], h.ctx), 0);
  assert.equal(h.ctx.readFile(labelsFiles(h.ctx).watchOwner), '');
  h.out.length = 0;
  await run(['status'], h.ctx);
  assert.match(h.text(), /watch: .*a newer Huddle is installed \(it ran 1\.0\.6, installed is 1\.0\.8\)/);
});

test('#438: the newest installed version is read from the plugin cache next to the running one, and only there', () => {
  const root = '/home/.codex/plugins/cache/huddle/huddle/1.0.6';
  const versions = { '1.0.6': '1.0.6', '1.0.8': '1.0.8', '1.0.10': '1.0.10', junk: null };
  const readdir = () => Object.keys(versions);
  const read = (f) => { const v = versions[f.split(path.sep).at(-3)]; if (!v) throw new Error('no file'); return JSON.stringify({ version: v }); };
  assert.equal(latestInstalledVersion(root, { readdir, read }), '1.0.10');
  assert.equal(latestInstalledVersion('/work/Huddle', { readdir, read }), null, 'a clone is never «old»');
});

test('#438: a Coach watch started in Codex records the version it runs, and huddle status names it', async () => {
  const started = [];
  const h = mk({ setup: () => {}, rounds: 1 });
  Object.assign(h.ctx, { pid: 100, isAlive: () => true, pluginRoot: '/plugin', startDetached: (args) => { started.push(args); return 101; } });
  h.ctx.writeFile('/plugin/.claude-plugin/plugin.json', JSON.stringify({ version: '1.0.8' }));
  assert.equal(await run(['role', 'coach'], h.ctx), 0);
  assert.equal(await run(['queue', '--wait', '300', '--codex'], h.ctx), 0);
  let shown = '';
  h.ctx.pid = 101;
  h.ctx.sleep = async () => { h.out.length = 0; await run(['status'], h.ctx); shown = h.text(); throw new Error('stop'); };
  await run(started[0], h.ctx).catch(() => {});
  assert.match(shown, /watch: on, in Codex, .*\(version 1\.0\.8\)/);
});
