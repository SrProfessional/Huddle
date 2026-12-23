// Issue #246: the macOS Codex setup and the Coach's watch across two computers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const guide = read('docs/team-guide.md').split('## A mixed team: Claude Code and Codex')[1].split('\n## ')[0];
// Issue #567: installing starts from one prompt, so the README and Get started keep only short steps by hand, and the watch rule is
// next to the Coach's work instead of inside the install.
const install = read('README.md').split('\n## Install\n')[1].split('\n## ')[0];
const readme = install.split('### In OpenAI Codex')[1].split('\n### ')[0];
const site = read('site/get-started/index.html');
const macHeading = 'Set up Huddle on a Mac with Codex';
const language = 'node ~/.codex/plugins/cache/huddle/huddle/*/bin/huddle language es';

for (const [name, section, numberedStep] of [
  ['team guide', guide, /^\d+\. 🙋/m],
]) {
  test(`${name} gives numbered Mac setup instructions through the first Codex chat`, () => {
    const [, steps] = section.split(macHeading);
    assert.ok(steps, 'missing Mac setup');
    assert.match(steps, numberedStep);
    for (const text of [
      'Homebrew', 'brew install node gh git', 'gh auth login', 'npm install -g @openai/codex',
      'VS Code', 'sign in', 'gh repo clone', '.codex/config.toml', 'codex plugin marketplace add SrProfessional/Huddle',
      'codex plugin marketplace upgrade huddle', 'codex plugin add huddle@huddle', '/hooks', 'SessionStart',
      '/exit', language, 'new Codex chat', 'You should see:', 'If you see something else:',
    ]) {
      assert.ok(steps.includes(text), `missing ${text}`);
    }
    assert.match(steps, /On macOS the two\s+install commands ran live[^.]*from an empty Mac to a first Issue has no\s+record yet/i);
    assert.match(steps, /codex plugin marketplace add SrProfessional\/Huddle[\s\S]*codex plugin marketplace upgrade huddle[\s\S]*codex plugin add huddle@huddle[\s\S]*\/hooks[\s\S]*\/exit[\s\S]*language es[\s\S]*new Codex chat/);
  });
}

test('the get-started page gives the Mac tools by hand, then goes on with the Codex install', () => {
  const steps = site.split(macHeading)[1].split('</ol>')[0];
  assert.match(steps, /Homebrew[\s\S]*brew install node gh git[\s\S]*gh auth login[\s\S]*npm install -g @openai\/codex[\s\S]*href="#codex-install"/);
  const codex = site.split('id="codex-install"')[1].split('id="mac-codex"')[0];
  assert.match(codex, /codex plugin marketplace add SrProfessional\/Huddle[\s\S]*codex plugin add huddle@huddle[\s\S]*\/hooks[\s\S]*SessionStart[\s\S]*\/exit[\s\S]*new chat/);
});

for (const [name, section] of [['README', readme], ['team guide', guide], ['get-started page', site]]) {
  test(`${name} gives the Coach the one-watch rule for two computers`, () => {
    const text = section.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    assert.match(text, /one watch per repo per machine/i);
    assert.ok(text.includes('~/.huddle'));
    assert.match(text, /\$huddle-watch off.*\/huddle-watch off.*before.*other/i);
    assert.match(text, /Players may work on both/i);
  });
}

test('the README sends Mac users to the numbered setup', () => {
  assert.match(install, /docs\/team-guide\.md#set-up-huddle-on-a-mac-with-codex/);
});
