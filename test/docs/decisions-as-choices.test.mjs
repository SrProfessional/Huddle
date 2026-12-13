// Issue #321: every decision for the person is asked as a multiple choice with «Other», never as prose, and a pending one stays visible.
// The skills are what the session follows, so they are tested as text. No real GitHub or GitLab is called.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raw = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8');
const read = (rel) => raw(rel).replace(/\s+/g, ' ');
const NAMES = ['huddle-decide', 'huddle-watch', 'huddle-review', 'huddle-release', 'huddle-test'];
const skill = (n) => read(`skills/${n}/SKILL.md`);

for (const name of NAMES) {
  test(`${name}: a decision for the person is asked with AskUserQuestion, Codex's own tool, or a numbered list`, () => {
    const t = skill(name);
    assert.match(t, /`AskUserQuestion`/);
    assert.match(t, /up to 4 related questions in one call/);
    assert.match(t, /2 to 4 concrete options/);
    assert.match(t, /recommended one first and marked «\(Recommended\)»/);
    assert.match(t, /automatic «Other» stays/);
    assert.match(t, /never a yes\/no wrapped in prose/);
    assert.match(t, /`request_user_input`/);
    assert.match(t, /when the session has it/);
    assert.match(t, /numbered list/);
    assert.match(t, /Other: tell me what you prefer/);
  });

  test(`${name}: a pending decision stays visible, is asked again once per session, and an unanswered message ends with its list`, () => {
    const t = skill(name);
    assert.ok(t.includes('stays visible in `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" queue` and in the «Stalled» block of `node "${CLAUDE_PLUGIN_ROOT}/bin/huddle" next` until answered'));
    // Issue #335: /huddle-decide and /huddle-watch ask again once per Coach turn and watch wake; the other skills keep the older wording.
    if (['huddle-decide', 'huddle-watch'].includes(name)) assert.match(t, /asks again, once, every decision that waits/);
    else assert.match(t, /asks them again, once per session, before anything else/);
    assert.match(t, /Pending decisions: #n, #m/);
  });

  test(`${name}: stays within its line limit`, () => {
    assert.ok(raw(`skills/${name}/SKILL.md`).split('\n').length <= 90, 'keep it short');
  });
}

test('decide turns the newest «Decision for the Coach» into that question and keeps the option letters', () => {
  const t = skill('huddle-decide');
  assert.match(t, /newest «❓ Decision for the Coach:» comment/);
  assert.match(t, /keep the Player's option letters or numbers in the labels/);
  assert.match(t, /Player's recommendation/);
});

test('decide keeps its rule: a technical question is decided without asking, with one line saying what and why', () => {
  const t = skill('huddle-decide');
  assert.match(t, /A technical question \(.*?\) has a clear best answer: take it .*? without asking the Coach, and say in one line what you decided and why/);
  assert.match(t, /Only a product question/);
});

test('watch asks a waiting product decision at once, batched up to 4 per call, and answers it as /huddle-decide does', () => {
  const t = skill('huddle-watch');
  assert.match(t, /\*\*`decision`:\*\*.*asks it at once/);
  assert.match(t, /one question per waiting Issue, batched up to 4 per call/);
  assert.match(t, /reads the options from the Player's comment/);
  assert.match(t, /answers it as `\/huddle-decide` does/);
  assert.doesNotMatch(t, /once per Issue; add `#<issue>` to the keys\.\s*- \*\*`triage`/);
});

test('watch never answers a triage: it reports it and offers «triage now with /huddle-bug» or «later»', () => {
  const t = skill('huddle-watch');
  assert.match(t, /\*\*`triage`:\*\* never answered by the watch/);
  assert.match(t, /«triage now with \/huddle-bug»/);
  assert.match(t, /«later»/);
});

test('release, review and test name their own asks in the same form', () => {
  assert.match(skill('huddle-release'), /the OK and the word to merge are asked in this form/);
  assert.match(skill('huddle-review'), /## Asking the Coach .*When it must ask the Coach/);
  assert.match(skill('huddle-test'), /passed.*?failed.*?skip.*?stop/);
  assert.match(skill('huddle-test'), /as one question/);
});

for (const name of ['huddle-review', 'huddle-test']) {
  test(`${name} opens the available Codex selector before falling back to text`, () => {
    const instructions = skill(name);
    assert.match(instructions, /otherwise use `request_user_input_async` when supported/);
    assert.match(instructions, /follow the managed block's pending-question rule/);
    assert.match(instructions, /when neither selector is available, write the same question as a numbered list/i);
    assert.match(instructions, /after an explicit deferral or interruption.*?Pending decisions: #n, #m/i);
  });
}

test('staging validation resumes after the Coach discards a proposed correction', () => {
  const instructions = skill('huddle-test');
  const followThrough = instructions.split('### After a correction decision')[1] ?? '';
  assert.match(followThrough, /keep the current staging test round active/i);
  assert.match(followThrough, /after the correction is resolved.*?discarded.*?release --json/i);
  assert.match(followThrough, /next eligible independent Issue.*?same turn.*?available selector/i);
  assert.match(followThrough, /explicit pause or stop.*?suspend/i);
  assert.match(followThrough, /approval.*?unchanged.*?depend on.*?remain pending/i);
});

test('design §19 says it, and the CHANGELOG lists it in 1.0.4 only', () => {
  const d = read('docs/design.md');
  const s19 = d.slice(d.indexOf('## 19. Watching what waits'), d.indexOf('## 20. The version notice'));
  assert.match(s19, /Issue #321/);
  assert.match(s19, /`AskUserQuestion`/);
  assert.match(s19, /`request_user_input`/);
  assert.match(s19, /numbered list/);
  assert.match(s19, /Pending decisions: #n/);
  assert.match(s19, /batched up to 4 per call/);
  assert.match(s19, /«Stalled» block of `huddle next`/);
  const c = raw('CHANGELOG.md');
  const unreleased = c.slice(c.indexOf('## [Unreleased]'), c.indexOf('## [1.0.4]'));
  assert.doesNotMatch(unreleased, /Issue #321/); // Issue #325: Unreleased now holds later entries; #321 must stay in 1.0.4 only
  const v104 = c.slice(c.indexOf('## [1.0.4]'), c.indexOf('## [1.0.3]'));
  assert.match(v104, /Issue #321/);
});

// Issue #529: a due product decision is answered with the recommended option; the excluded kinds stay asked.
const BLOCK = () => read('templates/CLAUDE.huddle.md');
const dueRule = (t) => {
  assert.match(t, /`due: true`/);
  assert.match(t, /`decision_timeout_minutes`/);
  assert.match(t, /Decided after N minutes without an answer: <option> \(the recommended one\)/);
  assert.match(t, /what users see or do/);
  assert.match(t, /money, accounts or secrets, security or privacy, deleting work or data, or production/);
  assert.match(t, /never answered this way, whatever the setting/);
  assert.match(t, /stays? asked until the person answers/);
  assert.match(t, /overrides «elapsed time never counts as approval» only for this setting/i);
  assert.match(t, /new decision/);
};

test('the managed block carries the short due rule and its exclusions (it must stay under 16 KiB)', () => {
  const t = BLOCK();
  assert.match(t, /`due: true` decision about what users see or do gets its recommended option \(`\/huddle-decide`\)/);
  assert.match(t, /overriding «elapsed time never counts as approval» only here/);
  assert.match(t, /Never so: money, accounts or secrets, security or privacy, deleting work or data, production/);
});

test('decide, pending and watch carry the full due-decision rule and its exclusions', () => {
  for (const n of ['huddle-decide', 'huddle-pending', 'huddle-watch']) dueRule(skill(n));
});

test('the due rule keys on the Player\'s comment time, not on `huddle asked`, and a decision with no such comment is asked as today', () => {
  for (const t of [skill('huddle-decide'), skill('huddle-pending'), skill('huddle-watch')]) {
    assert.match(t, /`askedAt`/);
    assert.match(t, /not from `node "\${CLAUDE_PLUGIN_ROOT}\/bin\/huddle" asked`/);
    assert.match(t, /no «❓ Decision for the Coach:» comment/);
    assert.match(t, /never due/);
  }
});

test('with the setting absent nothing changes, and a due decision is said in one line in the chat and as a comment on the Issue', () => {
  for (const t of [skill('huddle-decide')]) {
    assert.match(t, /setting is absent, nothing changes/);
    assert.match(t, /one line in the chat and as that comment on the Issue/);
  }
});

test('design and CHANGELOG describe the due-decision answer (Issue #529)', () => {
  const d = read('docs/design.md');
  assert.match(d, /Issue #529/);
  assert.match(d, /Decided after N minutes without an answer/);
  assert.match(d, /has no asked time and is never due/);
  const c = raw('CHANGELOG.md');
  const unreleased = c.slice(c.indexOf('## [Unreleased]'), c.indexOf('## [1.0.14]'));
  assert.match(unreleased, /Issue #529/);
});

test('a due decision whose Player comment names no recommended option is asked as today, everywhere the rule is (Issue #529 review)', () => {
  const blocks = ['templates/CLAUDE.huddle.md', 'CLAUDE.md', 'AGENTS.md'].map((f) => read(f));
  for (const t of blocks) assert.match(t, /No recommended option: asked/);
  for (const t of [skill('huddle-decide'), skill('huddle-pending'), skill('huddle-watch'), read('docs/design.md')]) {
    assert.match(t, /names no recommended option, it is never answered this way and is asked as today/);
  }
});
