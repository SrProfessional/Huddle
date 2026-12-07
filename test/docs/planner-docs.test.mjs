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
