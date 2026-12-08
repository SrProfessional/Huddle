// Issue #248: the Player's watch. `huddle next --json` lists the Coach's requests to resume as well as the Issues to start; `huddle next
// --wait` waits with no tokens and wakes the Player's session when something becomes actionable (a start, or a request to resume); in
// Codex it runs as a process of its own and wakes the chat with `codex queue`. One per Player and repo on a machine; `--wait-off` stops it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { codexQueue } from '../../lib/cli/main.mjs';
import { labelsFiles, playerFiles, run } from '../../lib/cli/run.mjs';
import { harness } from './harness.mjs';

const body = (effort, files) => `## Depends on\n\n- None\n\n## Effort\n\n${effort}\n\n## Allowed files\n\n${files.map((f) => `- \`${f}\``).join('\n')}\n`;
const request = (id, createdAt = '2026-11-21T10:00:00Z') => ({ id, author: 'SrProfessional', body: '## Prompt for Claude Code\n\n```text\nFix it.\n```', createdAt });
/** #230 of the live run: in review, a Coach request nobody took, sharing run.mjs with #239, which therefore waits. */
const stuck = (w) => {
  w.issue({ number: 230, title: 'Share usage', body: body(2, ['lib/cli/run.mjs']), assignees: ['ana'], labels: ['changes requested from Coach'], reviews: [245] });
  w.review({ number: 245 });
  w.comment(245, request(9001));
  w.issue({ number: 239, title: 'Stale pending', body: body(1, ['lib/cli/run.mjs']), assignees: ['ana'], labels: ['assigned'] });
};
function mk({ setup = stuck, rounds = 1, session = { tool: 'codex', id: 'P1' }, sleep } = {}) {
  let n = 0;
  const slept = [];
  const h = harness({ setup, wrap: (a) => ({ ...a, me: async () => 'ana' }), sleep: sleep ?? (async (ms) => { slept.push(ms); n += 1; if (n >= rounds) throw new Error('stop'); }) });
  Object.assign(h.ctx, { updateCachePath: '/data/u.json', sharedDir: '/home/.huddle', session, codexThread: session.tool === 'codex' ? session.id : null, now: () => Date.parse('2026-11-21T12:00:00Z') });
  h.slept = slept;
  return h;
}

test('a cold start with no new starts resumes the Issue that has an unclaimed Coach request, instead of reporting an empty queue', async () => {
  const h = mk();
  assert.equal(await run(['next', '--json'], h.ctx), 0);
  const r = JSON.parse(h.text());
  assert.deepEqual(r.start, []);
  assert.deepEqual(r.resume.map((x) => x.issue), [230]);
  assert.match(r.resume[0].key, /^resume:#230:9001$/);
});

test('next --wait wakes at once for that request, and exactly once: with its key seen it waits instead', async () => {
  const h = mk();
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  assert.equal(await run(['next', '--wait'], h.ctx), 0);
  const woke = JSON.parse(h.text());
  assert.deepEqual(woke.actionable.resume.map((x) => x.issue), [230]);
  const again = mk();
 assert.equal(await run(['role', 'player'], again.ctx), 0);
  await run(['next', '--wait', '--seen', woke.actionable.resume[0].key], again.ctx).catch(() => {});
  assert.doesNotMatch(again.text(), /actionable/);
});

test('an empty queue stays idle on a 120-second poll and wakes when an Issue becomes eligible', async () => {
  let h;
  h = mk({
    setup: () => {},
    sleep: async (ms) => { h.slept.push(ms); if (h.slept.length === 2) h.world.issue({ number: 300, title: 'New', body: body(1, ['x.mjs']), assignees: ['ana'], labels: ['assigned'] }); if (h.slept.length > 3) throw new Error('stop'); },
  });
  h.slept = [];
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  assert.equal(await run(['next', '--wait'], h.ctx), 0);
  assert.deepEqual(h.slept, [120000, 120000]);
  assert.deepEqual(JSON.parse(h.text()).actionable.start.map((x) => x.issue), [300]);
});

test('in Codex, next --wait --codex starts the watch as a process of its own and returns at once; outside Codex it says why', async () => {
  const started = [];
  const h = mk();
  h.ctx.startDetached = (a) => { started.push(a); return 4242; };
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  assert.equal(await run(['next', '--wait', '--codex'], h.ctx), 0);
  assert.equal(started.length, 1);
  assert.deepEqual(started[0].slice(0, 5), ['next', '--wait', '120', '--codex-thread', 'P1']);
  assert.equal(started[0][5], '--run', 'the child gets the run its launcher claimed');
  assert.match(h.text(), /The Player's watch waits in the background/);
  const c = mk({ session: { tool: 'claude', id: 'S1' } });
  c.ctx.startDetached = () => assert.fail('nothing starts');
  assert.equal(await run(['role', 'player'], c.ctx), 0);
  assert.equal(await run(['next', '--wait', '--codex'], c.ctx), 1);
});

test('a detached Codex Player watch keeps finding work after it successfully wakes the session', async () => {
  const issue = { number: 300, title: 'First Issue', body: body(1, ['x.mjs']), assignees: ['ana'] };
  const launches = [];
  const sent = [];
  let polls = 0;
  const h = mk({
    setup: (w) => w.issue({ ...issue, labels: ['assigned'] }),
    sleep: async () => {
      polls++;
      if (polls === 1) {
        h.world.issue({ ...issue, state: 'merged' });
        h.world.issue({ ...issue, number: 301, title: 'Next Issue', labels: ['assigned'] });
      } else {
        assert.equal(await run(['next', '--wait-off'], h.ctx), 0);
      }
    },
  });
  Object.assign(h.ctx, {
    pid: 100, isAlive: () => true,
    startDetached: (args) => { launches.push(args); return 101; },
    codexQueue: (thread, message) => {
      sent.push({ thread, message });
      return { queued: true, resumed: true };
    },
  });

  assert.equal(await run(['role', 'player'], h.ctx), 0);
  assert.equal(await run(['next', '--wait', '--codex', '--keep-polling'], h.ctx), 0);
  h.ctx.pid = 101;
  assert.equal(await run(launches[0], h.ctx), 0);
  assert.equal(launches.length, 1, 'no chat rearm was required');
  assert.equal(polls, 2);
  assert.deepEqual(sent.map(({ thread, message }) => [thread, message.match(/seen keys: (.*?)\)/)?.[1]]), [['P1', 'start:#300'], ['P1', 'start:#301,done:#300']]);
});

test('the detached Player watch queues one message into the Codex chat; a failed delivery is recorded and retried, never lost', async () => {
  const sent = [];
  let ok = false;
  const h = mk({ rounds: 3 });
  h.ctx.codexQueue = (thread, message) => { sent.push({ thread, message }); const r = ok; ok = true; return r; };
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  assert.equal(await run(['next', '--wait', '--codex-thread', 'P1'], h.ctx), 0);
  assert.equal(sent.length, 2, 'the first delivery failed, the second went through');
  assert.match(sent[1].message, /Huddle \(Player\): the board changed \(seen keys: resume:#230:9001\).*Run \$huddle-play/);
  assert.equal(h.slept.length, 1, 'it waited one round before retrying');
});

test('the Player watch sends a completion once through the configured Codex connection', async () => {
  const calls = [];
  const endpoint = 'ws://127.0.0.1:4500';
  const env = { HUDDLE_CODEX_REMOTE: endpoint, HUDDLE_CODEX_REMOTE_AUTH_TOKEN_ENV: 'H373_TEST_TOKEN', H373_TEST_TOKEN: 'fixture-value' };
  const issue = { number: 373, title: 'Local connection', body: body(1, ['notify.mjs']), assignees: ['ana'] };
  let rounds = 0;
  const h = mk({
    setup: (w) => w.issue({ ...issue, labels: ['in progress'] }),
    sleep: async () => {
      assert.equal(++rounds, 1, 'the completion wakes the chat on the next poll');
      h.world.issue({ ...issue, state: 'merged' });
    },
  });
  h.ctx.codexQueue = (thread, message) => codexQueue(thread, message, {
    env,
    find: () => 'codex',
    spawn: (bin, args) => {
      calls.push(args);
      return { status: 0 };
    },
  });

  assert.equal(await run(['role', 'player'], h.ctx), 0);
  assert.equal(await run(['next', '--wait', '--codex-thread', 'P1'], h.ctx), 0, h.errText());
  assert.equal(calls.length, 1);
  const [args] = calls;
  assert.deepEqual(args.slice(0, 4), ['queue', '--thread', 'P1', '--message']);
  assert.match(args[4], /seen keys: done:#373\)/);
  assert.deepEqual(args.slice(5), ['--resume', '--remote', endpoint, '--remote-auth-token-env', 'H373_TEST_TOKEN']);
});

test('one Player watch per repo: another session is refused while it runs; --wait-off stops it and frees it', async () => {
  const a = mk({ setup: () => {} });
  Object.assign(a.ctx, { pid: 100, isAlive: () => true, startDetached: () => 101 });
  assert.equal(await run(['role', 'player'], a.ctx), 0);
  assert.equal(await run(['next', '--wait', '--codex'], a.ctx), 0);
  const b = mk({ setup: () => {}, session: { tool: 'codex', id: 'P2' } });
  Object.assign(b.ctx, { pid: 200, isAlive: () => true });
  b.ctx.readFile = a.ctx.readFile; b.ctx.writeFile = a.ctx.writeFile;
  assert.equal(await run(['role', 'player'], b.ctx), 0);
  assert.equal(await run(['next', '--wait'], b.ctx), 1);
  assert.match(b.text(), /The Player's watch already runs in Codex \(another session\)/);
  assert.equal(await run(['role', 'player'], b.ctx), 0);
  assert.equal(await run(['next', '--wait-off'], b.ctx), 0);
  const c = mk({ setup: () => {}, session: { tool: 'codex', id: 'P2' } });
  c.ctx.readFile = a.ctx.readFile; c.ctx.writeFile = a.ctx.writeFile;
 assert.equal(await run(['role', 'player'], c.ctx), 0);
  await run(['next', '--wait'], c.ctx).catch(() => {});
  assert.doesNotMatch(c.text(), /already runs/);
});

test('huddle status shows the Player\'s watch apart from the Coach\'s', async () => {
  const h = mk({ setup: () => {} });
 assert.equal(await run(['role', 'player'], h.ctx), 0);
  await run(['next', '--wait'], h.ctx).catch(() => {});
  h.out.length = 0;
  await run(['status'], h.ctx);
  assert.match(h.text(), /player watch: on, last check/);
});

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
test('the parallel play skill resumes first, never ends on an empty queue, and keeps one Player watch (Issue #248)', () => {
  const t = readFileSync(fileURLToPath(new URL('../../skills/huddle-play/parallel.md', import.meta.url)), 'utf8').replace(/\s+/g, ' ');
  assert.match(t, /Resume first \(step 4\), then start \(step 2\)/);
  assert.match(t, /Nothing to resume or start is not the end/);
  assert.match(t, /next --wait --seen <keys> --codex/);
  assert.match(t, /never start from the old answer/);
  assert.match(t, /next --wait-off/);
  assert.match(t, /After the last active Issue finishes, if no Issue is eligible, follow step 5 before closing the foreground round/);
  assert.doesNotMatch(t, /nothing is active and no wait is running, say so and end/);
  assert.doesNotMatch(t, /Nothing starts: say so and stop/);
});

test('a Player completion wake follows the active conversation goal after refreshing and rearming', () => {
  const instructions = readFileSync(new URL('../../skills/huddle-play/parallel.md', import.meta.url), 'utf8');
  const completion = instructions.split('### After a completion wake')[1]?.split('\n### ')[0] ?? '';
  const rule = completion.replace(/\s+/g, ' ');
  assert.match(rule, /refresh the Player queue.*?keep the monitor running.*?unfinished goal in this chat/i);
  assert.match(rule, /next authorized action within the chosen role.*?empty/i);
  assert.match(rule, /external blocker.*?independent.*?same goal/i);
  assert.match(rule, /ask in the same turn.*?shared.*?selector.*?recommended option.*?alternative.*?wait/i);
  assert.match(rule, /idle watch.*?completed goal.*?status.*?without an extra question/i);
});

// Issue #410: a busy Codex chat holds at most one unread Huddle wake per watch; the wake is a pointer to the current state.
test('a busy Codex chat gets one unread Player wake; later changes queue nothing until the chat reads it, then exactly one more', async () => {
  const sent = [];
  let round = 0;
  const h = mk({
    sleep: async () => {
      round += 1;
      if (round === 4) throw new Error('stop');
      if (round === 3) assert.equal(await run(['next', '--json', '--wake-read'], h.ctx), 0); // the skill's first read, from the wake
      h.world.issue({ number: 300 + round, title: `New ${round}`, body: body(1, [`f${round}.mjs`]), assignees: ['ana'], labels: ['assigned'] });
    },
  });
  h.ctx.codexQueue = (thread, message) => { sent.push({ thread, message }); return { queued: true, resumed: false }; };
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  await run(['next', '--wait', '--codex-thread', 'P1'], h.ctx); // ends when the test's sleep throws «stop»
  assert.equal(round, 4);
  assert.equal(sent.length, 2, 'one wake while unread (rounds 1 to 3), one after the read');
  for (const { message } of sent) {
    assert.match(message, /the board changed.*\$huddle-play.*current state/i);
    assert.doesNotMatch(message, /start #|resume #|is finished/, 'a pointer, never a stale order');
    assert.match(message, /seen keys: /);
  }
});

test('an unread Player wake older than its limit is queued again, so a deleted message never silences the watch', async () => {
  const sent = [];
  let now = Date.parse('2026-11-21T12:00:00Z');
  let round = 0;
  const h = mk({ sleep: async () => { round += 1; if (round === 3) throw new Error('stop'); now += round === 1 ? 60000 : 7 * 3600 * 1000; h.world.issue({ number: 300 + round, title: 'N', body: body(1, [`g${round}.mjs`]), assignees: ['ana'], labels: ['assigned'] }); } });
  h.ctx.now = () => now;
  h.ctx.codexQueue = (thread, message) => { sent.push(message); return { queued: true, resumed: false }; };
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  await run(['next', '--wait', '--codex-thread', 'P1'], h.ctx); // ends when the test's sleep throws «stop»
  assert.equal(sent.length, 2);
});

// Issue #415: only the skill's own first read (`--wake-read`) clears the unread record; any other next run from the thread keeps it.
test('an unrelated huddle next from the Codex thread keeps the unread Player wake; the skill start clears it; then exactly one more wake', async () => {
  const sent = [];
  let round = 0;
  const h = mk({
    sleep: async () => {
      round += 1;
      if (round === 6) throw new Error('stop');
      if (round === 3) assert.equal(await run(['next', '--json'], h.ctx), 0); // unrelated check of the board
      if (round === 5) assert.equal(await run(['next', '--json', '--wake-read'], h.ctx), 0); // the skill starts from the wake
      h.world.issue({ number: 300 + round, title: `New ${round}`, body: body(1, [`f${round}.mjs`]), assignees: ['ana'], labels: ['assigned'] });
    },
  });
  h.ctx.codexQueue = (thread, message) => { sent.push({ thread, message }); return { queued: true, resumed: false }; };
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  await run(['next', '--wait', '--codex-thread', 'P1'], h.ctx);
  assert.equal(round, 6);
  assert.equal(sent.length, 2, 'one wake kept unread through the unrelated next (rounds 1 to 5), one after the skill start');
});

// Issue #438: a watch bound to a closed chat or to an older plugin version never keeps the watch.
const NOW = Date.parse('2026-11-21T12:00:00Z');
const GONE = 'failed to queue session message: thread/queue/add failed: failed to read thread: invalid thread-store request: no rollout found for thread id 01a21dcc-30';
const FAILED_BEAT = { at: NOW - 60000, every: 120, lastError: 'could not queue the message into the Codex session (no rollout found for thread id x); trying again next round', errorAt: NOW - 1000 };

test('#438: the Player watch stops and frees the watch when its Codex chat is gone, and huddle status says so', async () => {
  const sent = [];
  const h = mk({ rounds: 5 });
  Object.assign(h.ctx, { pid: 101, isAlive: () => true, codexQueue: (thread, message) => { sent.push(thread); return { queued: false, resumed: false, error: GONE }; } });
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  assert.equal(await run(['next', '--wait', '--codex-thread', 'P1'], h.ctx), 0);
  assert.equal(sent.length, 1, 'one failed delivery to a gone thread ends it');
  assert.equal(h.slept.length, 0);
  assert.equal(h.ctx.readFile(playerFiles(h.ctx, 'codex').owner), '', 'the watch is free');
  h.out.length = 0;
  await run(['status'], h.ctx);
  assert.match(h.text(), /player watch: stopped: its Codex chat is gone/);
});

test('#438: the same delivery error twice in a row also stops the watch', async () => {
  const sent = [];
  const h = mk({ rounds: 5 });
  Object.assign(h.ctx, { pid: 101, isAlive: () => true, codexQueue: (thread) => { sent.push(thread); return { queued: false, resumed: false, error: 'codex queue ended with 1' }; } });
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  assert.equal(await run(['next', '--wait', '--codex-thread', 'P1'], h.ctx), 0);
  assert.equal(sent.length, 2);
  assert.equal(h.ctx.readFile(playerFiles(h.ctx, 'codex').owner), '');
});

test('#438: a new session takes over, with no question, a Player watch whose last delivery failed; a healthy owner is still respected', async () => {
  const a = mk({ setup: () => {} });
  Object.assign(a.ctx, { pid: 100, isAlive: () => true });
  const files = labelsFiles(a.ctx);
  a.ctx.writeFile(files.playerOwner, JSON.stringify({ run: 'r1', pid: 100, at: NOW - 60000, tool: 'codex', session: 'P1' }));
  a.ctx.writeFile(files.playerBeat, JSON.stringify(FAILED_BEAT));
  const b = mk({ setup: () => {}, session: { tool: 'codex', id: 'P2' } });
  Object.assign(b.ctx, { pid: 200, isAlive: () => true, startDetached: () => 201, readFile: a.ctx.readFile, writeFile: a.ctx.writeFile });
  assert.equal(await run(['role', 'player'], b.ctx), 0);
  assert.equal(await run(['next', '--wait', '--codex'], b.ctx), 0);
  assert.equal(JSON.parse(a.ctx.readFile(files.playerOwner)).session, 'P2');
  const c = mk({ setup: () => {}, session: { tool: 'codex', id: 'P3' } });
  Object.assign(c.ctx, { pid: 300, isAlive: () => true, startDetached: () => 301, readFile: a.ctx.readFile, writeFile: a.ctx.writeFile });
  assert.equal(await run(['role', 'player'], c.ctx), 0);
  assert.equal(await run(['next', '--wait', '--codex'], c.ctx), 1, 'the new owner beats fine: it holds the watch');
  assert.match(c.text(), /already runs in Codex \(another session\)/);
});

test('#438: a Player watch that sees a newer installed version exits at its next round, frees the watch and status names the versions', async () => {
  const h = mk({ rounds: 5 });
  Object.assign(h.ctx, { pid: 101, isAlive: () => true, pluginRoot: '/plugin', latestInstalledVersion: () => '1.0.8', codexQueue: () => assert.fail('no round runs') });
  h.ctx.writeFile('/plugin/.claude-plugin/plugin.json', JSON.stringify({ version: '1.0.6' }));
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  assert.equal(await run(['next', '--wait', '--codex-thread', 'P1'], h.ctx), 0);
  assert.equal(h.slept.length, 0);
  assert.equal(h.ctx.readFile(playerFiles(h.ctx, 'codex').owner), '');
  h.out.length = 0;
  await run(['status'], h.ctx);
  assert.match(h.text(), /player watch: stopped: a newer Huddle is installed \(it ran 1\.0\.6, installed is 1\.0\.8\)/);
});

test('#445: a session on an older version than the installed one gets the reload line once, and the watch does not loop', async () => {
  const h = mk({ rounds: 5 });
  Object.assign(h.ctx, { pid: 101, isAlive: () => true, pluginRoot: '/plugin', latestInstalledVersion: () => '1.0.8', codexQueue: () => assert.fail('no round runs') });
  h.ctx.writeFile('/plugin/.claude-plugin/plugin.json', JSON.stringify({ version: '1.0.6' }));
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  h.out.length = 0;
  assert.equal(await run(['next', '--wait'], h.ctx), 0);
  const line = 'Huddle 1.0.8 is installed; this session still runs 1.0.6. Run /reload-plugins (Claude Code) or open a new Codex chat, then start the watch again.';
  assert.equal(h.text().split(line).length - 1, 1, 'the reload line is said exactly once');
  assert.equal(h.slept.length, 0, 'no round and no waiting: the loop ends at once');
});

test('#438: a running Player watch shows the version it runs in huddle status', async () => {
  let shown = '';
  const h = mk({ setup: () => {}, sleep: async () => { h.out.length = 0; await run(['status'], h.ctx); shown = h.text(); throw new Error('stop'); } });
  Object.assign(h.ctx, { pluginRoot: '/plugin' });
  h.ctx.writeFile('/plugin/.claude-plugin/plugin.json', JSON.stringify({ version: '1.0.8' }));
  assert.equal(await run(['role', 'player'], h.ctx), 0);
  await run(['next', '--wait'], h.ctx).catch(() => {});
  assert.match(shown, /player watch: on, last check .*\(version 1\.0\.8\)/);
});
