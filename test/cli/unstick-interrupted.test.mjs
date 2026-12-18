// Issue #515: `huddle unstick` shows abandoned work with what it holds back, asks to resume it only on the Coach's word, and says nothing about a
// paused or parked Issue that the labels pass would leave as it is. Issue #549: never offers to resume work that waits for the person's steps. Canned adapters for GitHub and GitLab, fake git, file times and clock; no real call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, labelsFiles } from '../../lib/cli/run.mjs';
import { claimBody } from '../../lib/core/machine.mjs';
import { pauseBody } from '../../lib/core/pause.mjs';
import { promptOf } from '../../lib/core/review-requests.mjs';
import { stepCloseBody, stepsBody } from '../../lib/core/steps.mjs';
import { CONFIG, GITLAB_CONFIG, harness } from './harness.mjs';

const MIN = 60 * 1000;
const T0 = Date.parse('2026-12-08T12:00:00Z');
const OLD = T0 - 3 * 60 * MIN;
const TREE = '/repo/.claude/worktrees/h21-work';
const body = (deps = '- None', file = 'a.mjs', branch = 'h21-work') => `## Depends on\n\n${deps}\n\n## Effort\n\n2\n\n## Branch\n\n\`${branch}\`\n\n## Allowed files\n\n- \`${file}\`\n`;
const work = (w) => {
  w.issue({ number: 21, title: 'Work', body: body(), assignees: ['ana'], labels: ['in progress'] });
  w.issue({ number: 22, title: 'Needs it', body: body('- #21', 'b.mjs', 'h22'), assignees: ['ana'], labels: ['blocked'] });
  w.issue({ number: 23, title: 'Same file', body: body('- None', 'a.mjs', 'h23'), assignees: ['luis'], labels: ['blocked'] });
};
const UNSTUCK = /^🔧 Unstuck by the Coach:/;
const writing = (h) => h.calls().filter((c) => /\b(edit|comment|close|reopen|create|merge|--add-label|--remove-label)\b|-X\s*(POST|PUT|PATCH|DELETE)|\bmutation\b/.test(JSON.stringify([c.args, c.input ?? ''])));

const gitOf = ({ status = [' M a.mjs'], ahead = 0, tree = true, calls = [], path = TREE, main = false } = {}) => (args) => {
  calls.push(args.join(' '));
  const line = args.join(' ');
  if (/^rev-list --count /.test(line)) return `${ahead}\n`;
  if (/^log -1 --format=%ct h21-work/.test(line)) return `${Math.floor(OLD / 1000)}\n`;
  if (/^log /.test(line)) throw new Error('no such branch');
  if (/^worktree list/.test(line)) return tree ? `${main ? '' : 'worktree /Users/ana/code/app\nHEAD bbbb2222\nbranch refs/heads/main\n\n'}worktree ${path}\nHEAD aaaa1111\nbranch refs/heads/h21-work\n\n` : '';
  if (/^status --porcelain/.test(line)) return status.map((l) => `${l}\n`).join('');
  if (/^rev-parse /.test(line)) return 'aaaa1111\n';
  return '';
};

function mk({ gitlab = false, setup = work, git = gitOf(), mark = null, at = OLD, wrap = (a) => a, config } = {}) {
  const h = harness({ gitlab, setup, wrap, config });
  Object.assign(h.ctx, { updateCachePath: '/data/u.json', sharedDir: '/home/.huddle', session: { tool: 'claude', id: 'S2' }, pid: 200, isAlive: () => true, now: () => T0, git, mtimeOf: () => at });
  if (mark) h.ctx.writeFile(labelsFiles(h.ctx).workers, JSON.stringify({ 21: { tool: 'claude', ...mark } }));
  return h;
}
const findings = async (h, ...args) => { h.out.length = 0; assert.equal(await run(['unstick', ...args, '--json'], h.ctx), 0); return JSON.parse(h.text()); };
const of21 = async (h) => (await findings(h, '21')).map((f) => f.id);
const comment = (author, text, id = 1) => ({ id, author, createdAt: '2026-12-08T09:00:00Z', body: text });

for (const gitlab of [false, true]) {
  const on = gitlab ? 'GitLab' : 'GitHub';
  const world = (o = {}) => mk({ gitlab, ...o });

  test(`${on}: uncommitted work left behind is «interrupted», with its worktree and the Issues that wait for it`, async () => {
    for (const mark of [null, { session: 'S1', at: OLD }]) {
      const h = world({ mark });
      const [f] = await findings(h, '21');
      assert.deepEqual([f.id, f.safe], ['interrupted', false]);
      assert.equal('nothing' in f, false, 'Issue #551: only a finding with nothing to apply carries the mark');
      assert.match(f.cause, /left uncommitted changes in \.claude\/worktrees\/h21-work/);
      assert.match(f.cause, /#22, #23 wait for it/);
      assert.deepEqual((await findings(h)).filter((x) => x.issue === 21).map((x) => x.id), ['interrupted']);
    }
  });

  test(`${on}: commits with no PR/MR are «interrupted» too, with or without a worktree here`, async () => {
    assert.deepEqual(await of21(world({ git: gitOf({ ahead: 2, status: [] }) })), ['interrupted']);
    assert.deepEqual(await of21(world({ git: gitOf({ ahead: 2, tree: false }) })), ['interrupted']);
  });

  test(`${on}: not «interrupted» for a clean empty branch, recent work, this session, another machine, a pause or an open dependency`, async () => {
    assert.deepEqual(await of21(world({ git: gitOf({ status: [] }) })), []);
    assert.deepEqual(await of21(world({ at: T0 - 3 * MIN })), []);
    assert.deepEqual(await of21(world({ mark: { session: 'S2', at: OLD } })), []);
    const claimed = (w) => { work(w); w.comment(21, comment('ana', claimBody({ id: 'other-machine', name: 'Laptop' }))); };
    assert.deepEqual(await of21(world({ setup: claimed, git: gitOf({ ahead: 2 }) })), []);
    const paused = (w) => { work(w); w.comment(21, comment('SrProfessional', pauseBody('later'))); };
    assert.ok(!(await of21(world({ setup: paused }))).includes('interrupted'));
    const waits = (w) => { w.issue({ number: 20, title: 'first', body: body('- None', 'z.mjs', 'h20'), assignees: ['ana'], labels: ['assigned'] }); w.issue({ number: 21, title: 'Work', body: body('- #20'), assignees: ['ana'], labels: ['in progress', 'blocked'] }); };
    assert.ok(!(await of21(world({ setup: waits }))).includes('interrupted'));
  });

  test(`${on}: --fix leaves it alone`, async () => {
    const h = world();
    assert.equal(await run(['unstick', '21', '--fix'], h.ctx), 0);
    assert.match(h.text(), /Nothing to fix/);
    assert.deepEqual(writing(h), []);
  });

  test(`${on}: --apply interrupted posts one request to resume it, touching no branch, commit or file`, async () => {
    const calls = [];
    const h = world({ git: gitOf({ calls }), mark: { session: 'S1', at: OLD } });
    const marks = h.ctx.readFile(labelsFiles(h.ctx).workers);
    assert.equal(await run(['unstick', '21', '--apply', 'interrupted'], h.ctx), 0);
    assert.match(h.text(), /#21 interrupted: /);
    const posted = h.world.commentsOn(21).filter((t) => UNSTUCK.test(t));
    assert.equal(posted.length, 1);
    assert.match(promptOf(posted[0]), /commit what is there first/);
    assert.match(promptOf(posted[0]), /\.claude\/worktrees\/h21-work/);
    assert.ok(h.world.labelsOf(21).includes('changes requested from Coach'), 'the board shows the request');
    assert.deepEqual(calls.filter((c) => /^(reset|clean|stash|checkout|switch|restore|add|commit|push|branch|worktree (add|remove|prune))\b/.test(c)), []);
    assert.equal(h.ctx.readFile(labelsFiles(h.ctx).workers), marks);
    assert.deepEqual(await of21(h), [], 'the request waits for its session now');
    assert.equal(await run(['unstick', '21', '--apply', 'interrupted'], h.ctx), 0);
    assert.equal(h.world.commentsOn(21).filter((t) => UNSTUCK.test(t)).length, 1, 'twice changes nothing');
  });

  test(`${on}: the posted request never carries a path of this machine, from the main checkout or a custom folder`, async () => {
    const cases = [[{ path: '/Users/ana/code/app', main: true }, /in the main checkout/], [{ path: '/Users/ana/trees/h21-custom' }, /in the worktree folder «h21-custom»/]];
    for (const [where, named] of cases) {
      const h = world({ git: gitOf(where) });
      assert.equal(await run(['unstick', '21', '--apply', 'interrupted'], h.ctx), 0);
      const posted = h.world.commentsOn(21).join('\n');
      assert.match(posted, named);
      assert.match(promptOf(h.world.commentsOn(21).at(-1)), named);
      assert.doesNotMatch(posted, /\/Users\//);
    }
  });

  // Issue #546: an Issue whose session stopped for the person's steps («waits for you», Issue #538) is inspected like one «in progress».
  const waitsForYou = (name) => (w) => {
    w.issue({ number: 21, title: 'Work', body: body(), assignees: ['ana'], labels: [name] });
    w.issue({ number: 22, title: 'Needs it', body: body('- #21', 'b.mjs', 'h22'), assignees: ['ana'], labels: ['blocked'] });
    w.issue({ number: 23, title: 'Same file', body: body('- None', 'a.mjs', 'h23'), assignees: ['luis'], labels: ['blocked'] });
  };

  test(`${on}: a «waits for you» Issue whose session was interrupted is reported like an «in progress» one`, async () => {
    for (const mark of [null, { session: 'S1', at: OLD }]) {
      const h = world({ setup: waitsForYou('waits for you'), mark });
      const [f] = await findings(h, '21');
      assert.deepEqual([f.id, f.safe], ['interrupted', false]);
      assert.match(f.cause, /left uncommitted changes in \.claude\/worktrees\/h21-work/);
      assert.match(f.cause, /#22, #23 wait for it$/);
    }
  });

  test(`${on}: a «waits for you» Issue held by a session that no longer answers is a «gone-holder», like an «in progress» one`, async () => {
    const h = world({ setup: waitsForYou('waits for you'), git: gitOf({ status: [] }), mark: { session: 'S1', at: OLD } });
    assert.deepEqual(await of21(h), ['gone-holder']);
  });

  test(`${on}: huddle unstick reads a renamed «waits for you» from huddle.json, end to end`, async () => {
    const base = gitlab ? GITLAB_CONFIG : CONFIG;
    const renamed = { ...base, labels: { waits: 'espera tus pasos' } };
    const h = world({ setup: waitsForYou('espera tus pasos'), config: renamed });
    assert.deepEqual(await of21(h), ['interrupted']);
    const plain = world({ setup: waitsForYou('espera tus pasos') });
    assert.ok(!(await of21(plain)).includes('interrupted'), 'without the rename it is not a Huddle start label');
  });

  // Issue #549: work that waits on purpose for the person's steps is never offered to be resumed, the rule of `huddle next`.
  const STEPS = [1, 2, 3].map((n) => ({ do: `Open the page number ${n}`, see: 'The page opens', else: 'Tell the Coach' }));
  const listed = ({ label = 'waits for you', done = 1 } = {}) => (w) => {
    waitsForYou(label)(w);
    w.comment(21, { id: 50, author: 'ana', createdAt: '2026-12-08T09:00:00Z', body: stepsBody({ reason: 'Only the person can open it', steps: STEPS }) });
    for (let n = 1; n <= done; n += 1) {
      w.comment(21, { id: 50 + n, author: 'SrProfessional', createdAt: `2026-12-08T10:0${n}:00Z`, body: stepCloseBody('done', { n, total: 3, do: STEPS[n - 1].do }) });
    }
  };

  test(`${on}: a «waits for you» Issue with a pending step and an ended session waits for the person's step, with no resume fix`, async () => {
    for (const [git, mark] of [[gitOf(), null], [gitOf(), { session: 'S1', at: OLD }], [gitOf({ status: [] }), { session: 'S1', at: OLD }], [gitOf({ ahead: 2, status: [] }), null]]) {
      const h = world({ setup: listed(), git, mark });
      const found = await findings(h, '21');
      assert.deepEqual(found.map((f) => f.id), ['waits-for-steps']);
      assert.equal(found[0].safe, false);
      assert.equal(found[0].nothing, true, 'Issue #551: the JSON marks a finding with nothing to apply');
      assert.match(found[0].cause, /waits for the person's step 2 of 3: Open the page number 2/);
      assert.doesNotMatch(found[0].fix, /resume|take it over|give it back/i);
      assert.deepEqual((await findings(h)).filter((x) => x.issue === 21).map((x) => x.id), ['waits-for-steps']);
    }
  });

  test(`${on}: the text of a step that waits says there is nothing to apply`, async () => {
    const h = world({ setup: listed() });
    assert.equal(await run(['unstick', '21'], h.ctx), 0);
    assert.match(h.text(), /#21 waits-for-steps: .*step 2 of 3/);
    assert.match(h.text(), /Nothing to apply: it waits for the person, not for a fix\./);
    assert.doesNotMatch(h.text(), /Needs the Coach's word/);
  });

  test(`${on}: --fix and every confirmed fix leave a «waits for you» Issue with a pending step alone`, async () => {
    const h = world({ setup: listed(), mark: { session: 'S1', at: OLD } });
    assert.equal(await run(['unstick', '21', '--fix'], h.ctx), 0);
    assert.match(h.text(), /Nothing to fix/);
    for (const id of ['interrupted', 'gone-holder']) {
      h.out.length = 0;
      assert.equal(await run(['unstick', '21', '--apply', id], h.ctx), 0);
      assert.match(h.text(), new RegExp(`#21 has no current ${id} finding; nothing changed`));
    }
    assert.equal(await run(['unstick', '21', '--apply', 'waits-for-steps'], h.ctx), 1);
    assert.match(h.err.at(-1), /#21 waits-for-steps: .*nothing to apply.*nothing changed/);
    assert.deepEqual(writing(h), []);
    assert.equal(h.world.commentsOn(21).filter((t) => UNSTUCK.test(t)).length, 0);
  });

  test(`${on}: once the last step is done the findings are as today; an «in progress» Issue with a list is unchanged`, async () => {
    assert.deepEqual(await of21(world({ setup: listed({ done: 3 }) })), ['interrupted']);
    assert.deepEqual(await of21(world({ setup: listed({ done: 3 }), git: gitOf({ status: [] }), mark: { session: 'S1', at: OLD } })), ['gone-holder']);
    assert.deepEqual(await of21(world({ setup: listed({ label: 'in progress' }) })), ['interrupted']);
  });

  test(`${on}: a paused Issue the labels pass would leave alone gets no finding`, async () => {
    const paused = (w) => {
      w.issue({ number: 21, title: 'Paused', body: body(), assignees: ['ana'], labels: ['paused'] });
      w.comment(21, comment('SrProfessional', pauseBody('later')));
    };
    const h = world({ setup: paused, git: gitOf({ status: [] }) });
    assert.deepEqual(await findings(h), []);
    assert.deepEqual(await of21(h), []);
  });

  test(`${on}: a paused Issue holds no file, so an Issue that shares one is not reported either`, async () => {
    const setup = (w) => {
      w.issue({ number: 21, title: 'Paused', body: body(), assignees: ['ana'], labels: ['paused'] });
      w.comment(21, comment('SrProfessional', pauseBody('later')));
      w.issue({ number: 23, title: 'Same file', body: body('- None', 'a.mjs', 'h23'), assignees: ['ana'], labels: ['assigned'] });
    };
    const h = world({ setup, git: gitOf({ status: [] }) });
    assert.deepEqual(await findings(h), []);
    assert.deepEqual(await findings(h, '23'), []);
  });
}

// --- Issue #517: the request is checked again before it is handed over -----------------------------------------------------------------

for (const gitlab of [false, true]) {
  const on = gitlab ? 'GitLab' : 'GitHub';
  const asked = async (o = {}) => {
    const h = mk({ gitlab, ...o });
    assert.equal(await run(['unstick', '21', '--apply', 'interrupted'], h.ctx), 0);
    return h;
  };
  const nextAs = async (h, session) => {
    Object.assign(h.ctx, { session: { tool: 'claude', id: session }, createPlatform: h.as('ana') });
    h.out.length = 0;
    assert.equal(await run(['next', '--json'], h.ctx), 0);
    return JSON.parse(h.text());
  };
  const player = async (o) => {
    let me = 'SrProfessional';
    const h = await asked({ ...o, wrap: (a) => ({ ...a, me: async () => me }) });
    h.ctx.mtimeOf = () => OLD;
    const create = h.ctx.createPlatform;
    h.as = (login) => { me = login; return create; };
    return h;
  };

  test(`${on}: the request is not given to a second session while the first one is editing again`, async () => {
    const h = await player({ mark: { session: 'S1', at: OLD } });
    assert.deepEqual((await nextAs(h, 'S2')).resume.map((x) => [x.issue, x.kind]), [[21, 'request']], 'nobody works: offered');
    h.ctx.mtimeOf = () => T0 - 3 * MIN;
    const r = await nextAs(h, 'S2');
    assert.deepEqual(r.resume, []);
    assert.match(r.wait.find((w) => w.issue === 21).why, /being worked on again/);
    h.out.length = 0;
    assert.equal(await run(['take', '21'], h.ctx), 1);
    assert.match(h.text(), /being worked on again/);
    assert.doesNotMatch(h.text(), /Follow this prompt/);
    assert.deepEqual((await nextAs(h, 'S1')).resume.map((x) => x.issue), [21], 'the session that holds the mark may take its own');
    h.out.length = 0;
    assert.equal(await run(['take', '21'], h.ctx), 0);
    assert.match(h.text(), /Follow this prompt/);
  });

  test(`${on}: once the work is idle again the request is taken as always`, async () => {
    const h = await player();
    assert.equal((await nextAs(h, 'S2')).resume.length, 1);
    assert.equal(await run(['take', '21'], h.ctx), 0);
    assert.match(h.text(), /Follow this prompt/);
  });

  test(`${on}: another request of the Coach is not held back by recent changes`, async () => {
    const setup = (w) => { work(w); w.comment(21, comment('SrProfessional', '## Prompt for Claude Code\n\n```text\nDo the thing\n```')); };
    const h = mk({ gitlab, setup, at: T0 - 3 * MIN, wrap: (a) => ({ ...a, me: async () => 'ana' }) });
    assert.equal(await run(['next', '--json'], h.ctx), 0);
    assert.deepEqual(JSON.parse(h.text()).resume.map((x) => [x.issue, x.kind]), [[21, 'request']]);
  });

  test(`${on}: --apply interrupted refuses an Issue that no huddle next would offer`, async () => {
    for (const assignees of [[], ['zed']]) {
      const setup = (w) => w.issue({ number: 21, title: 'Work', body: body(), assignees, labels: ['in progress'] });
      const h = mk({ gitlab, setup });
      assert.equal(await run(['unstick', '21', '--apply', 'interrupted'], h.ctx), 1);
      assert.equal(h.err.length, 1, 'one line');
      assert.match(h.err[0], /#21 interrupted: .*nobody in the team.*assign it.*nothing changed/i);
      assert.deepEqual(writing(h), []);
      assert.ok((await of21(h)).includes('interrupted'), 'the finding stays');
    }
  });
}
