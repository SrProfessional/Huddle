// Issue #568, docs/design.md §24: `huddle limit` shows and sets how many subagents may work at once on this computer. The size of the machine is always
// faked, and what touches real files works in a temporary home folder, never in this machine's own ~/.huddle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../../lib/cli/run.mjs';
import { realContext, replaceFile } from '../../lib/cli/main.mjs';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'bin', 'huddle');
const FILE = '/home/.huddle/limit.json';

/** Two repos of one person on one machine share `files`. There is no huddle.json and no platform: the command needs neither. */
function mk({ files = new Map(), root = '/repo', cores = 10, gb = 16 } = {}) {
  const out = [];
  const err = [];
  const ctx = {
    root, sharedDir: '/home/.huddle', hardware: () => ({ cores, memory: gb * 1024 ** 3 }),
    readFile: (p) => files.get(p.replaceAll('\\', '/')) ?? null,
    replaceFile: (p, text) => { files.set(p.replaceAll('\\', '/'), text); },
    createPlatform: () => { throw new Error('the command must not reach the platform'); },
    out: (s) => out.push(s), err: (s) => err.push(s),
  };
  const limit = async (...args) => { out.length = 0; err.length = 0; const code = await run(['limit', ...args], ctx); return { code, out: out.join('\n'), err: err.join('\n') }; };
  return { files, limit, json: async (...args) => JSON.parse((await limit(...args, '--json')).out) };
}

test('with nothing chosen it shows the recommended number and why, and writes nothing', async () => {
  const h = mk();
  const r = await h.limit();
  assert.equal(r.code, 0);
  assert.match(r.out, /: 5 \(the recommended number/);
  assert.match(r.out, /Recommended: 5 \(10 cores and 16 GB of memory/);
  assert.deepEqual(await h.json(), {
    limit: 5, chosen: false, recommended: 5, cores: 10, memoryGb: 16, reason: '10 cores and 16 GB of memory: one per 2 cores or one per 3 GB, the lower of the two, from 2 to 16',
  });
  assert.equal(h.files.size, 0);
});

test('a number, none and reset: each one is kept, and the answer already shows it', async () => {
  const h = mk();
  let r = await h.limit('3');
  assert.equal(r.code, 0);
  assert.match(r.out, /: 3 \(chosen by you/);
  assert.match(r.out, /Recommended: 5/);
  assert.equal((await h.json()).limit, 3);
  r = await h.limit('none');
  assert.match(r.out, /: no limit \(chosen by you/);
  let s = await h.json();
  assert.deepEqual([s.limit, s.chosen, s.recommended], [null, true, 5]);
  r = await h.limit('reset');
  assert.match(r.out, /: 5 \(the recommended number/);
  s = await h.json();
  assert.deepEqual([s.limit, s.chosen], [5, false]);
  assert.equal((await h.json('12')).limit, 12, 'above the recommended number is allowed: the person decides');
});

test('the number is of the person on this machine: every repo reads it, and it is written only in the shared folder', async () => {
  const one = mk();
  await one.limit('7');
  const two = mk({ files: one.files, root: '/other/repo' });
  assert.equal((await two.json()).limit, 7);
  assert.deepEqual([...one.files.keys()], [FILE]);
});

test('a bad value changes nothing and says what is allowed', async () => {
  const h = mk();
  await h.limit('3');
  const before = h.files.get(FILE);
  for (const args of [['0'], ['-4'], ['2.5'], ['1000'], ['abc'], ['--all'], ['1', '2'], ['abc', '--json']]) {
    const r = await h.limit(...args);
    assert.equal(r.code, 2, args.join(' '));
    assert.equal(r.out, '');
    assert.match(r.err, /whole number from 1 to 999.*none.*reset.*Nothing changed/s);
    assert.equal(h.files.get(FILE), before);
  }
});

test('a broken file counts as no choice, and a new choice repairs it', async () => {
  const h = mk({ files: new Map([[FILE, '{"limit":']]) });
  assert.deepEqual([(await h.json()).limit, (await h.json()).chosen], [5, false]);
  assert.equal((await h.json('4')).limit, 4);
});

test('a number that cannot be saved is said, never shown as set', async () => {
  const err = [];
  const out = [];
  const ctx = { root: '/repo', sharedDir: '/home/.huddle', hardware: () => ({ cores: 4, memory: 0 }), readFile: () => null, replaceFile: () => { throw new Error('disk full'); }, out: (s) => out.push(s), err: (s) => err.push(s) };
  assert.equal(await run(['limit', '3'], ctx), 1);
  assert.deepEqual(out, []);
  assert.match(err.join('\n'), /^huddle limit: your choice could not be saved .*Nothing changed\.$/);
});

// --- real files, in a temporary home ----------------------------------------------------------------------------------------------------

async function inTemp(fn) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'huddle-limit-')));
  try { return await fn(dir); } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
}

test('the real ctx says the cores and the memory of the machine', () => {
  const { cores, memory } = realContext(process.cwd(), []).hardware();
  assert.ok(Number.isInteger(cores) && cores >= 1);
  assert.ok(memory > 0);
});

test('no file under lib/ has a raw NUL: grep would take it as binary and find nothing in it', () => {
  const lib = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'lib');
  const files = fs.readdirSync(lib, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));
  assert.ok(files.length > 20);
  assert.deepEqual(files.filter((f) => fs.readFileSync(f).includes(0)).map((f) => path.relative(lib, f)), []);
});

test('replaceFile puts a whole new file in place of the old one, never writing into it', () => inTemp((dir) => {
  const file = path.join(dir, 'new', 'limit.json');
  replaceFile(file, 'old');
  const old = path.join(dir, 'old.json');
  fs.linkSync(file, old); // the same file under a second name: a write into it would show here
  replaceFile(file, 'new');
  assert.equal(fs.readFileSync(file, 'utf8'), 'new');
  assert.equal(fs.readFileSync(old, 'utf8'), 'old');
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['limit.json'], 'no temporary file stays');
}));

test('replaceFile tries again while another program holds the file, and a failure leaves the old file and no temporary one', () => inTemp((dir) => {
  const file = path.join(dir, 'limit.json');
  replaceFile(file, 'old');
  let calls = 0;
  const held = (code, times) => (from, to) => { calls += 1; if (calls <= times) throw Object.assign(new Error(code), { code }); fs.renameSync(from, to); };
  replaceFile(file, 'new', { rename: held('EPERM', 2), waitMs: 0 });
  assert.deepEqual([calls, fs.readFileSync(file, 'utf8')], [3, 'new']);
  assert.throws(() => replaceFile(file, 'lost', { rename: held('EPERM', Infinity), waitMs: 0 }), /EPERM/);
  calls = 0;
  assert.throws(() => replaceFile(file, 'lost', { rename: held('ENOSPC', Infinity), waitMs: 0 }), /ENOSPC/);
  assert.equal(calls, 1, 'an error that a wait does not fix is not tried again');
  assert.equal(fs.readFileSync(file, 'utf8'), 'new');
  assert.deepEqual(fs.readdirSync(dir), ['limit.json']);
}));

test('several sessions that set the number at once leave one whole file with one of their numbers', () => inTemp(async (dir) => {
  // An empty PATH: the real `claude` and `codex` are never found, so never run (Issue #571).
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^path$/i.test(key))), PATH: path.join(dir, 'no-commands') };
  Object.assign(env, { HOME: dir, USERPROFILE: dir, CODEX_HOME: path.join(dir, '.codex'), CLAUDE_CONFIG_DIR: path.join(dir, '.claude') });
  const huddle = (...args) => new Promise((resolve) => {
    const child = spawn(process.execPath, [BIN, 'limit', ...args], { cwd: dir, env, windowsHide: true });
    let text = '';
    child.stdout.on('data', (d) => { text += d; });
    child.stderr.on('data', (d) => { text += d; });
    child.on('close', (code) => resolve({ code, text }));
  });
  const numbers = [3, 40, 500, 6, 70, 800];
  for (const r of await Promise.all(numbers.map((n) => huddle(String(n))))) assert.equal(r.code, 0, r.text);
  assert.deepEqual(fs.readdirSync(path.join(dir, '.huddle')), ['limit.json']);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, '.huddle', 'limit.json'), 'utf8'));
  assert.ok(numbers.includes(saved.limit), JSON.stringify(saved));
  const state = JSON.parse((await huddle('--json')).text);
  assert.deepEqual([state.limit, state.chosen], [saved.limit, true]);
}));
