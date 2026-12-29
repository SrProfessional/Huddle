// Huddle: the specification of the method, Decision-Led Development (Issue #603). They only read files; nothing here calls GitHub or GitLab.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const FILE = 'docs/decision-led-development.md';
const spec = () => read(FILE);
const ids = (letter) => [...spec().matchAll(new RegExp(`^\\| (${letter}\\d+) \\|`, 'gm'))].map((m) => m[1]);
const upTo = (letter, n) => Array.from({ length: n }, (_, i) => `${letter}${i + 1}`);

test('the document names the method, its version and that it is a draft', () => {
  assert.match(spec(), /^# Decision-Led Development$/m);
  assert.match(spec(), /v0\.1 \(draft\)/);
});

test('the fifteen required rules and the seven recommended ones are there once each, in order', () => {
  assert.deepEqual(ids('R'), upTo('R', 15));
  assert.deepEqual(ids('D'), upTo('D', 7));
});

test('the text gives the same counts as the tables', () => {
  assert.match(spec(), /Fifteen rules are required and seven are recommended/);
  assert.match(spec(), /follows the fifteen required rules/);
});

test('every required rule says MUST and every recommended one says SHOULD or MAY', () => {
  for (const line of spec().split('\n')) {
    if (/^\| R\d+ \|/.test(line)) assert.match(line, /\bMUST\b/, line);
    if (/^\| D\d+ \|/.test(line)) assert.match(line, /\b(SHOULD|MAY)\b/, line);
  }
});

test('the deadline never decides what is sensitive, and without one silence is not approval', () => {
  const r4 = spec().split('\n').find((line) => line.startsWith('| R4 |')) ?? '';
  for (const word of ['money', 'accounts', 'secrets', 'security', 'privacy', 'deletion of data', 'production']) assert.ok(r4.includes(word), word);
  assert.match(r4, /silence is not approval/);
});

test('it says who wrote it, its license and that Huddle is one implementation, not the only one', () => {
  assert.match(spec(), /Santiago Restrepo/);
  assert.match(spec(), /\[CC BY 4\.0\]\(https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/\)/);
  assert.match(spec(), /reference implementation/);
  assert.match(spec(), /not the only one/);
});

test('the README links to the method and says that its license is not the plugin\'s', () => {
  const readme = read('README.md');
  assert.ok(readme.includes(`[the method](${FILE})`));
  assert.match(readme.slice(readme.indexOf('## License')), /MIT[\s\S]*CC BY 4\.0/);
});
