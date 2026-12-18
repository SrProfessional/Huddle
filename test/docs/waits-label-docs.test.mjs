// Issue #555: docs/design.md §22 describes the «waits for you» rules of the labels pass as the code runs them since Issue #553.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raw = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const s22 = () => {
  const t = raw('docs/design.md');
  return t.slice(t.indexOf('## 22. The labels of one Issue'), t.indexOf('## 23.'));
};

test('design §22: the pass reads the steps of an assigned Issue with a sign of a start and gives it «waits for you» back', () => {
  const s = s22();
  assert.match(s, /`assigned` Issue that shows a sign of a start: its machine claim comment[^.]*or its branch on the remote/);
  assert.match(s, /while a step is pending it counts as started and gets `waits for you` back/);
  assert.match(s, /Issue #553/);
});

test('design §22: a scoped run creates a missing «waits for you» or «paused» label before adding it', () => {
  assert.match(s22(), /needs to apply `paused` or `waits for you`[^.]*creates that label first if it is missing/);
});

test('design §22: a start label comes off only once its replacement is on', () => {
  const s = s22();
  assert.match(s, /A start label comes off only once its replacement is on/);
  assert.match(s, /adds the new one first[^.]*takes the old one off only after that succeeds/);
});
