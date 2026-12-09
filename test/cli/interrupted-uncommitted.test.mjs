// Issue #514: a Player whose session stopped before its first commit left uncommitted or untracked files in the Issue's worktree. That work is
// offered to resume like any interrupted Issue, in the same folder, committing first. Canned adapters for GitHub and GitLab, fake git, fake file
// times, a fake clock and a fake shared folder; no real call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { run, labelsFiles, playerFiles } from '../../lib/cli/run.mjs';
import { claimBody } from '../../lib/core/machine.mjs';
import { harness } from './harness.mjs';

const MIN = 60 * 1000;
const T0 = Date.parse('2026-12-08T12:00:00Z');
const OLD = T0 - 3 * 60 * MIN;
const TREE = '/wt/h21-work';
const body = `## Depends on\n\n- None\n\n## Effort\n\n2\n\n## Branch\n\n\`h21-work\`\n\n## Allowed files\n\n- \`a.mjs\`\n`;
const active = (w) => w.issue({ number: 21, title: 'Work', body, assignees: ['ana'], labels: ['in progress'] });
const read = (name) => readFileSync(fileURLToPath(new URL(`../../${name}`, import.meta.url)), 'utf8');
const DIRTY = [' M a.mjs', '?? new.txt'];

/** Local git: the branch has `ahead` commits over the base (none by default) and, unless `tree` is false, a worktree with these `git status` lines. */
const gitOf = ({ status = DIRTY, ahead = 0, lastCommit = OLD, tree = true, calls = [] } = {}) => (args) => {
  calls.push(args.join(' '));
  const line = args.join(' ');
  if (/^rev-list --count /.test(line)) return `${ahead}\n`;
  if (/^log -1 --format=%ct /.test(line)) return `${Math.floor(lastCommit / 1000)}\n`;
  if (/^worktree list/.test(line)) return tree ? `worktree /repo\nHEAD bbbb2222\nbranch refs/heads/main\n\nworktree ${TREE}\nHEAD aaaa1111\nbranch refs/heads/h21-work\n\n` : '';
  if (/^status --porcelain/.test(line)) return status.map((l) => `${l}\n`).join('');
  if (/^rev-parse /.test(line)) return 'aaaa1111\n';
  return '';
};

function mk({ gitlab = false, me = 'ana', setup = active, git = gitOf(), times = {}, session = { tool: 'claude', id: 'S2' }, mark = null } = {}) {
  const h = harness({ gitlab, setup, wrap: (a) => ({ ...a, me: async () => me }), sleep: async () => { throw new Error('stop'); } });
  const at = { [`${TREE}/a.mjs`]: OLD, [`${TREE}/new.txt`]: OLD, ...times };
  Object.assign(h.ctx, { updateCachePath: '/data/u.json', sharedDir: '/home/.huddle', session, pid: 200, isAlive: () => true, now: () => T0, git, mtimeOf: (p) => at[p] ?? null });
  if (mark) h.ctx.writeFile(labelsFiles(h.ctx).workers, JSON.stringify({ 21: { tool: 'claude', ...mark } }));
  return h;
}
const nextOf = async (h) => { h.out.length = 0; assert.equal(await run(['next', '--json'], h.ctx), 0); return JSON.parse(h.text()); };

for (const gitlab of [false, true]) {
  const on = gitlab ? 'GitLab' : 'GitHub';
  const play = (o = {}) => mk({ gitlab, ...o });

  test(`${on}: uncommitted work with no commit and no PR/MR, idle, is offered to resume in its worktree`, async () => {
    const r = await nextOf(play({ mark: { session: 'S1', at: OLD } }));
    assert.deepEqual(r.resume.map((x) => [x.issue, x.kind, x.branch, x.uncommitted, x.worktree]), [[21, 'interrupted', 'h21-work', true, TREE]]);
    assert.match(r.resume[0].key, /^resume:#21:interrupted:[0-9a-f]{8}$/);
  });

  test(`${on}: untracked files alone count as work`, async () => {
    assert.deepEqual((await nextOf(play({ git: gitOf({ status: ['?? new.txt'] }) }))).resume.map((x) => x.issue), [21]);
  });

  test(`${on}: a clean worktree, only node_modules, or a branch with no worktree here is not offered`, async () => {
    assert.deepEqual((await nextOf(play({ git: gitOf({ status: [] }) }))).resume, [], 'clean with no commit');
    assert.deepEqual((await nextOf(play({ git: gitOf({ status: ['?? node_modules/x/i.js'] }) }))).resume, [], 'installed packages are not work');
    assert.deepEqual((await nextOf(play({ git: gitOf({ tree: false }) }))).resume, [], 'no worktree on this machine');
  });

  test(`${on}: recent file changes, a recent deletion or a recent mark keep the working session from being interrupted`, async () => {
    assert.deepEqual((await nextOf(play({ times: { [`${TREE}/new.txt`]: T0 - 3 * MIN } }))).resume, [], 'a file written three minutes ago');
    const deleted = play({ git: gitOf({ status: [' D lib/gone.mjs'] }), times: { [`${TREE}/lib`]: T0 - 3 * MIN } });
    assert.deepEqual((await nextOf(deleted)).resume, [], 'a file deleted three minutes ago: its folder changed');
    assert.deepEqual((await nextOf(play({ mark: { session: 'S1', at: T0 - 3 * MIN } }))).resume, [], 'its worker marked it three minutes ago');
  });

  test(`${on}: the session that holds the mark is not offered its own work`, async () => {
    assert.deepEqual((await nextOf(play({ mark: { session: 'S2', at: OLD } }))).resume, []);
  });

  test(`${on}: one claimed by another machine is not offered`, async () => {
    const h = play({ setup: (w) => { active(w); w.comment(21, { id: 1, author: 'ana', createdAt: '2026-12-08T09:00:00Z', body: claimBody({ id: 'other-machine', name: 'Laptop' }) }); } });
    assert.deepEqual((await nextOf(h)).resume, []);
  });

  test(`${on}: next says to keep the worktree and commit first`, async () => {
    const h = play();
    assert.equal(await run(['next'], h.ctx), 0);
    assert.match(h.text(), /#21 Work \(interrupted: continue it in \/wt\/h21-work; keep that worktree and commit what is there first \(never a secret\), never reset, clean, stash or recreate it\)/);
  });

  test(`${on}: take claims it and says to keep the worktree, commit first and never reset, clean or recreate it`, async () => {
    const calls = [];
    const h = play({ git: gitOf({ calls }) });
    assert.equal(await run(['take', '21'], h.ctx), 0);
    assert.match(h.text(), /Issue #21 was interrupted/);
    assert.match(h.text(), /uncommitted changes/);
    assert.match(h.text(), /\/wt\/h21-work/);
    assert.match(h.text(), /commit what is there first/i);
    assert.match(h.text(), /never reset, clean, stash or recreate it/);
    assert.match(h.text(), /run the tests, finish what the Issue asks and open the PR/);
    assert.deepEqual(calls.filter((c) => /^(reset|clean|stash|checkout|switch|restore|add|commit|worktree (add|remove|prune))\b/.test(c)), [], 'Huddle itself changes nothing in the worktree');
    assert.deepEqual((await nextOf(h)).resume, [], 'this session works on it now');
  });

  test(`${on}: a branch with commits and a dirty worktree also says to commit first`, async () => {
    const r = await nextOf(play({ git: gitOf({ ahead: 2 }) }));
    assert.deepEqual(r.resume.map((x) => [x.uncommitted, x.worktree]), [[true, TREE]]);
    const clean = await nextOf(play({ git: gitOf({ ahead: 2, status: [] }) }));
    assert.deepEqual(clean.resume.map((x) => [x.kind, x.uncommitted]), [['interrupted', undefined]]);
  });

  test(`${on}: the Player's watch wakes for uncommitted work`, async () => {
    const h = play();
    assert.equal(await run(['role', 'player'], h.ctx), 0);
    h.out.length = 0;
    assert.equal(await run(['next', '--wait'], h.ctx), 0);
    assert.deepEqual(JSON.parse(h.text()).actionable.resume.map((x) => [x.issue, x.uncommitted]), [[21, true]]);
  });

  test(`${on}: the resume is routed to the harness that was working on it`, async () => {
    const h = play({ mark: { session: 'C1', tool: 'codex', at: OLD } });
    for (const tool of ['claude', 'codex']) {
      const files = playerFiles(h.ctx, tool);
      h.ctx.writeFile(files.owner, JSON.stringify({ run: `r-${tool}`, pid: 200, at: T0, since: T0, tool, session: `w-${tool}` }));
      h.ctx.writeFile(files.beat, JSON.stringify({ at: T0, every: 120 }));
    }
    const claude = await nextOf(h);
    assert.deepEqual(claude.resume, []);
    assert.match(claude.wait.find((w) => w.issue === 21).why, /waits for Codex/);
    h.ctx.session = { tool: 'codex', id: 'C2' };
    assert.deepEqual((await nextOf(h)).resume.map((x) => x.issue), [21]);
  });

  const unstickOf = async (o) => {
    const h = mk({ gitlab, me: 'SrProfessional', ...o });
    assert.equal(await run(['unstick', '21', '--json'], h.ctx), 0);
    return JSON.parse(h.text());
  };

  test(`${on}: unstick shows the uncommitted work that was left, with or without a worker mark`, async () => {
    for (const mark of [null, { session: 'S1', at: OLD }]) {
      const found = await unstickOf({ mark });
      assert.deepEqual(found.map((f) => f.id), ['interrupted']);
      assert.match(found[0].cause, /left uncommitted changes in the worktree folder «h21-work»/);
    }
  });

  test(`${on}: unstick says nothing for recent changes, a clean worktree or work claimed by another machine`, async () => {
    const recent = { [`${TREE}/new.txt`]: T0 - 3 * MIN };
    assert.deepEqual(await unstickOf({ times: recent }), []);
    assert.deepEqual(await unstickOf({ times: recent, mark: { session: 'S1', at: OLD } }), [], 'an old mark with fresh edits is a working session');
    assert.deepEqual(await unstickOf({ git: gitOf({ status: [] }) }), []);
    const claimed = (w) => { active(w); w.comment(21, { id: 1, author: 'ana', createdAt: '2026-12-08T09:00:00Z', body: claimBody({ id: 'other-machine', name: 'Laptop' }) }); };
    assert.deepEqual(await unstickOf({ setup: claimed }), []);
  });
}

test('the skill commits only after take showed that this session has the interrupted Issue', () => {
  const section = read('skills/huddle-play/SKILL.md').split('## Continue an Issue')[1].split('\n## ')[0];
  const [first, second] = [section.split('\n2. ')[0], section.split('\n2. ')[1].split('\n3. ')[0]];
  assert.doesNotMatch(first, /commit what is there/, 'step 1 runs before pending and take: another session may have the Issue');
  assert.match(first, /change nothing in it yet/);
  assert.match(first, /never reset, clean, stash or recreate it/);
  assert.ok(section.indexOf('commit what is there first (never a secret)') > section.indexOf('take <n>`'), 'the commit comes after the take check');
  assert.match(second, /`take` already said so just before this section \(parallel\.md, section 4: this session is its worker/, 'the session that took it is its worker');
});

test('the skill, the design and the changelog say to keep the worktree and commit first', () => {
  const play = read('skills/huddle-play/SKILL.md');
  assert.match(play, /commit what is there first/);
  assert.match(play, /never reset, clean, stash or recreate/);
  assert.ok(play.split('\n').length <= 100, 'huddle-play/SKILL.md stays within its 100 lines');
  assert.match(read('docs/design.md'), /Uncommitted work is interrupted work too \(Issue #514\)/);
  assert.match(read('CHANGELOG.md').split('## [Unreleased]')[1].split('\n## [1.0.13]')[0], /Issue #514/);
});

// --- Issue #517: every sign of activity ------------------------------------------------------------------------------------------------

/** `git status` as git prints it: with `-z`, entries end in NUL and names are raw; without it, a name with an accent comes quoted and escaped. */
const quoted = (p) => (/[^\x20-\x7e]/.test(p) ? `"${[...Buffer.from(p)].map((b) => (b > 126 ? `\\${b.toString(8)}` : String.fromCharCode(b))).join('')}"` : p);
const realStatus = (entries, args) => (args.includes('-z')
  ? entries.map(([xy, p, from]) => `${xy} ${p}\0${from ? `${from}\0` : ''}`).join('')
  : entries.map(([xy, p, from]) => `${xy} ${from ? `${quoted(from)} -> ` : ''}${quoted(p)}\n`).join(''));
/** Like `gitOf`, with `entries` as [XY, path, renamed from]; `main` puts the Issue's branch in the main checkout. */
const gitZ = (entries, { main = false, ahead = 0, seen = [] } = {}) => {
  const base = gitOf({ ahead });
  return (args, opts) => {
    if (main && args[0] === 'worktree') return 'worktree /repo\nHEAD aaaa1111\nbranch refs/heads/h21-work\n\n';
    if (args.includes('status')) { seen.push({ args, locks: process.env.GIT_OPTIONAL_LOCKS, cwd: opts?.cwd }); return realStatus(entries, args); }
    return base(args);
  };
};
const RECENT = T0 - 3 * MIN;

for (const gitlab of [false, true]) {
  const on = gitlab ? 'GitLab' : 'GitHub';
  const play = (o = {}) => mk({ gitlab, ...o });

  test(`${on}: reading activity takes no git index lock, and leaves the environment as it was`, async () => {
    for (const before of [undefined, '1']) {
      const old = process.env.GIT_OPTIONAL_LOCKS;
      if (before === undefined) delete process.env.GIT_OPTIONAL_LOCKS; else process.env.GIT_OPTIONAL_LOCKS = before;
      try {
        const seen = [];
        await nextOf(play({ git: gitZ([[' M', 'a.mjs']], { seen }) }));
        assert.ok(seen.length > 0);
        assert.deepEqual([...new Set(seen.map((s) => s.locks))], ['0']);
        assert.equal(process.env.GIT_OPTIONAL_LOCKS, before);
      } finally {
        if (old === undefined) delete process.env.GIT_OPTIONAL_LOCKS; else process.env.GIT_OPTIONAL_LOCKS = old;
      }
    }
  });

  test(`${on}: deleting a whole folder counts, by the nearest folder that is still there`, async () => {
    const inside = play({ git: gitZ([[' D', 'lib/deep/er/gone.mjs']]), times: { [`${TREE}/lib`]: RECENT } });
    assert.deepEqual((await nextOf(inside)).resume, []);
    const top = play({ git: gitZ([['D ', 'olddir/gone.mjs']]), times: { [TREE]: RECENT } });
    assert.deepEqual((await nextOf(top)).resume, []);
    const idle = play({ git: gitZ([[' D', 'lib/deep/er/gone.mjs']]), times: { [`${TREE}/lib`]: OLD, [TREE]: RECENT } });
    assert.deepEqual((await nextOf(idle)).resume.map((x) => x.issue), [21], 'no further up than the nearest folder');
  });

  test(`${on}: a file with an accent or a space edited in place counts`, async () => {
    for (const name of ['café.mjs', 'docs/año nuevo.md', 'a -> b.txt']) {
      const h = play({ git: gitZ([[' M', name]]), times: { [`${TREE}/${name}`]: RECENT } });
      assert.deepEqual((await nextOf(h)).resume, [], name);
    }
  });

  test(`${on}: a rename counts by both of its names, and its old name is not read as a file of its own`, async () => {
    const git = () => gitZ([['R ', 'new/b.mjs', 'old/a.mjs']]);
    assert.deepEqual((await nextOf(play({ git: git(), times: { [`${TREE}/new/b.mjs`]: RECENT } }))).resume, []);
    assert.deepEqual((await nextOf(play({ git: git(), times: { [`${TREE}/old`]: RECENT, [`${TREE}/new/b.mjs`]: OLD } }))).resume, []);
    assert.deepEqual((await nextOf(play({ git: git(), times: { [`${TREE}/new/b.mjs`]: OLD, [`${TREE}/old`]: OLD } }))).resume.map((x) => x.issue), [21]);
  });

  const inMain = (entries, o = {}) => play({ git: gitZ(entries, { main: true, ...o }), times: {} });

  test(`${on}: in the main checkout, untracked files that are not the Issue's are not its work`, async () => {
    const unrelated = [['??', 'notes.txt'], ['??', 'scratch/a.mjs']];
    assert.deepEqual((await nextOf(inMain(unrelated))).resume, []);
    const h = mk({ gitlab, me: 'SrProfessional', git: gitZ(unrelated, { main: true }) });
    assert.equal(await run(['unstick', '21', '--json'], h.ctx), 0);
    assert.deepEqual(JSON.parse(h.text()), []);
  });

  test(`${on}: in the main checkout, a tracked change outside the allowed files is not the Issue's work`, async () => {
    const outside = [[' M', 'README.md'], ['M ', 'lib/other.mjs'], [' D', 'docs/old.md'], ['R ', 'new/b.mjs', 'old/a.mjs']];
    assert.deepEqual((await nextOf(inMain(outside))).resume, []);
    const h = mk({ gitlab, me: 'SrProfessional', git: gitZ(outside, { main: true }) });
    assert.equal(await run(['unstick', '21', '--json'], h.ctx), 0);
    assert.deepEqual(JSON.parse(h.text()), []);
    assert.deepEqual((await nextOf(inMain([...outside, [' M', 'a.mjs']]))).resume.map((x) => x.issue), [21], 'an allowed file still counts');
    assert.deepEqual((await nextOf(play({ git: gitZ([[' M', 'README.md']]) }))).resume.map((x) => x.issue), [21], 'a worktree of its own counts every change');
  });

  test(`${on}: in a worktree of its own, every untracked file is still the Issue's work`, async () => {
    assert.deepEqual((await nextOf(play({ git: gitZ([['??', 'notes.txt']]) }))).resume.map((x) => x.issue), [21]);
  });

  test(`${on}: in the main checkout, an allowed file, a file in an allowed folder or one that matches an allowed pattern is the Issue's work`, async () => {
    const listing = (w) => w.issue({ number: 21, title: 'Work', body: body.replace('- `a.mjs`', '- `a.mjs`\n- `design/21-x/`\n- `lib/**/*.cs`\n- `test/*.mjs`'), assignees: ['ana'], labels: ['in progress'] });
    const offered = async (name) => (await nextOf(play({ setup: listing, git: gitZ([['??', name]], { main: true }), times: {} }))).resume.map((x) => x.issue);
    for (const name of ['a.mjs', 'design/21-x/screens/home.png', 'lib/Ui.cs', 'lib/ui/menu/Main.cs', 'test/one.mjs']) assert.deepEqual(await offered(name), [21], name);
    for (const name of ['a.mjs.bak', 'design/210-y/z.png', 'lib/ui/notes.txt', 'test/deep/one.mjs']) assert.deepEqual(await offered(name), [], name);
  });

  test(`${on}: in the main checkout the resume says to commit only the Issue's own work`, async () => {
    const h = inMain([[' M', 'a.mjs'], ['??', 'notes.txt']]);
    const r = await nextOf(h);
    assert.deepEqual(r.resume.map((x) => [x.uncommitted, x.worktree, x.main]), [[true, '/repo', true]]);
    h.out.length = 0;
    assert.equal(await run(['next'], h.ctx), 0);
    assert.match(h.text(), /continue it in the main checkout \(\/repo\); commit only this Issue's own changes first \(its allowed files; never a secret\), leave every other file there as it is/);
    assert.doesNotMatch(h.text(), /commit what is there/);
    h.out.length = 0;
    assert.equal(await run(['take', '21'], h.ctx), 0);
    assert.match(h.text(), /commit only this Issue's own changes first/);
    assert.doesNotMatch(h.text(), /commit what is there/);
  });

  test(`${on}: commits in the main checkout with only unrelated untracked files resume there, with nothing to commit`, async () => {
    const h = inMain([['??', 'notes.txt']], { ahead: 2 });
    assert.deepEqual((await nextOf(h)).resume.map((x) => [x.uncommitted, x.main]), [[undefined, true]]);
    h.out.length = 0;
    assert.equal(await run(['take', '21'], h.ctx), 0);
    assert.match(h.text(), /Continue it in the main checkout \(\/repo\)/);
    assert.doesNotMatch(h.text(), /\.claude\/worktrees|commit what is there/);
  });
}

test('the parallel skill covers uncommitted work, and says to commit it only after take', () => {
  const parallel = read('skills/huddle-play/parallel.md');
  const resume = parallel.split('## 4. Resume an Issue')[1].split('\n## ')[0];
  const message = resume.split('**An interrupted Issue**')[1].split('\n- ')[0];
  assert.ok(message.indexOf('commit') > message.indexOf('huddle take <n>'), 'take comes first');
  assert.match(message, /commit them first \(never a secret/);
  assert.match(message, /main checkout, only this Issue's own changes/);
  assert.match(message, /never reset, clean, stash or recreate/);
  assert.match(parallel.split('## 5. Keep watching')[1].split('\n## ')[0], /with commits or uncommitted work/);
  assert.match(read('docs/design.md'), /Every sign of activity \(Issue #517\)/);
  assert.match(read('CHANGELOG.md').split('## [Unreleased]')[1].split('\n## [1.0.13]')[0], /Issue #517/);
});

test('«Continue an Issue» says what to do in the main checkout, and the design states the limit of a deleted folder', () => {
  const cont = read('skills/huddle-play/SKILL.md').split('## Continue an Issue')[1].split('\n## ')[0];
  assert.match(cont, /main checkout/);
  assert.match(cont, /only this Issue's own changes/);
  assert.match(cont, /every other file/);
  assert.match(read('docs/design.md'), /Issue #525/);
  assert.match(read('CHANGELOG.md').split('## [Unreleased]')[1].split('\n## [1.0.14]')[0], /Issue #525/);
});
