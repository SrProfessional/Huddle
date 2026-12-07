// Issue #486: `huddle harness <issue> [--session "<name>"]` prints the harnesses an Issue requires and checks the one running the command.
// Read-only. Canned adapter only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { toolOf } from '../../lib/cli/main.mjs';
import { harness } from './harness.mjs';

const body = (name) => `## Goal\n\nx\n\n${name === null ? '' : `## Required harness\n\n${name}\n\n`}## Depends on\n\n- None\n`;
const world = (w) => {
  w.issue({ number: 5, body: body('- Codex') });
  w.issue({ number: 6, body: body(null) });
  w.issue({ number: 7, body: body('- Claude Code\n- Codex') });
  w.issue({ number: 8, body: body('- Codex'), state: 'closed-by-hand' });
};
const on = (tool, opts = {}) => {
  const h = harness({ setup: world, ...opts });
  h.ctx.tool = tool;
  return h;
};

for (const gitlab of [false, true]) {
  const name = gitlab ? 'gitlab' : 'github';
  test(`[${name}] the detected harness is checked without --session`, async () => {
    const ok = on(toolOf({ CODEX_THREAD_ID: 't' }), { gitlab });
    assert.equal(await run(['harness', '5'], ok.ctx), 0);
    assert.equal(ok.text(), '#5 requires: Codex');
    const bad = on(toolOf({}), { gitlab });
    assert.equal(await run(['harness', '5'], bad.ctx), 1);
    assert.equal(bad.text(), '#5 needs Codex; this session is Claude Code');
  });

  test(`[${name}] a list is any-of and no requirement always passes`, async () => {
    for (const tool of ['claude', 'codex']) {
      const list = on(tool, { gitlab });
      assert.equal(await run(['harness', '7'], list.ctx), 0);
      assert.equal(list.text(), '#7 requires: Claude Code | Codex');
      const none = on(tool, { gitlab });
      assert.equal(await run(['harness', '6'], none.ctx), 0);
      assert.equal(none.text(), '#6 requires no specific harness');
    }
  });

  test(`[${name}] --session overrides the detected harness`, async () => {
    const ok = on('claude', { gitlab });
    assert.equal(await run(['harness', '5', '--session', 'OpenAI Codex'], ok.ctx), 0);
    const bad = on('codex', { gitlab });
    assert.equal(await run(['harness', '5', '--session', 'Fake Tool'], bad.ctx), 1);
    assert.equal(bad.text(), '#5 needs Codex; this session is Fake Tool');
  });
}

test('a missing or closed Issue is one clear line and exit 1', async () => {
  for (const n of ['99', '8']) {
    const h = on('codex');
    assert.equal(await run(['harness', n], h.ctx), 1);
    assert.equal(h.text(), `#${n} is not an open Issue`);
  }
});

test('bad arguments are exit 2 and the usage line names the command', async () => {
  for (const args of [['harness'], ['harness', 'abc'], ['harness', '0'], ['harness', '5', '--session'], ['harness', '5', '--session', ' '], ['harness', '5', '--bogus'], ['harness', '5', '6']]) {
    const h = on('claude');
    assert.equal(await run(args, h.ctx), 2, args.join(' '));
    assert.match(h.errText(), /harness <issue> \[--session "<name>"\]/);
  }
});

// Issue #491: an interrupted Issue offered under `resume` carries what it requires too.
test('an interrupted resume entry of next --json carries the required harnesses and models', async () => {
  const T0 = Date.parse('2026-11-22T12:00:00Z');
  const setup = (w) => w.issue({ number: 21, assignees: ['ana'], labels: ['in progress'], body: '## Depends on\n\n- None\n\n## Branch\n\n`h21-work`\n\n## Required model\n\n- Opus 5.5\n\n## Required harness\n\n- Codex\n' });
  const h = harness({ setup, wrap: (a) => ({ ...a, me: async () => 'ana' }) });
  const git = (args) => (args[0] === 'rev-list' ? '3\n' : args[0] === 'log' ? `${(T0 - 2 * 60 * 60 * 1000) / 1000}\n` : '');
  Object.assign(h.ctx, { sharedDir: '/home/.huddle', session: { tool: 'claude', id: 'S2' }, now: () => T0, git });
  assert.equal(await run(['next', '--json'], h.ctx), 0);
  const [entry] = JSON.parse(h.text()).resume;
  assert.equal(entry.kind, 'interrupted');
  assert.deepEqual(entry.harnesses, ['Codex']);
  assert.deepEqual(entry.models, ['Opus 5.5']);
});

// Issue #494: a line that cannot be read is explained, instead of reading like a harness mismatch.
const UNREADABLE = [['a comma', 'Claude Code, Codex'], ['too long a name', 'x'.repeat(42)], ['a double quote', '"Codex"']];

for (const gitlab of [false, true]) {
  for (const [what, bad] of UNREADABLE) {
    test(`[${gitlab ? 'gitlab' : 'github'}] ${what} exits 1 with one explaining line, even when another line matches`, async () => {
      for (const args of [['harness', '5'], ['harness', '5', '--session', 'Codex']]) {
        const h = on('codex', { gitlab, setup: (w) => w.issue({ number: 5, body: body(`- ${bad}\n- Codex`) }) });
        assert.equal(await run(args, h.ctx), 1, args.join(' '));
        assert.equal(h.text(), `#5 cannot read «${bad}» under «Required harness»: write one name per line (no comma or double quote, at most 41 characters)`);
      }
    });
  }
}
