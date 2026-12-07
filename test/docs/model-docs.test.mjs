// Issue #466: the design, the README and the CHANGELOG say how the required AI model shows as read-only labels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raw = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('design §22 explains the model labels', () => {
  const t = raw('docs/design.md');
  const s22 = t.slice(t.indexOf('## 22. The labels of one Issue'), t.indexOf('## 23.'));
  assert.match(s22, /The model labels \(Issue #466\)/);
  assert.match(s22, /## Required model/);
  assert.match(s22, /`model: <name>`/);
  assert.match(s22, /prefix identifies these labels/);
  assert.match(s22, /needs model: A \| B/);
  assert.match(s22, /Only `model: …` labels change/);
});

test('the README lists the model labels and the CHANGELOG has an Unreleased entry', () => {
  assert.match(raw('README.md'), /`## Required model`[\s\S]{0,200}`model: <name>`/);
  const c = raw('CHANGELOG.md');
  const unreleased = c.slice(c.indexOf('## [Unreleased]'), c.indexOf('## [1.0.10]'));
  assert.match(unreleased, /Issue #466/);
  assert.match(unreleased, /model: <name>/);
});
