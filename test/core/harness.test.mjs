// Issue #484: the harness an Issue requires, read from its text (the pure part).
import test from 'node:test';
import assert from 'node:assert/strict';
import { requiredHarnesses, unlabelableHarnesses, harnessLabels, harnessLabelChange, needsHarnessText, isHarnessLabel, harnessMatches } from '../../lib/core/harness.mjs';

const sec = (s) => `## Goal\n\nx\n\n## Required harness\n\n${s}\n\n## Effort\n\n1\n`;

test('requiredHarnesses reads one or several harnesses, in order', () => {
  assert.deepEqual(requiredHarnesses(sec('- Claude Code')), ['Claude Code']);
  assert.deepEqual(requiredHarnesses(sec('- Claude Code\n- Codex')), ['Claude Code', 'Codex']);
});

test('requiredHarnesses: None, an empty section and a missing section give no harness', () => {
  assert.deepEqual(requiredHarnesses(sec('- None')), []);
  assert.deepEqual(requiredHarnesses(sec('- none.')), []);
  assert.deepEqual(requiredHarnesses(sec('')), []);
  assert.deepEqual(requiredHarnesses('## Goal\n\nx\n'), []);
  assert.deepEqual(requiredHarnesses(undefined), []);
});

test('requiredHarnesses: extra spaces, CRLF, asterisk bullets and the same harness twice', () => {
  assert.deepEqual(requiredHarnesses(sec('  -   Claude   Code  \n* Codex\n- Claude Code')), ['Claude Code', 'Codex']);
  assert.deepEqual(requiredHarnesses(sec('- Claude Code\n- Codex').replace(/\n/g, '\r\n')), ['Claude Code', 'Codex']);
  assert.deepEqual(requiredHarnesses(sec('- Codex\n- codex')), ['Codex'], 'GitHub label names ignore case');
});

test('requiredHarnesses ignores comments and a section inside a code fence', () => {
  assert.deepEqual(requiredHarnesses(sec('<!-- - Fake -->\n- Codex')), ['Codex']);
  assert.deepEqual(requiredHarnesses('```md\n## Required harness\n\n- Fake\n```\n'), []);
  assert.deepEqual(requiredHarnesses('<!--\n## Required harness\n\n- Fake\n-->\n'), []);
});

test('harnessLabels names each harness once with the harness: prefix', () => {
  assert.deepEqual(harnessLabels(['Claude Code', 'Codex', 'Claude Code']), ['harness: Claude Code', 'harness: Codex']);
  assert.ok(isHarnessLabel('harness: Fake') && !isHarnessLabel('model: Opus 5.5') && !isHarnessLabel('design'));
});

test('harnessLabelChange adds what is missing and removes what no line asks for, and nothing else', () => {
  const body = sec('- Claude Code\n- Codex');
  assert.deepEqual(harnessLabelChange(body, ['ready', 'model: Fake', 'harness: Claude Code', 'harness: Fake']), { add: ['harness: Codex'], remove: ['harness: Fake'] });
  assert.deepEqual(harnessLabelChange(sec('- None'), ['harness: Codex', 'bug']), { add: [], remove: ['harness: Codex'] });
  assert.deepEqual(harnessLabelChange(body, ['harness: Claude Code', 'harness: Codex']), { add: [], remove: [] });
});

test('harnessLabelChange does not flap when the label exists with another case', () => {
  assert.deepEqual(harnessLabelChange(sec('- codex'), ['harness: Codex']), { add: [], remove: [] });
});

test('needsHarnessText is the note of huddle next', () => {
  assert.equal(needsHarnessText(sec('- Claude Code\n- Codex')), 'needs harness: Claude Code | Codex');
  assert.equal(needsHarnessText(sec('- None')), '');
});

test('harnessMatches: every spelling of Claude Code and of Codex is the same harness (Issue #486)', () => {
  for (const names of [['Claude Code', 'claude-code', 'claude'], ['Codex', 'OpenAI Codex', 'codex']]) {
    for (const r of names) for (const s of names) assert.ok(harnessMatches([r], s), `${r} / ${s}`);
  }
  assert.ok(!harnessMatches(['Claude Code'], 'Codex'));
  assert.ok(!harnessMatches(['OpenAI Codex'], 'claude'));
});

test('harnessMatches: a list is any-of, no requirement always matches, an empty session never does', () => {
  assert.ok(harnessMatches(['Claude Code', 'Codex'], 'codex'));
  assert.ok(!harnessMatches(['Claude Code', 'Codex'], 'Fake'));
  assert.ok(harnessMatches([], 'codex') && harnessMatches([], '') && harnessMatches(undefined, undefined));
  assert.ok(!harnessMatches(['Codex'], '') && !harnessMatches(['Codex'], undefined));
});

test('harnessMatches: a name that is neither matches only the same name', () => {
  assert.ok(harnessMatches(['Fake Tool'], 'fake  tool'), 'case and extra spaces do not count');
  assert.ok(!harnessMatches(['Fake Tool'], 'claude'));
  assert.ok(!harnessMatches(['Fake Tool'], 'fake-tool'));
  assert.ok(!harnessMatches(['Claude'  + ' Desktop'], 'claude'));
});

test('a name with a comma, or one that makes a label longer than 50 characters, gets no label and is listed (Issue #488)', () => {
  const long = 'x'.repeat(42);
  const fits = 'y'.repeat(41);
  const body = `## Required harness\n\n- Claude Code, Codex\n- ${long}\n- ${fits}\n`;
  assert.deepEqual(unlabelableHarnesses(body), ['Claude Code, Codex', long]);
  assert.deepEqual(harnessLabelChange(body, []), { add: [`harness: ${fits}`], remove: [] });
  assert.deepEqual(unlabelableHarnesses('## Required harness\n\n- Codex\n'), []);
});

test('a name with a double quote cannot be a label either (Issue #494)', () => {
  const body = '## Required harness\n\n- "Codex"\n- Claude Code\n';
  assert.deepEqual(unlabelableHarnesses(body), ['"Codex"']);
  assert.deepEqual(harnessLabelChange(body, []), { add: ['harness: Claude Code'], remove: [] });
});
