// Issue #572, docs/design.md §24: the question of how many subagents may work at once on this computer, and the two skills that ask it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { limitQuestion, QUESTIONS } from '../../lib/setup/questions.mjs';

const read = (rel) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), 'utf8').replace(/\s+/g, ' ');

test('the recommended number comes first with its reason, then twice as many, then no limit; Other is the person\'s own number', () => {
  const q = limitQuestion({ recommended: 5, cores: 10, memoryGb: 16, freeGb: 42.5 });
  assert.match(q.ask, /^How many subagents may work at once on this computer\?/);
  assert.deepEqual(q.options.map((o) => [o.label, o.command]), [['5 at once (Recommended)', 'limit 5'], ['10 at once', 'limit 10'], ['No limit', 'limit none']]);
  assert.match(q.options[0].why, /10 cores, 16 GB of memory and 42\.5 GB of disk free now/);
  for (const o of q.options.slice(1)) assert.match(o.why, /slow.*disk/);
  assert.match(q.other, /limit <n>/);
});

test('what could not be read is left out of the reason, and one core is one core', () => {
  const why = (x) => limitQuestion({ recommended: 2, cores: undefined, memoryGb: null, freeGb: null, ...x }).options[0].why;
  assert.match(why({}), /the size of this computer could not be read/);
  assert.match(why({ cores: 1, memoryGb: 0 }), /1 core and less than 1 GB of memory/);
  assert.match(why({ cores: 4 }), /its 4 cores\b/);
  assert.match(why({ cores: 4, memoryGb: 8, freeGb: 0 }), /4 cores, 8 GB of memory and less than 0\.1 GB of disk free now/);
  for (const x of [{}, { cores: 4 }]) assert.doesNotMatch(why(x), /undefined|null|NaN/);
});

test('it is a choice of the person and the machine: never a question of huddle.json', () => {
  assert.ok(!QUESTIONS.some((q) => /limit|capacity/.test(q.key)));
});

test('/huddle-setup and /huddle-update ask it as a multiple choice, only when nothing was chosen on this machine, and save every answer', () => {
  for (const name of ['huddle-setup', 'huddle-update']) {
    const t = read(`skills/${name}/SKILL.md`);
    assert.match(t, /bin\/huddle" limit --ask --json/, name);
    assert.match(t, /`question` is `null`[^.]*already chosen/, name);
    assert.match(t, /`AskUserQuestion`/, name);
    assert.match(t, /the recommended one too/, name);
    assert.match(t, /never holds? up the (setup|update)/, name);
    assert.match(t, /In Codex run both commands \(this one and that of the choice\) outside the sandbox \(approve it when Codex asks: they write in the home folder\)/, name);
    assert.match(t, /`notRecorded`, do what it says first; ask the person only once/, name);
  }
});
