// Issue #567: a person installs Huddle by pasting one prompt. The README and both pages show the same prompt first, the steps by hand
// stay closed under «Install by hand», and site/install.md holds the details for the AI. These tests only read files and run the
// page scripts against small stand-ins; nothing here opens a browser or calls a network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = (rel) => fileURLToPath(new URL(`../../${rel}`, import.meta.url));
const read = (rel) => readFileSync(file(rel), 'utf8').replace(/\r\n/g, '\n');
const decode = (t) => t.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const flat = (t) => decode(t).replace(/\s+/g, ' ');

const PROMPT = `Install Huddle (https://github.com/SrProfessional/Huddle) in this project for me. Do every step yourself and talk to me in my language. Ask me only what you cannot find out, one question at a time.

1. Check git, Node 22 or newer, and gh (GitHub) or glab (GitLab). Tell me what is missing, then install it.
2. If gh or glab is not signed in, start its browser sign-in and tell me what to click. Never ask me for a token or a password.
3. Install the plugin for the tool you are:
   Claude Code: claude plugin marketplace add SrProfessional/Huddle, then claude plugin install huddle@huddle
   Codex: codex plugin marketplace add SrProfessional/Huddle, then codex plugin add huddle@huddle
4. If the default branch already has huddle.json, I am joining a team: skip this step. If not, read the huddle-setup skill in the installed plugin and follow it on a new branch, then open the pull request.
5. Run the plugin's huddle doctor and fix what you can.
6. Finish by telling me only what is left for me to do, and what to type to start. In Codex, include how to trust Huddle's startup hook.

Before step 6, or if a step fails or a command is missing, read https://srprofessional.github.io/Huddle/install.md`;

const README = read('README.md');
const HOME = read('site/index.html');
const START = read('site/get-started/index.html');
const GUIDE = existsSync(file('site/install.md')) ? read('site/install.md') : '';
const guide = GUIDE.replace(/\s+/g, ' ');
const css = read('site/style.css');
const LINE = 'Paste it into Claude Code or Codex, opened in your project.';
const BY_HAND = /(?:claude|codex) plugin |\/plugins?\b|brew install|gh auth login|glab auth login|git switch -c/;

const installOf = (html) => {
  const at = html.search(/<section id="install"/);
  return at < 0 ? '' : html.slice(at, html.indexOf('</section>', at));
};
const promptIn = (html) => (html.match(/<pre[^>]*\sclass="prompt-text"[^>]*><code>([\s\S]*?)<\/code><\/pre>/) || [])[1];
/** The «Install by hand» element, up to its own closing tag. */
const byHandOf = (t) => {
  const at = t.search(/<details[^>]*>\s*<summary>(?:<strong>)?Install by hand/);
  if (at < 0) return '';
  let depth = 0;
  for (const m of t.slice(at).matchAll(/<(\/?)details\b[^>]*>/g)) {
    depth += m[1] ? -1 : 1;
    if (!depth) return t.slice(at, at + m.index);
  }
  return '';
};

test('the README and both pages show the same prompt, word for word', () => {
  const readmeInstall = README.split('\n## Install\n')[1].split('\n## ')[0];
  assert.equal((readmeInstall.match(/```text\n([\s\S]*?)\n```/) || [])[1], PROMPT, 'README.md');
  for (const [name, html] of [['site/index.html', HOME], ['site/get-started/index.html', START]]) {
    const raw = promptIn(installOf(html));
    assert.ok(raw, `${name}: no prompt block in its install section`);
    assert.equal(decode(raw), PROMPT, name);
    assert.equal(html.match(/class="prompt-text"/g).length, 1, `${name}: the prompt is there once`);
  }
});

test('the prompt leads to the hook trust in Codex also when every step works: step 6 names it, and install.md is read before it', () => {
  for (const [name, text] of [['README.md', README], ['site/index.html', decode(HOME)], ['site/get-started/index.html', decode(START)]]) {
    const at = text.indexOf('Install Huddle (https://github.com/SrProfessional/Huddle) in this project for me.');
    const prompt = text.slice(at, text.indexOf('install.md', at) + 'install.md'.length);
    assert.match(prompt, /^6\. .*In Codex, include how to trust Huddle's startup hook\.$/m, name);
    assert.match(prompt, /^Before step 6, or if a step fails or a command is missing, read https:\/\/srprofessional\.github\.io\/Huddle\/install\.md$/m, name);
  }
  const end = GUIDE.split('\n## 6. The end\n')[1].split('\n## ')[0];
  assert.match(end, /trust[^.;]*hook in Codex[^.;]*step 3/, 'the end of install.md sends the AI to the trust steps');
  assert.match(GUIDE.split('\n## Rules')[0], /before step 6/i, 'the opening agrees with the prompt');
});

test('the prompt comes before any command by hand, with the line that says where to paste it', () => {
  for (const [name, text] of [['README.md', README], ['site/index.html', decode(HOME)], ['site/get-started/index.html', decode(START)]]) {
    const at = text.indexOf(PROMPT);
    assert.ok(at > -1, `${name}: no prompt`);
    assert.doesNotMatch(text.slice(0, at), BY_HAND, `${name}: a command by hand comes before the prompt`);
    assert.ok(text.replace(/\s+/g, ' ').includes(LINE), `${name}: missing «${LINE}»`);
  }
});

test('the first screen of the home page leads to the prompt', () => {
  const hero = HOME.split('data-scene="problem"')[0];
  assert.match(hero, /<a class="btn" href="#install">/);
});

test('each copy button is hidden until its script runs, and says what happened to a screen reader', () => {
  for (const [name, html, src] of [['site/index.html', HOME, 'js/copy.js'], ['site/get-started/index.html', START, '../js/copy.js']]) {
    const s = installOf(html);
    assert.match(s, /<button class="copy" type="button" data-copy hidden>Copy prompt<\/button>/, name);
    assert.match(s, /<p class="sr-only" role="status" data-status><\/p>/, name);
    assert.ok(html.includes(`<script type="module" defer src="${src}"></script>`), `${name} does not load ${src}`);
    assert.doesNotMatch(s, /<pre[^>]*\shidden/, `${name}: the prompt must be readable without JavaScript`);
  }
});

test('the prompt wraps on a phone instead of scrolling sideways', () => {
  const rule = css.match(/\.terminal \.prompt-text\s*\{([^}]*)\}/);
  assert.ok(rule, 'no .prompt-text rule');
  assert.match(rule[1], /white-space:\s*pre-wrap/);
  assert.match(rule[1], /overflow-wrap:\s*anywhere/);
});

test('the steps by hand are closed under «Install by hand» in the README and Get started, and the home page links to them', () => {
  for (const [name, text] of [['README.md', README], ['site/get-started/index.html', START]]) {
    const hand = byHandOf(text);
    assert.ok(hand, `${name}: no «Install by hand»`);
    assert.doesNotMatch(hand.slice(0, hand.indexOf('>')), /\sopen\b/, `${name}: it must start closed`);
    for (const c of ['claude plugin marketplace add SrProfessional/Huddle', 'claude plugin install huddle@huddle', 'codex plugin marketplace add SrProfessional/Huddle', 'codex plugin add huddle@huddle']) {
      assert.equal(hand.split(c).length - 1, 1, `${name}: «${c}» is by hand exactly once`);
    }
  }
  assert.match(installOf(HOME), /href="get-started\/#install-by-hand"/);
  assert.doesNotMatch(decode(HOME).replace(PROMPT, ''), BY_HAND, 'the home page repeats no command');
});

test('the Mac steps by hand are short', () => {
  const mac = START.split('id="mac-codex"')[1].split('</ol>')[0];
  const steps = (mac.match(/<li>/g) || []).length;
  assert.ok(steps > 0 && steps <= 5, `${steps} steps`);
});

test('Get started goes on with: say what you want done, then your first Issue', () => {
  assert.deepEqual([...START.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]), ['1. Install Huddle', '2. Say what you want done', '3. Your first Issue']);
});

test('the anchors other pages link to are still there', () => {
  for (const id of ['install', 'claude-code', 'codex', 'codex-install', 'mac-codex', 'setup', 'first-issue', 'first-day', 'install-by-hand']) {
    assert.equal(START.split(` id="${id}"`).length - 1, 1, `get-started: #${id}`);
  }
  assert.match(HOME, /<section id="install"/);
});

test('the pages and the README say the only two things left to the person', () => {
  for (const [name, text] of [['README.md', README.replace(PROMPT, '')], ['site/index.html', installOf(HOME)], ['site/get-started/index.html', installOf(START)], ['site/install.md', GUIDE]]) {
    const t = flat(text);
    assert.match(t, /only two things/i, name);
    assert.match(t, /sign(?:ing)? in to GitHub or GitLab in (?:your|the) browser/i, name);
    assert.match(t, /trust(?:ing)? Huddle's startup hook in Codex/i, name);
  }
});

test('outdated text is gone from the README install part and Get started', () => {
  const start = flat(START);
  assert.doesNotMatch(start, /Forbidden files/, 'the Issue template has no such section');
  assert.doesNotMatch(start, /not yet tried live/i);
  assert.doesNotMatch(start, /Install and update are per project/i, 'the install command installs for the person');
  const codex = README.split('### In OpenAI Codex')[1].split('\n### ')[0].split('\n## ')[0];
  const untried = codex.split(/\n\n/).find((p) => /not yet tried live/i.test(p)) || '';
  assert.doesNotMatch(untried, /macOS/, 'Codex on macOS was tried live (PR #398)');
  assert.doesNotMatch(flat(HOME).split('Does it work with OpenAI Codex?')[1].split('Does it speak my language?')[0], /macOS/);
});

// ---- site/install.md, written for the AI ----

test('install.md covers each system, with a way to install every tool', () => {
  for (const h of ['macOS', 'Windows', 'Linux']) assert.match(GUIDE, new RegExp(`^### ${h}$`, 'm'), h);
  const part = (h) => GUIDE.split(`\n### ${h}\n`)[1].split(/\n##+ /)[0];
  for (const t of ['git', 'node', 'gh', 'glab']) {
    for (const h of ['macOS', 'Windows', 'Linux']) assert.match(part(h), new RegExp(`\\b${t}\\b`, 'i'), `${h}: ${t}`);
  }
});

test('install.md covers each tool, also with its terminal command missing', () => {
  for (const c of ['claude plugin marketplace add SrProfessional/Huddle', 'claude plugin install huddle@huddle', 'codex plugin marketplace add SrProfessional/Huddle', 'codex plugin add huddle@huddle']) assert.ok(GUIDE.includes(c), c);
  assert.match(GUIDE, /^### .*command is missing/m);
  assert.match(GUIDE, /anthropic\.claude-code-\*/);
  assert.match(GUIDE, /openai\.chatgpt-\*/);
  assert.match(guide, /\/plugins/);
});

test('install.md covers joining a team, a first setup, GitLab and self-managed servers, and a step that fails', () => {
  for (const h of ['Join a repo that already uses Huddle', 'Set up a repo for the first time', 'When a step fails']) assert.match(GUIDE, new RegExp(`^##+ ${h}$`, 'm'), h);
  assert.match(GUIDE, /git show origin\/HEAD:huddle\.json/);
  assert.match(GUIDE, /skills\/huddle-setup\/SKILL\.md/);
  assert.match(GUIDE, /glab auth login --hostname gitlab\.com --web/);
  assert.match(GUIDE, /glab auth login --hostname gitlab\.example\.com/);
  assert.match(GUIDE, /gh auth login --hostname github\.example\.com/);
  assert.match(guide, /self-managed/i);
  assert.match(GUIDE, /bin\/huddle" doctor/);
});

test('install.md: no token, no password, no bypass of the hook trust, and it says what it installs first', () => {
  assert.match(guide, /never ask for a token or a password/i);
  assert.match(guide, /say what you will install before you install it/i);
  assert.match(guide, /never bypass[^.]*trust/i);
  assert.ok(GUIDE.includes('--dangerously-bypass-hook-trust'), 'it names the flag that must not be used');
  for (const m of guide.matchAll(/[^.]*--dangerously-bypass-hook-trust[^.]*\./g)) assert.match(m[0], /never/i);
  assert.doesNotMatch(GUIDE, /--with-token|--stdin|glpat-|--token\b/, 'no command that takes a token');
});

test('install.md names only commands and files that exist, and has no em dash', () => {
  assert.ok(GUIDE, 'site/install.md is missing');
  const usage = read('lib/cli/run.mjs').match(/const USAGE = '([^']+)'/)[1];
  for (const m of GUIDE.matchAll(/bin\/huddle" ([a-z]+)|`huddle ([a-z]+)/g)) assert.match(usage, new RegExp(`\\b${m[1] || m[2]}\\b`), m[0]);
  for (const m of GUIDE.matchAll(/[/$](huddle-[a-z]+)\b(?!\/)/g)) assert.ok(existsSync(file(`skills/${m[1]}/SKILL.md`)), m[0]);
  for (const m of GUIDE.matchAll(/github\.com\/SrProfessional\/Huddle\/blob\/main\/([^)#\s]+)/g)) assert.ok(existsSync(file(m[1])), m[1]);
  assert.ok(!GUIDE.includes('—'));
});

// ---- The scripts ----

/** A page with one prompt block, enough for copy.js. */
function copyPage({ clipboard, exec = false } = {}) {
  const status = { textContent: '' };
  const code = { textContent: PROMPT };
  const box = { querySelector: (s) => (s === 'pre code' ? code : s === '[data-status]' ? status : null) };
  const button = { hidden: true, textContent: 'Copy prompt', closest: (s) => (s === '.terminal' ? box : null), addEventListener(t, fn) { this[t] = fn; } };
  const area = { style: {}, setAttribute() {}, select() {}, remove() { area.removed = true; } };
  const doc = { querySelectorAll: (s) => (s === '[data-copy]' ? [button] : []), createElement: () => area, body: { append() {} }, execCommand: () => exec };
  const timers = [];
  const win = { navigator: { clipboard }, requestAnimationFrame: (fn) => fn(), setTimeout: (fn) => timers.push(fn), clearTimeout() {} };
  return { doc, win, button, status, area, timers };
}

test('the copy button shows itself, copies the exact prompt and says so', async () => {
  const { setupCopy } = await import(new URL('../../site/js/copy.js', import.meta.url));
  let copied;
  const p = copyPage({ clipboard: { writeText: async (t) => { copied = t; } } });
  setupCopy(p.doc, p.win);
  assert.equal(p.button.hidden, false);
  await p.button.click();
  assert.equal(copied, PROMPT);
  assert.equal(p.button.textContent, 'Copied');
  assert.equal(p.status.textContent, 'Copied');
  p.timers.at(-1)();
  assert.equal(p.button.textContent, 'Copy prompt', 'the label comes back');
});

test('the copy button falls back to the old way, and tells when nothing worked', async () => {
  const { setupCopy } = await import(new URL('../../site/js/copy.js', import.meta.url));
  for (const [exec, said] of [[true, 'Copied'], [false, 'Could not copy']]) {
    const p = copyPage({ exec });
    setupCopy(p.doc, p.win);
    await p.button.click();
    assert.equal(p.area.value, PROMPT);
    assert.ok(p.area.removed);
    assert.equal(p.status.textContent, said);
  }
});

test('copy.js reaches no other origin and never writes markup', () => {
  const js = read('site/js/copy.js');
  assert.doesNotMatch(js, /https?:\/\/|\bimport\s|innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

test('a link to a part inside «Install by hand» opens it', async () => {
  const { enhance } = await import(new URL('../../site/js/tabs.js', import.meta.url));
  const details = { tagName: 'DETAILS', open: false, parentNode: null };
  const setup = { tagName: 'H3', id: 'setup', parentNode: details };
  const listeners = {};
  const doc = { querySelectorAll: () => [], getElementById: (id) => (id === 'setup' ? setup : null) };
  const win = { location: { hash: '' }, addEventListener: (t, fn) => { listeners[t] = fn; } };
  enhance(doc, win);
  assert.equal(details.open, false, 'it stays closed with no hash');
  win.location.hash = '#setup';
  listeners.hashchange();
  assert.equal(details.open, true);
});
