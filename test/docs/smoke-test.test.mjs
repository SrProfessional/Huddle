// Huddle: the smoke-test checklist covers what 0.2.0 and 0.3.0 added (Issues #40 and #48). It only reads files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const smoke = readFileSync(path.join(root, 'docs/smoke-test.md'), 'utf8');
const section = (heading) => {
  const m = smoke.match(new RegExp(`^## ${heading}\\r?\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'));
  assert.ok(m, `no section «${heading}»`);
  return m[1];
};

test('«Progress», «Team members» and «Areas» come before «Clean up», with checkboxes', () => {
  const order = ['## 9. Progress', '## 10. Team members', '## 11. Areas', '## 12. Clean up'].map((h) => smoke.indexOf(h));
  assert.ok(order.every((i) => i >= 0), 'a section is missing');
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(section('9\\. Progress'), /^\d+\. \[ \]/m);
  assert.match(section('10\\. Team members'), /^\d+\. \[ \]/m);
});

test('«Progress» covers the formula, the Issue, the hook line and the 90 days', () => {
  const t = section('9\\. Progress');
  for (const needle of ['Huddle remaining:', 'not planned', 'huddle progress --json', 'Huddle progress', 'pinned', 'Progress: ', '90 days'])
    assert.ok(t.includes(needle), `missing «${needle}»`);
});

test('the percentages written in «Progress» are the ones progressOf gives (steps 4, 8, 9 and 10)', async () => {
  const { progressOf } = await import('../../lib/core/progress.mjs');
  const issues = (merged, open) => [...Array(merged).fill({ open: false, merged: true }), ...Array(open).fill({ open: true, merged: false })];
  // Alpha: M merged, O open, H closed by hand and N not planned (both count in nothing). Beta: P open.
  const alpha = (extra = {}) => ({ title: 'Alpha', description: 'Huddle remaining: 2', issues: [...issues(1, 1), { open: false, merged: false }, { open: false, merged: false }], ...extra });
  const beta = (description) => ({ title: 'Beta', description, issues: issues(0, 1) });
  const run = (description) => progressOf({ milestones: [alpha(), beta(description)] });
  const step4 = run('Huddle remaining: 1');
  const step9 = run('Huddle remaining: 3');
  const step10 = run('Huddle remaining: four');

  const steps = section('9\\. Progress').split(/^(?=\d+\. \[ \])/m).filter((s) => /^\d+\. \[ \]/.test(s)).map((s) => s.replace(/\s+/g, ' '));
  const total = (text) => /\*\*Total (\d+)%\*\* \((\d+) ÷ (\d+)[:)]/.exec(text);
  const check = (text, result, what) => {
    const m = total(text);
    assert.ok(m, `${what}: no «**Total N%** (a ÷ b)»`);
    const t = result.total;
    assert.deepEqual([Number(m[1]), Number(m[2]), Number(m[3])], [t.percent, t.merged, t.total + t.remaining], what);
  };
  check(steps[3], step4, 'step 4');
  assert.deepEqual(step4.areas.map((a) => a.percent), [25, 0]);
  assert.ok(steps[3].includes('**25%** (1 ÷ 4)') && steps[3].includes('**0%**'), 'step 4: the area percentages');
  const line = (r) => `Progress: ${r.areas.map((a) => `${a.title} ${a.percent}%`).join(' · ')} · Total ${r.total.percent}%`;
  assert.ok(steps[7].includes(line(step4)), `step 8 must show «${line(step4)}»`);
  check(steps[8], step9, 'step 9');
  check(steps[9], step10, 'step 10');
});

test('«Progress» says «no area» counts X plus the Issues still open from earlier sections', () => {
  const t = section('9\\. Progress').replace(/\s+/g, ' ');
  assert.match(t, /X plus any Issue still open from the earlier sections/);
});

test('«Team members» covers team, add through a PR, doctor and remove', () => {
  const t = section('10\\. Team members');
  for (const needle of ['huddle team', '/huddle-team add', 'did not merge', '`team`', '/huddle-team remove', '✔', '✖'])
    assert.ok(t.includes(needle) || smoke.includes(needle), `missing «${needle}»`);
  assert.match(t, /not a collaborator/);
});

test('step 5.5 is run with a second account and «not testable» only without one', () => {
  const t = section('5\\. A review request taken by a waiting session');
  assert.match(t, /second account/);
  assert.match(t, /huddle pending/);
  assert.match(t, /only\*\* if there is no second account/);
});

test('a «Results 0.2.0» table stays next to the Results, and the CHANGELOG keeps the smoke test under 0.3.0', () => {
  assert.ok(smoke.includes('### Results 0.2.0'));
  const c = readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  assert.match(c.slice(c.indexOf('## [0.3.0]'), c.indexOf('## [0.2.0]')), /smoke test/i);
});

test('«Areas» covers list, the skill, set and its reuse, dry run, assign (open, closed, closed area, none), check and progress', () => {
  const t = section('11\. Areas').replace(/\s+/g, ' ');
  for (const needle of [
    'huddle areas list', 'No areas yet', '/huddle-areas', 'huddle areas set', 'huddle areas assign', 'huddle areas check',
    '--dry-run', 'Dry run: nothing was changed.', 'none', 'huddle progress', 'GitHub', 'GitLab',
  ]) assert.ok(t.includes(needle), `missing «${needle}»`);
  assert.match(t, /waits? for (the|your) OK/i);
  assert.match(t, /another case of the title/i);
  assert.match(t, /no second milestone/i);
  assert.match(t, /rest of (its|the) description/i);
  assert.match(t, /\*\*closed\*\* (Issue|area)/);
  assert.match(t, /closed area/i);
  assert.match(t, /no area/i);
  assert.match(t, /missing|no .Huddle remaining/i);
  assert.ok(smoke.includes('0.3.0'), 'the version under test must say 0.3.0');
});

test('«Areas» has a doctor check for `gh` / `glab` off the PATH', () => {
  const t = section('11\. Areas').replace(/\s+/g, ' ');
  assert.match(t, /huddle doctor/);
  assert.match(t, /not installed or not on the PATH/);
  assert.match(t, /install command/i);
});

test('a «Results 0.3.0» table with GitHub and GitLab columns covers the new parts, and «Clean up» is 12', () => {
  assert.ok(smoke.includes('### Results 0.3.0'));
  const t = smoke.slice(smoke.indexOf('### Results 0.3.0'));
  assert.match(t, /\| Section \| GitHub \| GitLab \| Notes \|/);
  for (const row of ['11. Areas', 'huddle doctor', '12. Clean up']) assert.ok(t.includes(row), `missing row «${row}»`);
  assert.ok(!smoke.includes('11. Clean up'), '«Clean up» moved to 12');
});

test('the versions are 1.0.18 and the CHANGELOG has an «Unreleased» section (it may hold entries) above «1.0.18»', () => {
  for (const f of ['package.json', '.claude-plugin/plugin.json']) assert.equal(JSON.parse(readFileSync(path.join(root, f), 'utf8')).version, '1.0.18', f);
  const m = JSON.parse(readFileSync(path.join(root, '.claude-plugin/marketplace.json'), 'utf8'));
  assert.ok(m.plugins.every((p) => p.version === '1.0.18'));
  const c = readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  assert.match(c, /## \[Unreleased\]\r?\n[\s\S]*?## \[1\.0\.0\] - \d{4}-\d{2}-\d{2}/);
  assert.match(c, /## \[Unreleased\]\r?\n[\s\S]*?## \[1\.0\.11\] - \d{4}-\d{2}-\d{2}/);
  assert.match(c, /## \[Unreleased\]\r?\n[\s\S]*?## \[1\.0\.12\] - \d{4}-\d{2}-\d{2}/);
  assert.match(c, /## \[Unreleased\]\r?\n[\s\S]*?## \[1\.0\.13\] - \d{4}-\d{2}-\d{2}/);
  assert.match(c, /## \[Unreleased\]\r?\n[\s\S]*?## \[1\.0\.14\] - \d{4}-\d{2}-\d{2}/);
  assert.match(c, /## \[Unreleased\]\r?\n[\s\S]*?## \[1\.0\.15\] - \d{4}-\d{2}-\d{2}/);
  assert.match(c, /## \[Unreleased\]\r?\n[\s\S]*?## \[1\.0\.16\] - \d{4}-\d{2}-\d{2}/);
  assert.match(c, /## \[Unreleased\]\r?\n[\s\S]*?## \[1\.0\.17\] - \d{4}-\d{2}-\d{2}/);
  assert.match(c, /## \[Unreleased\]\r?\n[\s\S]*?## \[1\.0\.18\] - \d{4}-\d{2}-\d{2}/);
  assert.ok(c.indexOf('## [Unreleased]') < c.indexOf('## [1.0.18]'));
  assert.ok(c.indexOf('## [1.0.18]') < c.indexOf('## [1.0.17]'));
  assert.ok(c.indexOf('## [1.0.17]') < c.indexOf('## [1.0.16]'));
  assert.ok(c.indexOf('## [1.0.16]') < c.indexOf('## [1.0.15]'));
  assert.ok(c.indexOf('## [1.0.15]') < c.indexOf('## [1.0.14]'));
  assert.ok(c.indexOf('## [1.0.14]') < c.indexOf('## [1.0.13]'));
  assert.ok(c.indexOf('## [1.0.13]') < c.indexOf('## [1.0.12]'));
  assert.ok(c.indexOf('## [1.0.12]') < c.indexOf('## [1.0.11]'));
  assert.ok(c.indexOf('## [1.0.11]') < c.indexOf('## [1.0.10]'));
  assert.ok(c.indexOf('## [1.0.10]') < c.indexOf('## [1.0.9]'));
  // Issue #437: [Unreleased] may hold entries; the newest released section must be the version in package.json (below).
  assert.equal(c.match(/^## \[(\d[^\]]*)\]/m)[1], JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version, 'the newest released section is the version in package.json');
  assert.ok(c.indexOf('## [1.0.9]') < c.indexOf('## [1.0.8]'));
  assert.ok(c.indexOf('## [1.0.8]') < c.indexOf('## [1.0.7]'));
  assert.ok(c.indexOf('## [1.0.7]') < c.indexOf('## [1.0.6]'));
  assert.ok(c.indexOf('## [1.0.6]') < c.indexOf('## [1.0.5]'));
  assert.ok(!c.includes('### Staging changes since the published release'), 'the staging block moved into 1.0.8');
  const notes = c.slice(c.indexOf('## [1.0.8]'), c.indexOf('## [1.0.7]'));
  // Every PR merged since v1.0.7 is named by its Issue.
  for (const issue of [424, 427, 431]) assert.ok(notes.includes(`#${issue}`), `missing release notes for #${issue}`);
  const notes1018 = c.slice(c.indexOf('## [1.0.18]'), c.indexOf('## [1.0.17]'));
  for (const issue of [599, 603]) assert.ok(notes1018.includes(`Issue #${issue}`), `1.0.18 covers Issue #${issue}`);
  for (const pr of [600, 602, 604]) assert.ok(notes1018.includes(`#${pr}`), `the 1.0.18 header names PR #${pr}`);
  assert.match(smoke, /^### Results 1\.0\.18$/m);
  assert.ok(smoke.indexOf('### Results 1.0.18') < smoke.indexOf('### Results 1.0.17'));
  const pending1018 = smoke.slice(smoke.indexOf('### Results 1.0.18'), smoke.indexOf('### Results 1.0.17'));
  assert.match(pending1018, /\| Section \| GitHub \| GitLab \| Notes \|/);
  for (const row of ['#599', '#603']) assert.ok(pending1018.includes(row), `the 1.0.18 block names ${row}`);
  assert.ok(!/✔|✅|\[x\]/i.test(pending1018), 'the 1.0.18 results block has no box ticked before the Coach runs the smoke test');
  const notes1017 = c.slice(c.indexOf('## [1.0.17]'), c.indexOf('## [1.0.16]'));
  for (const issue of [560, 562, 564, 566, 567, 568, 569, 570, 571, 572, 573, 574, 576, 577, 579, 586, 592, 594]) assert.ok(notes1017.includes(`Issue #${issue}`), `1.0.17 covers Issue #${issue}`);
  for (const pr of [561, 563, 565, 575, 578, 580, 581, 582, 583, 584, 585, 587, 588, 589, 590, 591, 593, 595]) assert.ok(notes1017.includes(`#${pr}`), `the 1.0.17 header names PR #${pr}`);
  assert.match(smoke, /^### Results 1\.0\.17$/m);
  assert.ok(smoke.indexOf('### Results 1.0.17') < smoke.indexOf('### Results 1.0.16'));
  const pending1017 = smoke.slice(smoke.indexOf('### Results 1.0.17'), smoke.indexOf('### Results 1.0.16'));
  assert.match(pending1017, /\| Section \| GitHub \| GitLab \| Notes \|/);
  for (const row of ['#568', '#569', '#571', '#572', '#570', '#566', '#574', '#576', '#577', '#586', '#560', '#562', '#564', '#567', '#573', '#579', '#592', '#594']) assert.ok(pending1017.includes(row), `the 1.0.17 block names ${row}`);
  assert.ok(!/✔|✅|\[x\]/i.test(pending1017), 'the 1.0.17 results block has no box ticked before the Coach runs the smoke test');
  const notes1016 = c.slice(c.indexOf('## [1.0.16]'), c.indexOf('## [1.0.15]'));
  for (const issue of [535, 537, 538, 539, 542, 544, 546, 549, 551, 553, 555]) assert.ok(notes1016.includes(`Issue #${issue}`), `1.0.16 covers Issue #${issue}`);
  for (const pr of [536, 540, 541, 543, 545, 547, 548, 550, 552, 554, 556]) assert.ok(notes1016.includes(`#${pr}`), `the 1.0.16 header names PR #${pr}`);
  assert.match(smoke, /^### Results 1\.0\.16$/m);
  assert.ok(smoke.indexOf('### Results 1.0.16') < smoke.indexOf('### Results 1.0.15'));
  const pending1016 = smoke.slice(smoke.indexOf('### Results 1.0.16'), smoke.indexOf('### Results 1.0.15'));
  assert.match(pending1016, /\| Section \| GitHub \| GitLab \| Notes \|/);
  for (const row of ['#537', '#538', '#553', '#539', '#544', '#542', '#546', '#549', '#551']) assert.ok(pending1016.includes(row), `the 1.0.16 block names ${row}`);
  assert.ok(!/✔|✅|\[x\]/i.test(pending1016), 'the 1.0.16 results block has no box ticked before the Coach runs the smoke test');
  const notes1015 = c.slice(c.indexOf('## [1.0.15]'), c.indexOf('## [1.0.14]'));
  for (const issue of [524, 525, 528, 529]) assert.ok(notes1015.includes(`Issue #${issue}`), `1.0.15 covers Issue #${issue}`);
  for (const pr of [526, 527, 530, 531]) assert.ok(notes1015.includes(`#${pr}`), `the 1.0.15 header names PR #${pr}`);
  assert.match(smoke, /^### Results 1\.0\.15$/m);
  assert.ok(smoke.indexOf('### Results 1.0.15') < smoke.indexOf('### Results 1.0.14'));
  const pending1015 = smoke.slice(smoke.indexOf('### Results 1.0.15'), smoke.indexOf('### Results 1.0.14'));
  assert.match(pending1015, /\| Section \| GitHub \| GitLab \| Notes \|/);
  for (const row of ['#528', '#529', '#524', '#525']) assert.ok(pending1015.includes(row), `the 1.0.15 block names ${row}`);
  assert.ok(!/✔|✅|\[x\]/i.test(pending1015), 'the 1.0.15 results block has no box ticked before the Coach runs the smoke test');
  const notes1014 = c.slice(c.indexOf('## [1.0.14]'), c.indexOf('## [1.0.13]'));
  for (const issue of [513, 514, 515, 517]) assert.ok(notes1014.includes(`Issue #${issue}`), `1.0.14 covers Issue #${issue}`);
  for (const pr of [516, 518, 519, 520]) assert.ok(notes1014.includes(`#${pr}`), `the 1.0.14 header names PR #${pr}`);
  assert.match(smoke, /^### Results 1\.0\.14$/m);
  assert.ok(smoke.indexOf('### Results 1.0.14') < smoke.indexOf('### Results 1.0.13'));
  const pending1014 = smoke.slice(smoke.indexOf('### Results 1.0.14'), smoke.indexOf('### Results 1.0.13'));
  assert.match(pending1014, /\| Section \| GitHub \| GitLab \| Notes \|/);
  for (const row of ['#514', '#515', '#517', '#513']) assert.ok(pending1014.includes(row), `the 1.0.14 block names ${row}`);
  assert.ok(!/✔|✅|\[x\]/i.test(pending1014), 'the 1.0.14 results block has no box ticked before the Coach runs the smoke test');
  const notes1013 = c.slice(c.indexOf('## [1.0.13]'), c.indexOf('## [1.0.12]'));
  for (const issue of [502, 504, 505, 508]) assert.ok(notes1013.includes(`Issue #${issue}`), `1.0.13 covers Issue #${issue}`);
  for (const pr of [503, 506, 507, 509]) assert.ok(notes1013.includes(`#${pr}`), `the 1.0.13 header names PR #${pr}`);
  assert.match(smoke, /^### Results 1\.0\.13$/m);
  assert.ok(smoke.indexOf('### Results 1.0.13') < smoke.indexOf('### Results 1.0.12'));
  const pending1013 = smoke.slice(smoke.indexOf('### Results 1.0.13'), smoke.indexOf('### Results 1.0.12'));
  assert.match(pending1013, /\| Section \| GitHub \| GitLab \| Notes \|/);
  for (const row of ['#502', '#504', '#505', '#508']) assert.ok(pending1013.includes(row), `the 1.0.13 block names ${row}`);
  assert.ok(!/✔|✅|\[x\]/i.test(pending1013), 'the 1.0.13 results block has no box ticked before the Coach runs the smoke test');
  const notes1012 = c.slice(c.indexOf('## [1.0.12]'), c.indexOf('## [1.0.11]'));
  for (const issue of [484, 485, 486, 488, 491, 494, 496]) assert.ok(notes1012.includes(`#${issue}`), `missing release notes for #${issue}`);
  for (const pr of [487, 489, 490, 492, 493, 495, 497]) assert.ok(notes1012.includes(`#${pr}`), `the 1.0.12 header names PR #${pr}`);
  assert.match(smoke, /^### Results 1\.0\.12$/m);
  assert.ok(smoke.indexOf('### Results 1.0.12') < smoke.indexOf('### Results 1.0.11'));
  const pending1012 = smoke.slice(smoke.indexOf('### Results 1.0.12'), smoke.indexOf('### Results 1.0.11'));
  assert.match(pending1012, /\| Section \| GitHub \| GitLab \| Notes \|/);
  for (const row of ['#484', '#485', '#486', '#488', '#491', '#494']) assert.ok(pending1012.includes(row), `the 1.0.12 block names ${row}`);
  assert.ok(!/✔|✅|\[x\]/i.test(pending1012), 'the 1.0.12 results block has no box ticked before the Coach runs the smoke test');
  const notes1011 = c.slice(c.indexOf('## [1.0.11]'), c.indexOf('## [1.0.10]'));
  for (const issue of [464, 465, 466, 467, 468, 470, 471, 478]) assert.ok(notes1011.includes(`#${issue}`), `missing release notes for #${issue}`);
  for (const pr of [469, 472, 473, 474, 475, 476, 477, 479]) assert.ok(notes1011.includes(`#${pr}`), `the 1.0.11 header names PR #${pr}`);
  assert.match(smoke, /^### Results 1\.0\.11$/m);
  assert.ok(smoke.indexOf('### Results 1.0.11') < smoke.indexOf('### Results 1.0.10'));
  const pending1011 = smoke.slice(smoke.indexOf('### Results 1.0.11'), smoke.indexOf('### Results 1.0.10'));
  assert.match(pending1011, /\| Section \| GitHub \| GitLab \| Notes \|/);
  for (const row of ['#464', '#466', '#470']) assert.ok(pending1011.includes(row), `the 1.0.11 block names ${row}`);
  assert.ok(!/✔|✅|\[x\]/i.test(pending1011), 'the 1.0.11 results block has no box ticked before the Coach runs the smoke test');
  const notes1010 = c.slice(c.indexOf('## [1.0.10]'), c.indexOf('## [1.0.9]'));
  for (const issue of [453, 455, 457, 459]) assert.ok(notes1010.includes(`#${issue}`), `missing release notes for #${issue}`);
  for (const pr of [454, 456, 458, 460]) assert.ok(notes1010.includes(`#${pr}`), `the 1.0.10 header names PR #${pr}`);
  assert.match(smoke, /^### Results 1\.0\.10$/m);
  assert.ok(smoke.indexOf('### Results 1.0.10') < smoke.indexOf('### Results 1.0.9'));
  const pending1010 = smoke.slice(smoke.indexOf('### Results 1.0.10'), smoke.indexOf('### Results 1.0.9'));
  assert.match(pending1010, /\| Section \| GitHub \| GitLab \| Notes \|/);
  for (const row of ['#453', '#455', '#457', '#459']) assert.ok(pending1010.includes(row), `the 1.0.10 block names ${row}`);
  assert.ok(!/✔|✅|\[x\]/i.test(pending1010), 'the 1.0.10 results block has no box ticked before the Coach runs the smoke test');
  const notes109 = c.slice(c.indexOf('## [1.0.9]'), c.indexOf('## [1.0.8]'));
  for (const issue of [436, 437, 438, 440, 443, 445, 448]) assert.ok(notes109.includes(`#${issue}`), `missing release notes for #${issue}`);
  const notes107 = c.slice(c.indexOf('## [1.0.7]'), c.indexOf('## [1.0.6]'));
  for (const issue of [366, 367, 368, 369, 370, 372, 373, 374, 379, 381, 383, 385, 387, 389, 391, 394, 397, 399, 400, 401, 402, 403, 404, 410, 411, 415, 417]) {
    assert.ok(notes107.includes(`#${issue}`), `missing release notes for #${issue}`);
  }
  assert.match(notes107, /\[1\.0\.6\][^\r\n]*#356[^\r\n]*#367[^\r\n]*#374[^\r\n]*first ship in 1\.0\.7/);
  assert.match(smoke, /^### Results 1\.0\.9$/m);
  assert.ok(smoke.indexOf('### Results 1.0.9') < smoke.indexOf('### Results 1.0.8'));
  const pending = smoke.slice(smoke.indexOf('### Results 1.0.9'), smoke.indexOf('### Results 1.0.8'));
  assert.match(pending, /\| Section \| GitHub \| GitLab \| Notes \|/);
  for (const row of ['#438/#445', '#437/#440', '#436/#443', '#448']) assert.ok(pending.includes(row), `the 1.0.9 block names ${row}`);
  assert.ok(!/✔|✅|\[x\]/i.test(pending), 'the 1.0.9 results block has no box ticked before the Coach runs the smoke test');
  assert.match(smoke, /^### Results 1\.0\.8$/m);
  const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.match(readme, /^> \*\*Status:\*\* this checkout is Huddle 1\.0\.18\./m);
  assert.match(readme, /\[latest published release\]\(https:\/\/github\.com\/SrProfessional\/Huddle\/releases\/latest\)/);
assert.ok(c.indexOf('## [1.0.5]') < c.indexOf('## [1.0.4]'));
  assert.ok(c.indexOf('## [1.0.4]') < c.indexOf('## [1.0.3]'));
  assert.ok(c.indexOf('## [1.0.3]') < c.indexOf('## [1.0.2]'));
  assert.ok(c.indexOf('## [1.0.2]') < c.indexOf('## [1.0.1]'));
  assert.ok(c.indexOf('## [1.0.1]') < c.indexOf('## [1.0.0]'));
  assert.ok(c.indexOf('## [1.0.0]') < c.indexOf('## [0.9.5]'));
  assert.ok(c.indexOf('## [0.9.5]') < c.indexOf('## [0.9.4]'));
  assert.ok(c.indexOf('## [0.9.4]') < c.indexOf('## [0.9.3]'));
  assert.ok(c.indexOf('## [0.9.3]') < c.indexOf('## [0.9.2]'));
  assert.ok(c.indexOf('## [0.9.2]') < c.indexOf('## [0.9.1]'));
  assert.ok(c.indexOf('## [0.9.1]') < c.indexOf('## [0.9.0]'));
  assert.ok(c.indexOf('## [0.9.0]') < c.indexOf('## [0.8.5]'));
  assert.ok(c.indexOf('## [0.8.5]') < c.indexOf('## [0.8.4]'));
  assert.ok(c.indexOf('## [0.8.4]') < c.indexOf('## [0.8.3]'));
  assert.ok(c.indexOf('## [0.8.3]') < c.indexOf('## [0.8.2]'));
  assert.ok(c.indexOf('## [0.8.2]') < c.indexOf('## [0.8.1]'));
  assert.ok(c.indexOf('## [0.8.1]') < c.indexOf('## [0.8.0]'));
  assert.ok(c.indexOf('## [0.8.0]') < c.indexOf('## [0.7.0]'));
  assert.ok(c.indexOf('## [0.7.0]') < c.indexOf('## [0.6.0]'));
  assert.ok(c.indexOf('## [0.6.0]') < c.indexOf('## [0.5.3]'));
  assert.ok(c.indexOf('## [0.5.3]') < c.indexOf('## [0.5.2]'));
  assert.ok(c.indexOf('## [0.5.2]') < c.indexOf('## [0.5.1]'));
  assert.ok(c.indexOf('## [0.5.1]') < c.indexOf('## [0.5.0]'));
  assert.ok(c.indexOf('## [0.5.0]') < c.indexOf('## [0.4.2]'));
  assert.ok(c.indexOf('## [0.4.2]') < c.indexOf('## [0.4.1]'));
  assert.ok(c.indexOf('## [0.4.1]') < c.indexOf('## [0.4.0]'));
  assert.ok(c.indexOf('## [0.4.0]') < c.indexOf('## [0.3.0]'));
  assert.ok(c.indexOf('## [0.3.0]') < c.indexOf('## [0.2.0]'));
  assert.match(c.slice(c.indexOf('## [0.3.0]'), c.indexOf('## [0.2.0]')), /huddle-areas/);
});

test('the 1.0.6 release notes record the Player watch fix and its verification', () => {
  const changelog = readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  const notes = changelog.slice(changelog.indexOf('## [1.0.6]'), changelog.indexOf('## [1.0.5]'));
  const entry = notes.match(/^- [^\r\n]*\(Issue #361\)[^\r\n]*(?:\r?\n {2}[^\r\n]*)*/m)?.[0] ?? '';
  assert.match(entry, /parallel queue is empty/);
  assert.match(entry, /queues a notification without resuming the chat/);

  const results = smoke.slice(smoke.indexOf('### Results 1.0.6'), smoke.indexOf('### Results 1.0.5'));
  const row = results.split(/\r?\n/).find((line) => line.startsWith('| ') && line.includes('(#361)')) ?? '';
  assert.match(row, /25 focused tests with fixtures/);
  assert.match(row, /live Codex verification remains pending/i);
});

test('the 1.0.6 fixes describe the verified Codex selector and staging test continuation', () => {
  const changelog = readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  const notes = changelog.slice(changelog.indexOf('## [1.0.6]'), changelog.indexOf('## [1.0.5]'));
  const fixes = notes.split('### Fixed')[1] ?? '';
  assert.match(fixes, /^- .*available selector.*required decisions.*\(Issue #367\)/m);
  assert.match(fixes, /^- .*continues the current staging test round.*discards a correction.*\(Issue #374\)/m);
});

test('the 1.0.6 smoke results record the live Windows Unity checkout handoff', () => {
  const results = smoke.slice(smoke.indexOf('### Results 1.0.6'), smoke.indexOf('### Results 1.0.5'));
  const row = results.split(/\r?\n/).find((line) => line.startsWith('| Editor reservation,')) ?? '';
  assert.match(row, /\| live Windows Unity handoff \| covered by tests \|/);
  assert.match(row, /refused an early return while the step was open/i);
  assert.match(row, /released the reservation after verifying the clean, up-to-date staging checkout/i);
  assert.match(row, /huddle-staging-test\/issues\/14#issuecomment-7182508368/);
});

test('the 1.0.6 smoke results record the published install and the approved exception', () => {
  const results = smoke.slice(smoke.indexOf('### Results 1.0.6'), smoke.indexOf('### Results 1.0.5'));
  assert.match(results, /releases\/tag\/v1\.0\.6/);
  assert.match(results, /fresh Claude Code configuration installed 1\.0\.6 from the GitHub marketplace/);
  assert.match(results, /69 installed files\s+checked matched the published commit/);
  assert.match(results, /Coach accepted partial live smoke coverage/);
  assert.match(results, /addition and removal of a second team member/);
  assert.match(results, /review-author check with another identity were omitted/);
});

test('«Areas» says to delete Alpha and Beta, and why closing is not enough', () => {
  const t = section('11\\. Areas').replace(/\s+/g, ' ');
  assert.ok(!/delete or close/i.test(t), 'closing is not enough');
  assert.match(t, /\*\*delete\*\* the Alpha and Beta milestones/);
  assert.match(t, /Milestones → Delete/);
  assert.match(t, /Delete milestone/);
  assert.match(t, /closed less than 90 days ago is still listed/);
  assert.match(t, /Alpha \(closed\)/);
});

test('«Areas» step 7 sets Docs to a remaining different from step 5, so the closed-area line shows', () => {
  const steps = section('11\\. Areas').split(/^(?=\d+\. \[ \])/m).filter((s) => /^\d+\. \[ \]/.test(s)).map((s) => s.replace(/\s+/g, ' '));
  const remaining = (s) => [...s.matchAll(/set "Docs" --remaining (\d+)/g)].map((m) => m[1]);
  const step5 = remaining(steps[4]);
  const step7 = remaining(steps[6]);
  assert.ok(step5.length && step7.length, 'both steps must run set "Docs"');
  assert.ok(step7.every((n) => !step5.includes(n)), `step 7 uses ${step7}, the same as step 5 (${step5}): it would print «Nothing to change»`);
  assert.match(steps[6], /the milestone is closed and stays closed/);
});

test('the CHANGELOG release header is dated 2026-11-09', () => {
  assert.ok(readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8').includes('## [0.3.0] - 2026-11-09'));
});
