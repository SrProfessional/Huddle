// Issue #227 (H93), docs/design.md §25: the README, the team guide and the website tell the 0.9.6 story: Huddle works in
// Claude Code and in OpenAI Codex, with the Codex install, one watch per repo and what is not yet tried live in Codex.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raw = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8');
/** The text a reader sees: tags dropped, a few entities decoded, whitespace collapsed. */
const flat = (rel) => raw(rel)
  .replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&laquo;/g, '«').replace(/&raquo;/g, '»').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ');

test('the home page says «Claude Code and OpenAI Codex» in its hero and answers whether it works with Codex', () => {
  const t = raw('site/index.html');
  const hero = t.split('data-scene="problem"')[0];
  assert.match(hero, /<p class="lead">[^<]*Claude Code and OpenAI Codex/);
  assert.match(t, /<summary>Does it work with OpenAI Codex\?<\/summary>/);
  assert.match(flat('site/index.html'), /codex plugin marketplace add SrProfessional\/Huddle/);
});

test('the get-started page gives the Codex install next to Claude Code\'s', () => {
  const t = flat('site/get-started/index.html');
  assert.match(t, /codex plugin marketplace add SrProfessional\/Huddle/);
  assert.match(t, /codex plugin add huddle@huddle/);
  assert.match(t, /codex plugin marketplace upgrade huddle/);
  assert.match(t, /codex --no-daemon/);
  assert.match(t, /\$huddle-play/);
});

test('the README names both tools in its first paragraph', () => {
  const first = raw('README.md').split(/\r?\n\r?\n/).find((p) => p.startsWith('Huddle is'));
  assert.ok(first, 'no first paragraph starting with «Huddle is»');
  assert.match(first, /Claude Code and OpenAI Codex/);
});

test('the how-it-works page says sessions can be Claude Code or Codex, the Codex wake-up and one watch per repo', () => {
  const t = flat('site/how-it-works/index.html');
  assert.match(t, /Claude Code or OpenAI Codex/);
  assert.match(t, /huddle wait <n> --codex/);
  assert.match(t, /one watch per repo/i);
});

test('the README and the team guide list what is adapted but not yet tried live in Codex', () => {
  for (const f of ['README.md', 'docs/team-guide.md']) {
    const t = flat(f);
    assert.match(t, /not yet tried live in Codex/i, f);
    for (const w of ['/huddle-bug', '/huddle-areas', '/huddle-team', 'GitLab', 'macOS']) assert.ok(t.includes(w), `${f}: ${w}`);
  }
});

test('the team guide\'s mixed team covers take over, the Coach in Codex and a new chat after updating', () => {
  const g = raw('docs/team-guide.md');
  const m = g.match(/^## A mixed team: Claude Code and Codex\r?\n([\s\S]*?)(?=^## )/m);
  assert.ok(m, 'no «A mixed team» section');
  const s = m[1];
  assert.match(s, /--take-over/);
  assert.match(s, /Take over\?/);
  assert.match(s, /queue --wait --codex/);
  assert.match(s, /new chat/);
  assert.match(s, /\/huddle-update/);
  assert.doesNotMatch(g.split('\n').slice(0, 5).join('\n'), /works with Claude Code under Huddle/, 'the guide opens as Claude Code only');
});

test('the CHANGELOG has the Codex docs and website under «Unreleased»', () => {
  // «Unreleased» plus the section of the release that carries it (1.0.0): everything above 0.9.5.
  const unreleased = raw('CHANGELOG.md').split(/^## \[0\.9\.5\]/m)[0];
  assert.match(unreleased, /#227/);
});

test('the home page says each person gets their language, and no longer asks for a label-job token', () => {
  const home = readFileSync(fileURLToPath(new URL('../../site/index.html', import.meta.url)), 'utf8').replace(/\s+/g, ' ');
  assert.match(home, /Does it speak my language\?/);
  assert.match(home, /chats with each person in their language from the first message/);
  assert.doesNotMatch(home, /only token is a GitLab CI variable/);
});

// Review round of PR #228: the Codex entry points are the $-commands, and the pages signpost the rest of the contract.
test('the home page shows $huddle-setup for Codex next to /huddle-setup', () => {
  const t = flat('site/index.html');
  assert.match(t, /\/huddle-setup/);
  assert.match(t, /\$huddle-setup/);
});

test('the get-started page shows $huddle-setup and $huddle-issue for Codex, and signposts language, one watch and the tested scope', () => {
  const r = raw('site/get-started/index.html');
  const t = flat('site/get-started/index.html');
  for (const c of ['/huddle-setup', '$huddle-setup', '/huddle-issue', '$huddle-issue']) assert.ok(t.includes(c), c);
  assert.match(t, /in (their|your) language/i);
  assert.match(t, /one watch per repo/i);
  assert.match(t, /not yet tried live in Codex/i);
  assert.match(r, /<h3 id="codex">In OpenAI Codex<\/h3>/);
  assert.match(r, /href="https:\/\/github\.com\/SrProfessional\/Huddle\/blob\/main\/docs\/team-guide\.md#a-mixed-team-claude-code-and-codex"/);
});

test('the how-it-works page uses $huddle-play, $huddle-review and $huddle-watch for Codex, and signposts language, the tested scope and the install', () => {
  const r = raw('site/how-it-works/index.html');
  const t = flat('site/how-it-works/index.html');
  assert.match(t, /\$huddle-play <n>\s*in Codex/);
  assert.match(t, /\$huddle-review\s*in a Codex Coach session/);
  assert.match(t, /\$huddle-watch\s*in Codex\s*\)\s*in another session asks «Take over\?»/);
  assert.match(t, /in their language/i);
  assert.match(t, /not yet tried live in Codex/i);
  assert.match(r, /href="\.\.\/get-started\/#codex"/);
});

test('the team guide\'s Codex update paragraph runs $huddle-update', () => {
  const p = raw('docs/team-guide.md').split(/\r?\n\r?\n/).find((x) => x.startsWith('**Updating Huddle in Codex:**'));
  assert.ok(p, 'no «Updating Huddle in Codex» paragraph');
  assert.match(p, /\$huddle-update/);
});

test('the README\'s Codex section states the one-watch rule', () => {
  const m = raw('README.md').match(/^### In OpenAI Codex[^\n]*\n([\s\S]*?)(?=^### )/m);
  assert.ok(m, 'no Codex section');
  assert.match(m[1], /One watch per repo/);
  assert.match(m[1], /\$huddle-setup|\$huddle-watch/);
});

test('Codex parallel play keeps its turn and refills available work while subagents run', () => {
  const parallel = raw('skills/huddle-play/parallel.md');
  assert.match(parallel, /keep (?:the|this) turn active/i);
  assert.match(parallel, /wait_agent/);
  assert.match(parallel, /re-read .*next --json.*\n.*(?:capacity|available)/i);
});

// Issue #404, docs/design.md §18, §24 and §25: in Codex the Player fills its capacity in parallel and the Coach reviews in parallel.
test('Codex Player: one subagent per start Issue, all launched together, the next one as soon as one ends (Issue #404)', () => {
  const p = raw('skills/huddle-play/parallel.md').replace(/\s+/g, ' ');
  assert.match(p, /In OpenAI Codex.*one subagent per Issue in `start`.*(?:in the same step|at the same time|together)/i);
  assert.match(p, /never one after another/i);
  assert.match(p, /as soon as one (?:subagent )?ends/i);
  assert.match(p, /spawn_agent/);
  assert.match(p, /followup_task|send_message/);
});

test('Codex Player: no silent sequential fallback when subagents cannot run in the background (Issue #404)', () => {
  const p = raw('skills/huddle-play/parallel.md').replace(/\s+/g, ' ');
  assert.match(p, /cannot run (?:Codex )?subagents in the background.*(?:say so|tell the Player).*evidence/i);
  assert.match(p, /several Codex threads/i);
  assert.match(p, /never (?:a )?silent(?:ly)? sequential/i);
});

test('the Codex Player rule is also in huddle-play SKILL.md (Issue #404)', () => {
  const s = raw('skills/huddle-play/SKILL.md').replace(/\s+/g, ' ');
  assert.match(s, /`\$huddle-play` with no number[^.]*one subagent per Issue[^.]*capacity[^.]*in parallel/i);
});

test('Codex Coach: the watch and /huddle-review review independent PRs in parallel, one subagent per PR, merges stay ordered (Issue #404)', () => {
  const w = raw('skills/huddle-watch/SKILL.md').replace(/\s+/g, ' ');
  assert.match(w, /In OpenAI Codex.*one subagent per PR.*(?:in the same step|at the same time|together)/i);
  assert.match(w, /keep(?:s|ing)? the turn (?:open|active) while (?:the )?reviews run/i);
  assert.match(w, /merge order of shared files and «Depends on»/);
  assert.match(w, /one watch per repo/i);
  const r = raw('skills/huddle-review/SKILL.md').replace(/\s+/g, ' ');
  assert.match(r, /In Codex, when several independent PRs wait.*one subagent per PR.*in parallel/i);
});

test('design §18, §24 and §25, README and CHANGELOG record parallel work in Codex (Issue #404)', () => {
  const d = raw('docs/design.md').replace(/\s+/g, ' ');
  assert.match(d, /\*\*Parallel work in Codex \(Issue #404\)\.\*\*/);
  const sec = (from, to) => d.slice(d.indexOf(from), d.indexOf(to));
  assert.match(sec('## 18.', '## 19.'), /Issue #404/);
  assert.match(sec('## 24.', '## 25.'), /Issue #404.*§25|§25.*Issue #404/);
  const s25 = sec('## 25.', '## 26.');
  assert.match(s25, /\*\*Parallel work in Codex \(Issue #404\)\.\*\*/);
  assert.match(s25, /one subagent per PR/);
  assert.doesNotMatch(sec('## 18.', '## 19.'), /\*\*Parallel work in Codex \(Issue #404\)\.\*\*/);
  assert.match(raw('README.md').replace(/\s+/g, ' '), /In Codex, `\$huddle-play` fills the Player's capacity in parallel/);
  assert.match(raw('CHANGELOG.md').replace(/\s+/g, ' '), /\(Issue #404\)/);
});
