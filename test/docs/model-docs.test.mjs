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

test('the huddle-issue skill asks which AI model the Issue needs and how the answer is written (Issue #467)', () => {
  const s = raw('skills/huddle-issue/SKILL.md');
  assert.match(s, /Does this Issue need a specific AI model\?/);
  assert.match(s, /## Required model/);
  assert.match(s, /one `- <model name>` per line/);
  assert.match(s, /`- None`/);
  assert.match(s, /several (lines|models) mean any one/);
  assert.match(s, /`model: …` labels/);
});

test('design §22, the README and the CHANGELOG say the templates and /huddle-issue write the section (Issue #467)', () => {
  const t = raw('docs/design.md');
  const s22 = t.slice(t.indexOf('## 22. The labels of one Issue'), t.indexOf('## 23.'));
  assert.match(s22, /Issue #467/);
  assert.match(s22, /templates[^.]*\/huddle-issue/);
  assert.match(raw('README.md'), /Issue templates[^|]*`\/huddle-issue`[^|]*`## Required model`|`\/huddle-issue`[^|]*asks[^|]*AI model/);
  const c = raw('CHANGELOG.md');
  assert.match(c.slice(c.indexOf('## [Unreleased]'), c.indexOf('## [1.0.10]')), /Issue #467/);
});

test('the play skill runs `huddle models` first and stops on a wrong model (Issue #468)', () => {
  for (const f of ['skills/huddle-play/SKILL.md', 'skills/huddle-play/parallel.md']) {
    const s = raw(f);
    assert.match(s, /bin\/huddle" models <n> --session/, f);
    assert.match(s, /this session uses/, f);
  }
  const s = raw('skills/huddle-play/SKILL.md');
  assert.match(s, /Switch with \/model and run \/huddle-play <n> again/);
  assert.match(s, /never guess/i);
  assert.match(s, /no label and no branch/i);
});

test('design §18, the README and the CHANGELOG describe `huddle models` (Issue #468)', () => {
  const t = raw('docs/design.md');
  const s18 = t.slice(t.indexOf('## 18. One command'), t.indexOf('## 19.'));
  assert.match(s18, /Issue #468/);
  assert.match(s18, /huddle models <issue> \[--session/);
  assert.match(raw('README.md'), /`huddle models <issue> \[--session "<model>"\]`/);
  const c = raw('CHANGELOG.md');
  assert.match(c.slice(c.indexOf('## [Unreleased]'), c.indexOf('## [1.0.10]')), /Issue #468/);
});

test('design §22 names the three reasons a requirement name gets no label (Issue #496)', () => {
  const t = raw('docs/design.md');
  const s22 = t.slice(t.indexOf('## 22. The labels of one Issue'), t.indexOf('## 23.'));
  assert.match(s22, /label would have a comma, a double quote or more than 50 characters gets no label/);
});
