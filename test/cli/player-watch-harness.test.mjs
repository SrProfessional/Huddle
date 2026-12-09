// Issue #502: one Player watch per harness. A Claude Code session and a Codex chat of the same Player, on one machine and repo, with fakes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, labelsFiles, playerFiles } from '../../lib/cli/run.mjs';
import { harness } from './harness.mjs';

const T0 = Date.parse('2026-12-08T12:00:00Z');
const MIN = 60 * 1000;
const body = (effort, files, harnesses) => `## Depends on\n\n- None\n\n## Effort\n\n${effort}\n\n## Allowed files\n\n${files.map((f) => `- \`${f}\``).join('\n')}\n${harnesses ? `\n## Required harness\n\n${harnesses.map((h) => `- ${h}`).join('\n')}\n` : ''}`;
const add = (world, number, { harnesses, effort = 1, labels = ['assigned'], ...extra } = {}) => world.issue({ number, title: `Issue ${number}`, body: body(effort, [`f${number}.mjs`], harnesses), assignees: ['ana'], labels, ...extra });
const request = (id) => ({ id, author: 'SrProfessional', body: '## Prompt for Claude Code\n\n```text\nFix it.\n```', createdAt: '2026-12-08T10:00:00Z' });

/** One machine and one repo: a shared disk, clock and board, and any number of sessions on it. */
function machine(setup = () => {}) {
  const hooks = {}; // `reading`: runs once, while a command reads the board
  const base = harness({ setup, wrap: (a) => ({ ...a, me: async () => 'ana', listOpenIssues: async (...args) => { const hook = hooks.reading; delete hooks.reading; await hook?.(); return a.listOpenIssues(...args); } }) });
  const clock = { t: T0 };
  let pid = 100;
  const dead = new Set();
  const session = async (tool, id = tool) => {
    pid += 1;
    const out = [];
    const ctx = {
      ...base.ctx, out: (s) => out.push(s), sharedDir: '/home/.huddle', updateCachePath: '/data/u.json',
      session: { tool, id }, codexThread: tool === 'codex' ? id : null, pid, now: () => clock.t, isAlive: (p) => !dead.has(p),
      createExclusive: (p, text) => { if (base.ctx.readFile(p)) return false; base.ctx.writeFile(p, text); return true; },
      removeFile: (p) => base.ctx.writeFile(p, ''),
      sleep: async () => { throw new Error('stop'); },
    };
    const s = {
      ctx, out, tool, text: () => out.join('\n'),
      cmd: async (...argv) => { out.length = 0; return run(argv, ctx); },
      next: async () => { assert.equal(await s.cmd('next', '--json'), 0); return JSON.parse(s.text()); },
      /** Puts the watch on, as a live process that has beaten once, without running its loop. */
      watch: (since = clock.t) => {
        const files = playerFiles(ctx, tool);
        ctx.writeFile(files.owner, JSON.stringify({ run: `r-${id}`, pid: ctx.pid, at: clock.t, since, tool, session: id }));
        ctx.writeFile(files.beat, JSON.stringify({ at: clock.t, every: 120 }));
      },
      stop: () => { dead.add(ctx.pid); },
      /** As a watch that has run since `since` and just woke this session: its next round keeps that seniority. */
      ranSince: (since) => ctx.writeFile(playerFiles(ctx, tool).woke, JSON.stringify({ at: clock.t, since })),
      /** Runs one round of `next --wait`: what it was told, or null. */
      round: async (...extra) => {
        out.length = 0;
        try { await run(['next', '--wait', ...extra], ctx); } catch (e) { if (e.message !== 'stop') throw e; }
        return out.length ? JSON.parse(out.join('\n')).actionable ?? null : null;
      },
    };
    assert.equal(await s.cmd('role', 'player'), 0);
    return s;
  };
  return { world: base.world, clock, session, base, hooks };
}
const starts = (r) => (r?.start ?? []).map((x) => x.issue);
const resumes = (r) => (r?.resume ?? []).map((x) => x.issue);

test('a Claude Code session and a Codex chat each keep a Player watch; a second session of the same harness is refused', async () => {
  const m = machine();
  const claude = await m.session('claude', 'C1');
  const codex = await m.session('codex', 'X1');
  let inside = null;
  claude.ctx.sleep = async () => {
    codex.ctx.startDetached = () => 900;
    assert.equal(await codex.cmd('next', '--wait', '--codex'), 0, codex.text());
    const second = await m.session('claude', 'C2');
    assert.equal(await second.cmd('next', '--wait'), 1);
    assert.match(second.text(), /already runs in Claude Code \(another session\)/);
    const other = await m.session('codex', 'X2');
    assert.equal(await other.cmd('next', '--wait'), 1);
    assert.match(other.text(), /already runs in Codex \(another session\)/);
    inside = true;
    throw new Error('stop');
  };
  await claude.round();
  assert.equal(inside, true);
});

test('an Issue that requires a harness is told only to that harness\'s watch', async () => {
  const m = machine((w) => add(w, 10, { harnesses: ['Codex'] }));
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  claude.watch(T0 - 10 * MIN);
  codex.watch(T0 - MIN);
  assert.deepEqual(starts(await codex.next()), [10]);
  const seen = await claude.next();
  assert.deepEqual(seen.start, []);
  assert.deepEqual(seen.otherHarness.map((x) => [x.issue, x.to]), [[10, 'codex']]);
  assert.match(seen.wait.find((w) => w.issue === 10).why, /waits for Codex/);
});

test('with no watch of the required harness nobody is woken, and next and status say which harness it waits for', async () => {
  const m = machine((w) => add(w, 10, { harnesses: ['Codex'] }));
  const claude = await m.session('claude');
  assert.equal(await claude.round(), null);
  assert.equal(await claude.cmd('next'), 0);
  assert.match(claude.text(), /#10 .*waits for Codex: no Codex Player watch is running here/);
  assert.equal(await claude.cmd('status'), 0);
  assert.match(claude.text(), /waits for a harness: #10 for Codex/);
  const codex = await m.session('codex');
  codex.watch();
  assert.equal(await claude.cmd('status'), 0);
  assert.doesNotMatch(claude.text(), /waits for a harness/);
});

test('an Issue that does not fit the running harnesses takes no room from one that does', async () => {
  const m = machine((w) => { add(w, 10, { harnesses: ['Codex'], effort: 3 }); add(w, 11, { effort: 3 }); });
  m.base.ctx.writeFile('/repo/huddle.json', JSON.stringify({ ...JSON.parse(m.base.huddleJson()), capacity: 3 }));
  const claude = await m.session('claude');
  claude.watch();
  assert.deepEqual(starts(await claude.next()), [11]);
});

test('an Issue any harness may build is told to exactly one watch, the longest running, and to the other when it stops', async () => {
  const m = machine((w) => add(w, 20));
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  codex.watch(T0 - 10 * MIN);
  claude.watch(T0 - MIN);
  assert.deepEqual(starts(await codex.next()), [20]);
  assert.deepEqual(starts(await claude.next()), []);
  codex.stop();
  assert.deepEqual(starts(await claude.next()), [20]);
  assert.deepEqual(starts(await claude.round()), [20]);
});

test('both watches never report the same start or resume in the same round', async () => {
  const m = machine((w) => {
    add(w, 20);
    add(w, 21, { harnesses: ['Codex'] });
    add(w, 22, { labels: ['changes requested from Coach'], reviews: [220] });
    w.review({ number: 220 });
    w.comment(220, request(9001));
  });
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  claude.ranSince(T0 - 10 * MIN);
  codex.watch(T0 - MIN);
  const a = await claude.round();
  const b = await codex.round('--codex-thread', 'codex');
  assert.deepEqual([starts(a), resumes(a)], [[20], [22]]);
  assert.deepEqual(codex.out.length ? [starts(b), resumes(b)] : null, [[21], []]);
});

test('a watch that ended to wake its session keeps its place until it is started again, so the other is not told the same Issue', async () => {
  const m = machine((w) => add(w, 20));
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  codex.watch(T0 - MIN);
  const files = playerFiles(claude.ctx, 'claude');
  claude.ctx.writeFile(files.woke, JSON.stringify({ at: T0, since: T0 - 10 * MIN }));
  assert.deepEqual(starts(await codex.next()), []);
  assert.deepEqual(starts(await claude.round()), [20]);
  assert.equal(JSON.parse(claude.ctx.readFile(files.woke)).since, T0 - 10 * MIN, 'the new run keeps its seniority');
  assert.deepEqual(starts(await codex.next()), []);
  m.clock.t += 11 * MIN;
  codex.watch(T0 - MIN);
  assert.deepEqual(starts(await codex.next()), [20], 'a session that never started its watch again counts as stopped');
});

test('a Coach request goes to the harness that was working on the Issue here; with that watch off, to the other, never to one the Issue forbids', async () => {
  const m = machine((w) => {
    add(w, 30, { labels: ['changes requested from Coach'], reviews: [300] });
    add(w, 31, { harnesses: ['Claude Code'], labels: ['changes requested from Coach'], reviews: [310] });
    for (const [pr, id] of [[300, 1], [310, 2]]) { w.review({ number: pr }); w.comment(pr, request(id)); }
  });
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  claude.watch(T0 - 10 * MIN);
  codex.watch(T0 - MIN);
  codex.ctx.writeFile(labelsFiles(codex.ctx).builders, JSON.stringify({ 30: { tool: 'codex', at: T0 }, 31: { tool: 'codex', at: T0 } }));
  assert.deepEqual(resumes(await codex.next()), [30]);
  assert.deepEqual(resumes(await claude.next()), [31]);
  codex.stop();
  assert.deepEqual(resumes(await claude.next()), [30, 31]);
  claude.stop();
  const again = await m.session('codex', 'X2');
  again.watch();
  assert.deepEqual(resumes(await again.next()), [30]);
});

test('labels --started remembers the harness that builds the Issue, also after a stop for a decision', async () => {
  const m = machine((w) => add(w, 40));
  const codex = await m.session('codex');
  assert.equal(await codex.cmd('labels', '--issue', '40', '--started'), 0, codex.text());
  assert.equal(await codex.cmd('labels', '--issue', '40', '--needs-decision'), 0, codex.text());
  assert.equal(JSON.parse(codex.ctx.readFile(labelsFiles(codex.ctx).builders))['40'].tool, 'codex');
});

test('the capacity is one total for the Player, shared by both', async () => {
  const m = machine((w) => { add(w, 50, { effort: 3, labels: ['in progress'] }); add(w, 51, { effort: 3, harnesses: ['Codex'] }); });
  m.base.ctx.writeFile('/repo/huddle.json', JSON.stringify({ ...JSON.parse(m.base.huddleJson()), capacity: 5 }));
  const codex = await m.session('codex');
  codex.watch();
  const r = await codex.next();
  assert.equal(r.used, 3);
  assert.deepEqual(r.start, []);
  assert.match(r.wait.find((w) => w.issue === 51).why, /no room/);
});

test('status shows one «player watch» line per harness, and --wait-off stops only the watch of the harness that runs it', async () => {
  const m = machine();
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  claude.watch();
  codex.watch();
  assert.equal(await claude.cmd('status'), 0);
  const lines = claude.text().split('\n').filter((l) => l.includes('player watch'));
  assert.equal(lines.length, 2, claude.text());
  assert.match(lines[0], /player watch: on, last check .*, in Claude Code/);
  assert.match(lines[1], /player watch: on, last check .*, in Codex/);
  assert.equal(await codex.cmd('next', '--wait-off'), 0);
  assert.equal(JSON.parse(codex.ctx.readFile(playerFiles(codex.ctx, 'codex').owner)).stopped, true);
  assert.equal(JSON.parse(codex.ctx.readFile(playerFiles(codex.ctx, 'claude').owner)).stopped, undefined);
  assert.equal(await claude.cmd('status'), 0);
  assert.equal(claude.text().split('\n').filter((l) => l.includes('player watch')).length, 1);
});

test('a watch started before this change keeps working as the watch of its own harness', async () => {
  const m = machine((w) => { add(w, 60); add(w, 61, { harnesses: ['Codex'] }); });
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  const old = labelsFiles(codex.ctx);
  codex.ctx.writeFile(old.playerOwner, JSON.stringify({ run: 'old', pid: codex.ctx.pid, at: T0 - 10 * MIN, tool: 'codex', session: 'codex' }));
  codex.ctx.writeFile(old.playerBeat, JSON.stringify({ at: T0, every: 120 }));
  assert.equal(playerFiles(codex.ctx, 'codex').owner, old.playerOwner);
  assert.notEqual(playerFiles(codex.ctx, 'claude').owner, old.playerOwner);
  assert.deepEqual(starts(await claude.next()), []);
  assert.deepEqual(starts(await codex.next()), [60, 61]);
  const second = await m.session('codex', 'X2');
  assert.equal(await second.cmd('next', '--wait'), 1);
  assert.equal(await claude.cmd('status'), 0);
  assert.match(claude.text(), /player watch: on, last check .*, in Codex/);
  assert.equal(await codex.cmd('next', '--wait-off'), 0);
  assert.equal(JSON.parse(codex.ctx.readFile(old.playerOwner)).stopped, true);
});

test('a finished Issue and a stalled flow are told to one watch only', async () => {
  const m = machine((w) => add(w, 70, { harnesses: ['Codex'], labels: ['in progress'] }));
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  codex.watch();
  let rounds = 0;
  claude.ctx.sleep = async () => {
    rounds += 1;
    if (rounds === 1) add(m.world, 70, { harnesses: ['Codex'], state: 'merged' });
    else throw new Error('stop');
  };
  assert.equal(await claude.round(), null);
  assert.equal(rounds, 2);
});

test('take by number is not routed: an interrupted Issue can be taken by either harness, as today', async () => {
  const m = machine((w) => add(w, 80, { labels: ['in progress'] }));
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  codex.watch();
  claude.ctx.git = (args) => (args[0] === 'log' ? String((T0 - 60 * MIN) / 1000) : args[0] === 'rev-list' ? '1' : args[0] === 'rev-parse' ? 'abc' : '');
  m.world.issue({ number: 80, title: 'Issue 80', body: `${body(1, ['f80.mjs'])}\n## Branch\n\n\`eighty\`\n`, assignees: ['ana'], labels: ['in progress'] });
  assert.equal(await claude.cmd('take', '80'), 0);
  assert.match(claude.text(), /Issue #80 was interrupted/);
});

test('with no watch on yet, only the first harness to run next is offered an Issue, and it keeps that place for its watch', async () => {
  const m = machine((w) => { add(w, 20); add(w, 21, { harnesses: ['Codex'] }); });
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  assert.deepEqual(starts(await claude.next()), [20]);
  const second = await codex.next();
  assert.deepEqual(starts(second), [21]);
  assert.match(second.wait.find((w) => w.issue === 20).why, /waits for Claude Code/);
  m.clock.t += 2 * MIN;
  assert.deepEqual(starts(await claude.next()), [20]);
  assert.deepEqual(JSON.parse(claude.ctx.readFile(playerFiles(claude.ctx, 'claude').woke)), { at: T0 + 2 * MIN, since: T0 });
  m.clock.t += 11 * MIN;
  assert.deepEqual(starts(await codex.next()), [20, 21], 'a session that never started its watch gives the place up');
});

test('the same holds for a resume, and neither a run with no session id nor one with nothing offered takes a place', async () => {
  const m = machine((w) => {
    add(w, 22, { labels: ['changes requested from Coach'], reviews: [220] });
    w.review({ number: 220 });
    w.comment(220, request(9001));
  });
  const terminal = await m.session('claude');
  terminal.ctx.session = { tool: 'claude', id: null };
  assert.deepEqual(resumes(await terminal.next()), [22]);
  assert.equal(terminal.ctx.readFile(playerFiles(terminal.ctx, 'claude').woke), null);
  const codex = await m.session('codex');
  const claude = await m.session('claude');
  assert.deepEqual(resumes(await codex.next()), [22]);
  assert.deepEqual(resumes(await claude.next()), []);
  assert.equal(claude.ctx.readFile(playerFiles(claude.ctx, 'claude').woke), null);
});

// Issue #505: the timing cases between the two watches.
const capacity = (m, points) => m.base.ctx.writeFile('/repo/huddle.json', JSON.stringify({ ...JSON.parse(m.base.huddleJson()), capacity: points }));

test('with a Claude Code watch on and a Codex chat with no watch yet, the two next runs never offer more than the capacity (#505)', async () => {
  for (const order of [['claude', 'codex'], ['codex', 'claude']]) {
    const m = machine((w) => { add(w, 10, { harnesses: ['Codex'], effort: 3 }); add(w, 20, { effort: 3 }); });
    capacity(m, 3);
    const s = { claude: await m.session('claude'), codex: await m.session('codex') };
    s.claude.watch(T0 - 10 * MIN);
    const offered = [];
    for (const tool of order) offered.push(...starts(await s[tool].next()));
    assert.equal(offered.length, 1, `${order.join(' then ')}: ${offered}`);
  }
});

test('after the computer sleeps, with both heartbeats stale, the two watches are never both offered the same Issue (#505)', async () => {
  const m = machine((w) => add(w, 20));
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  codex.watch(T0 - 10 * MIN);
  claude.watch(T0 - MIN);
  m.clock.t += 60 * MIN;
  assert.deepEqual(starts(await claude.round('--run', 'r-claude')), [20]);
  assert.equal(await codex.round('--run', 'r-codex'), null);
});

test('after a short sleep, what a watch was just told is not offered to the other while its process lives (#505)', async () => {
  const m = machine((w) => add(w, 20));
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  codex.watch(T0 - 10 * MIN);
  claude.watch(T0 - MIN);
  assert.deepEqual(starts(await codex.next()), [20]);
  m.clock.t += 6 * MIN;
  const seen = await claude.next();
  assert.deepEqual(starts(seen), []);
  assert.deepEqual(seen.otherHarness.map((x) => [x.issue, x.to]), [[20, 'codex']]);
  assert.equal(seen.stalled, null);
  codex.stop();
  assert.deepEqual(starts(await claude.next()), [20], 'a watch whose process is gone hands it over at once');
});

test('--wait-off gives up what its harness was offered (#505)', async () => {
  const m = machine((w) => add(w, 20));
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  codex.watch();
  assert.deepEqual(starts(await codex.next()), [20]);
  assert.equal(await codex.cmd('next', '--wait-off'), 0);
  assert.deepEqual(starts(await claude.next()), [20]);
});

test('two next runs at the same instant with no watch on are never both offered the same Issue (#505)', async () => {
  const m = machine((w) => add(w, 20));
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  const both = await Promise.all([claude.next(), codex.next()]);
  assert.deepEqual(both.flatMap(starts), [20]);
});

test('a next run waits for the one that is deciding in another process, and offers nothing when it never finishes (#505)', async () => {
  const m = machine((w) => add(w, 20));
  const claude = await m.session('claude');
  const lock = `${labelsFiles(claude.ctx).playerLock}.route`;
  claude.ctx.writeFile(lock, JSON.stringify({ pid: 999, at: T0 }));
  let waited = 0;
  claude.ctx.sleep = async () => {
    waited += 1;
    const files = playerFiles(claude.ctx, 'codex');
    claude.ctx.writeFile(files.woke, JSON.stringify({ at: T0, since: T0 }));
    claude.ctx.writeFile(files.offered, JSON.stringify({ at: T0, issues: [20] }));
    claude.ctx.writeFile(lock, '');
  };
  assert.deepEqual(starts(await claude.next()), []);
  assert.equal(waited, 1);
  claude.ctx.writeFile(lock, JSON.stringify({ pid: 999, at: T0 }));
  claude.ctx.sleep = async () => {};
  claude.ctx.err = (s) => claude.out.push(s);
  assert.equal(await claude.cmd('next', '--json').catch((e) => { claude.out.push(e.message); return 1; }), 1);
  assert.match(claude.text(), /another huddle next is deciding/);
});

test('a look from a Coach chat holds no place (#505)', async () => {
  const m = machine((w) => add(w, 20));
  m.base.ctx.writeFile('/repo/huddle.json', JSON.stringify({ ...JSON.parse(m.base.huddleJson()), ai_manager: 'ana' }));
  const coach = await m.session('claude', 'C1');
  assert.equal(await coach.cmd('role', 'coach'), 0, coach.text());
  assert.deepEqual(starts(await coach.next()), [20]);
  assert.equal(coach.ctx.readFile(playerFiles(coach.ctx, 'claude').woke), null);
  const codex = await m.session('codex');
  assert.deepEqual(starts(await codex.next()), [20]);
});

// Issue #508: a stopped watch, and locks that cannot be written or were left behind.
const recordsOf = (s) => { const f = playerFiles(s.ctx, s.tool); return [s.ctx.readFile(f.woke) || null, s.ctx.readFile(f.offered) || null]; };
/** What `next --wait-off` of the same harness writes, for the places where a test needs it done at once. */
const waitOffNow = (s) => {
  const f = playerFiles(s.ctx, s.tool);
  s.ctx.writeFile(f.owner, JSON.stringify({ ...JSON.parse(s.ctx.readFile(f.owner)), stopped: true }));
  s.ctx.writeFile(f.woke, '');
  s.ctx.writeFile(f.offered, '');
};
const routeLock = (s) => `${labelsFiles(s.ctx).playerLock}.route`;

test('a round that was running when --wait-off ran records nothing, so the other harness is offered the Issue at once (#508)', async () => {
  const m = machine((w) => add(w, 20));
  const codex = await m.session('codex');
  const claude = await m.session('claude');
  const off = await m.session('codex', 'X-off');
  codex.watch(T0 - 10 * MIN);
  m.hooks.reading = async () => { assert.equal(await off.cmd('next', '--wait-off'), 0, off.text()); };
  assert.equal(await codex.round('--run', 'r-codex'), null);
  assert.deepEqual(recordsOf(codex), [null, null]);
  assert.deepEqual(starts(await claude.next()), [20]);
});

test('nothing stays recorded when --wait-off runs while a round is writing what it offers (#508)', async () => {
  const m = machine((w) => add(w, 20));
  const codex = await m.session('codex');
  codex.watch();
  const write = codex.ctx.writeFile;
  const { offered } = playerFiles(codex.ctx, 'codex');
  let stopped = false;
  codex.ctx.writeFile = (p, text) => {
    if (!stopped && p === offered && text) { stopped = true; waitOffNow(codex); }
    write(p, text);
  };
  await codex.round('--run', 'r-codex');
  assert.equal(stopped, true);
  assert.deepEqual(recordsOf(codex), [null, null]);
});

test('a watch stopped while it tells its session keeps no place (#508)', async () => {
  const m = machine((w) => add(w, 20));
  const claude = await m.session('claude');
  const codex = await m.session('codex');
  claude.watch();
  claude.ctx.out = (text) => { claude.out.push(text); waitOffNow(claude); };
  assert.deepEqual(starts(await claude.round('--run', 'r-claude')), [20]);
  assert.deepEqual(recordsOf(claude), [null, null]);
  assert.deepEqual(starts(await codex.next()), [20]);
});

const denied = () => { throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' }); };

test('next still offers work when the routing lock cannot be created (#508)', async () => {
  const m = machine((w) => add(w, 20));
  const claude = await m.session('claude');
  const write = claude.ctx.writeFile;
  claude.ctx.createExclusive = denied;
  claude.ctx.writeFile = (p, text) => (p.startsWith('/home/.huddle') ? denied() : write(p, text));
  assert.deepEqual(starts(await claude.next()), [20]);
});

test('next still offers work, once, when the routing lock cannot be removed (#508)', async () => {
  const m = machine((w) => add(w, 20, { harnesses: ['Codex'] }));
  const claude = await m.session('claude');
  claude.ctx.removeFile = denied;
  const seen = await claude.next();
  assert.deepEqual(seen.wait.map((w) => w.issue), [20]);
});

test('a run that found the lock stale does not remove the one another run has taken since (#508)', async () => {
  const m = machine((w) => add(w, 20));
  const claude = await m.session('claude');
  const lock = routeLock(claude);
  const fresh = JSON.stringify({ pid: 999, at: T0 });
  claude.ctx.writeFile(lock, JSON.stringify({ pid: 998, at: T0 - MIN }));
  const read = claude.ctx.readFile;
  let taken = false;
  claude.ctx.readFile = (p) => {
    const text = read(p);
    if (!taken && p === lock) { taken = true; claude.ctx.writeFile(lock, fresh); }
    return text;
  };
  let waited = 0;
  claude.ctx.sleep = async () => {
    waited += 1;
    assert.equal(read(lock), fresh, 'the other run still holds its lock');
    const files = playerFiles(claude.ctx, 'codex');
    claude.ctx.writeFile(files.woke, JSON.stringify({ at: T0, since: T0 }));
    claude.ctx.writeFile(files.offered, JSON.stringify({ at: T0, issues: [20] }));
    claude.ctx.writeFile(lock, '');
  };
  assert.deepEqual(starts(await claude.next()), []);
  assert.equal(waited, 1);
});

test('only one run at a time takes a stale lock over, and a takeover left behind does not block it for ever (#508)', async () => {
  const m = machine((w) => add(w, 20));
  const claude = await m.session('claude');
  const lock = routeLock(claude);
  const stale = JSON.stringify({ pid: 998, at: T0 - MIN });
  claude.ctx.writeFile(lock, stale);
  claude.ctx.writeFile(`${lock}.take`, JSON.stringify({ pid: 999, at: T0 }));
  claude.ctx.sleep = async () => {};
  claude.ctx.err = (s) => claude.out.push(s);
  assert.equal(await claude.cmd('next', '--json').catch((e) => { claude.out.push(e.message); return 1; }), 1);
  assert.equal(claude.ctx.readFile(lock), stale, 'the one that is taking it over removes it, nobody else');
  claude.ctx.writeFile(`${lock}.take`, JSON.stringify({ pid: 999, at: T0 - MIN }));
  assert.deepEqual(starts(await claude.next()), [20]);
});

test('a stopped watch whose process died, or from before a restart, no longer keeps its harness from holding what it is offered (#508)', async () => {
  const gone = {
    'the process died': (stopped) => stopped.stop(),
    'the computer restarted and another program has its pid': (stopped, sessions, at) => { for (const s of sessions) s.ctx.bootTime = () => at; },
  };
  for (const [name, end] of Object.entries(gone)) {
    const m = machine((w) => add(w, 20));
    const codex = await m.session('codex');
    codex.watch();
    assert.equal(await codex.cmd('next', '--wait-off'), 0, codex.text());
    m.clock.t += MIN;
    const again = await m.session('codex', 'X2');
    const claude = await m.session('claude');
    end(codex, [again, claude], m.clock.t - 1);
    assert.deepEqual(starts(await again.next()), [20], name);
    assert.deepEqual(starts(await claude.next()), [], name);
  }
});

// Issue #513: the two harnesses share one lock, so a watch that starts while the other is starting waits for it.
const playerLock = (s) => labelsFiles(s.ctx).playerLock;
const heldBy = (s, tool) => s.ctx.writeFile(playerLock(s), JSON.stringify({ pid: 999, at: T0, tool }));
/** A command of `tool` holds the Player lock; it lets go at the first wait, after doing `meanwhile`. Later waits end the round. */
function heldOnce(s, tool, meanwhile = () => {}) {
  heldBy(s, tool);
  const waits = [];
  s.ctx.sleep = async (ms) => {
    waits.push(ms);
    if (waits.length > 1) throw new Error('stop');
    meanwhile();
    s.ctx.writeFile(playerLock(s), '');
  };
  return waits;
}
const ownerOf = (s) => JSON.parse(s.ctx.readFile(playerFiles(s.ctx, s.tool).owner) || 'null');

test('two Player watches of different harnesses started at the same instant both end up on (#513)', async () => {
  const m = machine();
  const codex = await m.session('codex');
  const claude = await m.session('claude');
  codex.ctx.startDetached = () => 900;
  heldOnce(codex, 'claude');
  assert.equal(await codex.cmd('next', '--wait', '--codex'), 0, codex.text());
  assert.equal(ownerOf(codex).pid, 900);

  let on = null;
  heldBy(claude, 'codex');
  claude.ctx.sleep = async () => {
    if (claude.ctx.readFile(playerLock(claude))) { claude.ctx.writeFile(playerLock(claude), ''); return; }
    on = [ownerOf(claude)?.pid, ownerOf(codex)?.pid];
    throw new Error('stop');
  };
  await claude.round();
  assert.deepEqual(on, [claude.ctx.pid, 900], claude.text());
});

test('a second watch of the same harness is still refused, at once or after the other harness lets go (#513)', async () => {
  const m = machine();
  const first = await m.session('claude', 'C1');
  const second = await m.session('claude', 'C2');
  const none = heldOnce(second, 'claude');
  assert.equal(await second.cmd('next', '--wait'), 1);
  assert.match(second.text(), /being started by another command right now/);
  assert.equal(none.length, 0);
  const waits = heldOnce(second, 'codex', () => first.watch());
  assert.equal(await second.cmd('next', '--wait'), 1);
  assert.match(second.text(), /already runs in Claude Code \(another session\)/);
  assert.equal(waits.length, 1);
  assert.equal(ownerOf(first).session, 'C1');
});

test('a watch whose lock is never released gives up after a short wait (#513)', async () => {
  const m = machine();
  const claude = await m.session('claude');
  heldBy(claude, 'codex');
  let waited = 0;
  claude.ctx.sleep = async (ms) => { waited += ms; };
  assert.equal(await claude.cmd('next', '--wait'), 1);
  assert.match(claude.text(), /being started by another command right now/);
  assert.equal(waited, 2000);
});

test('the Codex launcher and its child wait for the lock the other harness holds (#513)', async () => {
  const m = machine();
  const codex = await m.session('codex');
  // The other harness takes the lock just after the claim, before the launcher hands the run to its child.
  const waits = heldOnce(codex, 'claude');
  codex.ctx.writeFile(playerLock(codex), '');
  codex.ctx.startDetached = () => { heldBy(codex, 'claude'); return 900; };
  assert.equal(await codex.cmd('next', '--wait', '--codex'), 0, codex.text());
  assert.equal(ownerOf(codex).pid, 900);
  assert.equal(waits.length, 1);

  // And again when the child adopts the run.
  const { run: id } = ownerOf(codex);
  let on = null;
  heldBy(codex, 'claude');
  codex.ctx.sleep = async () => {
    if (codex.ctx.readFile(playerLock(codex))) { codex.ctx.writeFile(playerLock(codex), ''); return; }
    on = ownerOf(codex)?.pid;
    throw new Error('stop');
  };
  await codex.round('--run', id);
  assert.equal(on, codex.ctx.pid, codex.text());
});
