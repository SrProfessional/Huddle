// Issue #468: `huddle models <issue> [--session "<model>"]` prints the models an Issue requires and checks the session's model against them.
// Read-only. Canned adapter only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { harness } from './harness.mjs';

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
