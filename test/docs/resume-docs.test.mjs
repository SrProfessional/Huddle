// Issue #453: the skills, the design and the README say how the Coach and the Player resume after the usage limit resets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raw = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const section = (text, from, to) => text.slice(text.indexOf(from), to ? text.indexOf(to) : undefined);

test('huddle-watch schedules exactly one one-shot resume, replaces it, and resumes /huddle-watch without choosing a role', () => {
  const t = raw('skills/huddle-watch/SKILL.md');
  assert.match(t, /Resume after the usage limit \(Issue #453\)/);
  assert.match(t, /resume --json/);
  assert.match(t, /resume --at <time>/);
  assert.match(t, /`tools\.create`/);
  assert.match(t, /exactly one one-shot job/);
  assert.match(t, /`tools\.delete`/);
  assert.doesNotMatch(t, /CronCreate|CronList|CronDelete|7 days/, 'the watch is no recurring job (test/setup/watch.test.mjs)');
  assert.match(t, /resume --scheduled <job id>/);
  assert.match(t, /never more than one/);
  assert.match(t, /that `prompt` \(`\/huddle-watch`\)/);
  assert.match(t, /resume never chooses a role/);
  assert.match(t, /never guess one/);
});

test('huddle-play resumes a Player with /huddle-play, and its parallel parent keeps the one resume', () => {
  const t = raw('skills/huddle-play/SKILL.md');
  assert.match(t, /Resume after the usage limit \(Issue #453\)/);
  assert.match(t, /exactly one one-shot job/);
  assert.match(t, /`tools\.delete`/);
  assert.match(t, /that `prompt` \(`\/huddle-play`/);
  assert.match(t, /resume never chooses a role/);
  assert.match(raw('skills/huddle-play/parallel.md'), /keeps the one resume after the usage limit \(Issue #453\)/);
});

test('the skills stay within their line limits', () => {
  assert.ok(raw('skills/huddle-watch/SKILL.md').split('\n').length <= 90);
  assert.ok(raw('skills/huddle-play/SKILL.md').split('\n').length <= 100);
});

test('the design explains the sources, the command, Codex and the status line in §19, §25 and §26', () => {
  const d = raw('docs/design.md');
  const s19 = section(d, '## 19. ', '## 20. ');
  const s25 = section(d, '## 25. ', '## 26. ');
  const s26 = section(d, '## 26. ');
  assert.match(s19, /Resuming the watch after the usage limit resets \(Issue #453/);
  assert.match(s19, /\/huddle-watch/);
  assert.match(s25, /No resume after the usage limit in Codex \(Issue #453/);
  assert.match(s26, /Resuming after the usage limit resets \(Issue #453\)/);
  assert.match(s26, /rate_limits\.five_hour\.resets_at/);
  assert.match(s26, /recorded, never guessed/);
  assert.match(s26, /reset \+ 1 minute/);
  assert.match(s26, /resume scheduled at <time> \(limit resets at <time>\)/);
  assert.match(s26, /huddle resume \[--json\] \[--at <time>\] \[--scheduled <job>\] \[--clear\]/);
});

test('the README lists huddle resume and the CHANGELOG records it under [Unreleased]', () => {
  assert.match(raw('README.md'), /\| huddle `resume \[--json\] \[--at <time>\]/);
  const log = raw('CHANGELOG.md');
  assert.match(section(log, '## [Unreleased]', '## [1.'), /Issue #453[\s\S]*`resume` command/);
});
