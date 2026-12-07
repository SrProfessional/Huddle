// Issue #484: `huddle labels` shows the harness an Issue requires as read-only `harness: <name>` labels, and `huddle next` says it. Fakes only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { harness } from './harness.mjs';

const body = (harnesses, models) => `## Goal\n\nx\n\n## Depends on\n\n- None\n\n${models ? `## Required model\n\n${models}\n\n` : ''}## Required harness\n\n${harnesses}\n\n## Effort\n\n1\n\n## Allowed files\n\n- \`a.mjs\`\n`;
// The status pass moves the status label as it likes; these tests look at every other label.
const STATUS = new Set(['ready', 'assigned', 'in progress', 'in review', 'blocked', 'paused', 'needs decision', 'changes requested from Coach']);
const others = (h, n) => h.world.labelsOf(n).filter((l) => !STATUS.has(l)).sort();
const plain = '## Goal\n\nx\n\n## Depends on\n\n- None\n';

for (const gitlab of [false, true]) {
  const kind = gitlab ? 'gitlab' : 'github';
  const make = (setup) => harness({ gitlab, setup });

  test(`[${kind}] the labels pass adds one label per harness, and removing a line removes its label`, async () => {
    const h = make((w) => w.issue({ number: 1, body: body('- Claude Code\n- Codex'), labels: ['ready'] }));
    assert.equal(await run(['labels'], h.ctx), 0);
    assert.deepEqual(others(h, 1), ['harness: Claude Code', 'harness: Codex']);
    h.world.issue({ number: 1, body: body('- Claude Code'), labels: h.world.labelsOf(1) });
    assert.equal(await run(['labels'], h.ctx), 0);
    assert.deepEqual(others(h, 1), ['harness: Claude Code']);
  });

  test(`[${kind}] a hand edit is reverted, and no other label is touched`, async () => {
    const h = make((w) => {
      w.issue({ number: 2, body: body('- None', '- Opus 5.5'), labels: ['ready', 'design', 'bug', 'custom', 'model: Opus 5.5', 'harness: Fake'] });
      w.issue({ number: 3, body: plain, labels: ['ready', 'harness: Old'] });
    });
    assert.equal(await run(['labels'], h.ctx), 0);
    assert.deepEqual(others(h, 2), ['bug', 'custom', 'design', 'model: Opus 5.5']);
    assert.deepEqual(others(h, 3), [], 'no section: no harness label');
  });

  test(`[${kind}] a missing label is created with the neutral colour of the model labels, and a second pass changes nothing`, async () => {
    const created = [];
    const h = harness({
      gitlab,
      setup: (w) => w.issue({ number: 4, body: body('- Codex'), labels: ['ready'] }),
      wrap: (a) => ({ ...a, ensureLabels: async (labels) => { created.push(...labels); return a.ensureLabels(labels); } }),
    });
    await run(['labels'], h.ctx);
    const label = created.find((l) => l.name === 'harness: Codex');
    assert.equal(label?.color, 'ededed');
    assert.match(label.description, /harness/);
    h.out.length = 0;
    assert.equal(await run(['labels'], h.ctx), 0);
    assert.doesNotMatch(h.text(), /harness:/);
    assert.match(h.text(), /0 label change\(s\)/);
  });

  test(`[${kind}] a scoped run reads the harness section too, and a closed Issue is left alone`, async () => {
    const h = make((w) => {
      w.issue({ number: 5, body: body('- Codex'), labels: ['ready'] });
      w.issue({ number: 6, state: 'merged', body: body('- Codex'), labels: [] });
    });
    assert.equal(await run(['labels', '--issue', '5'], h.ctx), 0);
    assert.ok(h.world.labelsOf(5).includes('harness: Codex'));
    assert.deepEqual(others(h, 6), []);
  });

  test(`[${kind}] --dry-run changes nothing`, async () => {
    const h = make((w) => w.issue({ number: 7, body: body('- Codex'), labels: ['ready', 'harness: Fake'] }));
    assert.equal(await run(['labels', '--dry-run'], h.ctx), 0);
    assert.deepEqual(others(h, 7), ['harness: Fake']);
    assert.match(h.text(), /#7 \+ harness: Codex − harness: Fake/);
  });

  test(`[${kind}] huddle next says «needs harness», next to «needs model» when it has both`, async () => {
    const h = harness({
      gitlab,
      setup: (w) => {
        w.issue({ number: 8, title: 'Needs harness', body: body('- Claude Code\n- Codex'), assignees: ['ana'], labels: ['assigned'] });
        w.issue({ number: 9, title: 'Any harness', body: body('- None'), assignees: ['ana'], labels: ['assigned'] });
        w.issue({ number: 10, title: 'Needs both', body: body('- Codex', '- Opus 5.5').replace('`a.mjs`', '`b.mjs`'), assignees: ['ana'], labels: ['assigned'] });
      },
      wrap: (a) => ({ ...a, me: async () => 'ana' }),
    });
    h.ctx.updateCachePath = '/data/u.json';
    assert.equal(await run(['next'], h.ctx), 0);
    assert.match(h.text(), /#8 \(effort 1\) Needs harness \(needs harness: Claude Code \| Codex\)/);
    assert.doesNotMatch(h.text(), /#9 .*needs harness/);
    assert.match(h.text(), /#10 .*\(needs model: Opus 5\.5\) \(needs harness: Codex\)/);
    h.out.length = 0;
    await run(['next', '--json'], h.ctx);
    const json = JSON.parse(h.text());
    const all = [...json.start, ...json.wait];
    assert.deepEqual(all.find((s) => s.issue === 8).harnesses, ['Claude Code', 'Codex']);
    assert.equal(all.find((s) => s.issue === 9).harnesses, undefined);
  });
}

// Issue #488: a line that cannot be a label name is skipped. The fakes accept any name, so GitHub's two rules are modelled here: at most 50
// characters, and `gh` splits `--add-label` at commas. The GitLab fake already splits at commas.
const strict = (gitlab) => (a) => (gitlab ? a : {
  ...a,
  ensureLabels: async (labels) => {
    for (const l of labels) if (l.name.length > 50) throw new Error('Validation Failed: name is too long (maximum is 50 characters) (HTTP 422)');
    return a.ensureLabels(labels);
  },
  setLabels: async (n, add, remove) => {
    for (const l of add) if (l.includes(',')) throw new Error(`could not add label: '${l.split(',')[1]}' not found`);
    return a.setLabels(n, add, remove);
  },
});

for (const gitlab of [false, true]) {
  const kind = gitlab ? 'gitlab' : 'github';
  const long = 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
  const fits = 'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy';

  for (const [what, bad] of [['too long a name', long], ['a name with a comma', 'Claude Code, Codex']]) {
    test(`[${kind}] ${what} is skipped with one line, and the rest of the pass completes`, async () => {
      const h = harness({
        gitlab,
        setup: (w) => {
          w.issue({ number: 1, title: 'Bad line', body: body(`- ${bad}\n- Claude Code`), labels: ['ready'] });
          w.issue({ number: 2, title: 'Later', body: body(`- ${fits}`), labels: ['ready'] });
        },
        wrap: strict(gitlab),
      });
      assert.equal(await run(['labels'], h.ctx), 0);
      assert.deepEqual(others(h, 1), ['harness: Claude Code']);
      assert.deepEqual(others(h, 2), [`harness: ${fits}`], 'a label of exactly 50 characters is made');
      const lines = h.out.filter((l) => l.includes(bad));
      assert.equal(lines.length, 1);
      assert.match(lines[0], /^#1 skipped/);
    });
  }

  test(`[${kind}] a scoped and a dry run say what they skipped`, async () => {
    const h = harness({ gitlab, setup: (w) => w.issue({ number: 3, body: body('- Claude Code, Codex'), labels: ['ready'] }), wrap: strict(gitlab) });
    assert.equal(await run(['labels', '--issue', '3'], h.ctx), 0);
    assert.match(h.text(), /#3 skipped.*«Claude Code, Codex»/);
    h.out.length = 0;
    assert.equal(await run(['labels', '--dry-run'], h.ctx), 0);
    assert.match(h.text(), /#3 skipped.*«Claude Code, Codex»/);
    assert.deepEqual(others(h, 3), []);
  });
}

test('an Issue with bad lines in both sections gets one line for all of them', async () => {
  const h = harness({ setup: (w) => w.issue({ number: 11, body: body('- Claude Code, Codex', '- Opus 5.5, Astra 6.2'), labels: ['ready'] }) });
  assert.equal(await run(['labels'], h.ctx), 0);
  const lines = h.out.filter((l) => l.includes('skipped'));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^#11 skipped.*«Opus 5\.5, Astra 6\.2».*«Claude Code, Codex»/);
  assert.deepEqual(others(h, 11), []);
});
