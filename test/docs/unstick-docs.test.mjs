// Issue #470: the design, the README and the CHANGELOG describe `huddle unstick`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raw = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('design §24 has «Unsticking an Issue» with the seven findings, the read-only rule and the Coach-only rule', () => {
  const t = raw('docs/design.md');
  const s24 = t.slice(t.indexOf('## 24. The effort of an Issue'), t.indexOf('## 25.'));
  assert.match(s24, /Unsticking an Issue \(Issue #470\)/);
  for (const id of ['labels', 'stale-decision', 'dead-dependency', 'circle', 'empty-start', 'gone-holder', 'bad-assignee']) assert.match(s24, new RegExp(`\`${id}\``), id);
  assert.match(s24, /huddle unstick \[<issue>\] \[--json\]/);
  assert.match(s24, /read-only/i);
  assert.match(s24, /huddle unstick is for the Coach/);
  assert.match(s24, /huddle next[\s\S]{0,200}pointer line/);
});

test('the README lists the command and the CHANGELOG has an Unreleased entry', () => {
  assert.match(raw('README.md'), /\| `huddle unstick \[<issue>\] \[--json\]` \| Coach \|/);
  const c = raw('CHANGELOG.md');
  const unreleased = c.slice(c.indexOf('## [Unreleased]'), c.indexOf('## [1.0.10]'));
  assert.match(unreleased, /`huddle unstick[^`]*`[^\n]*\(Issue #470\)/);
});

// --- Issue #471 ---------------------------------------------------------------------------------------------------------------------

test('design §24 says what --fix and --apply do, that they ask the Coach, comment and never merge, close, edit a PR/MR or delete', () => {
  const t = raw('docs/design.md');
  const s24 = t.slice(t.indexOf('## 24. The effort of an Issue'), t.indexOf('## 25.'));
  assert.match(s24, /Fixing what is stuck \(Issue #471\)/);
  assert.match(s24, /huddle unstick \[<issue>\] --fix/);
  assert.match(s24, /huddle unstick <issue> --apply <id>\[=<value>\]/);
  assert.match(s24, /🔧 Unstuck by the Coach/);
  assert.match(s24, /huddle labels --issue <n>/);
  assert.match(s24, /No fix merges, closes or reopens an Issue, edits a PR\/MR or deletes a branch or any work/);
  assert.match(s24, /`\/huddle-unstick`/);
  assert.match(s24, /multiple choice/);
});

test('the skill asks each finding that needs a word as a multiple choice, and is registered', () => {
  const skill = raw('skills/huddle-unstick/SKILL.md').replace(/\s+/g, ' ');
  assert.match(skill, /^--- name: huddle-unstick /);
  assert.match(skill, /unstick \[<issue>\] --json/);
  assert.match(skill, /unstick \[<issue>\] --fix/);
  assert.match(skill, /unstick <issue> --apply <finding id>/);
  assert.match(skill, /AskUserQuestion.*?request_user_input/s);
  assert.match(skill, /recommended fix first/);
  assert.match(skill, /what each option changes and what stays blocked/);
  assert.match(skill, /Issue number and title, its area/);
  for (const id of ['dead-dependency', 'circle', 'gone-holder', 'bad-assignee']) assert.match(skill, new RegExp(`\`${id}\``), id);
  assert.match(skill, /Never merge, close, reopen or delete/);
  assert.match(JSON.parse(raw('.claude-plugin/plugin.json')).description, /huddle-unstick/);
  const readme = raw('README.md');
  assert.match(readme, /\| `\/huddle-unstick \[<issue>\]` \(`\$huddle-unstick` in Codex\) \| Coach or Both \|/);
  assert.match(readme, /\| `huddle unstick \[<issue>\] --fix` \| Coach \|/);
  assert.match(readme, /\| `huddle unstick <issue> --apply <finding>\[=<value>\]` \| Coach \|/);
});

test('the CHANGELOG has an Unreleased entry for the fixes', () => {
  const c = raw('CHANGELOG.md');
  const unreleased = c.slice(c.indexOf('## [Unreleased]'), c.indexOf('## [1.0.10]'));
  assert.match(unreleased, /`huddle unstick[^`]*--fix`[^\n]*\(Issue #471\)/);
  assert.match(unreleased, /\/huddle-unstick/);
});
