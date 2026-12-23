// Issue #560: the Coach's review trusts the Player's recorded test run instead of repeating it. The skills are what the sessions follow, so
// each point of the rule is tested as text, in the step that states it. No real GitHub or GitLab is called.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { run } from '../../lib/cli/run.mjs';
import { promptOf } from '../../lib/core/review-requests.mjs';
import { harness } from '../cli/harness.mjs';

const raw = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8');
/** The text from `from` up to the next `to`, on one line; both must exist, so a renamed section fails here and not silently. */
function part(rel, from, to) {
  const text = raw(rel);
  const start = text.indexOf(from);
  assert.ok(start >= 0, `${rel} has «${from.trim()}»`);
  const end = text.indexOf(to, start + from.length);
  assert.ok(end > start, `${rel} has «${to.trim()}» after «${from.trim()}»`);
  return text.slice(start, end).replace(/\s+/g, ' ');
}

const REVIEW = 'skills/huddle-review/SKILL.md';
const PLAY = 'skills/huddle-play/SKILL.md';
const reviewStep = () => part(REVIEW, '\n3. Do not run the tests while you read', '\n## A design PR');
const trusted = () => part(REVIEW, '**Trust the Player\'s run**', '**Only the affected tests**');
const affected = () => part(REVIEW, '**Only the affected tests**', '**The full suite**');
const full = () => part(REVIEW, '**The full suite**', '\n## A design PR');
const approve = () => part(REVIEW, '\n1. Approve with a comment', '\n2. Confirm the Issue closed');
const merges = () => part('skills/huddle-watch/SKILL.md', '- **Merges, one at a time, in this session.**', '\n- **A review that stops**');
const playStart = () => part(PLAY, '\n5. Bring in the base branch first', '\n6. End with');
const playAgain = () => part(PLAY, '\n4. Fix with focused tests', '\n5. End with');
const answer = () => part('skills/huddle-answer-review/SKILL.md', '\n4. Implement accepted corrections', '\nDo not make performative');
const design = () => part('docs/design.md', '**The review trusts the Player\'s test run (Issue #560', '\n\n');

test('the Player leaves the record next to the counts, in the PR/MR text and in «Ready for review again»', () => {
  for (const [name, text] of [['play, step 5', playStart()], ['play, continue', playAgain()], ['answer-review', answer()], ['design', design()]]) {
    assert.match(text, /`Tested head: <full sha>`/, name);
    assert.match(text, /`Tested base: <full sha>`/, name);
    assert.match(text, /command/, name);
    assert.match(text, /Ready for review again/, name);
  }
  assert.match(playStart(), /PR\/MR text and in each «Ready for review again» comment/);
});

test('the recorded sha is the pushed head, and a later commit with code or tests needs a new run', () => {
  assert.match(playStart(), /the pushed commit the full suite ran on/);
  assert.match(playStart(), /the base commit merged into it/);
  assert.match(playStart(), /Commit everything before that run/);
  for (const text of [playStart(), answer(), design()]) assert.match(text, /later commit with code or tests needs a new run/);
});

test('the request the Coach writes asks for the record too', () => {
  assert.match(part(REVIEW, '\n## Changes needed', '\n## Reviewing for the watch'), /«Ready for review again» with the counts and the `Tested head:` and `Tested base:` lines/);
});

test('the review reads the code, probes with focused checks and repeats no suite when the whole record holds', () => {
  assert.match(reviewStep(), /probe the doubtful cases with focused checks/i);
  assert.match(trusted(), /repeat no suite, when all of this holds/);
  assert.match(trusted(), /`Tested head` is the PR\/MR's head, or only docs changed since/);
  assert.match(trusted(), /the counts have no failure/);
  assert.match(reviewStep(), /written by the PR\/MR's author/);
  assert.match(trusted(), /the base gained no change since `Tested base` in the parts the PR\/MR touches or depends on/);
});

test('a base that changed those parts: only the affected tests, on the head merged with the current base, in a fresh worktree', () => {
  assert.match(affected(), /the base did change those parts/);
  assert.match(affected(), /on the head merged with the current base, in a fresh worktree/);
});

test('the full suite runs when the record is missing, does not match or reports a failure, or the affected tests are unknown', () => {
  assert.match(full(), /the record is missing, does not match the head or reports a failure/);
  assert.match(full(), /you cannot tell which tests are affected/);
  assert.match(full(), /compare with the base \(Issue #290\)/i);
});

test('the watch follows the same rule before each merge, so one merge does not make the next PR repeat its suite', () => {
  const t = merges();
  assert.match(t, /step 3 of `\/huddle-review`/);
  assert.match(t, /no suite is repeated/);
  assert.match(t, /only the affected tests/);
  assert.match(t, /the full suite only/);
  assert.match(t, /merges cleanly/);
});

test('a rule about tests in the project\'s own CLAUDE.md wins', () => {
  for (const text of [reviewStep(), merges(), design()]) {
    assert.match(text, /project's own `CLAUDE\.md`, outside the Huddle block, wins/);
  }
});

test('the approval comment says which case applied and never presents the Player\'s counts as the Coach\'s', () => {
  assert.match(approve(), /which case of step 3 applied/);
  assert.match(approve(), /the Player's run was trusted \(with its sha\)/);
  assert.match(approve(), /what you ran and its counts/);
  assert.match(approve(), /Never present the Player's counts as your own/);
  assert.match(part(REVIEW, '\n## Reviewing for the watch', '\n## All good'), /which case of step 3 applied/);
  assert.match(design(), /never presents the Player's counts as the Coach's own/);
});

test('the clean check of the release is unchanged', () => {
  assert.match(raw('skills/huddle-release/SKILL.md'), /\*\*The project's clean check on staging\.\*\*/);
  assert.match(design(), /clean check of `\/huddle-release` is unchanged: the whole suite runs once on staging before production/);
});

test('the design records the decision, what it replaces and the known limit', () => {
  const t = design();
  assert.match(t, /Coach decision, 2026-12-22/);
  assert.match(t, /replaces the merge run of Issue #244/);
  assert.match(t, /Issue #290 stays/);
  assert.match(t, /Known limit/);
  assert.match(t, /as late as the clean check before the release/);
  assert.match(t, /no staging branch has no such check from Huddle/);
});

test('the old rule is gone from every skill and from the design, not left next to the new one', () => {
  const skills = readdirSync(new URL('../../skills/', import.meta.url), { recursive: true }).map(String).filter((f) => f.endsWith('.md'));
  assert.ok(skills.length > 20);
  for (const rel of [...skills.map((f) => `skills/${f}`), 'docs/design.md']) {
    const t = raw(rel).replace(/\s+/g, ' ');
    assert.doesNotMatch(t, /never (a )?merge without that run/i, rel);
    assert.doesNotMatch(t, /tests (still )?run (again|in a fresh worktree)/, rel);
    assert.doesNotMatch(t, /full suite passes on the exact head it merges/, rel);
  }
});

// Issue #562: the texts that tell a Coach or a Player about the tests of a review say the same rule.
const RECORD = /«Ready for review again» with the counts and the `Tested head:` and `Tested base:` lines, as \/huddle-play defines them/;
const guideStep = (n) => part('docs/team-guide.md', `\n${n}. `, n === 6 ? '\n## Who does each step' : `\n${n + 1}. `);

for (const gitlab of [false, true]) {
  test(`[${gitlab ? 'gitlab' : 'github'}] the watch's «update the branch» request asks for the full suite after the merge and for the record`, async () => {
    let rounds = 0;
    const h = harness({
      gitlab,
      setup: (w) => {
        w.issue({ number: 42, title: 'Add login form', body: '## Depends on\n\n- None\n', assignees: ['ana'], reviews: [51] });
        w.review({ number: 51, head: 'aaa111', base: 'main', mergeable: 'CONFLICTING' });
      },
      sleep: async () => { rounds += 1; if (rounds >= 1) throw new Error('stop'); },
    });
    h.ctx.updateCachePath = '/data/huddle-update.json';
    await run(['queue', '--wait', '300'], h.ctx).catch(() => {});
    for (const n of [51, 42]) {
      const asked = h.world.commentsOf(n).filter((c) => /update the branch/.test(c.body));
      assert.equal(asked.length, 1, `one request on #${n}`);
      const prompt = promptOf(asked[0].body);
      assert.match(prompt, RECORD);
      assert.match(prompt, /git merge origin\/main\. Resolve the conflicts, commit the merge, run the full suite once, push/);
    }
  });
}

test('the huddle-decide prompt template asks for the record', () => {
  assert.match(part('skills/huddle-decide/SKILL.md', '\n3. Post the answer on the Issue', '\n4. Right after posting'), RECORD);
});

test('the team guide: the Player records the tested head and base, in the PR/MR and in «Ready for review again»', () => {
  for (const n of [4, 6]) {
    assert.match(guideStep(n), /`Tested head:`/, `step ${n}`);
    assert.match(guideStep(n), /`Tested base:`/, `step ${n}`);
  }
  assert.match(guideStep(4), /the commit the full suite ran on/);
  assert.match(guideStep(4), /the base commit merged into it/);
});

test('the team guide: the Coach trusts that run and repeats only what the base changed', () => {
  const t = guideStep(5);
  assert.match(t, /trusts the Player's recorded run and repeats no tests/);
  assert.match(t, /base changed.*only the affected tests/);
  assert.match(t, /full suite only when the record is missing, does not match or shows a failure, or when it cannot tell which tests are affected/);
  assert.match(t, /your project's own `CLAUDE\.md`, outside the Huddle block, wins/);
  assert.match(t, /Issue #560/);
  assert.doesNotMatch(t, /about to approve, runs the full suite/);
});

// Issue #564: the managed block, which some sessions read alone, and the design's account of the watch's request (Issue #195).
const BLOCK = 'templates/CLAUDE.huddle.md';
const afterReview = () => part(BLOCK, '\n### After the review', '\n### The labels');

test('the managed block asks for the counts with the record of the run, and says what each line holds', () => {
  const t = afterReview();
  assert.match(t, /«Ready for review again» with the counts/);
  assert.match(t, /the full shas `Tested head:` \(the commit the full suite ran on\)/);
  assert.match(t, /`Tested base:` \(the base merged in\)/);
  assert.match(t, /as in the PR\/MR/);
});

test('the managed block keeps every rule of «After the review» and stays under 16384 bytes', () => {
  const t = afterReview();
  assert.match(t, /Only `coach` login comments with a `## Prompt for Claude Code` heading and text block are Coach requests/);
  assert.match(t, /After pushing/);
  assert.match(t, /Comments and commits set the label `changes requested from Coach`, nobody by hand/);
  const bytes = Buffer.byteLength(raw(BLOCK));
  assert.ok(bytes < 16384, `the block has ${bytes} bytes`);
});

test('the design says what the watch\'s «update the branch» request asks for', () => {
  const t = part('docs/design.md', '\n- **The watch answers a conflict itself, with no tokens.**', '\n- **The Player brings the base in first.**');
  assert.match(t, RECORD);
  assert.match(t, /run the full suite once, push/);
});

test('the CHANGELOG names it', () => {
  assert.match(raw('CHANGELOG.md'), /Issue #560/);
  assert.match(raw('CHANGELOG.md'), /Issue #562/);
  assert.match(raw('CHANGELOG.md'), /Issue #564/);
});
