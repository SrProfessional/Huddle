// Issue #244: faster review rounds. The Coach decides about tests only when it is about to approve, a docs-only round needs no run,
// the Player runs focused tests while it fixes and the full suite once before pushing. Never CI. What the Coach runs before a merge is Issue #560 (trusted-test-run.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8').replace(/\s+/g, ' ');

test('the review skill decides about tests only before approving; a full suite runs on the head it merges, in a fresh worktree', () => {
  const t = read('skills/huddle-review/SKILL.md');
  assert.match(t, /only when you are about to approve/);
  assert.match(t, /asking for changes, do not run them/);
  assert.match(t, /fresh worktree/);
  assert.match(t, /exact head/);
  assert.doesNotMatch(t, /and run the tests yourself/);
});

test('the review skill approves a docs-only round without a run, and says so in the approval', () => {
  const t = read('skills/huddle-review/SKILL.md');
  assert.match(t, /docs-only/);
  assert.match(t, /no code and no test/);
  assert.match(t, /or only docs changed since/);
  assert.match(t, /says which case of step 3 applied/);
});

test('the play skill runs focused tests while fixing and the full suite once before pushing', () => {
  const t = read('skills/huddle-play/SKILL.md');
  assert.match(t, /tests of the area you touched/);
  assert.match(t, /full suite once, right before pushing/);
  assert.match(t, /counts you report are that last full run/);
});

test('the watch merge recheck follows the tests rule of the review, on the head merged with the current base', () => {
  const t = read('skills/huddle-watch/SKILL.md');
  assert.match(t, /its tests follow step 3 of `\/huddle-review`/);
  assert.match(t, /on the head merged with the current base/);
});

test('the answer-review skill, when it exists, runs focused tests and the full suite once before pushing', () => {
  const t = read('skills/huddle-answer-review/SKILL.md');
  assert.match(t, /focused tests/);
  assert.match(t, /full suite once/);
});

test('no CI: no workflow is added by this change', () => {
  const dir = new URL('../../.github/workflows/', import.meta.url);
  const wf = existsSync(dir) ? readdirSync(dir) : [];
  assert.deepEqual(wf.filter((f) => /review|round/i.test(f)), []);
  assert.match(read('docs/design.md'), /never CI/i);
});
