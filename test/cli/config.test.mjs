import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, labelNames } from '../../lib/cli/config.mjs';
import { run } from '../../lib/cli/run.mjs';
import { harness, CONFIG, GITLAB_CONFIG } from './harness.mjs';

const read = (text) => () => text;
const load = (obj) => loadConfig('/repo', read(typeof obj === 'string' ? obj : JSON.stringify(obj)));

test('a valid huddle.json loads with its defaults filled in', () => {
  const c = load({ platform: 'github', project: 'a/b', ai_manager: 'sr' });
  assert.equal(c.platform, 'github');
  assert.deepEqual(c.assignees, []);
  assert.equal(c.default_branch, 'main');
});
test('a missing file says where it looked', () => assert.throws(() => loadConfig('/repo', () => null), /huddle\.json not found.*\/repo/s));
test('broken JSON is refused', () => assert.throws(() => load('{nope'), /huddle\.json is not valid JSON/));
test('an invalid field is refused with the field named', () => {
  assert.throws(() => load({ platform: 'github', project: 'a/b', ai_manager: 'sr', max_open_per_person: 'two' }), /"max_open_per_person" must be of type integer/);
  assert.throws(() => load({ platform: 'bitbucket', project: 'a/b', ai_manager: 'sr' }), /"platform" must be one of github, gitlab/);
  assert.throws(() => load({ platform: 'github', ai_manager: 'sr' }), /"project" is required/);
  assert.throws(() => load({ platform: 'github', project: 'a/b' }), /"coach" is required \(or "ai_manager" in older repos\)/);
  assert.throws(() => load({ platform: 'github', project: 'a/b', ai_manager: 'sr', labels: { changes: '' } }), /"labels\.changes" must not be empty/);
  assert.throws(() => load({ platform: 'github', project: 'a/b', ai_manager: 'sr', labels: { nope: 'x' } }), /"labels\.nope" is not allowed/);
});
test('two labels with the same name are refused', () => assert.throws(() => load({ platform: 'github', project: 'a/b', ai_manager: 'sr', labels: { ready: 'x', blocked: 'x' } }), /"labels".*same name/));
test('$schema is accepted', () => assert.ok(load({ $schema: 'https://x/y.json', platform: 'github', project: 'a/b', ai_manager: 'sr' })));
test('label renames override only the named defaults', () => {
  const names = labelNames({ labels: { changes: 'needs-changes' } });
  assert.equal(names.changes, 'needs-changes');
  assert.equal(names.ready, 'ready');
  assert.equal(names.review, 'in review');
});

// Issue #109, docs/design.md §21: staging_branch is stored and validated; nothing reads it for behaviour yet.
const BASE = { platform: 'github', project: 'a/b', ai_manager: 'sr' };
test('staging_branch: absent and "" both load as "", a valid name loads, a project with no key loads as before', () => {
  assert.equal(load(BASE).staging_branch, '');
  assert.equal(load({ ...BASE, staging_branch: '' }).staging_branch, '');
  assert.equal(load({ ...BASE, staging_branch: 'staging' }).staging_branch, 'staging');
  assert.equal(load({ ...BASE, staging_branch: 'release/qa-1' }).staging_branch, 'release/qa-1');
  const { staging_branch, labels_job, ...rest } = load(BASE);
  assert.deepEqual(rest, { host: '', assignees: [], default_branch: 'main', ...BASE, coach: 'sr', review_capacity: 5, assign_areas: [], planners: [] });
});
test('staging_branch must differ from default_branch', () => {
  assert.throws(() => load({ ...BASE, staging_branch: 'main' }), /huddle\.json: "staging_branch" must not be the same as "default_branch"/);
  assert.throws(() => load({ ...BASE, default_branch: 'develop', staging_branch: 'develop' }), /"staging_branch" must not be the same as "default_branch"/);
  assert.equal(load({ ...BASE, default_branch: 'develop', staging_branch: 'main' }).staging_branch, 'main');
});
test('staging_branch must be a plain branch name, and the error names the field', () => {
  for (const bad of ['my staging', '-staging', '--base', 'a..b', 'staging/', 'staging.lock', 'qa\tx']) {
    assert.throws(() => load({ ...BASE, staging_branch: bad }), /"staging_branch"/, bad);
  }
  assert.throws(() => load({ ...BASE, staging_branch: 5 }), /"staging_branch" must be of type string/);
});

test('assign_areas is an optional list of area titles, empty by default', () => {
  const base = { platform: 'github', project: 'a/b', ai_manager: 'sr' };
  assert.deepEqual(load(base).assign_areas, []);
  assert.deepEqual(load({ ...base, assign_areas: ['Content', 'no area'] }).assign_areas, ['Content', 'no area']);
  assert.throws(() => load({ ...base, assign_areas: 'Content' }), /"assign_areas" must be of type array/);
  assert.throws(() => load({ ...base, assign_areas: [''] }), /"assign_areas\[0\]" must not be empty/);
  assert.throws(() => load({ ...base, assign_areas: [3] }), /"assign_areas\[0\]" must be of type string/);
});

// Issue #443: `huddle doctor` warns about each assign_areas entry that matches no milestone, from one milestone listing.
const doctorOn = async (areas, gitlab = false) => {
  const h = harness({ gitlab, config: { ...(gitlab ? GITLAB_CONFIG : CONFIG), assign_areas: areas }, setup: (w) => { w.milestone({ title: 'Content', description: '' }); } });
  await run(['doctor'], h.ctx);
  return h;
};
for (const gitlab of [false, true]) {
  test(`doctor warns about an assign_areas entry that matches no milestone (${gitlab ? 'gitlab' : 'github'})`, async () => {
    const h = await doctorOn(['Content', 'Contnet'], gitlab);
    assert.match(h.text(), /⚠ assign_areas: "Contnet" matches no milestone/);
    assert.doesNotMatch(h.text(), /"Content" matches no milestone/);
  });
  test(`doctor stays quiet for entries that match, ignoring case, spaces and «no area» (${gitlab ? 'gitlab' : 'github'})`, async () => {
    const h = await doctorOn([' content ', 'No Area'], gitlab);
    assert.doesNotMatch(h.text(), /matches no milestone/);
  });
}
test('doctor reads the milestone listing once, whatever the number of entries', async () => {
  let listed = 0;
  const h = harness({ config: { ...CONFIG, assign_areas: ['A', 'B', 'C'] }, wrap: (a) => ({ ...a, listMilestones: (...x) => { listed++; return a.listMilestones(...x); } }) });
  await run(['doctor'], h.ctx);
  assert.equal(listed, 1);
  assert.equal((h.text().match(/matches no milestone/g) ?? []).length, 3);
});
