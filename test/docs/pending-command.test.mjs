import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const words = (text) => text.replace(/\s+/g, ' ');
const pending = () => words(read('skills/huddle-pending/SKILL.md')).replaceAll('node "${CLAUDE_PLUGIN_ROOT}/bin/huddle"', 'huddle');

test('the pending skill guides Coach sessions through the current queue', () => {
  const skill = pending();
  assert.match(skill, /name: huddle-pending/);
  assert.match(skill, /Coach or Both/);
  assert.match(skill, /huddle queue --json/);
  assert.match(skill, /oldest first/);
  assert.match(skill, /one-line summary/);
  assert.match(skill, /nothing waits for you/i);
  assert.match(skill, /one question at a time/);
  assert.match(skill, /huddle asked <n>/);
  assert.match(skill, /huddle-decide/);
  assert.match(skill, /huddle-steps/);
  assert.match(skill, /huddle pending <n>.*?Player/);
});

test('the pending skill presents queue context and uses the shared question workflow', () => {
  const skill = pending();
  for (const field of ['issue', 'title', 'milestone', 'heldWork', 'question', 'why', 'recommendation']) {
    assert.ok(skill.includes(`\`${field}\``), field);
  }
  assert.match(skill, /no area/i);
  assert.match(skill, /trade-off/);
  assert.match(skill, /recommend.*?first/i);
  assert.match(skill, /AskUserQuestion.*?request_user_input.*?request_user_input_async.*?numbered list/);
  assert.match(skill, /before applying.*?still current/i);
});

test('the installed plugin and the documentation advertise the pending skill', () => {
  const manifest = JSON.parse(read('.claude-plugin/plugin.json'));
  assert.match(manifest.description, /huddle-pending/);
  for (const path of ['README.md', 'docs/design.md', 'CHANGELOG.md']) {
    assert.match(read(path), /huddle-pending/, path);
  }
});
