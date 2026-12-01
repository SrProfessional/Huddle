import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const managed = (file) => read(file).match(/<!-- huddle:start v1 -->[\s\S]*?<!-- huddle:end -->/)?.[0];
const words = (text) => text.replace(/\s+/g, ' ');
const block = managed('templates/CLAUDE.huddle.md');
const section = (heading) => words(block.split(`### ${heading}\n`)[1]?.split('\n### ')[0] ?? '');
const rule = section('Follow through on the goal');
const skill = (name) => read(`skills/${name}/SKILL.md`);

test('the shared rule takes authorized steps, asks for decisions, and keeps suggestions within the goal', () => {
  assert.equal(managed('CLAUDE.md'), block);
  assert.equal(managed('AGENTS.md'), block);
  assert.match(rule, /Coach, Player, and Both/);
  assert.match(rule, /within the current goal and authorized, take it/);
  assert.match(rule, /explain what remains and ask one concrete question/);
  assert.match(rule, /recommended option and (?:one|at least one) alternative/);
  assert.match(rule, /outside the current request.*?as a suggestion/);
  assert.match(rule, /skip suggestions when the goal is complete/i);
});

test('all Huddle questions use the shared selector order ahead of older skill fallbacks', () => {
  assert.match(rule, /every Huddle question/);
  assert.match(rule, /takes precedence over older skill instructions and session-start guidance.*?numbered list.*?wait/);
  assert.match(rule, /blocking question tool when available.*?otherwise, use a supported asynchronous selector.*?when neither selector can be used, present a numbered list/i);
  assert.match(rule, /numbered list.*?Other: tell me what you prefer/);
});

test('role selection uses the shared question rule and keeps role eligibility and the recorded ask', () => {
  const role = section('Session role');
  assert.match(role, /huddle role --json.*?choices allowed by the login and team configuration/);
  assert.match(role, /ask once in their language using the shared question rule above/);
  assert.match(role, /eligible choices \(Coach, Player, Both when both roles are available\)/);
  assert.match(role, /huddle role --asked.*?wait for the choice before beginning either Huddle workflow/);
  assert.doesNotMatch(role, /Otherwise use a short numbered list/);
});

test('a pending decision waits for an answer and has an on-demand recovery path', () => {
  assert.match(rule, /wait for an actual answer, explicit deferral, or interruption/);
  assert.match(rule, /keep the turn active.*?independent work/i);
  assert.match(rule, /before waiting, if an abrupt interruption could lose.*?record the pending question.*?numbered choices in the chat/i);
  assert.match(rule, /huddle-pending.*?on demand/i);
  assert.doesNotMatch(rule, /on resumption, reopen the selector/i);
  assert.match(rule, /elapsed time alone does not end the turn and never counts as approval/i);
  assert.match(rule, /outstanding decision state/);
  assert.match(rule, /huddle asked <n>/);
});

test('Codex keeps the active turn open after an asynchronous selector acknowledges the ask', () => {
  assert.match(rule, /before sending a final response.*?ask.*?in the same turn/i);
  assert.match(rule, /`request_user_input_async`.*?acknowledgement does not resolve the question/i);
  assert.match(rule, /interruptible wait.*?check for a reply and wait again/i);
  assert.match(rule, /send a final response only after an answer, explicit deferral, or interruption/i);
});

test('the Codex decision and watch skills use the asynchronous selector and wait before ending', () => {
  for (const name of ['huddle-decide', 'huddle-watch']) {
    const question = words(skill(name));
    assert.match(question, /otherwise use `request_user_input_async` when supported/i, name);
    assert.match(question, /follow the managed block's pending-question rule/i, name);
    assert.match(question, /after an explicit deferral or interruption.*?Pending decisions: #n, #m/i, name);
  }
});

test('release compares production with the published artifact and asks before release preparation', () => {
  const release = words(skill('huddle-release'));
  assert.match(release, /merge.*?only when the Coach says so in the same chat/i);
  assert.match(release, /confirmed production merge.*?published version/);
  assert.match(release, /release record.*?tag or commit/);
  assert.match(release, /Prepare the next version \(Recommended\).*?Defer publication/);
  assert.match(release, /preparation.*?does not authorize publication/);
  assert.match(release, /existing publication approvals.*?smoke test.*?platform permissions/);
});

test('release follow-through offers the actual next action when a candidate already exists', () => {
  const release = words(skill('huddle-release'));
  assert.match(release, /if a candidate already exists.*?remaining release decision/i);
  assert.match(release, /complete the next outstanding smoke check.*?authorization to publish/i);
});

for (const name of ['huddle-issue', 'huddle-bug']) {
  test(`${name} states a creator benefit and observable acceptance in the Goal`, () => {
    const authoring = words(skill(name));
    assert.match(authoring, /clarify (?:the|that) outcome before drafting/);
    assert.match(authoring, /\*\*Goal:\*\*.*?creator benefit.*?observable acceptance criterion/);
    assert.match(authoring, /indirect benefit.*?manual step|indirect benefit.*?safer decision/);
  });
}

test('README and design connect implementation, testing, and follow-through to creator decisions', () => {
  const goal = words(read('docs/design.md').split('## 1. Goal')[1].split('\n## 2.')[0]);
  for (const doc of [words(read('README.md')), goal]) {
    assert.match(doc, /creator.*?decisions.*?implementation, testing, and follow-through/);
  }
});

test('every decision explains the creator outcome, why it matters now, and the trade-offs before asking', () => {
  assert.match(rule, /before opening a selector or asking by text.*?context in the chat/i);
  assert.match(rule, /what the person is trying to do.*?what they will see or be able to do.*?why the decision is needed now/i);
  assert.match(rule, /each option.*?what it changes.*?what stays blocked if the decision is deferred/i);
  assert.match(rule, /explain technical terms in plain language/i);
  for (const name of ['huddle-decide', 'huddle-watch', 'huddle-release']) {
    assert.match(words(skill(name)), /shared decision context and pending-question rule/i, name);
  }
});

test('an asynchronous selector has a visible record and survives ordinary waiting without being replaced', () => {
  assert.match(rule, /before opening an asynchronous selector.*?record.*?in a visible chat message/i);
  assert.match(rule, /same option identifiers.*?text reply.*?issue number/i);
  assert.match(rule, /one selector at a time.*?while its choices are pending/i);
  assert.match(rule, /if the person reports that the selector disappeared.*?reopen it with the same question and options/i);
  assert.match(rule, /before applying a reply.*?verify that the decision is still current/i);
});

test('Codex submits and records each choice before displaying the next question', () => {
  assert.match(rule, /In Codex, ask exactly one question per selector/);
  assert.match(rule, /Record the received answer before opening the next selector/);
  assert.match(rule, /recover recorded answers first.*?next unanswered question/i);
  for (const name of ['huddle-watch', 'huddle-decide']) {
    assert.match(skill(name), /one Codex question at a time/i, name);
  }
});

test('a multipart Issue keeps each submitted answer without releasing the Player early', () => {
  const decision = words(skill('huddle-decide'));
  assert.match(decision, /partial decision receipt.*?link to the current request.*?question identifier.*?submitted choice/i);
  assert.match(decision, /keep the Issue waiting until all required parts are answered/i);
  assert.match(decision, /ignore receipts for an older or superseded request/i);
});

test('Coach questions require Issue, area, held work, and purpose across the shared workflows', () => {
  assert.match(rule, /every Coach question.*?Issue number and title.*?area.*?held work.*?why/i);
  assert.match(rule, /what is pending\?.*?¿qué pendientes hay\?.*?qué decisiones faltan.*?huddle-pending/i);
  for (const name of ['huddle-decide', 'huddle-steps', 'huddle-watch', 'huddle-release']) {
    assert.match(words(skill(name)), /shared decision context/i, name);
  }
});

test('a stalled turn keeps independent work moving and reaches a concrete action or question', () => {
  assert.match(rule, /while work waits.*?independent.*?in the same turn.*?action taken.*?question asked/i);
  assert.match(rule, /never end.*?nothing to do/i);

  for (const file of [
    'skills/huddle-watch/SKILL.md',
    'skills/huddle-play/SKILL.md',
    'skills/huddle-play/parallel.md',
  ]) {
    const text = read(file);
    const stalled = text.match(/(?:\*\*When the flow stalls\.\*\*|### When the flow stalls)\s+([\s\S]+?)(?=\n#{2,3} )/)?.[1] ?? '';
    assert.match(words(stalled), /independent work.*?same turn/i, file);
    assert.match(words(stalled), /never end.*?nothing to do/i, file);
    for (const [reason, action] of [
      ['Coach decision', /huddle-decide|Decision for the Coach/],
      ['Coach review', /huddle-review|Coach.*?review/i],
      ['Person step', /huddle-steps/],
      ['Dependency or shared file', /prerequisite|holder/i],
      ['Paused Issue', /resume.*?keep.*?pause/i],
      ['Circular wait', /pause.*?Depends on/i],
      ['Unverified machine', /machine.*?claim|claim.*?machine/i],
    ]) {
      const entry = stalled.split(`**${reason}.**`)[1]?.split(/(?:- )?\*\*/)[0];
      assert.match(entry ?? '', action, `${file}: ${reason}`);
    }
  }
});

// Issue #437: turning the watch off (or any other first request) never turns off asking what waits.
test('every Coach turn reads the queue and asks what waits, on every path of huddle-watch', () => {
  const watch = words(skill('huddle-watch'));
  const turn = watch.match(/## Every Coach turn \(Issue #437\)(.*?)(?= ## )/)?.[1] ?? '';
  assert.match(turn, /whatever the first request/i);
  assert.match(turn, /`queue --json`|queue --json/);
  assert.match(turn, /same turn/i);
  assert.match(turn, /huddle-pending/);
  assert.match(turn, /asked <n>/);
  assert.match(turn, /Pending decisions: #n, #m/);
  assert.match(turn, /turning the watch (?:on or )?off never turns off asking/i);
  for (const path of ['Always (`/huddle-watch always`)', 'On (`/huddle-watch` or `/huddle-watch <interval>`)', 'Off (`/huddle-watch off`) and status (`/huddle-watch status`)']) {
    const body = watch.split(`## ${path}`)[1]?.split(' ## ')[0] ?? '';
    assert.match(body, /Every Coach turn \(Issue #437\)/, path);
  }
  assert.match(words(skill('huddle-pending')), /every Coach turn.*?whatever the first request/i);
});

test('the managed block asks waiting decisions and steps in every Coach or Both turn, also when the first request turns the watch off', () => {
  const ask = section('The Coach\'s session asks questions as a multiple choice, and asks again');
  assert.match(ask, /every Coach or Both turn, whatever the first request is, including one that turns the watch off/i);
  assert.match(ask, /huddle queue --json/);
  assert.match(ask, /Pending decisions: #n, #m/);
  assert.equal(managed('CLAUDE.md'), block);
  assert.equal(managed('AGENTS.md'), block);
});
