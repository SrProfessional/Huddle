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

test('the huddle-issue skill asks which harness the Issue needs and how the answer is written (Issue #485)', () => {
  const s = raw('skills/huddle-issue/SKILL.md');
  assert.match(s, /Does this Issue need a specific harness \(Claude Code or Codex\)\?/);
  assert.match(s, /## Required harness/);
  assert.match(s, /one `- <harness name>` per line/);
  assert.match(s, /`- None` when any harness will do/);
  assert.match(s, /several harnesses mean any one of them/);
  assert.match(s, /`harness: …` labels/);
});

test('design §22, the README and the CHANGELOG say the templates and /huddle-issue write the section (Issue #485)', () => {
  const t = raw('docs/design.md');
  const s22 = t.slice(t.indexOf('## 22. The labels of one Issue'), t.indexOf('## 23.'));
  assert.match(s22, /templates of both platforms carry the optional section[^.]*`\/huddle-issue` asks[^.]*Issue #485/);
  assert.match(raw('README.md'), /Issue templates[^|]*`\/huddle-issue` asks which harness[^|]*`## Required harness`/);
  const c = raw('CHANGELOG.md');
  assert.match(c.slice(c.indexOf('## [Unreleased]'), c.indexOf('## [1.0.11]')), /Issue #485/);
});

test('the play skill runs `huddle harness` next to the model check and stops with the closing line (Issue #486)', () => {
  for (const f of ['skills/huddle-play/SKILL.md', 'skills/huddle-play/parallel.md']) {
    const s = raw(f);
    assert.match(s, /bin\/huddle" harness <n>/, f);
    assert.match(s, /«⛔ Issue #N stopped: it needs <harnesses>; this session is <harness>\. Open it there and run \/huddle-play <n> again\.»/, f);
    assert.match(s, /`\$huddle-play <n>`/, f);
    assert.match(s, /both checks fail[^.]*one closing message/i, f);
    assert.ok(s.indexOf('bin/huddle" harness <n>') - s.indexOf('bin/huddle" models <n>') < 1500, `${f}: next to the model check`);
  }
  const s = raw('skills/huddle-play/SKILL.md');
  assert.match(s, /first when an Issue starts or resumes, Issue #486/);
  assert.ok(s.indexOf('bin/huddle" harness <n>') < s.indexOf('## Start an Issue'));
  assert.match(s.slice(s.indexOf('bin/huddle" harness <n>'), s.indexOf('## Which one is it?')), /no label and no branch/);
});

test('design §18, the README and the CHANGELOG describe `huddle harness` (Issue #486)', () => {
  const t = raw('docs/design.md');
  const s18 = t.slice(t.indexOf('## 18. One command'), t.indexOf('## 19.'));
  assert.match(s18, /Issue #486/);
  assert.match(s18, /huddle harness <issue> \[--session "<name>"\]/);
  assert.match(raw('README.md'), /`huddle harness <issue> \[--session "<name>"\]`/);
  const c = raw('CHANGELOG.md');
  assert.match(c.slice(c.indexOf('## [Unreleased]'), c.indexOf('## [1.0.11]')), /Issue #486/);
});

test('the huddle-issue skill never writes a required model without a required harness (Issue #504)', () => {
  const s = raw('skills/huddle-issue/SKILL.md');
  const line = s.split('\n').find((l) => l.includes('**Required harness:**'));
  assert.match(line, /never write a `## Required model` section with names without a `## Required harness` section with at least one name/i);
  assert.match(line, /names a model and no harness, ask for the harness/i);
  assert.match(line, /«no, any harness will do» is not (a|one of the) choices?/i);
  assert.match(line, /never guess (it|the harness) from the model's name/i);
});

test('the task and design templates say a required model needs a required harness (Issue #504)', () => {
  for (const f of [
    '.github/ISSUE_TEMPLATE/task.md', '.github/ISSUE_TEMPLATE/design.md',
    'templates/github/ISSUE_TEMPLATE/task.md', 'templates/github/ISSUE_TEMPLATE/design.md',
    'templates/gitlab/issue_templates/Task.md', 'templates/gitlab/issue_templates/Design.md',
  ]) {
    const t = raw(f).replace(/\r\n/g, '\n');
    const model = t.slice(t.indexOf('## Required model'), t.indexOf('## Required harness'));
    assert.match(model, /When you name a model, also name at least one harness under «Required harness»/, f);
    assert.match(model, /Huddle does not guess it from the model's name/, f);
  }
});

test('design §22 and the CHANGELOG say a required model comes with a required harness (Issue #504)', () => {
  const t = raw('docs/design.md');
  const s22 = t.slice(t.indexOf('## 22. The labels of one Issue'), t.indexOf('## 23.'));
  assert.match(s22, /whoever requires a model also states the harness[^.]*Issue #504/i);
  const c = raw('CHANGELOG.md');
  assert.match(c.slice(c.indexOf('## [Unreleased]'), c.indexOf('## [1.0.12]')), /Issue #504/);
});
