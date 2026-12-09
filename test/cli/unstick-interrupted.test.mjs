// Issue #515: `huddle unstick` shows abandoned work with what it holds back, asks to resume it only on the Coach's word, and says nothing about a
// paused or parked Issue that the labels pass would leave as it is. Canned adapters for GitHub and GitLab, fake git, file times and clock; no real call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, labelsFiles } from '../../lib/cli/run.mjs';
import { claimBody } from '../../lib/core/machine.mjs';
import { pauseBody } from '../../lib/core/pause.mjs';
import { promptOf } from '../../lib/core/review-requests.mjs';
import { harness } from './harness.mjs';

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

function mk({ gitlab = false, setup = work, git = gitOf(), mark = null, at = OLD, wrap = (a) => a } = {}) {
  const h = harness({ gitlab, setup, wrap });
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
