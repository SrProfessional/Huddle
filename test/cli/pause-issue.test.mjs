// Issue #291: the Coach pauses an Issue, and parked work (paused, waiting for a decision, a draft waiting for a dependency) stops using the Player's
// capacity (docs/design.md §24). Canned adapters for GitHub and GitLab, no real call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { pauseBody, resumeBody } from '../../lib/core/pause.mjs';
import { stepsBody } from '../../lib/core/steps.mjs';
import { CONFIG, GITLAB_CONFIG, harness, request } from './harness.mjs';

const body = (effort, files, { deps = '- None', branch = null } = {}) => `## Depends on\n\n${deps}\n\n## Effort\n\n${effort}\n\n${branch ? `## Branch\n\n\`${branch}\`, created from an up-to-date staging.\n\n` : ''}## Allowed files\n\n${files.map((f) => `- \`${f}\``).join('\n')}\n`;
const pause = (issue, at, id, reason = 'staging on hold') => (w) => w.comment(issue, { id, author: 'SrProfessional', body: pauseBody(reason), createdAt: at });
const resume = (issue, at, id) => (w) => w.comment(issue, { id, author: 'SrProfessional', body: resumeBody(), createdAt: at });
const asAna = (setup, gitlab) => {
  const h = harness({ gitlab, setup, wrap: (a) => ({ ...a, me: async () => 'ana' }) });
  h.ctx.updateCachePath = '/data/u.json';
  return h;
};
const next = async (h) => { h.out.length = 0; assert.equal(await run(['next', '--json'], h.ctx), 0); return JSON.parse(h.text()); };
const base = (w) => {
  w.issue({ number: 5, title: 'Paused one', body: body(2, ['api/a.mjs']), assignees: ['ana'], labels: ['in progress'] });
  w.issue({ number: 6, title: 'Live', body: body(1, ['api/b.mjs']), assignees: ['ana'], labels: ['in progress'] });
  w.issue({ number: 10, title: 'Big', body: body(3, ['web/x.tsx']), assignees: ['ana'], labels: ['assigned'] });
  w.issue({ number: 12, title: 'Shares with #5', body: body(1, ['api/a.mjs']), assignees: ['ana'], labels: ['assigned'] });
};

for (const gitlab of [false, true]) {
  const on = gitlab ? 'GitLab' : 'GitHub';

  test(`${on}: a pause comment gives the points back, the Issue is listed apart and never offered; a resume comment brings it back`, async () => {
    const plain = await next(asAna(base, gitlab));
    assert.equal(plain.used, 2);
    assert.deepEqual(plain.start, [], '2 of 2: no room for #10; #12 shares a file with #5');
    const h = asAna((w) => { base(w); pause(5, '2026-11-22T10:00:00Z', 501)(w); }, gitlab);
    const r = await next(h);
    assert.equal(r.used, 1, 'only #6 counts');
    assert.deepEqual(r.paused.map((p) => [p.issue, p.reason]), [[5, 'staging on hold']]);
    assert.deepEqual(r.start.map((s) => s.issue), [10], 'its room is free');
    assert.match(r.wait.find((w) => w.issue === 12).why, /^waits only for room/, 'with no branch, its file does not hold');
    assert.ok(!r.active.some((a) => a.issue === 5));
    h.out.length = 0;
    await run(['next'], h.ctx);
    assert.match(h.text(), /paused: #5/);
    assert.match(h.text(), /Limit: 2 at once on this computer \(the recommended number\), 1 in use/);
    const back = await next(asAna((w) => { base(w); pause(5, '2026-11-22T10:00:00Z', 501)(w); resume(5, '2026-11-22T11:00:00Z', 502)(w); }, gitlab));
    assert.equal(back.used, 2);
    assert.deepEqual(back.paused, []);
    const newest = await next(asAna((w) => { base(w); resume(5, '2026-11-22T10:00:00Z', 501)(w); pause(5, '2026-11-22T11:00:00Z', 502)(w); }, gitlab));
    assert.equal(newest.used, 1, 'the newest of the two wins');
  });

  test(`${on}: a parked Issue (not paused) holds its files only when it already has a branch with commits; a paused one never does (Issue #300)`, async () => {
    const withBranch = await next(asAna((w) => {
      w.issue({ number: 5, title: 'Asked', body: body(2, ['api/a.mjs']), assignees: ['ana'], labels: ['needs decision'], reviews: [50] });
      w.review({ number: 50, draft: true, commits: ['2026-11-21T10:00:00Z'] });
      w.issue({ number: 12, title: 'Shares with #5', body: body(1, ['api/a.mjs']), assignees: ['ana'], labels: ['assigned'] });
    }, gitlab));
    assert.equal(withBranch.used, 0);
    assert.deepEqual(withBranch.start, []);
    assert.match(withBranch.wait.find((x) => x.issue === 12).why, /shares api\/a\.mjs with #5, which is parked/);
    const pushed = await next(asAna((w) => {
      w.issue({ number: 5, title: 'Asked', body: body(2, ['api/a.mjs'], { branch: 'h5-x' }), assignees: ['ana'], labels: ['needs decision'] });
      w.branch('h5-x');
      w.issue({ number: 12, title: 'Shares with #5', body: body(1, ['api/a.mjs']), assignees: ['ana'], labels: ['assigned'] });
    }, gitlab));
    assert.deepEqual(pushed.start, [], 'a pushed branch holds too');
    const paused = await next(asAna((w) => {
      w.issue({ number: 5, title: 'Paused one', body: body(2, ['api/a.mjs']), assignees: ['ana'], labels: ['in progress'], reviews: [50] });
      w.review({ number: 50, draft: true, commits: ['2026-11-21T10:00:00Z'] });
      w.issue({ number: 12, title: 'Shares with #5', body: body(1, ['api/a.mjs']), assignees: ['ana'], labels: ['assigned'] });
      pause(5, '2026-11-22T10:00:00Z', 501)(w);
    }, gitlab));
    assert.deepEqual(paused.start.map((s) => s.issue), [12], 'a pause frees the files even with commits');
  });

  test(`${on}: a paused Issue whose request came back is not resumed`, async () => {
    const r = await next(asAna((w) => {
      w.issue({ number: 3, title: 'Came back', body: body(2, ['c.mjs']), assignees: ['ana'], labels: ['changes requested from Coach'], reviews: [30] });
      w.review({ number: 30 });
      w.reviewComment(30, request(300));
      pause(3, '2026-11-22T10:00:00Z', 301)(w);
    }, gitlab));
    assert.deepEqual(r.resume, []);
    assert.equal(r.used, 0);
    assert.deepEqual(r.paused.map((p) => p.issue), [3]);
  });

  test(`${on}: needs decision parks an Issue; a request that came back never does`, async () => {
    const r = await next(asAna((w) => {
      w.issue({ number: 7, title: 'Asked', body: body(2, ['d.mjs']), assignees: ['ana'], labels: ['needs decision'] });
      w.issue({ number: 6, title: 'Live', body: body(1, ['api/b.mjs']), assignees: ['ana'], labels: ['in progress'] });
    }, gitlab));
    assert.equal(r.used, 1);
    assert.deepEqual(r.parked.map((p) => [p.issue, p.why]), [[7, 'needs decision']]);
    const back = await next(asAna((w) => {
      w.issue({ number: 7, title: 'Asked', body: body(2, ['d.mjs']), assignees: ['ana'], labels: ['needs decision', 'changes requested from Coach'], reviews: [70] });
      w.review({ number: 70 });
      w.reviewComment(70, request(700));
    }, gitlab));
    assert.deepEqual(back.parked, []);
    assert.equal(back.used, 1, 'the Player has to act on it: it counts');
  });

  test(`${on}: a draft PR that waits for an open dependency is parked, and counts again when the dependency merges`, async () => {
    const world = (state) => (w) => {
      w.issue({ number: 8, title: 'Draft', body: body(2, ['e.mjs'], { deps: '- #99' }), assignees: ['ana'], labels: ['in progress'], reviews: [80] });
      w.review({ number: 80, draft: true, commits: ['2026-11-21T10:00:00Z'] });
      w.issue({ number: 99, title: 'Dependency', body: body(1, ['q.mjs']), assignees: ['luis'], labels: state === 'open' ? ['assigned'] : [], state });
      w.issue({ number: 13, title: 'Shares with #8', body: body(1, ['e.mjs']), assignees: ['ana'], labels: ['assigned'] });
    };
    const r = await next(asAna(world('open'), gitlab));
    assert.equal(r.used, 0);
    assert.deepEqual(r.parked.map((p) => [p.issue, p.why]), [[8, 'waits for #99']]);
    assert.ok(r.wait.some((x) => x.issue === 13 && /shares e\.mjs with #8, which is parked/.test(x.why)), 'it has commits, so its file holds');
    const done = await next(asAna(world('merged'), gitlab));
    assert.equal(done.used, 1, 'the dependency merged: it counts again');
    assert.deepEqual(done.parked, []);
  });

  test(`${on}: an explicit pause overrides a draft with an open dependency and releases its file`, async () => {
    const h = asAna((w) => {
      w.issue({ number: 8, title: 'Draft', body: body(2, ['api/openapi.json'], { deps: '- #13' }), assignees: ['ana'], labels: ['blocked'], reviews: [80] });
      w.review({ number: 80, draft: true, commits: ['2026-11-21T10:00:00Z'] });
      w.issue({ number: 13, title: 'Dependency', body: body(1, ['api/openapi.json']), assignees: ['ana'], labels: ['blocked'] });
      pause(8, '2026-11-22T10:00:00Z', 801)(w);
    }, gitlab);
    const r = await next(h);
    assert.deepEqual(r.paused.map((p) => p.issue), [8]);
    assert.deepEqual(r.parked, []);
    assert.deepEqual(r.start.map((p) => p.issue), [13]);
    assert.equal(await run(['labels', '--issue', '8'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(8), ['paused']);
    assert.deepEqual(h.world.labelsOf(13), ['assigned']);
  });

  test(`${on}: paused is the only active status and explicit resume restores started work`, async () => {
    const h = harness({ gitlab, setup: coachWorld });
    assert.equal(await run(['pause', '5', '--reason', 'on hold'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(5), ['paused']);
    assert.equal(await run(['labels', '--issue', '5'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(5), ['paused'], 'a second labels pass still honors the pause');
    assert.equal(await run(['pause', '5', '--off'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(5), ['in progress']);
  });

  test(`${on}: reconciling a legacy pause preserves work that already started`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      coachWorld(w);
      pause(5, '2026-11-04T10:00:00Z', 501)(w);
    } });
    assert.equal(await run(['labels', '--issue', '5'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(5), ['paused']);
    assert.equal(await run(['labels', '--issue', '5'], h.ctx), 0, h.errText());
    assert.equal(await run(['pause', '5', '--off'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(5), ['in progress']);
  });

  for (const scenario of ['a failed Coach edit', 'a Player login']) {
    test(`${on}: legacy pause reconciliation isolates ${scenario} and a Coach can retry`, async () => {
      let login = scenario === 'a Player login' ? 'ana' : 'SrProfessional';
      let failEdit = true;
      let edits = 0;
      const h = harness({
        gitlab,
        setup: (w) => {
          coachWorld(w, ['in progress', 'assigned']);
          pause(5, '2026-11-04T10:00:00Z', 501)(w);
          w.issue({ number: 6, title: 'Unrelated', body: body(1, ['api/b.mjs']), assignees: ['luis'] });
          w.issue({ number: 7, title: 'Shares a file', body: body(1, ['api/a.mjs']), assignees: ['ana'], labels: ['assigned'] });
        },
        wrap: (adapter) => ({
          ...adapter,
          me: async () => login,
          async editComment(issue, id, text) {
            edits += 1;
            if (failEdit) throw new Error('injected pause comment edit failure');
            return adapter.editComment(issue, id, text);
          },
        }),
      });

      const firstPass = await run(['labels', '--no-assign'], h.ctx);
      assert.equal(edits, login === 'ana' ? 0 : 1, 'only the Coach attempts to migrate the pause');
      assert.equal(firstPass, 0, h.errText());
      assert.deepEqual(h.world.labelsOf(5), ['in progress'], 'the start label is still the only evidence');
      assert.deepEqual(h.world.labelsOf(6), ['assigned'], 'unrelated labels still reconcile');
      assert.doesNotMatch(mine(5, h)[0].body, /huddle-paused-started/);

      login = 'ana';
      const schedule = await next(h);
      assert.deepEqual(schedule.paused.map(({ issue }) => issue), [5]);
      assert.deepEqual(schedule.start.map(({ issue }) => issue), [7], 'the paused Issue frees its file');

      login = 'SrProfessional';
      failEdit = false;
      const priorEdits = edits;
      assert.equal(await run(['labels', '--no-assign'], h.ctx), 0, h.errText());
      assert.equal(edits, priorEdits + 1);
      assert.match(mine(5, h)[0].body, /huddle-paused-started/);
      assert.deepEqual(h.world.labelsOf(5), ['paused']);
      assert.equal(await run(['pause', '5', '--off'], h.ctx), 0, h.errText());
      assert.deepEqual(h.world.labelsOf(5), ['in progress']);
    });
  }

  test(`${on}: another Player can use a file while a legacy pause retains its start label`, async () => {
    const h = asAna((w) => {
      w.issue({ number: 5, title: 'Paused legacy work', body: body(2, ['api/a.mjs']), assignees: ['luis'], labels: ['in progress'] });
      pause(5, '2026-11-04T10:00:00Z', 501)(w);
      w.issue({ number: 6, title: 'Shares a file', body: body(1, ['api/a.mjs']), assignees: ['ana'], labels: ['assigned'] });
    }, gitlab);
    const schedule = await next(h);
    assert.deepEqual(schedule.start.map(({ issue }) => issue), [6]);
    assert.deepEqual(h.world.labelsOf(5), ['in progress']);
  });

  test(`${on}: retrying resume after a label-write failure restores started work`, async () => {
    let failProgress = false;
    const h = harness({ gitlab, setup: coachWorld, wrap: (adapter) => ({
      ...adapter,
      async setLabels(issue, add, remove) {
        if (failProgress && add.includes('in progress')) throw new Error('injected label failure');
        return adapter.setLabels(issue, add, remove);
      },
    }) });
    assert.equal(await run(['pause', '5'], h.ctx), 0, h.errText());
    failProgress = true;
    assert.equal(await run(['pause', '5', '--off'], h.ctx), 0, h.errText());
    assert.match(h.errText(), /injected label failure/);
    assert.deepEqual(h.world.labelsOf(5), ['paused']);
    failProgress = false;
    assert.equal(await run(['pause', '5', '--off'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(5), ['in progress']);
  });

  test(`${on}: labels recognize an authorized resume comment and restore started work`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 5, title: 'Started', body: body(2, ['a.mjs']), assignees: ['ana'] });
      w.comment(5, { id: 501, author: 'SrProfessional', body: pauseBody('on hold', { started: true }), createdAt: '2026-11-22T10:00:00Z' });
      resume(5, '2026-11-22T11:00:00Z', 502)(w);
    } });
    assert.equal(await run(['labels', '--issue', '5'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(5), ['in progress']);
  });

  test(`${on}: a paused decision still holds explicit dependencies, while file-only reviews can continue`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 5, title: 'Paused decision', body: body(2, ['api/a.mjs']), assignees: ['ana'], labels: ['needs decision'] });
      pause(5, '2026-11-22T10:00:00Z', 501)(w);
      w.issue({ number: 6, title: 'Direct dependency', body: body(2, ['api/b.mjs'], { deps: '- #5' }), assignees: ['luis'], reviews: [60] });
      w.review({ number: 60 });
      w.issue({ number: 7, title: 'Transitive dependency', body: body(2, ['api/c.mjs'], { deps: '- #6' }), assignees: ['luis'], reviews: [70] });
      w.review({ number: 70 });
      w.issue({ number: 8, title: 'Shared file only', body: body(2, ['api/a.mjs']), assignees: ['luis'], reviews: [80] });
      w.review({ number: 80 });
      w.issue({ number: 9, title: 'Depends on a shared-file review', body: body(2, ['api/d.mjs'], { deps: '- #8' }), assignees: ['luis'], reviews: [90] });
      w.review({ number: 90 });
    } });
    assert.equal(await run(['queue', '--json'], h.ctx), 0, h.errText());
    assert.deepEqual(JSON.parse(h.text()).waiting.map(({ issue, heldBy }) => [issue, heldBy]), [
      [6, 5], [7, 5], [8, undefined], [9, undefined],
    ]);
  });

  test(`${on}: the Coach queue leaves a paused review alone`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 5, title: 'Reviewed later', body: body(2, ['api/a.mjs']), assignees: ['ana'], labels: ['in review'], reviews: [50] });
      w.review({ number: 50 });
      pause(5, '2026-11-22T10:00:00Z', 501)(w);
      w.reviewComment(50, { id: 502, author: 'SrProfessional', body: resumeBody(), createdAt: '2026-11-22T11:00:00Z' });
    } });
    assert.equal(await run(['queue', '--json'], h.ctx), 0, h.errText());
    assert.deepEqual(JSON.parse(h.text()).waiting, []);
    assert.equal(await run(['labels', '--issue', '5'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(5), ['paused']);
  });

  test(`${on}: used and the reason over the limit give the same number (4, not only the 2 that resume)`, async () => {
    const r = await next(asAna((w) => {
      for (const n of [1, 2, 3, 4]) {
        w.issue({ number: n, title: `Came back ${n}`, body: body(2, [`f${n}.mjs`]), assignees: ['ana'], labels: ['changes requested from Coach'], reviews: [n * 10] });
        w.review({ number: n * 10 });
        w.reviewComment(n * 10, request(n * 100));
      }
    }, gitlab));
    assert.equal(r.used, 4);
    assert.equal(r.over, '4 at work here and the limit is 2: nothing new starts until there is room (to change it: huddle limit <n>)');
    assert.ok(r.wait.length > 0);
    for (const w of r.wait) {
      const m = /up to (\d+) at once here/.exec(w.why);
      if (m) assert.equal(m[1], '2', w.why);
    }
    assert.equal(r.resume.length, 2, 'resuming is how it gets back under: two fit, the others wait');
    assert.equal(r.wait.filter((w) => /waits only for room/.test(w.why)).length, 2);
  });
}

// --- the commands -------------------------------------------------------------------------------------------------------------------

const coachWorld = (w, labels = ['in progress']) => w.issue({ number: 5, title: 'Started', body: body(2, ['api/a.mjs']), assignees: ['ana'], labels });
const mine = (n, h) => h.world.commentsOf(n);

for (const gitlab of [false, true]) {
  const on = gitlab ? 'GitLab' : 'GitHub';

  test(`${on}: huddle pause leaves the pause comment, --off the resume comment, and both run the labels`, async () => {
    const h = harness({ gitlab, setup: (w) => w.issue({ number: 7, title: 'Not started', body: body(1, ['n.mjs']), assignees: ['ana'], labels: [] }) });
    assert.equal(await run(['pause', '7', '--reason', 'staging on hold'], h.ctx), 0);
    const [first] = mine(7, h);
    assert.match(first.body, /⏸️ Paused by the Coach: staging on hold/);
    assert.match(first.body, /<!-- huddle-paused -->/);
    assert.deepEqual(h.world.labelsOf(7), ['paused']);
    assert.equal(await run(['pause', '7', '--off'], h.ctx), 0);
    assert.match(mine(7, h)[1].body, /<!-- huddle-resumed -->/);
    assert.deepEqual(h.world.labelsOf(7), ['assigned']);
  });


  test(`${on}: pause creates its label on first use, and a finished resume step restores status`, async () => {
    const h = harness({
      gitlab,
      setup: coachWorld,
      wrap: (adapter) => ({
        ...adapter,
        async setLabels(issue, add, remove) {
          if (add.includes('paused')) {
            assert.ok((await adapter.listLabels()).includes('paused'), 'the repo has the label before it is applied');
          }
          return adapter.setLabels(issue, add, remove);
        },
      }),
    });
    assert.equal(await run(['pause', '5'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(5), ['paused']);
    h.world.comment(5, {
      id: 501,
      author: 'ana',
      body: stepsBody({ reason: 'Verify staging.', then: 'resume', steps: [{ do: 'Open the app.', see: 'The app opens.', else: 'Report what happened.' }] }),
      createdAt: '2026-11-22T10:00:00Z',
    });
    assert.equal(await run(['steps', '5', '--done'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(5), ['in progress']);
  });

  test(`${on}: full and scoped passes reconcile the renamed pause from Coach comments only`, async () => {
    const h = harness({
      gitlab,
      config: { ...(gitlab ? GITLAB_CONFIG : CONFIG), labels: { paused: 'on hold' } },
      setup: (w) => {
        w.issue({ number: 5, title: 'Paused', body: body(2, ['api/a.mjs']), labels: ['ready', 'needs decision'] });
        w.issue({ number: 8, title: 'Dependent', body: body(2, ['api/b.mjs'], { deps: '- #5' }), labels: ['assigned'], assignees: ['ana'] });
        w.issue({ number: 9, title: 'Closed', body: body(2, ['api/c.mjs']), labels: ['on hold', 'bug'], state: 'merged' });
        pause(5, '2026-11-22T10:00:00Z', 501)(w);
        w.comment(5, { id: 502, author: 'ana', body: resumeBody(), createdAt: '2026-11-22T11:00:00Z' });
      },
    });
    assert.equal(await run(['labels'], h.ctx), 0, h.errText());
    assert.deepEqual(new Set(h.world.labelsOf(5)), new Set(['needs decision', 'on hold']));
    assert.deepEqual(h.world.labelsOf(8), ['blocked']);
    assert.deepEqual(h.world.labelsOf(9), ['bug']);
    resume(5, '2026-11-22T12:00:00Z', 503)(h.world);
    assert.equal(await run(['labels', '--issue', '5'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(5), ['needs decision']);
  });

  test(`${on}: a full labels pass does not assign paused work`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 7, title: 'Paused before assignment', body: body(1, ['n.mjs']), labels: ['ready'] });
      pause(7, '2026-11-22T10:00:00Z', 701)(w);
    } });
    assert.equal(await run(['labels'], h.ctx), 0, h.errText());
    assert.deepEqual(h.world.labelsOf(7), ['paused']);
    assert.doesNotMatch(h.text(), /#7 assigned to/);
  });

  test(`${on}: only the Coach's login can pause or resume`, async () => {
    const h = harness({ gitlab, setup: coachWorld, wrap: (a) => ({ ...a, me: async () => 'ana' }) });
    assert.equal(await run(['pause', '5'], h.ctx), 1);
    assert.match(h.errText() + h.text(), /only the Coach/i);
    assert.equal(await run(['pause', '5', '--off'], h.ctx), 1);
    assert.deepEqual(mine(5, h), []);
  });

  test(`${on}: an Issue that is not open, and a bad argument, change nothing`, async () => {
    const h = harness({ gitlab, setup: (w) => w.issue({ number: 9, title: 'Done', body: body(1, ['x']), state: 'merged' }) });
    assert.equal(await run(['pause', '9'], h.ctx), 1);
    assert.deepEqual(mine(9, h), []);
    assert.equal(await run(['pause'], h.ctx), 2);
    assert.equal(await run(['pause', '9', '--off', '--reason', 'x'], h.ctx), 2);
  });
}
