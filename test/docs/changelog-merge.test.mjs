// Issue #448: CHANGELOG.md merges with the union driver, so two PRs that each add an
// [Unreleased] line never conflict. Local git only, never a platform.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' },
  });
}

const base = '# Changelog\n\n## [Unreleased]\n\n### Added\n\n- Existing entry.\n\n## [1.0.0]\n\n- Old.\n';
const withLine = (line) => base.replace('### Added\n\n', `### Added\n\n- ${line}\n`);

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'huddle-changelog-'));
  git(dir, 'init', '-q', '-b', 'staging');
  git(dir, 'config', 'user.email', 't@example.com');
  git(dir, 'config', 'user.name', 'T');
  writeFileSync(join(dir, '.gitattributes'), readFileSync(join(root, '.gitattributes'), 'utf8'));
  writeFileSync(join(dir, 'CHANGELOG.md'), base);
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'base');
  for (const [name, line] of [['a', 'Line from A.'], ['b', 'Line from B.']]) {
    git(dir, 'checkout', '-q', '-b', name, 'staging');
    writeFileSync(join(dir, 'CHANGELOG.md'), withLine(line));
    git(dir, 'commit', '-qam', name);
  }
  return dir;
}

test('the repo .gitattributes sets the union merge for CHANGELOG.md', () => {
  assert.match(readFileSync(join(root, '.gitattributes'), 'utf8'), /^CHANGELOG\.md\s+merge=union\s*$/m);
});

for (const [first, second] of [['a', 'b'], ['b', 'a']]) {
  test(`two branches that add a different [Unreleased] line merge without conflict (${first} then ${second})`, () => {
    const dir = setup();
    try {
      git(dir, 'checkout', '-q', '-b', 'result', 'staging');
      git(dir, 'merge', '-q', '--no-edit', first);
      git(dir, 'merge', '-q', '--no-edit', second);
      const text = readFileSync(join(dir, 'CHANGELOG.md'), 'utf8');
      assert.ok(text.includes('- Line from A.'));
      assert.ok(text.includes('- Line from B.'));
      assert.ok(text.includes('- Existing entry.'));
      assert.ok(!/^(<<<<<<<|=======|>>>>>>>)/m.test(text));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
