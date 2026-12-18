// Issue #470: `huddle unstick [<issue>] [--json]` names the cause of each stuck open Issue and the fix. Read-only, Coach only.
// Canned adapters for GitHub and GitLab, no real call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { harness, request } from './harness.mjs';

const body = (deps = '- None') => `## Depends on\n\n${deps}\n\n## Allowed files\n\n- \`a.mjs\`\n`;
const QUESTION = { id: 301, author: 'ana', createdAt: '2026-11-05T09:00:00Z', body: '❓ Decision for the Coach: which one?' };
const stuck = (w) => {
  w.issue({ number: 3, title: 'Waits for an answer', body: body(), assignees: ['ana'], labels: ['needs decision'] });
  w.comment(3, QUESTION);
  w.comment(3, request(302));
  w.issue({ number: 4, title: 'Fine', body: body().replace('a.mjs', 'b.mjs'), assignees: ['ana'], labels: ['assigned'] });
};
const fine = (w) => w.issue({ number: 4, title: 'Fine', body: body(), assignees: ['ana'], labels: ['assigned'] });
const asAna = (setup, gitlab) => harness({ gitlab, setup, wrap: (a) => ({ ...a, me: async () => 'ana' }) });

for (const gitlab of [false, true]) {
  const on = gitlab ? 'GitLab' : 'GitHub';

  test(`${on}: an answered decision is one finding, with its cause, its fix and that the fix is safe`, async () => {
    const h = harness({ gitlab, setup: stuck });
    assert.equal(await run(['unstick'], h.ctx), 0);
    assert.match(h.text(), /#3 stale-decision/);
    assert.match(h.text(), /already answered/);
    assert.match(h.text(), /huddle labels --issue 3/);
    assert.match(h.text(), /Safe:/);
    assert.doesNotMatch(h.text(), /#4/);
  });

  test(`${on}: --json has id, issue, cause, fix and safe per finding`, async () => {
    const h = harness({ gitlab, setup: stuck });
    assert.equal(await run(['unstick', '--json'], h.ctx), 0);
    const found = JSON.parse(h.text());
    assert.deepEqual(found.map((f) => [f.issue, f.id, f.safe]), [[3, 'stale-decision', true]]);
    assert.deepEqual(Object.keys(found[0]).sort(), ['cause', 'fix', 'id', 'issue', 'safe']);
  });

  test(`${on}: with an Issue number it looks at that Issue only`, async () => {
    const h = harness({ gitlab, setup: stuck });
    assert.equal(await run(['unstick', '4'], h.ctx), 0);
    assert.match(h.text(), /^Nothing is stuck in #4\.$/m);
    h.out.length = 0;
    assert.equal(await run(['unstick', '3'], h.ctx), 0);
    assert.match(h.text(), /#3 stale-decision/);
    h.out.length = 0;
    assert.equal(await run(['unstick', '999'], h.ctx), 1);
    assert.match(h.text(), /#999 is not an open Issue/);
  });

  test(`${on}: nothing stuck is one line`, async () => {
    const h = harness({ gitlab, setup: fine });
    assert.equal(await run(['unstick'], h.ctx), 0);
    assert.equal(h.text().trim(), 'Nothing is stuck.');
    h.out.length = 0;
    assert.equal(await run(['unstick', '--json'], h.ctx), 0);
    assert.deepEqual(JSON.parse(h.text()), []);
  });

  test(`${on}: a dead dependency, a bad assignee and a circle are told, and need the Coach's word`, async () => {
    const h = harness({ gitlab, setup: (w) => {
      w.issue({ number: 5, title: 'a', body: body('- #6'), assignees: ['ana'], labels: ['blocked'] });
      w.issue({ number: 6, title: 'b', body: body('- #5'), assignees: ['mallory'], labels: ['blocked'] });
      w.issue({ number: 7, title: 'c', body: body('- #99'), assignees: ['ana'], labels: ['blocked'] });
    } });
    assert.equal(await run(['unstick', '--json'], h.ctx), 0);
    const found = JSON.parse(h.text());
    assert.deepEqual(found.map((f) => [f.issue, f.id]), [[5, 'circle'], [6, 'bad-assignee'], [7, 'dead-dependency']]);
    assert.ok(found.every((f) => f.safe === false));
  });

  test(`${on}: it changes nothing on the platform and nothing on disk`, async () => {
    const h = harness({ gitlab, setup: stuck });
    const before = JSON.stringify([3, 4].map((n) => [h.world.labelsOf(n), h.world.bodyOf(n), h.world.commentsOf(n), h.world.assigneesOf(n)]));
    await run(['unstick'], h.ctx);
    await run(['unstick', '--json'], h.ctx);
    assert.equal(JSON.stringify([3, 4].map((n) => [h.world.labelsOf(n), h.world.bodyOf(n), h.world.commentsOf(n), h.world.assigneesOf(n)])), before);
    assert.deepEqual(h.writes, []);
    const writing = h.calls().filter((c) => /\b(edit|comment|close|reopen|create|merge|--add-label|--remove-label)\b|-X\s*(POST|PUT|PATCH|DELETE)|\bmutation\b/.test(JSON.stringify([c.args, c.input ?? ''])));
    assert.deepEqual(writing, []);
  });

  // Issue #546: «waits for you» is inspected like «in progress», but with no branch it is not sent back to «assigned»: its steps wait (Issue #542).
  test(`${on}: a «waits for you» Issue with no branch gets no empty-start; one «in progress» does`, async () => {
    const started = (label) => (w) => w.issue({ number: 8, title: 'Started', body: `${body()}\n## Branch\n\n\`h8-work\`\n`, assignees: ['ana'], labels: [label] });
    const of8 = async (label) => {
      const h = harness({ gitlab, setup: started(label) });
      assert.equal(await run(['unstick', '8', '--json'], h.ctx), 0);
      return JSON.parse(h.text()).map((f) => f.id);
    };
    assert.deepEqual(await of8('in progress'), ['empty-start']);
    assert.deepEqual(await of8('waits for you'), []);
  });

  test(`${on}: a login that is not the Coach is refused`, async () => {
    const h = asAna(stuck, gitlab);
    assert.equal(await run(['unstick'], h.ctx), 1);
    assert.match(h.text() + h.errText(), /huddle unstick is for the Coach/);
    assert.doesNotMatch(h.text(), /stale-decision/);
  });
}

test('a bad argument prints the usage, and the usage line names unstick', async () => {
  const h = harness({ setup: fine });
  assert.equal(await run(['unstick', 'abc'], h.ctx), 2);
  assert.match(h.errText(), /unstick \[<issue>\] \[--json\]/);
  assert.equal(await run(['unstick', '1', '2'], h.ctx), 2);
});

test('huddle next adds one pointer line only when its flow is stalled', async () => {
  const stalled = harness({ config: { platform: 'github', project: 'acme/app', ai_manager: 'SrProfessional', assignees: ['SrProfessional'], max_open_per_person: 5 }, setup: (w) => {
    w.issue({ number: 1, title: 'waits', body: body('- #50'), assignees: ['SrProfessional'], labels: ['blocked'] });
  } });
  assert.equal(await run(['next'], stalled.ctx), 0);
  assert.match(stalled.text(), /Stalled: nothing can start or resume\./);
  assert.equal(stalled.text().split('\n').filter((l) => /huddle unstick/.test(l)).length, 1);
  const moving = harness({ config: { platform: 'github', project: 'acme/app', ai_manager: 'SrProfessional', assignees: ['SrProfessional'], max_open_per_person: 5 }, setup: (w) => {
    w.issue({ number: 1, title: 'ready to start', body: body(), assignees: ['SrProfessional'], labels: ['assigned'] });
  } });
  assert.equal(await run(['next'], moving.ctx), 0);
  assert.match(moving.text(), /Start now:\n\s+#1/);
  assert.doesNotMatch(moving.text(), /huddle unstick/);
});
