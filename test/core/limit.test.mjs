// Issue #568, docs/design.md §24: how many subagents may work at once on this computer. Pure functions: the cores and the memory are always given.
import test from 'node:test';
import assert from 'node:assert/strict';
import { limitRecord, limitRequest, limitState, limitText, recommendedLimit } from '../../lib/core/limit.mjs';

const GB = 1024 ** 3;
const pc = (cores, gb) => ({ cores, memory: gb * GB });

test('the recommended number: half the cores or a third of the memory in GB, the lower one, from 2 to 16', () => {
  for (const [cores, gb, expected, why] of [
    [10, 16, 5, 'both give 5'],
    [8, 64, 4, 'the cores decide'],
    [16, 16, 5, 'the memory decides'],
    [9, 64, 4, 'half the cores is rounded down'],
    [16, 23.4, 7, 'a third of the memory is rounded down'],
    [2, 4, 2, 'never under 2'],
    [1, 1, 2, 'never under 2, also on the smallest machine'],
    [32, 48, 16, 'exactly 16'],
    [128, 512, 16, 'at most 16'],
    [undefined, undefined, 2, 'a machine that does not say its size gets the lowest number'],
  ]) assert.equal(recommendedLimit(pc(cores, gb)), expected, `${cores} cores, ${gb} GB: ${why}`);
});

test('the arguments: show, a whole number from 1 to 999, none and reset, each with or without --json', () => {
  assert.deepEqual(limitRequest([]), { json: false, action: 'show' });
  assert.deepEqual(limitRequest(['--json']), { json: true, action: 'show' });
  assert.deepEqual(limitRequest(['4']), { json: false, action: 'set', limit: 4 });
  assert.deepEqual(limitRequest(['999', '--json']), { json: true, action: 'set', limit: 999 });
  assert.deepEqual(limitRequest(['--json', 'none']), { json: true, action: 'set', limit: null });
  assert.deepEqual(limitRequest(['reset']), { json: false, action: 'reset' });
  for (const bad of [['0'], ['-1'], ['2.5'], ['1e2'], ['1000'], ['99999999999999999999'], ['abc'], [''], [' '], ['--all'], ['1', '2'], ['none', 'reset']]) {
    assert.equal(limitRequest(bad), null, JSON.stringify(bad));
  }
});

test('the state says the number in use, whether it was chosen, the recommended one and why', () => {
  assert.deepEqual(limitState(null, pc(10, 16)), {
    limit: 5, chosen: false, recommended: 5, cores: 10, memoryGb: 16, reason: '10 cores and 16 GB of memory: one per 2 cores or one per 3 GB, the lower of the two, from 2 to 16',
  });
  const chosen = limitState(limitRecord(3), pc(10, 16));
  assert.deepEqual([chosen.limit, chosen.chosen, chosen.recommended], [3, true, 5]);
  const none = limitState(limitRecord(null), pc(10, 16));
  assert.deepEqual([none.limit, none.chosen, none.recommended], [null, true, 5], 'null: no limit');
  const same = limitState(limitRecord(5), pc(10, 16));
  assert.deepEqual([same.limit, same.chosen], [5, true], 'the recommended number, chosen by the person, is a choice');
  assert.equal(limitState(limitRecord(), pc(10, 16)).chosen, false, 'a reset leaves no choice');
});

test('a file that cannot be understood counts as no choice', () => {
  for (const text of ['', '{', 'null', '3', '[]', '{}', '{"limit":0}', '{"limit":-2}', '{"limit":1.5}', '{"limit":1000}', '{"limit":"4"}', '{"limit":"none"}']) {
    const s = limitState(text, pc(10, 16));
    assert.deepEqual([s.limit, s.chosen], [5, false], text);
  }
});

test('the text names the number in use, where it comes from, the recommended one and the reason', () => {
  const lines = (saved) => limitText(limitState(saved, pc(10, 16))).split('\n');
  assert.equal(lines(null)[0], 'Subagents at once on this computer: 5 (the recommended number; nothing was chosen).');
  assert.equal(lines(limitRecord(3))[0], 'Subagents at once on this computer: 3 (chosen by you, for all your repos here).');
  assert.equal(lines(limitRecord(null))[0], 'Subagents at once on this computer: no limit (chosen by you, for all your repos here).');
  for (const saved of [null, limitRecord(3), limitRecord(null)]) {
    assert.equal(lines(saved)[1], 'Recommended: 5 (10 cores and 16 GB of memory: one per 2 cores or one per 3 GB, the lower of the two, from 2 to 16).');
  }
});
