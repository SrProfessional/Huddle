// Issue #465 (docs/design.md §22): `huddle assign <n> [<login>]` lets the Coach or a Planner assign a ready Issue right away.
// Canned adapters for GitHub and GitLab, no real call.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { pauseBody } from '../../lib/core/pause.mjs';
import { CONFIG, harness } from './harness.mjs';

const dep = (...ns) => `## Goal\n\nx\n\n## Depends on\n\n${ns.length ? ns.map((n) => `- #${n}`).join('\n') : '- None'}\n`;
const CFG = { ...CONFIG, staging_branch: 'staging', planners: ['pat'] };

const world = (w) => {
  w.issue({ number: 10, title: 'Ready one', body: dep(), labels: ['ready'] });
  w.issue({ number: 11, title: 'Taken', body: dep(), assignees: ['ana'], labels: ['assigned'] });
  w.issue({ number: 12, title: 'Needs a decision', body: dep(), labels: ['needs decision'] });
  w.issue({ number: 13, title: 'Needs triage', body: dep(), labels: ['needs triage'] });
  w.issue({ number: 14, title: 'Waits for 30', body: dep(30), labels: ['blocked'] });
  w.issue({ number: 15, title: 'Paused', body: dep(), labels: ['paused'] });
  w.comment(15, { id: 900, author: 'SrProfessional', body: pauseBody('on hold'), createdAt: '2026-12-01T10:00:00Z' });
  w.issue({ number: 16, title: 'Closed', state: 'merged' });
  w.issue({ number: 30, title: 'Open dependency', body: dep() });
  w.issue({ number: 50, title: 'Unmanaged', body: 'No sections.' });
  w.issue({ number: 60, title: 'Ana busy 1', body: dep(), assignees: ['ana'], labels: ['in progress'] });
  w.issue({ number: 61, title: 'Luis busy', body: dep(), assignees: ['luis'], labels: ['in progress'] });
};

for (const gitlab of [false, true]) {
  const on = gitlab ? 'GitLab' : 'GitHub';
  const as = async (login, args, { setup = world, config = CFG } = {}) => {
    const h = harness({ gitlab, config: gitlab ? { ...config, platform: 'gitlab' } : config, setup, wrap: (a) => ({ ...a, me: async () => login }) });
    h.ctx.updateCachePath = '/data/u.json';
    const code = await run(args, h.ctx);
    return { h, code, text: h.text() + h.errText() };
  };

  test(`${on}: a Planner assigns a ready Issue to a named Player and the labels are right`, async () => {
    const { h, code, text } = await as('pat', ['assign', '10', 'luis']);
    assert.equal(code, 0, text);
    assert.match(text, /#10 assigned to luis/);
    assert.deepEqual(h.world.assigneesOf(10), ['luis']);
    assert.deepEqual(h.world.labelsOf(10), ['assigned']);
  });

  test(`${on}: the Coach assigns too, and a login is matched ignoring case`, async () => {
    const { h, code } = await as('SrProfessional', ['assign', '10', 'LUIS']);
    assert.equal(code, 0);
    assert.deepEqual(h.world.assigneesOf(10), ['luis']);
  });

  test(`${on}: with no login it picks the Player with the fewest open Issues`, async () => {
    const { h, code, text } = await as('pat', ['assign', '10'], { setup: (w) => { world(w); w.issue({ number: 62, title: 'Ana more', body: dep(), assignees: ['ana'], labels: ['in progress'] }); } });
    assert.equal(code, 0, text);
    assert.deepEqual(h.world.assigneesOf(10), ['luis']);
    assert.match(text, /#10 assigned to luis/);
  });

  test(`${on}: an explicit assignment ignores assign_areas and says so`, async () => {
    const { h, code, text } = await as('pat', ['assign', '10', 'luis'], { config: { ...CFG, assign_areas: ['Billing'] } });
    assert.equal(code, 0, text);
    assert.deepEqual(h.world.assigneesOf(10), ['luis']);
    assert.match(text, /assign_areas/);
  });

  test(`${on}: refusals are one line and change nothing`, async () => {
    const cases = [
      [['assign', '10', 'ghost'], /ghost is not in assignees/],
      [['assign', '16', 'ana'], /#16 is closed/],
      [['assign', '11', 'luis'], /#11 is already assigned/],
      [['assign', '15', 'ana'], /#15 is paused/],
      [['assign', '12', 'ana'], /#12 needs a decision/],
      [['assign', '13', 'ana'], /#13 needs triage/],
      [['assign', '14', 'ana'], /#14 is not ready/],
      [['assign', '50', 'ana'], /#50 is not managed by Huddle/],
      [['assign', '999', 'ana'], /#999 is not an Issue/],
    ];
    for (const [args, re] of cases) {
      const { h, code, text } = await as('pat', args);
      assert.equal(code, 1, args.join(' '));
      assert.match(text, re, args.join(' '));
      assert.equal(text.trim().split('\n').length, 1, `${args.join(' ')}: one line`);
      if ([10, 12, 13, 14, 15].includes(Number(args[1]))) assert.deepEqual(h.world.assigneesOf(Number(args[1])), [], args.join(' '));
      if (args[1] === '11') assert.deepEqual(h.world.assigneesOf(11), ['ana']);
    }
  });

  test(`${on}: a Player at max_open_per_person is refused, and with no login the one with room is chosen`, async () => {
    const full = (w) => { world(w); w.issue({ number: 62, title: 'Ana 2', body: dep(), assignees: ['ana'], labels: ['in progress'] }); };
    const named = await as('pat', ['assign', '10', 'ana'], { setup: full });
    assert.equal(named.code, 1);
    assert.match(named.text, /ana is already at max_open_per_person \(2\)/);
    assert.deepEqual(named.h.world.assigneesOf(10), []);
    const auto = await as('pat', ['assign', '10'], { setup: full });
    assert.equal(auto.code, 0, auto.text);
    assert.deepEqual(auto.h.world.assigneesOf(10), ['luis']);
    const none = await as('pat', ['assign', '10'], { setup: (w) => { full(w); w.issue({ number: 63, title: 'Luis 2', body: dep(), assignees: ['luis'], labels: ['in progress'] }); } });
    assert.equal(none.code, 1);
    assert.match(none.text, /every Player is at max_open_per_person/);
  });

  test(`${on}: a login that is neither the Coach nor a Planner is refused`, async () => {
    const { h, code, text } = await as('ana', ['assign', '10', 'luis']);
    assert.equal(code, 1);
    assert.match(text, /only the Coach or a Planner assigns/);
    assert.deepEqual(h.world.assigneesOf(10), []);
  });

  test(`${on}: the bad arguments are refused with the usage`, async () => {
    for (const args of [['assign'], ['assign', 'x'], ['assign', '10', 'a', 'b']]) {
      const { code } = await as('pat', args);
      assert.equal(code, 2, args.join(' '));
    }
  });
}

test('the full labels pass still assigns only in the Coach session', async () => {
  const setup = (w) => { w.issue({ number: 20, state: 'closed-by-hand' }); w.issue({ number: 21, body: dep(), labels: ['ready'] }); };
  const h = harness({ config: CFG, setup, wrap: (a) => ({ ...a, me: async () => 'pat' }) });
  h.ctx.updateCachePath = '/data/u.json';
  assert.equal(await run(['labels', '--issue', '20'], h.ctx), 0);
  assert.deepEqual(h.world.assigneesOf(21), []);
});
