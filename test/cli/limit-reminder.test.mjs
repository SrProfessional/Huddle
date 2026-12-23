// Issue #572, docs/design.md §24: every session of a Coach, a Player or Both is told the number of subagents at once and that asking is enough to change it, the
// question is asked once per computer, and work that waits only for room is said with the number. The computer, the shared folder and the tools' settings files are faked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../../lib/cli/run.mjs';
import { harness, request, CONFIG, GITLAB_CONFIG } from './harness.mjs';

const BIN = fileURLToPath(new URL('../../bin/huddle', import.meta.url));
const COACH = 'SrProfessional';
const GIB = 1024 ** 3;
const T0 = Date.parse('2026-12-23T12:00:00Z');
const body = (file) => `## Depends on\n\n- None\n\n## Allowed files\n\n- \`${file}\`\n`;
const disk = (gb) => ({ bsize: 4096, blocks: 60_000_000, bavail: (gb * 1e9) / 4096 });

/** A session of `me` on a computer with 10 cores and 16 GB, where 5 is the recommended number. */
function session({ tool = 'claude', me = 'ana', role, limit, pc = {}, setup, gitlab = false, config = {}, rounds = [] } = {}) {
  const state = { me, free: 200, load: 1, available: 8 * GIB, t: T0, ...pc };
  let n = 0;
  const h = harness({
    gitlab, setup, config: { ...(gitlab ? GITLAB_CONFIG : CONFIG), assignees: ['ana', COACH], max_open_per_person: 50, language: 'es', ...config },
    wrap: (a) => ({ ...a, me: async () => { if (state.me === null) throw new Error('offline'); return state.me; } }),
    sleep: async () => { const next = rounds[n]; n += 1; if (!next) throw new Error('stop'); await next(h, state); },
  });
  Object.assign(h.ctx, {
    tool, session: { tool, id: 'S1' }, sharedDir: '/home/.huddle', pluginRoot: '/plugin', updateCachePath: '/home/.huddle/u.json', tempRoot: '/tmp',
    now: () => new Date(state.t), replaceFile: h.ctx.writeFile, hardware: () => ({ cores: 10, memory: 16 * GIB }),
    statfs: () => disk(state.free), loadAverage: () => [state.load, 0, 0], availableMemory: () => state.available,
  });
  if (limit !== undefined) h.ctx.writeFile('/home/.huddle/limit.json', JSON.stringify({ limit }));
  const cli = async (...args) => { h.out.length = 0; h.err.length = 0; const code = await run(args, h.ctx); return { code, out: h.text(), err: h.errText() }; };
  const start = async () => {
    if (role) assert.equal((await cli('role', role)).code, 0);
    const { out } = await cli('hook');
    return out ? JSON.parse(out).hookSpecificOutput?.additionalContext ?? '' : '';
  };
  return { ...h, state, cli, start, json: async (...args) => JSON.parse((await cli(...args, '--json')).out) };
}
/** The line for the person, from what the session start gives. */
const lineOf = (context) => /say this one line[^\n]*?: «(Huddle: .*)»$/m.exec(context)?.[1] ?? null;

// --- the reminder ----------------------------------------------------------------------------------------------------------------------

for (const tool of ['claude', 'codex']) {
  for (const [role, me] of [['coach', COACH], ['player', 'ana'], ['both', COACH]]) {
    test(`[${tool}] a ${role} session is told the number, that asking changes it and what a high number does, in one line`, async () => {
      const context = await session({ tool, role, me, limit: 3 }).start();
      assert.equal(lineOf(context), 'Huddle: up to 3 subagents work at once on Issues and, apart, up to 3 on reviews, in each repo. You can change it any time just by asking (for example «use 8 at once»); a high number runs many subagents, which can slow the computer and fill its disk.');
      assert.match(context, /say this one line to the person in Spanish/);
      assert.match(context, /unless you already said it in this session/);
    });
  }

  test(`[${tool}] a new session with no role yet has the line too, and so has every later start`, async () => {
    const h = session({ tool, limit: 3 });
    for (let i = 0; i < 3; i++) assert.match(lineOf(await h.start()), /up to 3 subagents/);
  });
}

test('the line comes also when the Coach left a request, and when the login cannot be read in a session that has its role', async () => {
  const h = session({ limit: 3, setup: (w) => { w.issue({ number: 5, body: body('a.mjs'), assignees: ['ana'], labels: ['in progress'], reviews: [50] }); w.review({ number: 50 }); w.comment(50, request(300)); } });
  const context = await h.start();
  assert.match(context, /the Coach left requests/);
  assert.match(lineOf(context), /up to 3 subagents/);
  const off = session({ me: null, limit: 3 });
  assert.equal(lineOf(await off.start()), null, 'nobody that Huddle knows as Coach or Player');
  const on = session({ role: 'player', limit: 3 });
  await on.start();
  on.state.me = null;
  assert.match(lineOf(JSON.parse((await on.cli('hook')).out).hookSpecificOutput.additionalContext), /up to 3 subagents/);
});

test('someone who is neither the Coach nor a Player is told nothing', async () => {
  assert.equal(lineOf(await session({ me: 'visitor', limit: 3 }).start()), null);
});

test('the line for one at a time, for no limit, for the recommended number and for 8, whose example is another number', async () => {
  const line = async (limit) => lineOf(await session({ limit }).start());
  assert.match(await line(1), /^Huddle: one subagent at a time works on Issues and, apart, one on reviews, in each repo\. You can change it/);
  assert.match(await line(null), /^Huddle: there is no limit of subagents at once on this computer\. You can set one any time just by asking \(for example «use 8 at once»\)/);
  assert.match(await line(undefined), /up to 5 subagents work at once on Issues and, apart, up to 5 on reviews, in each repo \(the recommended number\)\./);
  assert.match(await line(8), /up to 8 subagents .*«use 10 at once»/);
});

test('an almost full disk and a slow computer are said in the same line', async () => {
  const line = async (pc, limit = 3) => lineOf(await session({ limit, pc }).start());
  assert.match(await line({ free: 3.2 }), /fill its disk\. Only 3\.2 GB of disk is free now, so no new Issue or review starts until there is more room\.$/);
  assert.match(await line({ load: 75 }), /fill its disk\. This computer is slow now: load 75 on 10 cores\.$/);
  assert.match(await line({ free: 0, load: 75 }), /Only less than 0\.1 GB of disk is free now.*This computer is slow now/);
  const h = session({ limit: 3, pc: { free: 3 } });
  await h.cli('limit', '--anyway');
  assert.match(lineOf(await h.start()), /Only 3 GB of disk is free now; new work starts all the same, as you chose\.$/);
});

test('when the tool of the session allows fewer than the number, the same line says it', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'huddle-reminder-'));
  try {
    const files = { codex: path.join(dir, 'config.toml'), claude: path.join(dir, 'settings.json') };
    writeFileSync(files.codex, '[agents]\nmax_threads = 4\n');
    const start = async (tool, limit) => { const h = session({ tool, limit }); h.ctx.capFiles = () => files; h.ctx.claudeVersion = () => assert.fail('the session start starts no process for this'); return lineOf(await h.start()); };
    assert.match(await start('codex'), /Codex itself allows only 4 now; choosing a number raises that too\.$/);
    assert.doesNotMatch(await start('codex', 4), /itself allows/);
    assert.doesNotMatch(await start('claude'), /itself allows/);
    assert.match(await start('claude', 100), /Claude Code itself allows only 64 now/);
    assert.equal(readFileSync(files.codex, 'utf8'), '[agents]\nmax_threads = 4\n', 'only read');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the number never reads like one total for the computer (Issue #579)', async () => {
  for (const limit of [undefined, 1, 3, 8]) assert.doesNotMatch(lineOf(await session({ limit }).start()), /at once on this computer|at a time on this computer/);
});

// --- a session that starts with /clear (Issue #579) ---------------------------------------------------------------------------------------

test('the hook runs once for each way a session starts, /clear too, in both tools', () => {
  const { SessionStart } = JSON.parse(readFileSync(fileURLToPath(new URL('../../hooks/hooks.json', import.meta.url)), 'utf8')).hooks;
  for (const source of ['startup', 'resume', 'clear']) {
    const runs = SessionStart.filter((group) => group.matcher.split('|').includes(source)).flatMap((group) => group.hooks);
    assert.equal(runs.length, 1, source);
  }
});

for (const tool of ['claude', 'codex']) {
  test(`[${tool}] after /clear, which gives the session a new id, the start comes once and brings back nothing that was done`, async () => {
    const h = session({ tool, role: 'coach', me: COACH });
    await h.start();
    await h.cli('queue', '--always');
    await h.cli('limit', '--ask');
    const watchStarts = /start the watch (?:exactly )?as \/huddle-watch does/g;
    assert.equal((await h.start()).match(watchStarts).length, 1);
    await h.cli('queue', '--wait', '300').catch(() => {});
    h.ctx.session = { tool, id: 'S2' };
    const { out } = await h.cli('hook');
    assert.equal(out.trim().split('\n').length, 1, 'one JSON answer');
    const context = JSON.parse(out).hookSpecificOutput.additionalContext;
    assert.equal(context.match(/say this one line/g).length, 1);
    assert.equal(context.match(/this session has no role\. Eligible choices/g).length, 1, 'to Huddle it is a new session: its role is chosen again, when it is needed');
    assert.doesNotMatch(context, /limit --ask/, 'the number is not asked again');
    assert.equal(context.match(watchStarts), null, 'no watch before the role');
    await h.cli('role', '--asked');
    assert.doesNotMatch((JSON.parse((await h.cli('hook')).out)).hookSpecificOutput.additionalContext, /ask once in their language/, 'nor is the role');
    await h.cli('role', 'coach');
    const again = JSON.parse((await h.cli('hook')).out);
    assert.equal((again.hookSpecificOutput?.additionalContext ?? '').match(watchStarts), null, 'the watch that runs is not started twice');
    assert.match(again.systemMessage, /The watch already runs in (?:Claude Code|Codex)/);
  });
}

// --- plain words -----------------------------------------------------------------------------------------------------------------------

test('the session is told to change the number itself, to warn once above twice the recommended one, and what to say when work waits only for room', async () => {
  for (const tool of ['claude', 'codex']) {
    const context = await session({ tool, limit: 3 }).start();
    assert.match(context, /«use 8 at once», «no limit».*run `node "\/plugin\/bin\/huddle" limit <n>` \(or `limit none`\) yourself, at once and with no confirmation/);
    assert.match(context, /Only above 10 \(twice the recommended number\) or with no limit, warn once/);
    assert.match(context, /waits? only for room.*`room: true` in `next --json`, `waitsForRoom` in `queue --json`.*say the number and offer to change it.*[Nn]ever say that there are no Issues available/);
    assert.equal(/outside the sandbox/.test(context), tool === 'codex');
  }
});

// --- the question, once per computer ------------------------------------------------------------------------------------------------------

test('with nothing chosen the first session asks, in the way of its tool, and the work does not wait', async () => {
  for (const [tool, selector] of [['claude', /`AskUserQuestion`/], ['codex', /`request_user_input`.*`request_user_input_async`/]]) {
    const context = await session({ tool }).start();
    assert.match(context, /run `node "\/plugin\/bin\/huddle" limit --ask --json`/);
    assert.match(context, selector);
    assert.match(context, /numbered list.*«Other: tell me what you prefer»/);
    assert.match(context, /goes? on with the recommended number/);
  }
});

test('--ask gives the question of this computer and is remembered: no later session, in any repo or tool, asks it again', async () => {
  const h = session();
  const r = await h.json('limit', '--ask');
  assert.deepEqual([r.limit, r.chosen, r.asked], [5, false, null]);
  assert.deepEqual(r.question.options.map((o) => o.command), ['limit 5', 'limit 10', 'limit none']);
  assert.doesNotMatch(await h.start(), /limit --ask/);
  h.ctx.root = '/other';
  h.ctx.writeFile('/other/huddle.json', h.huddleJson());
  h.ctx.tool = 'codex';
  h.ctx.session = { tool: 'codex', id: 'S2' };
  const context = await h.start();
  assert.doesNotMatch(context, /limit --ask/);
  assert.match(lineOf(context), /up to 5 .*\(the recommended number\)/, 'the reminder goes on');
  assert.equal((await h.json('limit', '--ask')).asked, new Date(T0).toISOString(), 'a second session that asks at the same time sees it');
});

test('any choice, the recommended number too, ends the question; reset leaves nothing chosen and does not ask again by itself', async () => {
  const h = session();
  await h.cli('limit', '5');
  assert.doesNotMatch(await h.start(), /limit --ask/);
  assert.doesNotMatch(lineOf(await h.start()), /recommended/);
  let r = await h.json('limit', '--ask');
  assert.deepEqual([r.chosen, r.question], [true, null]);
  assert.match((await h.cli('limit', '--ask')).out, /already chosen/);
  await h.cli('limit', 'reset');
  r = await h.json('limit', '--ask');
  assert.deepEqual([r.chosen, r.question?.options.length], [false, 3], 'huddle-update may ask');
  assert.doesNotMatch(await h.start(), /limit --ask/);
});

test('--ask in words, and what does not go with it', async () => {
  const h = session();
  const { out } = await h.cli('limit', '--ask');
  assert.match(out, /How many subagents may work at once on this computer\?/);
  assert.match(out, /1\. 5 at once \(Recommended\): .*10 cores.*16 GB of memory.*200 GB of disk.*huddle limit 5/);
  assert.match(out, /4\. Other: tell me what you prefer/);
  assert.equal((await h.cli('limit', '--ask', '3')).code, 2);
  assert.equal(h.ctx.readFile('/home/.huddle/limit.json'), null, 'asking chooses nothing');
});

test('in Codex both commands run outside the sandbox, with the reason; in Claude Code neither text speaks of it', async () => {
  const codex = await session({ tool: 'codex' }).start();
  const why = 'outside the sandbox (approve it when Codex asks: it writes in the home folder)';
  assert.ok(codex.includes(`limit <n>\` (or \`limit none\`) yourself, at once and with no confirmation, ${why}`));
  assert.ok(codex.includes(`limit --ask --json\` ${why}`));
  assert.equal(codex.split(why).length - 1, 2);
  assert.doesNotMatch(await session({ tool: 'claude' }).start(), /sandbox/);
  for (const context of [codex, await session({ tool: 'claude' }).start()]) assert.match(context, /`notRecorded`, do what it says first; ask the person only once/);
});

test('an ask that cannot be recorded still gives the question, says so and what to do next; a recorded one says nothing', async () => {
  for (const code of ['EPERM', 'EACCES', 'EROFS', undefined]) {
    const h = session({ tool: 'codex' });
    const write = h.ctx.replaceFile;
    h.ctx.replaceFile = () => { throw Object.assign(new Error('no'), { code }); };
    const r = await h.json('limit', '--ask');
    assert.equal(r.question.options.length, 3);
    assert.match(r.notRecorded, /^This ask was not recorded.*Before you ask the person, run this command once more with approval \(in Codex, outside the sandbox\) and go by that answer\. If it is not recorded then either, ask the person all the same, only once in this session\.$/);
    const { code: exit, out } = await h.cli('limit', '--ask');
    assert.equal(exit, 0);
    assert.match(out, /^How many subagents[^]*4\. Other[^]*\nThis ask was not recorded/);
    h.ctx.replaceFile = write;
    const again = await h.json('limit', '--ask');
    assert.deepEqual([again.asked, again.question.options.length, 'notRecorded' in again], [null, 3, false], 'the second run is the one that counts: the session asks by it');
    assert.doesNotMatch(await h.start(), /limit --ask/, 'and no later session asks');
    assert.doesNotMatch((await h.cli('limit', '--ask')).out, /not recorded/);
    h.ctx.replaceFile = () => { throw Object.assign(new Error('no'), { code }); };
    assert.equal('notRecorded' in await h.json('limit', '--ask'), false, 'an earlier ask is on record: that is enough');
  }
});

test('a full disk never hides the question, and running it again is not asked for', async () => {
  const h = session();
  h.ctx.replaceFile = () => { throw Object.assign(new Error('full'), { code: 'ENOSPC' }); };
  const r = await h.json('limit', '--ask');
  assert.equal(r.question.options.length, 3);
  assert.match(r.notRecorded, /^This ask was not recorded, because the disk is full.*Ask the person now, only once in this session/);
  assert.doesNotMatch(r.notRecorded, /run this command/);
  await h.cli('limit', '--ask');
  h.ctx.writeFile('/home/.huddle/limit.json', '{"limit":5}');
  assert.equal('notRecorded' in await h.json('limit', '--ask'), false, 'nothing to ask, nothing to record');
});

test('the real command in a home folder that cannot be written says it, and once it can, it is recorded', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
  const base = mkdtempSync(path.join(tmpdir(), 'huddle-ask-'));
  const home = path.join(base, 'home');
  const repo = path.join(base, 'repo');
  try {
    for (const dir of [home, repo]) mkdirSync(dir);
    const env = { PATH: '', HOME: home, CODEX_HOME: path.join(home, '.codex'), CLAUDE_CONFIG_DIR: path.join(home, '.claude'), CODEX_THREAD_ID: 'T1', TMPDIR: base };
    const ask = () => { const r = spawnSync(process.execPath, [BIN, 'limit', '--ask', '--json'], { cwd: repo, env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
    chmodSync(home, 0o500);
    for (let i = 0; i < 2; i++) {
      const r = ask();
      assert.deepEqual([r.asked, r.question.options.length], [null, 3]);
      assert.match(r.notRecorded, /once more with approval/);
    }
    assert.equal(existsSync(path.join(home, '.huddle')), false);
    chmodSync(home, 0o700);
    assert.equal('notRecorded' in ask(), false);
    assert.notEqual(ask().asked, null);
  } finally {
    if (existsSync(home)) chmodSync(home, 0o700);
    rmSync(base, { recursive: true, force: true });
  }
});

// --- the wakes of the Codex watch -----------------------------------------------------------------------------------------------------------

for (const gitlab of [false, true]) {
  test(`[${gitlab ? 'gitlab' : 'github'}] every message of the Coach's Codex watch says «the board changed», also the one that only tells the disk stop`, async () => {
    const review = (w) => { w.issue({ number: 5, title: 'R', body: body('a.mjs'), assignees: ['ana'], labels: ['in review'], reviews: [51] }); w.review({ number: 51, head: 'a1b2c3d' }); };
    const decision = (w) => { w.issue({ number: 47, title: 'D', body: body('b.mjs'), assignees: ['ana'], labels: ['needs decision'] }); w.comment(47, { id: 1, author: 'ana', body: '❓ Decision for the Coach: which?', createdAt: '2026-11-05T09:00:00Z' }); };
    const told = async (setup, free) => {
      const queued = [];
      const h = session({ tool: 'codex', me: COACH, gitlab, setup, pc: { free } });
      h.ctx.codexThread = 'S1';
      h.ctx.codexQueue = (thread, message) => { queued.push(message); return { queued: true, resumed: true }; };
      await h.cli('role', 'coach');
      await h.cli('queue', '--wait', '120', '--codex-thread', 'S1').catch(() => {});
      return queued;
    };
    const stop = await told(review, 3);
    assert.equal(stop.length, 1);
    assert.match(stop[0], /^Huddle's watch: the board changed: only 3 GB of disk is free.*Run \$huddle-watch/);
    assert.doesNotMatch(stop[0], /seen keys/);
    assert.match((await told((w) => { review(w); decision(w); }, 3))[0], /the board changed \(seen keys: #47\): only 3 GB of disk is free/);
    assert.match((await told(review, 50))[0], /the board changed \(seen keys: 51@a1b2c3d\)\. Run/);
  });
}

// --- the skills -------------------------------------------------------------------------------------------------------------------------

const read = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8').replace(/\s+/g, ' ');
const SKILLS = ['huddle-play/SKILL.md', 'huddle-play/parallel.md', 'huddle-watch/SKILL.md', 'huddle-review/SKILL.md', 'huddle-unstick/SKILL.md', 'huddle-setup/SKILL.md', 'huddle-update/SKILL.md'];

test('no skill says that effort points or a capacity hold work back', () => {
  for (const name of SKILLS) assert.doesNotMatch(read(`skills/${name}`), /capacity|points in use|sum of the item's `effort`/i, name);
});

test('the Player and the Coach say the number when work waits only for room, and change it when asked', () => {
  for (const name of SKILLS.slice(0, 3)) {
    const t = read(`skills/${name}`);
    assert.match(t, /only for room/, name);
    assert.match(t, /[Nn]ever say that there are no Issues available|[Nn]ever say that nothing waits/, name);
    assert.match(t, /«use 8 at once»/, name);
  }
  const par = read('skills/huddle-play/parallel.md');
  assert.match(par, /`room: true`/);
  assert.match(par, /bin\/huddle\" limit <n>` \(or `none`\) yourself/);
  assert.match(par, /twice `recommended`/);
});

test('the watch follows the limit and names the reviews that run', () => {
  const t = read('skills/huddle-watch/SKILL.md');
  assert.match(t, /queue --json --reviewing <pr>,<pr>/);
  assert.match(t, /`waitsForRoom`/);
  assert.match(t, /`disk: true`/);
  assert.match(read('skills/huddle-review/SKILL.md'), /queue --json --reviewing <pr>,<pr>/);
});
