// Issue #201: in OpenAI Codex the wait runs as a process of its own and, when the Coach answers, queues a message into the Codex session
// (`codex queue --thread <id>`). Seen on 2026-11-20: an open Codex chat in VS Code takes a queued message and answers it by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../lib/cli/run.mjs';
import { codexQueue, findCodex } from '../../lib/cli/main.mjs';
import { harness } from './harness.mjs';

const request = (id) => ({ id, author: 'SrProfessional', body: '## Prompt for Claude Code\n\n```text\nFix the test.\n```', createdAt: '2026-11-20T10:00:00Z' });

test('wait --codex starts the wait as a process of its own with the session id, and returns at once', async () => {
  const started = [];
  const h = harness({ setup: (w) => w.issue({ number: 5 }) });
  h.ctx.codexThread = '01a1f96b-33ef';
  h.ctx.startDetached = (args) => started.push(args);
  assert.equal(await run(['wait', '5', '--codex'], h.ctx), 0);
  assert.deepEqual(started, [['wait', '5', '--codex-thread', '01a1f96b-33ef']]);
  assert.match(h.text(), /waits in the background/);
});

test('wait --codex outside a Codex session says so and starts nothing', async () => {
  const started = [];
  const h = harness({ setup: (w) => w.issue({ number: 5 }) });
  h.ctx.codexThread = null;
  h.ctx.startDetached = (args) => started.push(args);
  assert.equal(await run(['wait', '5', '--codex'], h.ctx), 1);
  assert.deepEqual(started, []);
  assert.match(h.errText?.() ?? h.text(), /CODEX_THREAD_ID/);
});

test('the detached wait queues «run $huddle-play <n>» into the Codex session when the Coach answers', async () => {
  const queued = [];
  const h = harness({ setup: (w) => { w.issue({ number: 5 }); w.comment(5, request(501)); } });
  h.ctx.codexQueue = (thread, message) => { queued.push({ thread, message }); };
  assert.equal(await run(['wait', '5', '--codex-thread', 'T1'], h.ctx), 0);
  assert.equal(queued.length, 1);
  assert.equal(queued[0].thread, 'T1');
  assert.match(queued[0].message, /\$huddle-play 5/);
});

test('the detached wait keeps its interval argument', async () => {
  const waits = [];
  const h = harness({ setup: (w) => w.issue({ number: 5 }), sleep: async (ms) => { waits.push(ms); h.world.comment(5, request(502)); } });
  h.ctx.codexQueue = () => {};
  await run(['wait', '5', '60', '--codex-thread', 'T1'], h.ctx);
  assert.deepEqual(waits, [60000]);
});

test('findCodex: the codex on the PATH first, else the newest one bundled with a VS Code extension', () => {
  const dirs = {
    'H/.vscode/extensions': ['openai.chatgpt-26.1003.1-win32-x64', 'openai.chatgpt-26.1117.31558-win32-x64', 'other.ext-1.0.0'],
    'H/.vscode/extensions/openai.chatgpt-26.1117.31558-win32-x64/bin': ['windows-x86_64'],
    'H/.vscode/extensions/openai.chatgpt-26.1003.1-win32-x64/bin': ['windows-x86_64'],
  };
  const fsx = { readdir: (d) => { if (!dirs[d]) throw new Error('ENOENT'); return dirs[d]; }, exists: (f) => /codex\.exe$/.test(f) };
  assert.equal(findCodex({ home: 'H', platform: 'win32', onPath: () => 'C:/tools/codex.exe', ...fsx }), 'C:/tools/codex.exe');
  // An npm shim (codex.cmd) cannot run without a shell, which would not quote the message: the bundled binary is used instead.
  assert.equal(findCodex({ home: 'H', platform: 'win32', onPath: () => 'C:/npm/codex.cmd', ...fsx }), 'H/.vscode/extensions/openai.chatgpt-26.1117.31558-win32-x64/bin/windows-x86_64/codex.exe');
  assert.equal(findCodex({ home: 'H', platform: 'win32', onPath: () => null, ...fsx }), 'H/.vscode/extensions/openai.chatgpt-26.1117.31558-win32-x64/bin/windows-x86_64/codex.exe');
  assert.equal(findCodex({ home: 'H', platform: 'win32', onPath: () => null, readdir: () => { throw new Error('ENOENT'); }, exists: () => false }), null);
});

test('wait --codex inside a Codex sandbox with no network refuses, says how, and starts nothing (Issue #202)', async () => {
  const started = [];
  const h = harness({ setup: (w) => w.issue({ number: 5 }) });
  h.ctx.codexThread = 'T1';
  h.ctx.codexNoNetwork = true;
  h.ctx.startDetached = (args) => started.push(args);
  assert.equal(await run(['wait', '5', '--codex'], h.ctx), 1);
  assert.deepEqual(started, []);
  assert.match(h.errText(), /no network/);
  assert.match(h.errText(), /approve/);
});

test('the messages queued into a Codex chat end with the person\'s language (Issue #221)', async () => {
  const queued = [];
  const h = harness({ setup: (w) => { w.issue({ number: 5 }); w.comment(5, request(501)); } });
  Object.assign(h.ctx, { codexQueue: (t, m) => queued.push(m), languageFile: '/home/.huddle/language.json' });
  h.ctx.writeFile('/home/.huddle/language.json', JSON.stringify({ language: 'es' }));
  await run(['wait', '5', '--codex-thread', 'T1'], h.ctx);
  assert.match(queued[0], /Answer the person in Spanish\.$/);
});

test('Codex queue preserves default arguments and distinguishes delivery from reactivation', () => {
  const args = ['queue', '--thread', 'T1', '--message', 'Notice', '--resume'];
  const runQueue = (result) => codexQueue('T1', 'Notice', {
    env: {},
    find: () => 'codex',
    spawn: (bin, argv) => {
      assert.equal(bin, 'codex');
      assert.deepEqual(argv, args);
      return result;
    },
  });
  const warning = 'Warning: queued but could not resume thread';
  assert.deepEqual(runQueue({ status: 0 }), { queued: true, resumed: true });
  assert.deepEqual(runQueue({ status: 0, stderr: warning }), { queued: true, resumed: false, warning });
  assert.deepEqual(runQueue({ status: 1, stderr: 'Could not queue' }), { queued: false, resumed: false, error: 'Could not queue' });
});

test('Codex queue accepts local socket and loopback endpoints and passes only the credential name in arguments', () => {
  const configured = [
    { endpoint: 'unix://', auth: false },
    { endpoint: 'unix:///tmp/codex test.sock', auth: false },
    { endpoint: 'ws://127.0.0.1:4500', auth: true },
    { endpoint: 'wss://[::1]:4501', auth: true },
  ];
  for (const { endpoint, auth } of configured) {
    const env = { HUDDLE_CODEX_REMOTE: endpoint, ...(auth ? { HUDDLE_CODEX_REMOTE_AUTH_TOKEN_ENV: 'H373_TEST_TOKEN', H373_TEST_TOKEN: 'fixture-value' } : {}) };
    const args = ['queue', '--thread', 'T1', '--message', 'Notice', '--resume', '--remote', endpoint];
    if (auth) args.push('--remote-auth-token-env', 'H373_TEST_TOKEN');
    const calls = [];
    const result = codexQueue('T1', 'Notice', {
      env,
      find: () => 'codex',
      spawn: (bin, argv, options) => {
        calls.push(argv);
        assert.equal(options.env, env);
        return { status: 0 };
      },
    });
    assert.deepEqual(calls, [args]);
    assert.deepEqual(result, { queued: true, resumed: true });
  }
});

test('Codex queue refuses invalid or non-local endpoint settings before invoking the CLI', () => {
  const invalid = [
    'https://127.0.0.1:4500',
    'ws://192.0.2.1:4500',
    'ws://127.0.0.1.example.test:4500',
    'ws://127.0.0.1:99999',
    'ws://127.0.0.1:4500/?option=value',
    'ws://user:embedded-secret@127.0.0.1:4500',
    'unix://relative.sock',
    'unix:////another-machine/share/socket',
  ];
  for (const endpoint of invalid) {
    const result = codexQueue('T1', 'Notice', {
      env: { HUDDLE_CODEX_REMOTE: endpoint },
      find: () => 'codex',
      spawn: () => assert.fail('invalid configuration must not start Codex'),
    });
    assert.equal(result.queued, false);
    assert.equal(result.resumed, false);
    assert.match(result.error, /HUDDLE_CODEX_REMOTE.*local/i);
    assert.ok(!result.error.includes(endpoint));
  }
});

test('Codex queue validates the credential reference and keeps credential values out of diagnostics', () => {
  const endpoint = 'ws://127.0.0.1:4500';
  for (const env of [
    { HUDDLE_CODEX_REMOTE_AUTH_TOKEN_ENV: 'H373_TEST_TOKEN' },
    { HUDDLE_CODEX_REMOTE: endpoint, HUDDLE_CODEX_REMOTE_AUTH_TOKEN_ENV: 'invalid reference' },
    { HUDDLE_CODEX_REMOTE: endpoint, HUDDLE_CODEX_REMOTE_AUTH_TOKEN_ENV: 'H373_TEST_TOKEN' },
    { HUDDLE_CODEX_REMOTE: endpoint, HUDDLE_CODEX_REMOTE_AUTH_TOKEN_ENV: 'H373_TEST_TOKEN', H373_TEST_TOKEN: 'line-one\nline-two' },
    { HUDDLE_CODEX_REMOTE: 'unix://', HUDDLE_CODEX_REMOTE_AUTH_TOKEN_ENV: 'H373_TEST_TOKEN', H373_TEST_TOKEN: 'fixture-value' },
  ]) {
    const result = codexQueue('T1', 'Notice', { env, find: () => 'codex', spawn: () => assert.fail('invalid credential reference') });
    assert.equal(result.queued, false);
    assert.match(result.error, /HUDDLE_CODEX_REMOTE_AUTH_TOKEN_ENV/);
  }
  const env = { HUDDLE_CODEX_REMOTE: endpoint, HUDDLE_CODEX_REMOTE_AUTH_TOKEN_ENV: 'H373_TEST_TOKEN', H373_TEST_TOKEN: 'fixture-value' };
  for (const [status, field, diagnostic] of [[0, 'warning', 'could not resume: fixture-value'], [1, 'error', 'failure: fixture-value']]) {
    const result = codexQueue('T1', 'Notice', { env, find: () => 'codex', spawn: () => ({ status, stderr: diagnostic }) });
    assert.equal(result.queued, status === 0);
    assert.equal(result.resumed, false);
    assert.equal(result[field], diagnostic.replace('fixture-value', '[redacted]'));
  }
});
