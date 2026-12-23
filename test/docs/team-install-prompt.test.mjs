// Issue #579: a new Player gets one message with the install prompt of the README (Issue #567), not a list of commands. The message lives once, in the huddle-team
// skill; huddle-setup points to it. These tests only read files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLAYER_MESSAGE, playersNote, setup } from '../../lib/setup/index.mjs';

const read = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const flat = (text) => text.replace(/\s+/g, ' ');
const TEAM = read('skills/huddle-team/SKILL.md');
const SETUP = read('skills/huddle-setup/SKILL.md');
const PROMPT = /## Install\n[\s\S]*?```text\n(Install Huddle [\s\S]*?)\n```/.exec(read('README.md'))?.[1];
const message = /````text\n([\s\S]*?)\n````/.exec(TEAM)?.[1] ?? '';
const around = message.split(PROMPT).join('');
const BY_HAND = /(?:claude|codex) plugin |\/plugins?\b|git config|gh auth|glab auth|brew |npm /;

test('the message for a new Player has the install prompt of the README, word for word', () => {
  assert.match(PROMPT, /install\.md$/);
  assert.equal(message.split(PROMPT).length, 2, 'the prompt, once');
  assert.equal(message.split('Install Huddle (https://').length, 2);
});

test('the text around it is for somebody with no technical background: where to paste it, what to copy, what comes then, and no commands', () => {
  assert.match(around, /Hi <name>! You are on the <project> team/);
  assert.match(around, /Claude Code or Codex/);
  assert.match(around, /not on your computer yet/);
  assert.match(around, /from «Install Huddle» to «install\.md»/);
  assert.match(around, /paste it there and press Enter/);
  assert.match(around, /tells you what is left for you/);
  assert.doesNotMatch(around, BY_HAND);
  assert.doesNotMatch(around, /terminal|repo\b|plugin|doctor|hook/i);
});

test('the steps by hand stay only as a link', () => {
  assert.match(around, /by hand: https:\/\/github\.com\/SrProfessional\/Huddle#install$/);
  assert.match(read('README.md'), /\n## Install\n[\s\S]*<summary><strong>Install by hand<\/strong><\/summary>/);
  assert.doesNotMatch(TEAM.replace(PROMPT, ''), BY_HAND);
});

test('the Coach gets it translated around the prompt, and the prompt as it is', () => {
  assert.match(flat(TEAM), /in the Coach's language/);
  assert.match(flat(TEAM), /the prompt stays in English, word for word/i);
  assert.match(flat(TEAM), /Issues start arriving after the PR\/MR is merged/);
});

test('/huddle-setup gives the Coach that same message and no commands to send', () => {
  const step = flat(/\n5\. [\s\S]*?(?=\n6\. )/.exec(SETUP.split('\n## Do\n')[1])[0]);
  assert.match(step, /one message/);
  assert.match(step, /\$\{CLAUDE_PLUGIN_ROOT\}\/skills\/huddle-team\/SKILL\.md/);
  assert.match(step, /word for word/);
  assert.match(step, /every Player/);
  assert.match(step, /only after the setup's PR\/MR is merged/, 'before that, the prompt would set the project up again');
  assert.doesNotMatch(step, /plugin marketplace add|plugin install|plugin add/);
  assert.match(flat(SETUP), /every line of `notes`, except the one for new Players, with the install prompt \(step 5\)/);
});

test('the prompt is in one place of the plugin that a session reads', () => {
  const files = ['skills', 'lib', 'templates'].flatMap((dir) => readdirSync(fileURLToPath(new URL(`../../${dir}`, import.meta.url)), { recursive: true }).map((f) => `${dir}/${String(f).replaceAll('\\', '/')}`)).filter((f) => /\.\w+$/.test(f));
  assert.deepEqual(files.filter((f) => read(f).includes('Install Huddle (https://')), ['skills/huddle-team/SKILL.md']);
});

test('/huddle-setup leaves the trust of the hook in Codex to the person', () => {
  assert.match(flat(SETUP), /`codex hook` with ⚠.*«🙋 Only you» steps.*[Nn]ever write that trust yourself/);
});

test('the note of huddle setup has that same message, read from its one place, and no commands of its own (Issue #586)', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'huddle-note-'));
  try {
    for (const [answers, name, link] of [
      [{ platform: 'github', project: 'acme/app' }, 'acme/app', 'https://github.com/acme/app'],
      [{ platform: 'gitlab', host: 'git.acme.dev', project: 'team/sub/app' }, 'team/sub/app', 'https://git.acme.dev/team/sub/app'],
    ]) {
      const { notes } = setup(mkdtempSync(path.join(root, 'r-')), { coach: 'boss', assignees: ['ana'], ...answers });
      const [note, ...more] = notes.filter((n) => n.includes('every Player'));
      assert.deepEqual(more, []);
      assert.ok(note.includes(message.replaceAll('<project>', name).replaceAll('<link>', link)), note);
      const own = note.split('\n\n')[0];
      assert.match(own, /after the setup's PR\/MR is merged/);
      assert.match(own, /in the Coach's language/);
      assert.match(own, /the prompt stays in English, word for word/);
      assert.doesNotMatch(note.replace(PROMPT, ''), BY_HAND);
      assert.ok(!notes.some((n) => n !== note && /plugin marketplace add|plugin install/.test(n)));
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('without that file, or with no message in it, the note says where the message is and gives no commands', () => {
  assert.equal(PLAYER_MESSAGE, 'skills/huddle-team/SKILL.md');
  for (const text of [null, '# huddle-team\n']) {
    const note = playersNote({ platform: 'github', project: 'acme/app' }, text);
    assert.match(note, /every Player.*https:\/\/github\.com\/SrProfessional\/Huddle#install/s);
    assert.doesNotMatch(note, BY_HAND);
  }
});
