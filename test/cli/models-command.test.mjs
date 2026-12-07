// Issue #468: `huddle models <issue> [--session "<model>"]` prints the models an Issue requires and checks the session's model against them.
// Read-only. Canned adapter only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { harness, request } from './harness.mjs';

const body = (model) => `## Goal\n\nx\n\n${model === null ? '' : `## Required model\n\n${model}\n\n`}## Depends on\n\n- None\n`;
const world = (w) => {
  w.issue({ number: 5, body: body('- Opus 5.5\n- Sonnet 5.5') });
  w.issue({ number: 6, body: body(null) });
};

for (const gitlab of [false, true]) {
  test(`[${gitlab ? 'gitlab' : 'github'}] models <n> prints the required models`, async () => {
    const h = harness({ gitlab, setup: world });
    assert.equal(await run(['models', '5'], h.ctx), 0);
    assert.equal(h.text(), '#5 requires: Opus 5.5 | Sonnet 5.5');
    const n = harness({ gitlab, setup: world });
    assert.equal(await run(['models', '6'], n.ctx), 0);
    assert.equal(n.text(), '#6 requires no specific model');
  });

  test(`[${gitlab ? 'gitlab' : 'github'}] --session exits 0 on a match (any spelling) and 1 with one line otherwise`, async () => {
    const ok = harness({ gitlab, setup: world });
    assert.equal(await run(['models', '5', '--session', 'claude-sonnet-5-5'], ok.ctx), 0);
    assert.match(ok.text(), /#5 requires: Opus 5\.5 \| Sonnet 5\.5/);
    const none = harness({ gitlab, setup: world });
    assert.equal(await run(['models', '6', '--session', 'whatever'], none.ctx), 0);
    const bad = harness({ gitlab, setup: world });
    assert.equal(await run(['models', '5', '--session', 'Haiku 4.5'], bad.ctx), 1);
    assert.equal(bad.text().trim().split('\n').length, 1);
    assert.match(bad.text(), /#5 needs Opus 5\.5 \| Sonnet 5\.5; this session uses Haiku 4\.5/);
  });
}

test('a missing or closed Issue is one clear line and exit 1', async () => {
  const h = harness({ setup: world });
  assert.equal(await run(['models', '99', '--session', 'x'], h.ctx), 1);
  assert.match(h.text(), /#99 is not an open Issue/);
});

test('bad arguments are exit 2', async () => {
  for (const args of [['models'], ['models', 'abc'], ['models', '5', '--session'], ['models', '5', '--bogus'], ['models', '5', '6']]) {
    const h = harness({ setup: world });
    assert.equal(await run(args, h.ctx), 2, args.join(' '));
  }
});

// Issue #491: a resumed Issue is checked like a new one, so its `resume` entry carries what it requires.
const resumed = (extra) => (w) => {
  w.issue({ number: 9, title: 'Answered', body: `## Depends on\n\n- None\n${extra}`, assignees: ['ana'], labels: ['in progress'] });
  w.comment(9, request(1));
};
const asAna = (gitlab, extra) => harness({ gitlab, setup: resumed(extra), wrap: (a) => ({ ...a, me: async () => 'ana' }) });
const BOTH = '\n## Required model\n\n- Opus 5.5\n- Sonnet 5.5\n\n## Required harness\n\n- Codex\n';

for (const gitlab of [false, true]) {
  const name = gitlab ? 'gitlab' : 'github';
  test(`[${name}] a resume entry of next --json carries the required models and harnesses`, async () => {
    const h = asAna(gitlab, BOTH);
    assert.equal(await run(['next', '--json'], h.ctx), 0);
    const [entry] = JSON.parse(h.text()).resume;
    assert.equal(entry.kind, 'request');
    assert.deepEqual(entry.models, ['Opus 5.5', 'Sonnet 5.5']);
    assert.deepEqual(entry.harnesses, ['Codex']);
  });

  test(`[${name}] a resume entry with no requirement has neither field, and next says in words what one requires`, async () => {
    const none = asAna(gitlab, '');
    await run(['next', '--json'], none.ctx);
    const [entry] = JSON.parse(none.text()).resume;
    assert.equal(entry.issue, 9);
    assert.ok(!('models' in entry) && !('harnesses' in entry));
    const words = asAna(gitlab, BOTH);
    await run(['next'], words.ctx);
    assert.match(words.text(), /#9 Answered \(needs model: Opus 5\.5 \| Sonnet 5\.5\) \(needs harness: Codex\)/);
  });
}

// Issue #494: a line that cannot be read is explained, instead of reading like a model mismatch.
const UNREADABLE = [['a comma', 'Opus 5.5, Sonnet 5.5'], ['too long a name', 'x'.repeat(44)], ['a double quote', 'Opus "5.5"']];

for (const gitlab of [false, true]) {
  for (const [what, bad] of UNREADABLE) {
    test(`[${gitlab ? 'gitlab' : 'github'}] ${what} exits 1 with one explaining line, even when another line matches`, async () => {
      for (const args of [['models', '5'], ['models', '5', '--session', 'Sonnet 5.5']]) {
        const h = harness({ gitlab, setup: (w) => w.issue({ number: 5, body: body(`- ${bad}\n- Sonnet 5.5`) }) });
        assert.equal(await run(args, h.ctx), 1, args.join(' '));
        assert.equal(h.text(), `#5 cannot read «${bad}» under «Required model»: write one name per line (no comma or double quote, at most 43 characters)`);
      }
    });
  }
}

test('several unreadable lines are named in the one line', async () => {
  const h = harness({ setup: (w) => w.issue({ number: 5, body: body('- A, B\n- "C"') }) });
  assert.equal(await run(['models', '5'], h.ctx), 1);
  assert.equal(h.text().split('\n').length, 1);
  assert.match(h.text(), /«A, B», «"C"»/);
});
