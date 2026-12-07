// Issue #464: the docs name the `planners` list and the three roles. They only read files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test('design.md section 6 describes planners, isPlanner and the three roles', () => {
  const t = read('docs/design.md');
  const six = t.slice(t.indexOf('## 6. Configuration'), t.indexOf('## 7. The platform adapter'));
  assert.match(six, /`planners`/);
  assert.match(six, /`isPlanner\(config, login\)`/);
  assert.match(six, /Planner/);
  assert.match(six, /third role|three roles/);
});

test('the schema has planners as an optional list of logins', () => {
  const schema = JSON.parse(read('huddle.schema.json'));
  assert.equal(schema.properties.planners.type, 'array');
  assert.equal(schema.properties.planners.items.minLength, 1);
  assert.ok(!(schema.required ?? []).includes('planners'));
});

test('the README names the field and the CHANGELOG lists it under [Unreleased]', () => {
  assert.match(read('README.md'), /`planners`/);
  const log = read('CHANGELOG.md');
  const unreleased = log.slice(log.indexOf('## [Unreleased]'), log.indexOf('## [1.0.10]'));
  assert.match(unreleased, /Planner/);
  assert.match(unreleased, /#464/);
});

// Issue #465: `huddle assign` and who may use /huddle-issue.
test('the huddle-issue skill says who may use it and how a Planner assigns', () => {
  const t = read('skills/huddle-issue/SKILL.md');
  assert.match(t, /or a Planner \(a login of `planners`/);
  assert.match(t, /`isPlanner`/);
  assert.match(t, /bin\/huddle" assign <n>/);
  assert.match(t, /Planner's own OK/);
  assert.match(t, /never creates an area/);
  assert.match(t, /full pass assigns only in the\s+Coach's session/);
});

test('design.md section 22, the README and the CHANGELOG name huddle assign', () => {
  const d = read('docs/design.md');
  const s22 = d.slice(d.indexOf('## 22.'), d.indexOf('## 23.'));
  assert.match(s22, /`huddle assign <issue> \[<login>\]`/);
  assert.match(s22, /only the Coach or a Planner assigns/);
  assert.match(read('README.md'), /`huddle assign <issue> \[<login>\]`/);
  const log = read('CHANGELOG.md');
  assert.match(log.slice(log.indexOf('## [Unreleased]'), log.indexOf('## [1.0.10]')), /huddle assign/);
});
