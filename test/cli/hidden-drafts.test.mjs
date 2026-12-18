// Issue #539: a Player's finished work never stays hidden as a draft. A draft PR/MR of an «in progress» Issue that waits for no dependency, no decision
// and no steps is told to the Player by `huddle next` and listed for the Coach by `huddle queue` under `drafts`, and the Coach's watch tells it once
// (key `draft:<pr>`). The draft that waits for an open dependency (Issue #291) stays parked and is not listed. Canned adapters for GitHub and GitLab.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { pauseBody, resumeBody } from '../../lib/core/pause.mjs';
import { stepsBody } from '../../lib/core/steps.mjs';
import { harness } from './harness.mjs';

const body = (files, deps = '- None') => `## Depends on\n\n${deps}\n\n## Effort\n\n1\n\n## Allowed files\n\n${files.map((f) => `- \`${f}\``).join('\n')}\n`;
const asAna = (setup, gitlab) => {
  const h = harness({ gitlab, setup, wrap: (a) => ({ ...a, me: async () => 'ana' }) });
  h.ctx.updateCachePath = '/data/u.json';
  return h;
};
const asCoach = (setup, gitlab) => {
  const h = harness({ gitlab, setup });
  h.ctx.updateCachePath = '/data/u.json';
  return h;
};
const nextJson = async (h) => { h.out.length = 0; assert.equal(await run(['next', '--json'], h.ctx), 0, h.errText()); return JSON.parse(h.text()); };
const queueJson = async (h) => { h.out.length = 0; assert.equal(await run(['queue', '--json'], h.ctx), 0, h.errText()); return JSON.parse(h.text()); };
const draftWorld = (extra = () => {}) => (w) => {
  w.issue({ number: 5, title: 'Finished work', body: body(['a.mjs']), assignees: ['ana'], labels: ['in progress'], reviews: [50] });
  w.review({ number: 50, draft: true, commits: ['2026-11-21T10:00:00Z'], body: 'Closes #5' });
  extra(w);
};

for (const gitlab of [false, true]) {
  const on = gitlab ? 'GitLab' : 'GitHub';
  const ref = gitlab ? 'MR !50' : 'PR #50';
  const why = `#5: its ${ref} is a draft: mark it ready for review, or post steps if the person must act`;

  test(`${on}: huddle next tells the Player about a draft of an in progress Issue that waits for nothing`, async () => {
    const h = asAna(draftWorld(), gitlab);
    const r = await nextJson(h);
    assert.deepEqual(r.drafts, [{ issue: 5, title: 'Finished work', pr: 50, why }]);
    h.out.length = 0;
    assert.equal(await run(['next'], h.ctx), 0);
    assert.ok(h.text().includes(why), h.text());
  });

  test(`${on}: huddle queue lists the same draft for the Coach under drafts, with the same reason`, async () => {
    const h = asCoach(draftWorld(), gitlab);
    const q = await queueJson(h);
    assert.deepEqual(q.drafts, [{ issue: 5, title: 'Finished work', pr: 50, why }]);
    assert.deepEqual(q.waiting, [], 'a draft is not a review');
    h.out.length = 0;
    assert.equal(await run(['queue'], h.ctx), 0);
    assert.ok(h.text().includes(why), h.text());
    assert.doesNotMatch(h.text(), /Nothing is waiting for the Coach/);
  });

  test(`${on}: a draft that waits for an open dependency (Issue #291) stays parked and is not listed`, async () => {
    const world = (w) => {
      w.issue({ number: 8, title: 'Draft', body: body(['e.mjs'], '- #99'), assignees: ['ana'], labels: ['in progress'], reviews: [80] });
      w.review({ number: 80, draft: true, commits: ['2026-11-21T10:00:00Z'], body: 'Closes #8' });
      w.issue({ number: 99, title: 'Dependency', body: body(['q.mjs']), assignees: ['luis'], labels: ['assigned'] });
    };
    const r = await nextJson(asAna(world, gitlab));
    assert.deepEqual(r.parked.map((p) => [p.issue, p.why]), [[8, 'waits for #99']]);
    assert.deepEqual(r.drafts, []);
    assert.equal((await queueJson(asCoach(world, gitlab))).drafts, undefined, 'like steps, the key is there only when a draft is');
  });

  test(`${on}: a ready PR is unchanged: in review for the Coach, and no draft anywhere`, async () => {
    const world = (w) => {
      w.issue({ number: 5, title: 'Finished work', body: body(['a.mjs']), assignees: ['ana'], labels: ['in review'], reviews: [50] });
      w.review({ number: 50, commits: ['2026-11-21T10:00:00Z'], body: 'Closes #5' });
    };
    assert.deepEqual((await nextJson(asAna(world, gitlab))).drafts, []);
    const q = await queueJson(asCoach(world, gitlab));
    assert.equal(q.drafts, undefined);
    assert.deepEqual(q.waiting.map((w) => [w.issue, w.waits, w.pr]), [[5, 'review', 50]]);
  });

  test(`${on}: a draft that waits for a decision, for the person's steps, or is paused is not listed`, async () => {
    const decision = (w) => {
      w.issue({ number: 6, title: 'Asked', body: body(['b.mjs']), assignees: ['ana'], labels: ['needs decision'], reviews: [60] });
      w.review({ number: 60, draft: true, commits: ['2026-11-21T10:00:00Z'], body: 'Closes #6' });
      w.comment(6, { id: 601, author: 'ana', body: '❓ Decision for the Coach: which one?', createdAt: '2026-11-21T11:00:00Z' });
    };
    const steps = (w) => {
      w.issue({ number: 7, title: 'Judge the video', body: body(['c.mjs']), assignees: ['ana'], labels: ['waits for you'], reviews: [70] });
      w.review({ number: 70, draft: true, commits: ['2026-11-21T10:00:00Z'], body: 'Closes #7' });
      w.comment(7, { id: 701, author: 'ana', body: stepsBody({ reason: 'only a person can judge the video', then: 'resume', steps: [{ do: 'Watch the video.', see: 'It plays to the end.', else: 'Tell the Coach.' }] }), createdAt: '2026-11-21T11:00:00Z' });
    };
    const stepsStale = (w) => {
      // The label says «in progress» (the labels pass has not run yet), but a step list waits: still not a hidden draft.
      w.issue({ number: 9, title: 'Try it', body: body(['d.mjs']), assignees: ['ana'], labels: ['in progress'], reviews: [90] });
      w.review({ number: 90, draft: true, commits: ['2026-11-21T10:00:00Z'], body: 'Closes #9' });
      w.comment(9, { id: 901, author: 'ana', body: stepsBody({ reason: 'only a person can try it', then: 'resume', steps: [{ do: 'Open the page.', see: 'It loads.', else: 'Tell the Coach.' }] }), createdAt: '2026-11-21T11:00:00Z' });
    };
    const paused = (w) => {
      w.issue({ number: 11, title: 'Paused', body: body(['f.mjs']), assignees: ['ana'], labels: ['in progress'], reviews: [110] });
      w.review({ number: 110, draft: true, commits: ['2026-11-21T10:00:00Z'], body: 'Closes #11' });
      w.comment(11, { id: 1101, author: 'SrProfessional', body: pauseBody('staging on hold'), createdAt: '2026-11-22T10:00:00Z' });
    };
    const world = (w) => { decision(w); steps(w); stepsStale(w); paused(w); };
    assert.deepEqual((await nextJson(asAna(world, gitlab))).drafts, []);
    assert.equal((await queueJson(asCoach(world, gitlab))).drafts, undefined, 'like steps, the key is there only when a draft is');
  });

  // Issue #544: one Issue the draft check cannot read prints one line, and `huddle queue` still lists everything else.
  const twoDrafts = draftWorld((w) => {
    w.issue({ number: 12, title: 'Unreadable', body: body(['g.mjs'], '- #40'), assignees: ['luis'], labels: ['in progress'], reviews: [120] });
    w.review({ number: 120, draft: true, commits: ['2026-11-21T10:00:00Z'], body: 'Closes #12' });
    w.issue({ number: 40, title: 'Done dependency', body: body(['z.mjs']), state: 'merged' });
  });
  const failing = (what, n) => (a) => ({ ...a, [what]: async (m) => { if (m === n) throw new Error(`HTTP 502 cannot read #${n}\nmore`); return a[what](m); } });
  for (const [what, n] of [['comments', 12], ['issueState', 40]]) {
    test(`${on}: huddle queue goes on when the draft check cannot read ${what} of #${n} (Issue #544)`, async () => {
      const h = harness({ gitlab, setup: twoDrafts, wrap: failing(what, n) });
      h.ctx.updateCachePath = '/data/u.json';
      const q = await queueJson(h);
      assert.deepEqual(q.drafts, [{ issue: 5, title: 'Finished work', pr: 50, why }]);
      assert.deepEqual(q.unlinked, []);
      const lines = h.err.filter((l) => l.includes('draft check'));
      assert.equal(lines.length, 1, h.errText());
      assert.match(lines[0], new RegExp(`^huddle: the draft check could not read #${what === 'comments' ? 12 : 40} \\(HTTP 502 cannot read #${n}\\)`));
      h.out.length = 0;
      h.err.length = 0;
      assert.equal(await run(['queue'], h.ctx), 0);
      assert.ok(h.text().includes(why), h.text());
      assert.equal(h.err.filter((l) => l.includes('draft check')).length, 1, h.errText());
    });
  }
}

// The Coach's watch tells a hidden draft once, with the key `draft:<pr>`; a told key does not wake it again.
const STOP = new Error('test: stop the loop');
function looping({ setup, rounds = 1, wrap, between = () => {} } = {}) {
  let n = 0;
  const h = harness({ setup, wrap, sleep: async () => { n += 1; if (n >= rounds) throw STOP; between(n, h); } });
  h.ctx.updateCachePath = '/data/u.json';
  h.rounds = () => n;
  return h;
}

test('the Coach\'s watch wakes for a hidden draft with the key draft:<pr>', async () => {
  const h = looping({ setup: draftWorld() });
  assert.equal(await run(['queue', '--wait', '300'], h.ctx), 0);
  const out = JSON.parse(h.text());
  assert.deepEqual(out.waiting.map((w) => [w.waits, w.issue, w.pr]), [['draft', 5, 50]]);
  assert.equal(out.waiting[0].why, '#5: its PR #50 is a draft: mark it ready for review, or post steps if the person must act');
  assert.equal(h.rounds(), 0);
});

test('a draft already told (--seen draft:<pr>) does not wake the watch', async () => {
  const h = looping({ setup: draftWorld(), rounds: 1 });
  await run(['queue', '--wait', '300', '--seen', 'draft:50'], h.ctx).catch(() => {});
  assert.equal(h.rounds(), 1, 'it slept on the told draft');
  assert.equal(h.text(), '');
});

// Issue #544: a round that cannot read what decides a told draft keeps its key, so the next good round does not wake the watch for it again.
const breaks = (what, n = null) => {
  let broken = true;
  const wrap = (a) => ({ ...a, [what]: async (...args) => { if (broken && (n === null || args[0] === n)) throw new Error('HTTP 502 down'); return a[what](...args); } });
  return { wrap, between: () => { broken = false; } };
};
for (const [label, what, n] of [['the open PRs/MRs cannot be read', 'openReviewList', null], ['the Issue\'s comments cannot be read', 'comments', 5], ['a dependency cannot be read', 'issueState', 40]]) {
  test(`a told draft:<pr> key stays when ${label} in one round, and the next good round does not wake (Issue #544)`, async () => {
    const setup = (w) => {
      w.issue({ number: 5, title: 'Finished work', body: body(['a.mjs'], '- #40'), assignees: ['ana'], labels: ['in progress'], reviews: [50] });
      w.review({ number: 50, draft: true, commits: ['2026-11-21T10:00:00Z'], body: 'Closes #5' });
      w.issue({ number: 40, title: 'Done dependency', body: body(['z.mjs']), state: 'merged' });
    };
    const h = looping({ setup, rounds: 2, ...breaks(what, n) });
    await run(['queue', '--wait', '300', '--seen', 'draft:50'], h.ctx).catch((e) => { if (e !== STOP) throw e; });
    assert.equal(h.rounds(), 2, 'it slept through both rounds');
    assert.equal(h.text(), '', 'no repeat wake for the told draft');
  });
}

test('a told draft that really stops being hidden still drops its key, so a draft again wakes the watch (Issue #544 keeps Issue #539)', async () => {
  const inProgress = (w) => w.issue({ number: 5, title: 'Finished work', body: body(['a.mjs']), assignees: ['ana'], labels: ['in progress'], reviews: [50] });
  const h = looping({
    setup: (w) => {
      inProgress(w);
      w.review({ number: 50, draft: true, commits: ['2026-11-21T10:00:00Z'], body: 'Closes #5' });
      w.comment(5, { id: 501, author: 'SrProfessional', body: pauseBody('staging on hold'), createdAt: '2026-11-22T10:00:00Z' });
    },
    rounds: 3,
    between: (round, h) => {
      if (round !== 1) return;
      h.world.comment(5, { id: 502, author: 'SrProfessional', body: resumeBody(), createdAt: '2026-11-23T10:00:00Z' });
      inProgress(h.world); // the resuming session's labels pass gives «in progress» back
    },
  });
  // Round 1: paused, so not hidden: the key goes. Round 2: the Coach resumed it: the draft is hidden again and wakes the watch.
  assert.equal(await run(['queue', '--wait', '300', '--seen', 'draft:50'], h.ctx), 0, h.text() + h.errText());
  assert.equal(h.rounds(), 1);
  assert.deepEqual(JSON.parse(h.text()).waiting.map((w) => [w.waits, w.pr]), [['draft', 50]]);
});

// The rule in words: the Player opens the PR/MR ready for review, a draft only for the dependency stop, steps when the person must act; the watch's key.
test('the skills say when a draft is allowed, and the watch names the draft:<pr> key', async () => {
  const { readFileSync } = await import('node:fs');
  const raw = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
  const play = raw('skills/huddle-play/SKILL.md');
  assert.match(play, /Open the PR\/MR \*\*ready for review\*\*, never as a draft \(Issue #539: a draft is only for «A stop for a dependency»/);
  assert.match(play, /post steps with `huddle steps <n> --post`/);
  assert.match(play, /name a draft PR\/MR as a draft, never as «pending review»/);
  assert.match(raw('skills/huddle-play/parallel.md'), /Each Issue under `drafts` \(Issue #539\)/);
  const watch = raw('skills/huddle-watch/SKILL.md');
  assert.match(watch, /`draft:<pr>` for a hidden draft already told/);
  assert.match(watch, /\*\*`draft` \(Issue #539\):\*\*/);
  assert.match(raw('docs/design.md'), /A Player's finished work is never hidden as a draft \(Issue #539\)/);
});
