// Issue #471: `huddle unstick <issue> --fix` applies the safe findings, `--apply <id>[=<value>]` one that needs the Coach's word. Coach only; every fix leaves one
// comment and runs the scoped labels; none merges, closes an Issue, edits a PR/MR or deletes a branch or work. Canned adapters for GitHub and GitLab, no real call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, labelsFiles } from '../../lib/cli/run.mjs';
import { readWorkers } from '../../lib/core/machine.mjs';
import { harness, request } from './harness.mjs';

const T0 = Date.parse('2026-11-22T12:00:00Z');
// Each Issue has its own allowed file, so none of them waits for another one because of a shared file.
const body = (deps = '- None', file = 'a.mjs', extra = '') => `## Depends on\n\n${deps}\n\n## Effort\n\n2\n\n## Allowed files\n\n- \`${file}\`\n${extra}`;
const QUESTION = { id: 301, author: 'ana', createdAt: '2026-11-05T09:00:00Z', body: '❓ Decision for the Coach: which one?' };
const UNSTUCK = /^🔧 Unstuck by the Coach:/;
const writes = (h) => h.calls().filter((c) => /\b(edit|comment|close|reopen|create|merge|--add-label|--remove-label)\b|-X\s*(POST|PUT|PATCH|DELETE)|\bmutation\b/.test(JSON.stringify([c.args, c.input ?? ''])));
const unstuck = (h, n) => h.world.commentsOn(n).filter((t) => UNSTUCK.test(t));
const sorted = (a) => [...a].sort();

// #3 has an answered decision (safe), #4 an in-progress start with no work (safe), #5 waits for #99 (not an Issue), #6 and #7 wait for each other, #8 has a stranger as assignee.
const stuck = (w) => {
  w.issue({ number: 3, title: 'Waits for an answer', body: body('- None', 'f3.mjs'), assignees: ['ana'], labels: ['needs decision'] });
  w.comment(3, QUESTION);
  w.comment(3, request(302));
  w.issue({ number: 4, title: 'Never started', body: body('- None', 'f4.mjs'), assignees: ['ana'], labels: ['in progress'] });
  w.issue({ number: 5, title: 'Dead dependency', body: body('- #99\n- #3', 'f5.mjs'), assignees: ['ana'], labels: ['blocked'] });
  w.issue({ number: 8, title: 'Stranger', body: body('- None', 'f8.mjs'), assignees: ['mallory'], labels: ['assigned'] });
};
const circle = (w) => {
  w.issue({ number: 6, title: 'a', body: body('- #7', 'f6.mjs'), assignees: ['ana'], labels: ['blocked'] });
  w.issue({ number: 7, title: 'b', body: body('- #6', 'f7.mjs'), assignees: ['ana'], labels: ['blocked'] });
};
const asAna = (setup, gitlab) => harness({ gitlab, setup, wrap: (a) => ({ ...a, me: async () => 'ana' }) });

for (const gitlab of [false, true]) {
  const on = gitlab ? 'GitLab' : 'GitHub';

  test(`${on}: --fix applies exactly the safe findings and none of the others`, async () => {
    const h = harness({ gitlab, setup: stuck });
    assert.equal(await run(['unstick', '--fix'], h.ctx), 0);
    assert.ok(!h.world.labelsOf(3).includes('needs decision'), 'the answered decision label is gone');
    assert.deepEqual(h.world.labelsOf(4).filter((l) => ['in progress', 'assigned'].includes(l)), ['assigned']);
    assert.match(h.text(), /#3 stale-decision/);
    assert.match(h.text(), /#4 empty-start/);
    assert.equal(unstuck(h, 3).length, 1);
    assert.equal(unstuck(h, 4).length, 1);
    // what needs the Coach's word is untouched
    assert.equal(h.world.bodyOf(5), body('- #99\n- #3', 'f5.mjs'));
    assert.deepEqual(h.world.assigneesOf(8), ['mallory']);
    assert.deepEqual([5, 8].flatMap((n) => unstuck(h, n)), []);
  });

  test(`${on}: --fix on one Issue touches that Issue only`, async () => {
    const h = harness({ gitlab, setup: stuck });
    assert.equal(await run(['unstick', '4', '--fix'], h.ctx), 0);
    assert.deepEqual(h.world.labelsOf(4).filter((l) => ['in progress', 'assigned'].includes(l)), ['assigned']);
    assert.ok(h.world.labelsOf(3).includes('needs decision'));
    assert.deepEqual(unstuck(h, 3), []);
  });

  test(`${on}: every fix leaves one comment that says what was stuck and what was done, and runs the scoped labels`, async () => {
    const h = harness({ gitlab, setup: stuck });
    await run(['unstick', '3', '--fix'], h.ctx);
    const [c] = unstuck(h, 3);
    assert.match(c, /already answered/);
    assert.match(c, /Done:/);
    assert.match(h.text(), /#3 stale-decision: /);
    // the scoped labels ran: the Issue no longer carries a label the pass would take off
    h.out.length = 0;
    assert.equal(await run(['unstick', '3', '--json'], h.ctx), 0);
    assert.deepEqual(JSON.parse(h.text()), []);
  });

  test(`${on}: running --fix again changes nothing and says so`, async () => {
    const h = harness({ gitlab, setup: stuck });
    await run(['unstick', '--fix'], h.ctx);
    const comments = [3, 4].map((n) => h.world.commentsOn(n).length);
    const labels = [3, 4].map((n) => sorted(h.world.labelsOf(n)));
    h.out.length = 0;
    assert.equal(await run(['unstick', '--fix'], h.ctx), 0);
    assert.match(h.text(), /Nothing to fix|nothing changed/i);
    assert.deepEqual([3, 4].map((n) => h.world.commentsOn(n).length), comments);
    assert.deepEqual([3, 4].map((n) => sorted(h.world.labelsOf(n))), labels);
  });

  test(`${on}: --apply dead-dependency removes the dead entry from «Depends on» and keeps the rest of the body`, async () => {
    const h = harness({ gitlab, setup: stuck });
    assert.equal(await run(['unstick', '5', '--apply', 'dead-dependency'], h.ctx), 0);
    assert.equal(h.world.bodyOf(5), body('- #3', 'f5.mjs'));
    assert.equal(unstuck(h, 5).length, 1);
    assert.match(unstuck(h, 5)[0], /#99/);
    assert.deepEqual(h.world.bodyOf(3), body('- None', 'f3.mjs'));
  });

  test(`${on}: --apply dead-dependency=<n> replaces the dead entry with that Issue; an n that is not an Issue is refused`, async () => {
    const h = harness({ gitlab, setup: (w) => { stuck(w); w.issue({ number: 12, title: 'right one', body: body('- None', 'f12.mjs'), assignees: ['ana'], labels: ['assigned'] }); } });
    assert.equal(await run(['unstick', '5', '--apply', 'dead-dependency=998'], h.ctx), 1);
    assert.match(h.errText() + h.text(), /#998 is not an Issue/);
    assert.equal(h.world.bodyOf(5), body('- #99\n- #3', 'f5.mjs'));
    assert.equal(await run(['unstick', '5', '--apply', 'dead-dependency=12'], h.ctx), 0);
    assert.equal(h.world.bodyOf(5), body('- #3\n- #12', 'f5.mjs'));
  });

  test(`${on}: --apply circle pauses the Issue the finding names and nothing else`, async () => {
    const h = harness({ gitlab, setup: circle });
    assert.equal(await run(['unstick', '6', '--apply', 'circle'], h.ctx), 0);
    assert.ok(h.world.labelsOf(6).includes('paused'));
    assert.ok(!h.world.labelsOf(7).includes('paused'));
    assert.equal(unstuck(h, 6).length, 1);
    assert.ok(h.world.commentsOn(6).some((t) => /huddle-paused/.test(t)));
    assert.deepEqual(h.world.commentsOn(7), []);
    const before = h.world.commentsOn(6).length;
    assert.equal(await run(['unstick', '6', '--apply', 'circle'], h.ctx), 0);
    assert.equal(h.world.commentsOn(6).length, before, 'already paused: nothing changes');
    assert.match(h.text(), /already paused/);
  });

  test(`${on}: --apply gone-holder releases the claim of the dead session and touches no branch and no commit`, async () => {
    const h = harness({ gitlab, setup: (w) => w.issue({ number: 21, title: 'Held', body: body('- None', 'f21.mjs', '\n## Branch\n\n`h21-work`\n'), assignees: ['ana'], labels: ['in progress'] }) });
    Object.assign(h.ctx, { sharedDir: '/home/.huddle', updateCachePath: '/data/u.json', now: () => T0, session: { tool: 'claude', id: 'S2' } });
    h.ctx.git = (args) => { if (args[0] === 'log') return String(Math.floor((T0 - 5 * 60 * 60 * 1000) / 1000)); throw new Error(`git ${args[0]} must not run`); };
    h.ctx.writeFile(labelsFiles(h.ctx).workers, JSON.stringify({ 21: { session: 'S1', tool: 'claude', at: T0 - 5 * 60 * 60 * 1000 } }));
    h.out.length = 0;
    await run(['unstick', '21', '--json'], h.ctx);
    assert.deepEqual(JSON.parse(h.text()).map((f) => f.id), ['gone-holder']);
    assert.equal(await run(['unstick', '21', '--apply', 'gone-holder'], h.ctx), 0);
    assert.equal(readWorkers(h.ctx, labelsFiles(h.ctx).workers)[21], undefined, 'the mark of the gone session is gone');
    assert.equal(unstuck(h, 21).length, 1);
    h.out.length = 0;
    await run(['unstick', '21', '--json'], h.ctx);
    assert.doesNotMatch(h.text(), /gone-holder/);
  });

  test(`${on}: --apply takes one finding only: a finding of another id on the same Issue stays`, async () => {
    const h = harness({ gitlab, setup: (w) => { stuck(w); w.issue({ number: 9, title: 'Two things', body: body('- #99', 'f9.mjs'), assignees: ['mallory'], labels: ['blocked'] }); } });
    assert.equal(await run(['unstick', '9', '--apply', 'dead-dependency'], h.ctx), 0);
    assert.equal(h.world.bodyOf(9), body('- None', 'f9.mjs'));
    assert.deepEqual(h.world.assigneesOf(9), ['mallory']);
    assert.equal(unstuck(h, 9).length, 1);
  });

  test(`${on}: --apply refuses an id that is not a finding id, and says nothing changed when the finding is gone`, async () => {
    const h = harness({ gitlab, setup: stuck });
    assert.equal(await run(['unstick', '3', '--apply', 'nope'], h.ctx), 1);
    assert.match(h.errText() + h.text(), /nope is not a finding/);
    assert.equal(await run(['unstick', '3', '--apply', 'circle'], h.ctx), 0);
    assert.match(h.text(), /#3 has no current circle finding; nothing changed/);
    assert.equal(await run(['unstick', '999', '--apply', 'labels'], h.ctx), 1);
    assert.match(h.errText() + h.text(), /#999 is not an open Issue/);
    assert.deepEqual(writes(h), []);
  });

  test(`${on}: --apply bad-assignee takes the assignee that is not in the team off, with one comment and the scoped labels`, async () => {
    const h = harness({ gitlab, setup: stuck });
    assert.equal(await run(['unstick', '8', '--apply', 'bad-assignee'], h.ctx), 0);
    assert.deepEqual(h.world.assigneesOf(8), []);
    assert.match(h.text(), /#8 bad-assignee: /);
    assert.equal(unstuck(h, 8).length, 1);
    assert.match(unstuck(h, 8)[0], /took mallory off/);
    // the scoped labels ran: the Issue has no assignee now, so «assigned» is gone
    assert.ok(!h.world.labelsOf(8).includes('assigned'));
    // twice changes nothing
    h.out.length = 0;
    assert.equal(await run(['unstick', '8', '--apply', 'bad-assignee'], h.ctx), 0);
    assert.match(h.text(), /#8 has no current bad-assignee finding; nothing changed/);
    assert.equal(unstuck(h, 8).length, 1);
  });

  test(`${on}: --apply bad-assignee=<login> reassigns to a login of the team and keeps a good assignee`, async () => {
    const h = harness({ gitlab, setup: (w) => { stuck(w); w.issue({ number: 10, title: 'Two people', body: body('- None', 'f10.mjs'), assignees: ['ana', 'mallory'], labels: ['assigned'] }); } });
    assert.equal(await run(['unstick', '8', '--apply', 'bad-assignee=ana'], h.ctx), 0);
    assert.deepEqual(h.world.assigneesOf(8), ['ana']);
    assert.match(unstuck(h, 8)[0], /gave it to ana/);
    assert.equal(await run(['unstick', '10', '--apply', 'bad-assignee'], h.ctx), 0);
    assert.deepEqual(h.world.assigneesOf(10), ['ana']);
  });

  test(`${on}: --apply bad-assignee=<login> refuses a login that is not in assignees, and changes nothing`, async () => {
    const h = harness({ gitlab, setup: stuck });
    assert.equal(await run(['unstick', '8', '--apply', 'bad-assignee=eve'], h.ctx), 1);
    assert.match(h.errText() + h.text(), /eve is not in the team/);
    assert.deepEqual(h.world.assigneesOf(8), ['mallory']);
    assert.deepEqual(unstuck(h, 8), []);
  });

  test(`${on}: a login that is not the Coach is refused for --fix and --apply, and nothing changes`, async () => {
    const h = asAna(stuck, gitlab);
    assert.equal(await run(['unstick', '--fix'], h.ctx), 1);
    assert.equal(await run(['unstick', '5', '--apply', 'dead-dependency'], h.ctx), 1);
    assert.match(h.errText() + h.text(), /huddle unstick is for the Coach/);
    assert.deepEqual(writes(h), []);
    assert.ok(h.world.labelsOf(3).includes('needs decision'));
  });

  test(`${on}: no fix merges, closes an Issue, edits a PR/MR or deletes a branch`, async () => {
    const h = harness({ gitlab, setup: (w) => { stuck(w); circle(w); w.review({ number: 60, branch: 'b4' }); } });
    await run(['unstick', '--fix'], h.ctx);
    await run(['unstick', '5', '--apply', 'dead-dependency'], h.ctx);
    await run(['unstick', '6', '--apply', 'circle'], h.ctx);
    await run(['unstick', '8', '--apply', 'bad-assignee'], h.ctx);
    const text = JSON.stringify(h.calls().map((c) => [c.args, c.input ?? '']));
    assert.doesNotMatch(text, /pr","merge|merge_requests\/\d+\/merge|\bmerge\b.*--merge|"state(_event)?":"?(closed|close)|--delete-branch|DELETE|\bclose\b|\breopen\b/);
    assert.deepEqual(h.world.merged(), []);
    for (const n of [3, 4, 5, 6, 7, 8]) assert.notEqual(h.world.stateOf(n), 'closed');
  });
}

test('a bad argument prints the usage: --fix and --apply do not go together, --apply needs an Issue and an id', async () => {
  const h = harness({ setup: stuck });
  for (const args of [['unstick', '--fix', '--apply', 'labels'], ['unstick', '--apply', 'labels'], ['unstick', '3', '--apply'], ['unstick', '--fix', '--json'], ['unstick', '3', '--fix', '--fix']]) {
    assert.equal(await run(args, h.ctx), 2, args.join(' '));
  }
  assert.match(h.errText(), /unstick \[<issue>\] \[--json\] \| unstick \[<issue>\] --fix \| unstick <issue> --apply <finding>\[=<value>\]/);
  assert.deepEqual(writes(h), []);
});
