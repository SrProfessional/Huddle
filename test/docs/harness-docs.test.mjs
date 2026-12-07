// Issue #484: the design, the README and the CHANGELOG say how the required harness shows as read-only labels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raw = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('design §22 explains the harness labels', () => {
  const t = raw('docs/design.md');
  const s22 = t.slice(t.indexOf('## 22. The labels of one Issue'), t.indexOf('## 23.'));
  assert.match(s22, /The harness labels \(Issue #484\)/);
  assert.match(s22, /## Required harness/);
  assert.match(s22, /`harness: <name>`/);
  assert.match(s22, /`harness: ` prefix identifies these labels/);
  assert.match(s22, /needs harness: A \| B/);
  assert.match(s22, /Only `harness: …` labels change/);
});

test('the README lists the harness labels and the CHANGELOG has an Unreleased entry', () => {
  assert.match(raw('README.md'), /`## Required harness`[\s\S]{0,200}`harness: <name>`/);
  const c = raw('CHANGELOG.md');
  const unreleased = c.slice(c.indexOf('## [Unreleased]'), c.indexOf('## [1.0.11]'));
  assert.match(unreleased, /Issue #484/);
  assert.match(unreleased, /harness: <name>/);
});
