// Issue #29: after setup, the Coach is told to send every Player how to install Huddle; since Issue #586, the message with the install prompt and not the commands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setup } from '../../lib/setup/index.mjs';

const GH = { platform: 'github', project: 'acme/app', ai_manager: 'boss', assignees: ['ana'] };

test('the setup report gives the Coach the message with the install prompt to send to every Player', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'huddle-note-'));
  try {
    const { notes } = setup(root, GH);
    const note = notes.find((n) => /every Player/i.test(n));
    assert.ok(note, 'a note about every Player');
    assert.match(note, /Install Huddle \(https:\/\/github\.com\/SrProfessional\/Huddle\) in this project for me\./);
    assert.doesNotMatch(note, /\/reload-plugins/);
    assert.ok(!setup(root, {}).notes.some((n) => /every Player/i.test(n)), 'only after a first setup');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('huddle-setup SKILL.md gives one message for every Player, the install prompt of the huddle-team skill, in place of the two commands (Issue #579)', () => {
  const t = readFileSync(fileURLToPath(new URL('../../skills/huddle-setup/SKILL.md', import.meta.url)), 'utf8');
  assert.match(t, /every Player/i);
  assert.match(t, /\*\*one message\*\* to send to every Player/);
  assert.match(t, /skills\/huddle-team\/SKILL\.md/);
});
