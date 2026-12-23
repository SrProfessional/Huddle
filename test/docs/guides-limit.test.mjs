// Issue #573: the README, the guides, the website and the sources of the PDFs say how Huddle works after 1.0.16: one limit that a person changes by asking (Issues #566 to
// #572), when the folder of a finished Issue goes, one install prompt first, and the same steps to trust the startup hook in Codex. These tests only read files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raw = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const decode = (t) => t.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
/** What a reader sees, on one line: no tags, and none of the marks of Markdown. */
const said = (t) => decode(t).replace(/[`*]/g, '').replace(/\s+/g, ' ');
const SECTION = 'docs/pdf/src/first-day.section.html';
/** Each guide as its reader gets it: both PDFs include the first-day section. */
const text = (rel) => said(rel.startsWith('docs/pdf/') ? raw(rel).replace('<!-- include: first-day.section.html -->', raw(SECTION)) : raw(rel));

const GUIDES = ['README.md', 'docs/team-guide.md', 'docs/first-day.md', 'docs/roles.md', 'site/get-started/index.html', 'site/how-it-works/index.html', 'docs/pdf/src/guide.html', 'docs/pdf/src/first-day.html'];
/** The guides with the whole explanation; the others say it in short. */
const FULL = ['docs/team-guide.md', 'site/how-it-works/index.html', 'docs/pdf/src/guide.html'];
const PROMPT = /## Install\n[\s\S]*?```text\n(Install Huddle [\s\S]*?)\n```/.exec(raw('README.md'))?.[1];

for (const f of GUIDES) {
  test(`${f}: one limit, what it counts, how to change it by asking, and what a high number costs`, () => {
    const t = text(f);
    assert.match(t, /how many Issues (?:may )?(?:run|work)[^.]*on (?:your|this) computer, in each repo, and, apart, how many reviews/i, 'what it counts, in each repo');
    assert.match(t, /recommends (?:a number|one) for your computer/i, 'the recommended number');
    assert.match(t, /ask[^.]*«use 8 at once»/i, 'how to change it');
    assert.match(t, /high number[^.]*slow[^.]*disk/i, 'slow computer and full disk');
    assert.match(t, /cap of their own\. When you choose a number above it[^.]*, Huddle raises it/i, 'the cap of the tool goes up when the person chooses a number');
    assert.doesNotMatch(t, /When it is lower[^.]*, Huddle raises it/i, 'with the recommended number nothing is raised');
  });
}

test('no sentence gives the number of Issues on a computer without saying that it is for each repo', () => {
  for (const f of [...GUIDES, 'site/index.html', 'site/install.md', 'docs/gitlab.md', 'huddle.schema.json']) {
    for (const s of text(f).split(/(?<=[.!?]) /)) if (/how many (?:Issues|subagents|reviews)[^.]*on (?:your|this|the) computer/i.test(s)) assert.match(s, /in each repo/i, `${f}: ${s.slice(-200)}`);
  }
});

test('the team guide says that the recommended number raises no cap, and how to raise it', () => {
  const part = said(raw('docs/team-guide.md').split('\n## How many Issues at once\n')[1].split('\n## ')[0]);
  assert.match(part, /With the recommended number[^.]*huddle limit reset[^.]*Huddle changes no cap: huddle limit says when one is lower, and choosing that same number[^.]*raises it/i);
});

test('no guide teaches effort points, a capacity or a count of sessions as the limit', () => {
  for (const f of [...GUIDES, 'site/index.html', 'docs/gitlab.md', 'site/install.md']) {
    const t = text(f);
    for (const wrong of [/capacity of \d/i, /as (?:many as )?your capacity/i, /(?:lower|fit in|fills?) (?:the |your |their |the Player's )?capacity/i, /review_capacity effort points|within review_capacity/i,
      /\bpoints by default/i, /uses? no points|gives its points|their points or yours/i, /one or two (?:active )?(?:Issues|sessions)/i, /One or two is the number/i, /decides how many Issues a Player works on/i]) {
      assert.doesNotMatch(t, wrong, f);
    }
    if (!/README|team-guide/.test(f)) assert.doesNotMatch(t, /\bcapacity\b/i, f);
  }
});

test('the full guides say that each Issue and each review counts one, what uses no room, and what an almost full disk stops', () => {
  for (const f of FULL) {
    const t = text(f);
    assert.match(t, /each (?:active )?Issue counts one/i, f);
    assert.match(t, /in review[^.]*(?:uses|use) no room/i, f);
    assert.match(t, /less than 5 GB/i, f);
    assert.match(t, /one at a time/i, f);
  }
});

test('the README lists the commands of the limit, the packages and the folders', () => {
  const rows = raw('README.md').split('\n## Commands\n')[1].split('\n## ')[0];
  for (const c of ['huddle limit', 'huddle limit --anyway', 'huddle packages', 'huddle worktree', 'huddle clean', 'huddle pause', 'huddle conflicts']) assert.ok(rows.includes(`\n| \`${c}`), c);
});

test('the README, the team guide, the guide PDF and the schema say when the folder of a finished Issue goes', () => {
  for (const [name, t] of [['README.md', text('README.md')], ['docs/team-guide.md', text('docs/team-guide.md')], ['docs/pdf/src/guide.html', text('docs/pdf/src/guide.html')], ['huddle.schema.json', JSON.parse(raw('huddle.schema.json')).properties.clean_worktrees.description]]) {
    assert.match(t, /right after its PR(?:\/MR)? is merged/i, name);
    assert.match(t, /24 hours/, name);
    assert.match(t, /stay for the next Issues/i, name);
  }
  const old = said(raw('docs/team-guide.md').split('\n## Old worktrees clean themselves\n')[1].split('\n## ')[0]);
  assert.match(old, /squash/i);
  assert.match(old, /\.env/);
  assert.doesNotMatch(old, /managed by Codex, are left|not recognised/i);
  assert.doesNotMatch(text('docs/pdf/src/guide.html'), /managed by Codex/i);
});

test('no page lists «Forbidden files»: the Issue template has no such section', () => {
  for (const f of [...GUIDES, 'site/index.html']) assert.doesNotMatch(text(f), /forbidden files|may (?:and|or) may not (?:be )?touch/i, f);
});

test('the README, the team guide and the website say the same about what was not tried live in Codex', () => {
  const LINE = 'Not yet tried live in Codex: /huddle-bug, /huddle-areas, /huddle-team, several Issues in parallel, and GitLab.';
  for (const f of ['README.md', 'docs/team-guide.md', 'site/index.html', 'site/how-it-works/index.html']) {
    const t = text(f);
    assert.ok(t.includes(LINE), f);
    assert.equal((t.match(/not yet tried live/gi) || []).length, 1, `${f}: said once`);
  }
  for (const f of ['README.md', 'docs/team-guide.md', 'site/how-it-works/index.html']) {
    assert.match(text(f), /On macOS,? the two install commands ran live in Codex, and a Player's watch woke its chat through .{0,80}one special connection.{0,80}the whole way from an empty Mac to a first Issue has no record yet/i, `${f}: what ran live on macOS`);
  }
});

test('every page that says that the folder of a finished Issue goes also says that a few stay', () => {
  for (const f of [...GUIDES, 'site/index.html', 'site/install.md', 'docs/gitlab.md']) {
    for (const m of text(f).matchAll(/(?:Huddle removes (?:its|that|the) folder|worktrees are cleaned once|Removes the folders)/gi)) {
      assert.match(text(f).slice(m.index, m.index + 450), /a few (?:of them )?stay for the next Issues/i, `${f}: ${m[0]}`);
    }
  }
  assert.match(text('site/how-it-works/index.html'), /unsaved work or its own \.env file always stays/i);
});

test('the first-day guide, the team guide and both PDFs give the install prompt of the README, word for word, before any step by hand', () => {
  assert.match(PROMPT, /install\.md$/);
  const install = raw('docs/team-guide.md').split('\n## Installing Huddle\n')[1].split('\n## ')[0];
  for (const [name, t] of [['docs/first-day.md', raw('docs/first-day.md')], ['docs/team-guide.md', install], [SECTION, decode(raw(SECTION))]]) {
    assert.equal(t.split(PROMPT).length, 2, `${name}: the prompt, once`);
    assert.doesNotMatch(t.slice(0, t.indexOf(PROMPT)), /(?:claude|codex) plugin |\/plugins?\b|gh auth login|glab auth login|brew install|winget/, `${name}: a command comes before it`);
    assert.match(said(t), /only two things: signing in to GitHub or GitLab in your browser, and trusting Huddle's startup hook in Codex/i, name);
  }
});

const HOOK_PAGES = {
  'docs/team-guide.md': (t) => t.split("\n### Trust Huddle's startup hook in Codex\n")[1].split('\n### ')[0],
  'site/install.md': (t) => t.split('\nThen the person trusts the hook')[1].split('\n### ')[0],
  'site/get-started/index.html': (t) => t.split('<strong>Trust the hook.</strong>')[1].split('</ol>')[0],
};
test('every place says the same steps to trust the hook, with the words and the key that Codex shows', () => {
  for (const [name, part] of Object.entries(HOOK_PAGES)) {
    const t = said(part(raw(name)));
    assert.match(t, /codex --no-daemon.*Review hooks.*\/hooks.*SessionStart.*Enter.*Plugin - huddle@huddle.*press t\b.*Trusted.*Esc.*\/exit.*new (?:Codex )?chat/i, name);
    assert.match(t, /«t trust»/, `${name}: the footer names the key`);
    assert.match(t, /only (?:in|on) (?:this|that) (?:screen|list)|first list[^.]*every plugin/i, `${name}: t in the first list trusts all`);
    assert.match(t, /again after (?:each|every) (?:Huddle )?update/i, name);
  }
  for (const f of [...GUIDES, 'site/install.md', 'docs/design.md', 'lib/cli/run.mjs']) {
    assert.doesNotMatch(raw(f), /choose \*{0,2}Trust\b|and trust it\b|CLAUDE_PLUGIN_ROOT\}\/bin\/huddle" hook` (?:for|and)/, `${f}: Codex has no «Trust» to choose, and shows the whole path of the command`);
  }
  assert.match(said(raw('docs/design.md')), /Codex 0\.180\.0/);
});

test('no page offers a way around the trust', () => {
  for (const f of GUIDES) assert.doesNotMatch(raw(f), /bypass-hook-trust|trusted_hash|Trust all and continue/i, f);
});

test('the full guides and the PDFs know every label, the time limit of a decision and the trusted test run', () => {
  for (const f of FULL) {
    const t = text(f);
    for (const label of ['ready', 'assigned', 'in progress', 'waits for you', 'in review', 'blocked', 'paused', 'needs decision', 'changes requested from Coach']) assert.ok(t.includes(label), `${f}: ${label}`);
    assert.doesNotMatch(t, /seven labels/i, f);
    assert.match(t, /decision_timeout_minutes/, f);
    assert.match(t, /never[^.]*money[^.]*production/i, `${f}: what is never decided by the time`);
    assert.match(t, /trusts the Player's recorded (?:test )?run/i, f);
    assert.match(t, /never (?:as )?a (?:hidden )?draft|not a (?:hidden )?draft/i, f);
  }
});

test('the first-day guide and the PDFs name the doctor lines that exist and ask for no ✖', () => {
  for (const f of ['docs/first-day.md', 'docs/pdf/src/first-day.html']) {
    assert.match(text(f), /no line (?:should )?(?:starts?|shows?)(?: with)? ✖/i, f);
    assert.doesNotMatch(text(f), /every line must show ✔/i, f);
  }
});

test('the CHANGELOG has the line of the install prompt, and the design says that installing starts from it', () => {
  const unreleased = raw('CHANGELOG.md').split('\n## [Unreleased]\n')[1].split('\n## [1.0.16]')[0];
  assert.match(unreleased, /- Installing Huddle starts from one prompt \(Issue #567\): paste it into Claude Code or Codex and the AI does every step\./);
  assert.match(unreleased, /Issue #573/);
  assert.match(said(raw('docs/design.md')), /Installing starts from one prompt \(Issue #567\)/);
});
