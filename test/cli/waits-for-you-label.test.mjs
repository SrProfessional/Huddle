// Issue #538: while an Issue's step list waits for the person, its status label is «waits for you» instead of «in progress». After the last step is done
// or skipped it goes back to «in progress» when the list ends with `resume`, and follows the usual rules otherwise. Read-only like the other status labels:
// the labels pass puts it on and takes it off, and one added by hand is reverted (docs/design.md §22). Canned adapters for GitHub and GitLab.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { stepsBody, stepCloseBody } from '../../lib/core/steps.mjs';
import { claimBody } from '../../lib/core/machine.mjs';
import { CONFIG, harness } from './harness.mjs';

const COACH = 'SrProfessional';
const body = (files, deps = '- None') => `## Depends on\n\n${deps}\n\n## Effort\n\n1\n\n## Allowed files\n\n${files.map((f) => `- \`${f}\``).join('\n')}\n`;
const step = (what) => ({ do: what, see: 'The Console is empty.', else: 'Send a screenshot to the Coach.' });
const list = (steps, then = 'resume') => stepsBody({ reason: 'only a person can run the Editor', then, steps: steps.map(step) });
const FILE = (after = 'resume') => `Reason: only a person can run the Editor\nAfter: ${after}\n\nStep: Open the Editor.\nSee: The Editor opens.\nOtherwise: Send a screenshot to the Coach.\n\nStep: Press Play.\nSee: The game starts.\nOtherwise: Send a screenshot to the Coach.\n`;
const labelsOf = (h, n) => h.world.labelsOf(n).sort();

for (const gitlab of [false, true]) {
  const on = gitlab ? 'GitLab' : 'GitHub';

  test(`${on}: a Player posting steps turns «in progress» into «waits for you»`, async () => {
    const player = harness({ gitlab, setup: (w) => w.issue({ number: 5, title: 'Editor', body: body(['a.mjs']), assignees: ['ana'], labels: ['in progress'] }), wrap: (a) => ({ ...a, me: async () => 'ana' }) });
    player.ctx.writeFile('/tmp/steps.txt', FILE());
    assert.equal(await run(['steps', '5', '--post', '/tmp/steps.txt'], player.ctx), 0);
    assert.deepEqual(labelsOf(player, 5), ['waits for you']);
    assert.match(player.text(), /#5 → waits for you − in progress/);
  });

  test(`${on}: the Coach marks each step done; the last one of a resume list brings «in progress» back`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 5, title: 'Editor', body: body(['a.mjs']), assignees: [COACH], labels: ['waits for you'] });
      w.comment(5, { id: 1, author: 'ana', body: list(['Open the Editor.', 'Press Play.']), createdAt: '2026-11-02T10:00:00Z' });
    } });
    assert.equal(await run(['steps', '5', '--done'], h.ctx), 0);
    assert.deepEqual(labelsOf(h, 5), ['waits for you'], 'one step still waits');
    assert.equal(await run(['steps', '5', '--done'], h.ctx), 0);
    assert.deepEqual(labelsOf(h, 5), ['in progress']);
  });

  test(`${on}: a skipped last step of a resume list brings «in progress» back too`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 6, title: 'x', body: body(['a.mjs']), assignees: [COACH], labels: ['waits for you'] });
      w.comment(6, { id: 1, author: 'ana', body: list(['Open the Editor.']), createdAt: '2026-11-02T10:00:00Z' });
    } });
    assert.equal(await run(['steps', '6', '--skip', '--note', 'not needed'], h.ctx), 0);
    assert.deepEqual(labelsOf(h, 6), ['in progress']);
  });

  test(`${on}: the last step of a none list does not resume and leaves the usual status: in progress for a started Issue`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 7, title: 'x', body: body(['a.mjs']), assignees: [COACH], labels: ['waits for you'] });
      w.comment(7, { id: 1, author: 'ana', body: list(['Open the Editor.'], 'none'), createdAt: '2026-11-02T10:00:00Z' });
    } });
    assert.equal(await run(['steps', '7', '--done'], h.ctx), 0);
    assert.doesNotMatch(h.world.commentsOf(7).map((c) => c.body).join('\n'), /huddle-resumed/, 'a none list does not resume');
    assert.deepEqual(labelsOf(h, 7), ['in progress']);
  });

  test(`${on}: a failed last step ends the wait for the person: the usual status comes back`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 8, title: 'x', body: body(['a.mjs']), assignees: [COACH], labels: ['waits for you'] });
      w.comment(8, { id: 1, author: 'ana', body: list(['Open the Editor.']), createdAt: '2026-11-02T10:00:00Z' });
    } });
    assert.equal(await run(['steps', '8', '--failed', '--note', 'it crashed'], h.ctx), 0);
    assert.deepEqual(labelsOf(h, 8), ['in progress']);
  });

  test(`${on}: a «waits for you» added by hand is reverted`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 9, title: 'Working', body: body(['a.mjs']), assignees: ['ana'], labels: ['in progress', 'waits for you'] });
      w.issue({ number: 10, title: 'Not started', body: body(['b.mjs']), assignees: ['ana'], labels: ['waits for you'] });
      w.issue({ number: 11, title: 'Steps done', body: body(['c.mjs']), assignees: ['ana'], labels: ['waits for you'] });
      w.comment(11, { id: 1, author: 'ana', body: list(['Open the Editor.']), createdAt: '2026-11-02T10:00:00Z' });
      w.comment(11, { id: 2, author: COACH, body: stepCloseBody('done', { n: 1, total: 1, do: 'Open the Editor.' }), createdAt: '2026-11-03T10:00:00Z' });
    } });
    for (const n of [9, 10, 11]) assert.equal(await run(['labels', '--issue', String(n)], h.ctx), 0);
    assert.deepEqual(labelsOf(h, 9), ['in progress'], 'no list: the session is working');
    assert.deepEqual(labelsOf(h, 10), ['assigned'], 'no list and no start: the hand label says nothing');
    assert.deepEqual(labelsOf(h, 11), ['in progress'], 'its list is finished');
  });

  test(`${on}: huddle labels --issue after huddle steps <n> --done reads the same state`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 12, title: 'x', body: body(['a.mjs']), assignees: [COACH], labels: ['in progress'] });
      w.comment(12, { id: 1, author: 'ana', body: list(['Open the Editor.', 'Press Play.']), createdAt: '2026-11-02T10:00:00Z' });
    } });
    assert.equal(await run(['labels', '--issue', '12'], h.ctx), 0);
    assert.deepEqual(labelsOf(h, 12), ['waits for you']);
    assert.equal(await run(['steps', '12', '--done'], h.ctx), 0);
    h.out.length = 0;
    assert.equal(await run(['labels', '--issue', '12'], h.ctx), 0);
    assert.deepEqual(labelsOf(h, 12), ['waits for you']);
    assert.match(h.text(), /0 label change\(s\)/);
    assert.equal(await run(['steps', '12', '--done'], h.ctx), 0);
    h.out.length = 0;
    assert.equal(await run(['labels', '--issue', '12'], h.ctx), 0);
    assert.deepEqual(labelsOf(h, 12), ['in progress']);
    assert.match(h.text(), /0 label change\(s\)/);
  });

  test(`${on}: the full labels run creates «waits for you» and reads the steps only of the Issues in progress or waiting for you`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 13, title: 'x', body: body(['a.mjs']), assignees: ['ana'], labels: ['in progress'] });
      w.comment(13, { id: 1, author: 'ana', body: list(['Open the Editor.']), createdAt: '2026-11-02T10:00:00Z' });
      w.issue({ number: 14, title: 'y', body: body(['b.mjs']), assignees: ['luis'], labels: ['assigned'] });
      w.comment(14, { id: 2, author: 'luis', body: list(['Open the Editor.']), createdAt: '2026-11-02T10:00:00Z' });
    } });
    assert.equal(await run(['labels'], h.ctx), 0);
    assert.ok('waits for you' in h.world.repoLabels());
    assert.deepEqual(labelsOf(h, 13), ['waits for you']);
    assert.deepEqual(labelsOf(h, 14), ['assigned'], 'not started: its steps are not read');
  });

  test(`${on}: huddle next counts an Issue that waits for you as started, never as one to start`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 15, title: 'x', body: body(['a.mjs']), assignees: ['ana'], labels: ['waits for you'] });
      w.comment(15, { id: 1, author: 'ana', body: list(['Open the Editor.']), createdAt: '2026-11-02T10:00:00Z' });
    }, wrap: (a) => ({ ...a, me: async () => 'ana' }) });
    assert.equal(await run(['next', '--json'], h.ctx), 0);
    const j = JSON.parse(h.text());
    assert.ok(!j.start.some((s) => s.issue === 15 || s.number === 15), 'not offered to start');
  });

  // Issue #553: a repo set up before #538 has no «waits for you» label yet. A scoped run creates it before adding it, as it does for «paused».
  test(`${on}: posting steps in a repo without «waits for you» creates the label and adds it`, async () => {
    const player = harness({ gitlab, setup: (w) => w.issue({ number: 5, title: 'Editor', body: body(['a.mjs']), assignees: ['ana'], labels: ['in progress'] }), wrap: (a) => ({ ...a, me: async () => 'ana' }) });
    assert.ok(!('waits for you' in player.world.repoLabels()), 'the repo starts without the label');
    player.ctx.writeFile('/tmp/steps.txt', FILE());
    assert.equal(await run(['steps', '5', '--post', '/tmp/steps.txt'], player.ctx), 0);
    assert.ok('waits for you' in player.world.repoLabels(), 'the scoped run created the label');
    assert.deepEqual(labelsOf(player, 5), ['waits for you']);
  });

  test(`${on}: huddle labels --issue creates a missing «waits for you» before adding it`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 5, title: 'Editor', body: body(['a.mjs']), assignees: ['ana'], labels: ['in progress'] });
      w.comment(5, { id: 1, author: 'ana', body: list(['Open the Editor.']), createdAt: '2026-11-02T10:00:00Z' });
    } });
    assert.equal(await run(['labels', '--issue', '5'], h.ctx), 0);
    assert.ok('waits for you' in h.world.repoLabels());
    assert.deepEqual(labelsOf(h, 5), ['waits for you']);
  });

  test(`${on}: when «waits for you» cannot be added, the Issue keeps «in progress» and the run says one line`, async () => {
    // The real platform took «in progress» off in the same call that failed to add «waits for you»: the fake does the same.
    const failing = (a) => ({ ...a, ensureLabels: async () => {}, setLabels: async (n, add = [], remove = []) => {
      if (add.includes('waits for you')) { await a.setLabels(n, [], remove); throw new Error("'waits for you' not found"); }
      return a.setLabels(n, add, remove);
    } });
    const h = harness({ gitlab, wrap: failing, setup: (w) => {
      w.issue({ number: 5, title: 'Editor', body: body(['a.mjs']), assignees: ['ana'], labels: ['in progress'] });
      w.comment(5, { id: 1, author: 'ana', body: list(['Open the Editor.']), createdAt: '2026-11-02T10:00:00Z' });
    } });
    assert.equal(await run(['labels', '--issue', '5'], h.ctx), 0);
    assert.deepEqual(labelsOf(h, 5), ['in progress'], 'the start label stays when its replacement was not added');
    const said = h.out.filter((l) => /could not add waits for you/.test(l));
    assert.equal(said.length, 1, h.text());
    assert.match(said[0], /#5 keeps in progress/);
  });

  // Issue #553: an Issue that already fell to «assigned» (its start label was taken off and «waits for you» never added) gets it back.
  const fallen = (w, extra = {}) => {
    w.issue({ number: 20, title: 'Fell', body: body(['a.mjs']), assignees: ['ana'], labels: ['assigned'], ...extra });
    w.comment(20, { id: 1, author: 'ana', body: list(['Open the Editor.', 'Press Play.']), createdAt: '2026-11-02T10:00:00Z' });
  };
  const withBranch = `${body(['a.mjs'])}\n## Branch\n\n\`fell-branch\`, from up-to-date \`staging\`.\n`;

  for (const scoped of [false, true]) {
    const argv = scoped ? ['labels', '--issue', '20'] : ['labels'];
    const kind = scoped ? 'scoped' : 'full';

    test(`${on}: a ${kind} run gives «waits for you» back to an Issue in «assigned» with a pending list and its start record`, async () => {
      const h = harness({ gitlab, setup: (w) => {
        fallen(w);
        w.comment(20, { id: 0, author: 'ana', body: claimBody({ id: 'mac-1', name: 'Mac' }), createdAt: '2026-11-01T10:00:00Z' });
      } });
      assert.equal(await run(argv, h.ctx), 0);
      assert.deepEqual(labelsOf(h, 20), ['waits for you']);
      assert.match(h.text(), /#20 → waits for you − assigned/);
    });

    test(`${on}: a ${kind} run gives «waits for you» back to an Issue in «assigned» with a pending list and its pushed branch`, async () => {
      const h = harness({ gitlab, setup: (w) => { fallen(w, { body: withBranch }); w.branch('fell-branch'); } });
      assert.equal(await run(argv, h.ctx), 0);
      assert.deepEqual(labelsOf(h, 20), ['waits for you']);
    });

    test(`${on}: a ${kind} run leaves alone an Issue in «assigned» with a pending list but no sign of a start`, async () => {
      const h = harness({ gitlab, setup: (w) => fallen(w, { body: withBranch }) });
      assert.equal(await run(argv, h.ctx), 0);
      assert.deepEqual(labelsOf(h, 20), ['assigned']);
    });

    test(`${on}: a ${kind} run leaves «assigned» when the list of a started Issue is finished`, async () => {
      const h = harness({ gitlab, setup: (w) => {
        fallen(w);
        w.comment(20, { id: 0, author: 'ana', body: claimBody({ id: 'mac-1', name: 'Mac' }), createdAt: '2026-11-01T10:00:00Z' });
        w.comment(20, { id: 2, author: COACH, body: stepCloseBody('done', { n: 1, total: 2, do: 'Open the Editor.' }), createdAt: '2026-11-03T10:00:00Z' });
        w.comment(20, { id: 3, author: COACH, body: stepCloseBody('done', { n: 2, total: 2, do: 'Press Play.' }), createdAt: '2026-11-03T11:00:00Z' });
      } });
      assert.equal(await run(argv, h.ctx), 0);
      assert.deepEqual(labelsOf(h, 20), ['assigned'], 'only a list that still waits for the person is a sign');
    });
  }

  test(`${on}: a checkout-choice preflight list posted before the start does not turn «assigned» into «waits for you»`, async () => {
    const tool = `${body(['a.mjs'])}\n## Needs\n\n- Editor: Unity\n\n## Branch\n\n\`tool-branch\`, from up-to-date \`staging\`.\n`;
    const h = harness({ gitlab, setup: (w) => w.issue({ number: 21, title: 'Tool', body: tool, assignees: ['ana'], labels: ['assigned'] }) });
    h.ctx.writeFile('/tmp/pre.txt', 'Reason: the main checkout has changes\nAfter: resume\n\nStep: Choose what to do with the changes.\nSee: The choice is recorded.\nOtherwise: Tell the Coach.\n');
    assert.equal(await run(['steps', '21', '--post', '/tmp/pre.txt', '--preflight'], h.ctx), 0);
    assert.deepEqual(labelsOf(h, 21), ['assigned']);
    assert.equal(await run(['labels'], h.ctx), 0);
    assert.deepEqual(labelsOf(h, 21), ['assigned'], 'never started: no branch and no start record');
  });
}

test('«waits for you» is renamable in huddle.json like the other status labels', async () => {
  const h = harness({ config: { ...CONFIG, labels: { waits: 'needs you' } }, setup: (w) => {
    w.issue({ number: 5, title: 'x', body: body(['a.mjs']), assignees: ['ana'], labels: ['in progress'] });
    w.comment(5, { id: 1, author: 'ana', body: list(['Open the Editor.']), createdAt: '2026-11-02T10:00:00Z' });
  } });
  assert.equal(await run(['labels'], h.ctx), 0);
  assert.deepEqual(h.world.labelsOf(5), ['needs you']);
  assert.ok('needs you' in h.world.repoLabels());
});

test('a scoped run creates the renamed «waits for you» label when it is missing, and repairs a fallen Issue under that name', async () => {
  const h = harness({ config: { ...CONFIG, labels: { waits: 'needs you' } }, setup: (w) => {
    w.issue({ number: 5, title: 'x', body: body(['a.mjs']), assignees: ['ana'], labels: ['in progress'] });
    w.comment(5, { id: 1, author: 'ana', body: list(['Open the Editor.']), createdAt: '2026-11-02T10:00:00Z' });
    w.issue({ number: 6, title: 'y', body: body(['b.mjs']), assignees: ['ana'], labels: ['assigned'] });
    w.comment(6, { id: 2, author: 'ana', body: claimBody({ id: 'mac-1', name: 'Mac' }), createdAt: '2026-11-01T10:00:00Z' });
    w.comment(6, { id: 3, author: 'ana', body: list(['Open the Editor.']), createdAt: '2026-11-02T10:00:00Z' });
  } });
  assert.equal(await run(['labels', '--issue', '5'], h.ctx), 0);
  assert.ok('needs you' in h.world.repoLabels());
  assert.ok(!('waits for you' in h.world.repoLabels()), 'the default name is not created');
  assert.deepEqual(h.world.labelsOf(5), ['needs you']);
  assert.equal(await run(['labels', '--issue', '6'], h.ctx), 0);
  assert.deepEqual(h.world.labelsOf(6), ['needs you']);
});
