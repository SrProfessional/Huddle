// Issue #466: `huddle labels` shows the AI model an Issue requires as read-only `model: <name>` labels, and `huddle next` says it. Fakes only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { harness } from './harness.mjs';

const body = (models) => `## Goal\n\nx\n\n## Depends on\n\n- None\n\n## Required model\n\n${models}\n\n## Effort\n\n1\n\n## Allowed files\n\n- \`a.mjs\`\n`;
// The status pass moves the status label as it likes; these tests look at every other label.
const STATUS = new Set(['ready', 'assigned', 'in progress', 'in review', 'blocked', 'paused', 'needs decision', 'changes requested from Coach']);
const others = (h, n) => h.world.labelsOf(n).filter((l) => !STATUS.has(l)).sort();
const plain = '## Goal\n\nx\n\n## Depends on\n\n- None\n';

for (const gitlab of [false, true]) {
  const kind = gitlab ? 'gitlab' : 'github';
  const make = (setup) => harness({ gitlab, setup });

  test(`[${kind}] the labels pass adds one label per model, and removing a line removes its label`, async () => {
    const h = make((w) => w.issue({ number: 1, body: body('- Opus 5.5\n- Astra 6.2'), labels: ['ready'] }));
    assert.equal(await run(['labels'], h.ctx), 0);
    assert.deepEqual(others(h, 1), ['model: Astra 6.2', 'model: Opus 5.5']);
    h.world.issue({ number: 1, body: body('- Opus 5.5'), labels: h.world.labelsOf(1) });
    assert.equal(await run(['labels'], h.ctx), 0);
    assert.deepEqual(others(h, 1), ['model: Opus 5.5']);
  });

  test(`[${kind}] a model label nobody asks for is taken off, and no other label is touched`, async () => {
    const h = make((w) => {
      w.issue({ number: 2, body: body('- None'), labels: ['ready', 'design', 'bug', 'custom', 'model: Fake'] });
      w.issue({ number: 3, body: plain, labels: ['ready', 'model: Old'] });
    });
    assert.equal(await run(['labels'], h.ctx), 0);
    assert.deepEqual(others(h, 2), ['bug', 'custom', 'design']);
    assert.deepEqual(others(h, 3), [], 'no section: no model label');
  });

  test(`[${kind}] a missing label is created with a neutral colour and a second pass changes nothing`, async () => {
    const h = make((w) => w.issue({ number: 4, body: body('- Opus 5.5'), labels: ['ready'] }));
    await run(['labels'], h.ctx);
    h.out.length = 0;
    assert.equal(await run(['labels'], h.ctx), 0);
    assert.doesNotMatch(h.text(), /model:/);
    assert.match(h.text(), /0 label change\(s\)/);
  });

  test(`[${kind}] a scoped run reads the model section of its Issue too, and a closed Issue is left alone`, async () => {
    const h = make((w) => {
      w.issue({ number: 5, body: body('- Opus 5.5'), labels: ['ready'] });
      w.issue({ number: 6, state: 'merged', body: body('- Opus 5.5'), labels: [] });
    });
    assert.equal(await run(['labels', '--issue', '5'], h.ctx), 0);
    assert.ok(h.world.labelsOf(5).includes('model: Opus 5.5'));
    assert.deepEqual(others(h, 6), []);
  });

  test(`[${kind}] --dry-run changes nothing`, async () => {
    const h = make((w) => w.issue({ number: 7, body: body('- Opus 5.5'), labels: ['ready', 'model: Fake'] }));
    assert.equal(await run(['labels', '--dry-run'], h.ctx), 0);
    assert.deepEqual(others(h, 7), ['model: Fake']);
    assert.match(h.text(), /#7 \+ model: Opus 5\.5 − model: Fake/);
  });

  test(`[${kind}] huddle next says «needs model» for an Issue that has them`, async () => {
    const h = harness({
      gitlab,
      setup: (w) => {
        w.issue({ number: 8, title: 'Needs models', body: body('- Opus 5.5\n- Astra 6.2'), assignees: ['ana'], labels: ['assigned'] });
        w.issue({ number: 9, title: 'Any model', body: body('- None'), assignees: ['ana'], labels: ['assigned'] });
      },
      wrap: (a) => ({ ...a, me: async () => 'ana' }),
    });
    h.ctx.updateCachePath = '/data/u.json';
    assert.equal(await run(['next'], h.ctx), 0);
    assert.match(h.text(), /#8 \(effort 1\) Needs models \(needs model: Opus 5\.5 \| Astra 6\.2\)/);
    assert.doesNotMatch(h.text(), /#9 .*needs model/);
    h.out.length = 0;
    await run(['next', '--json'], h.ctx);
    const start = JSON.parse(h.text()).start;
    assert.deepEqual(start.find((s) => s.issue === 8).models, ['Opus 5.5', 'Astra 6.2']);
    assert.equal(start.find((s) => s.issue === 9)?.models, undefined);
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
  const long = 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
  const fits = 'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy';

  for (const [what, bad] of [['too long a name', long], ['a name with a comma', 'Opus 5.5, Astra 6.2'], ['a name with a double quote', 'Opus "5.5"']]) {
    test(`[${kind}] ${what} is skipped with one line, and the rest of the pass completes`, async () => {
      const h = harness({
        gitlab,
        setup: (w) => {
          w.issue({ number: 1, title: 'Bad line', body: body(`- ${bad}\n- Opus 5.5`), labels: ['ready'] });
          w.issue({ number: 2, title: 'Later', body: body(`- ${fits}`), labels: ['ready'] });
        },
        wrap: strict(gitlab),
      });
      assert.equal(await run(['labels'], h.ctx), 0);
      assert.deepEqual(others(h, 1), ['model: Opus 5.5']);
      assert.deepEqual(others(h, 2), [`model: ${fits}`], 'a label of exactly 50 characters is made');
      const lines = h.out.filter((l) => l.includes(bad));
      assert.equal(lines.length, 1);
      assert.match(lines[0], /^#1 skipped, cannot be a label \(a comma, a double quote, or over 50 characters\)/);
    });
  }

  test(`[${kind}] a scoped and a dry run say what they skipped`, async () => {
    const h = harness({ gitlab, setup: (w) => w.issue({ number: 3, body: body('- Opus 5.5, Astra 6.2'), labels: ['ready'] }), wrap: strict(gitlab) });
    assert.equal(await run(['labels', '--issue', '3'], h.ctx), 0);
    assert.match(h.text(), /#3 skipped.*«Opus 5.5, Astra 6.2»/);
    h.out.length = 0;
    assert.equal(await run(['labels', '--dry-run'], h.ctx), 0);
    assert.match(h.text(), /#3 skipped.*«Opus 5.5, Astra 6.2»/);
    assert.deepEqual(others(h, 3), []);
  });
}
