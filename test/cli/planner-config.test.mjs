// Issue #464 (docs/design.md §6): the `planners` list of huddle.json, `isPlanner`, the doctor line, and a Planner-only login
// refused by every Coach-only command. Fakes only: no real GitHub or GitLab.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, isPlanner } from '../../lib/cli/config.mjs';
import { run } from '../../lib/cli/run.mjs';
import { CONFIG, harness } from './harness.mjs';

const BASE = { platform: 'github', project: 'a/b', ai_manager: 'sr' };
const load = (obj) => loadConfig('/repo', () => JSON.stringify(obj));

test('planners is optional, empty by default, and a repo without it loads as before', () => {
  assert.deepEqual(load(BASE).planners, []);
  assert.deepEqual(load({ ...BASE, planners: [] }).planners, []);
  assert.deepEqual(load({ ...BASE, planners: ['Pat', 'lu'] }).planners, ['Pat', 'lu'], 'logins are kept as written');
});

test('planners must be an array of non-empty strings', () => {
  assert.throws(() => load({ ...BASE, planners: 'pat' }), /"planners" must be of type array/);
  assert.throws(() => load({ ...BASE, planners: [''] }), /"planners\[0\]" must not be empty/);
  assert.throws(() => load({ ...BASE, planners: [3] }), /"planners\[0\]" must be of type string/);
});

test('isPlanner is true for the Coach and for a listed login (case ignored), false for anyone else', () => {
  const config = load({ ...BASE, planners: ['Pat'] });
  assert.equal(isPlanner(config, 'sr'), true);
  assert.equal(isPlanner(config, 'SR'), true);
  assert.equal(isPlanner(config, 'pat'), true);
  assert.equal(isPlanner(config, 'ana'), false);
  assert.equal(isPlanner(config, ''), false);
  assert.equal(isPlanner(config, undefined), false);
  assert.equal(isPlanner(load(BASE), 'pat'), false);
});

const PLANNER_CONFIG = { ...CONFIG, staging_branch: 'staging', planners: ['pat', 'ghost'] };
const doctor = async (config) => {
  const h = harness({ config, wrap: (a) => ({ ...a, canAssign: async (l) => ['SrProfessional', 'ana', 'luis', 'pat'].includes(l) }) });
  h.ctx.updateCachePath = '/data/u.json';
  await run(['doctor'], h.ctx);
  return h.text();
};

test('doctor names each planner and warns about one that is not a collaborator', async () => {
  const text = await doctor(PLANNER_CONFIG);
  assert.match(text, /planners: .*pat/);
  assert.match(text, /⚠ planners: ghost is not a collaborator/);
  assert.doesNotMatch(text, /⚠ planners: pat/);
});

test('doctor says all planners are collaborators when they are, and prints no line without planners', async () => {
  assert.match(await doctor({ ...PLANNER_CONFIG, planners: ['pat'] }), /✔ planners: pat/);
  assert.doesNotMatch(await doctor(CONFIG), /planners/);
});

test('doctor does not read a failed lookup as a verdict on a planner', async () => {
  const h = harness({ config: PLANNER_CONFIG, wrap: (a) => ({ ...a, canAssign: async (l) => { if (l === 'pat') throw new Error('offline'); return true; } }) });
  h.ctx.updateCachePath = '/data/u.json';
  await run(['doctor'], h.ctx);
  assert.match(h.text(), /⚠ planners: not checked \(pat\): offline/);
});

// A login that is only a Planner is refused by every Coach-only command.
const asPlanner = (extra = {}) => {
  const h = harness({ config: { ...PLANNER_CONFIG, ...extra }, wrap: (a) => ({ ...a, me: async () => 'pat' }) });
  h.ctx.updateCachePath = '/data/u.json';
  return h;
};

test('a Planner-only login is refused by land, tested, release open, pause, queue --wait and queue --always', async () => {
  const cases = [
    [['land', '30'], /only the Coach lands a PR/],
    [['tested', '5'], /only the Coach marks an Issue as tested/],
    [['release', 'open'], /only the Coach opens the release/],
    [['pause', '5'], /only the Coach .* can pause or resume an Issue/],
    [['queue', '--wait', '300'], /huddle queue --wait is for the Coach only/],
    [['queue', '--always'], /huddle queue --always is for the Coach only/],
  ];
  for (const [args, re] of cases) {
    const h = asPlanner();
    assert.equal(await run(args, h.ctx), 1, args.join(' '));
    assert.match(h.text() + h.errText(), re, args.join(' '));
  }
});

test('a Planner-only login does not get the full labels assignment', async () => {
  const h = harness({
    config: PLANNER_CONFIG,
    setup: (w) => { w.issue({ number: 20, state: 'closed-by-hand' }); w.issue({ number: 21, body: '## Depends on\n\n- None\n', labels: ['ready'] }); },
    wrap: (a) => ({ ...a, me: async () => 'pat' }),
  });
  h.ctx.updateCachePath = '/data/u.json';
  assert.equal(await run(['labels', '--issue', '20'], h.ctx), 0);
  assert.deepEqual(h.world.assigneesOf(21), []);
  assert.match(h.text(), /assignment skipped: only the Coach assigns/);
});
