import test from 'node:test';
import assert from 'node:assert/strict';
import { requiredModels, unlabelableModels, modelLabels, modelLabelChange, needsModelText, isModelLabel, modelMatches } from '../../lib/core/models.mjs';

const sec = (s) => `## Goal\n\nx\n\n## Required model\n\n${s}\n\n## Effort\n\n1\n`;

test('requiredModels reads one or several models, in order', () => {
  assert.deepEqual(requiredModels(sec('- Opus 5.5')), ['Opus 5.5']);
  assert.deepEqual(requiredModels(sec('- Opus 5.5\n- Astra 6.2')), ['Opus 5.5', 'Astra 6.2']);
});

test('requiredModels: None, an empty section and a missing section give no model', () => {
  assert.deepEqual(requiredModels(sec('- None')), []);
  assert.deepEqual(requiredModels(sec('- none.')), []);
  assert.deepEqual(requiredModels(sec('')), []);
  assert.deepEqual(requiredModels('## Goal\n\nx\n'), []);
  assert.deepEqual(requiredModels(undefined), []);
});

test('requiredModels: extra spaces, CRLF, asterisk bullets and the same model twice', () => {
  assert.deepEqual(requiredModels(sec('  -   Opus   5.5  \n* Astra 6.2\n- Opus 5.5')), ['Opus 5.5', 'Astra 6.2']);
  assert.deepEqual(requiredModels(sec('- Opus 5.5\n- Astra 6.2').replace(/\n/g, '\r\n')), ['Opus 5.5', 'Astra 6.2']);
});

test('requiredModels ignores comments and a section inside a code fence', () => {
  assert.deepEqual(requiredModels(sec('<!-- - Fake -->\n- Opus 5.5')), ['Opus 5.5']);
  assert.deepEqual(requiredModels('```md\n## Required model\n\n- Fake\n```\n'), []);
});

test('modelLabels names each model once with the model: prefix', () => {
  assert.deepEqual(modelLabels(['Opus 5.5', 'Astra 6.2', 'Opus 5.5']), ['model: Opus 5.5', 'model: Astra 6.2']);
  assert.ok(isModelLabel('model: Fake') && !isModelLabel('design') && !isModelLabel('in progress'));
});

test('modelLabelChange adds what is missing and removes what no line asks for, and nothing else', () => {
  const body = sec('- Opus 5.5\n- Astra 6.2');
  assert.deepEqual(modelLabelChange(body, ['ready', 'design', 'model: Opus 5.5', 'model: Fake']), { add: ['model: Astra 6.2'], remove: ['model: Fake'] });
  assert.deepEqual(modelLabelChange(sec('- None'), ['model: Opus 5.5', 'bug']), { add: [], remove: ['model: Opus 5.5'] });
  assert.deepEqual(modelLabelChange(body, ['model: Opus 5.5', 'model: Astra 6.2']), { add: [], remove: [] });
});

test('needsModelText is the line of huddle next', () => {
  assert.equal(needsModelText(sec('- Opus 5.5\n- Astra 6.2')), 'needs model: Opus 5.5 | Astra 6.2');
  assert.equal(needsModelText(sec('- None')), '');
});

test('modelMatches ignores case, spaces, hyphens, dots and a leading «claude» (Issue #468)', () => {
  for (const s of ['Opus 5.5', 'opus-5-5', 'claude-opus-5-5', 'Claude Opus 5.5', 'OPUS5.5']) assert.equal(modelMatches(['Opus 5.5'], s), true, s);
  assert.equal(modelMatches(['Opus 5.5'], 'Sonnet 5.5'), false);
  assert.equal(modelMatches(['Opus 5.5'], 'opus-4-5'), false);
});

test('modelMatches is any-of, and no requirement always matches', () => {
  assert.equal(modelMatches(['Opus 5.5', 'Sonnet 5.5'], 'claude-sonnet-5-5'), true);
  assert.equal(modelMatches(['Opus 5.5', 'Sonnet 5.5'], 'haiku'), false);
  assert.equal(modelMatches([], 'anything'), true);
  assert.equal(modelMatches([], ''), true);
  assert.equal(modelMatches(['Opus 5.5'], ''), false);
});

test('a name with a comma, or one that makes a label longer than 50 characters, gets no label and is listed (Issue #488)', () => {
  const long = 'x'.repeat(44);
  const fits = 'y'.repeat(43);
  const body = sec(`- Opus 5.5, Astra 6.2\n- ${long}\n- ${fits}`);
  assert.deepEqual(unlabelableModels(body), ['Opus 5.5, Astra 6.2', long]);
  assert.deepEqual(modelLabelChange(body, []), { add: [`model: ${fits}`], remove: [] });
  assert.deepEqual(unlabelableModels(sec('- Opus 5.5')), []);
});

test('a name with a double quote cannot be a label either (Issue #494)', () => {
  const body = sec('- Opus "5.5"\n- Sonnet 5.5');
  assert.deepEqual(unlabelableModels(body), ['Opus "5.5"']);
  assert.deepEqual(modelLabelChange(body, []), { add: ['model: Sonnet 5.5'], remove: [] });
});
