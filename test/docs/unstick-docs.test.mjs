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
