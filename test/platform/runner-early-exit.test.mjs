// Issue #592: `gh` or `glab` may end before it has read its input. The write to the closed program then fails (EPIPE), and with nobody listening that ended the whole
// Huddle process. The programs here are small scripts in a temporary folder that is the whole PATH: no network, no real `gh` or `glab`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { channel } from 'node:diagnostics_channel';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ghRunner } from '../../lib/platform/github.mjs';
import { glabRunner } from '../../lib/platform/gitlab.mjs';

const POSIX = process.platform !== 'win32'; // the fake programs are shell scripts
/** Far more than a pipe holds, so the write is still going on when the program closes its input. */
const BIG = 'x'.repeat(4 * 1024 * 1024);
const CLOSE_INPUT = 'exec 0<&-';

/** Runs `fn(env)`: `env` has a PATH whose only program is `cli`, a shell script with these lines. With no `script` the program is missing. */
async function withProgram(cli, script, fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'huddle-early-exit-'));
  if (script) {
    writeFileSync(path.join(dir, cli), `#!/bin/sh\n${script.join('\n')}\n`);
    chmodSync(path.join(dir, cli), 0o755);
  }
  try { return await fn({ PATH: dir }); } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** The input of the next program started fails with «write EIO», which is not «the program closed its input». */
function breakNextInput() {
  const started = channel('child_process');
  const spoil = ({ process: child }) => {
    started.unsubscribe(spoil);
    setImmediate(() => child.stdin.destroy(Object.assign(new Error('write EIO'), { code: 'EIO' })));
  };
  started.subscribe(spoil);
}

for (const [cli, runner] of [['gh', ghRunner], ['glab', glabRunner]]) {
  const fake = (name, script, fn) => test(`[${cli}] ${name}`, { skip: !POSIX }, () => withProgram(cli, script, fn));

  fake('a program that ends well before it reads its input gives its output', [CLOSE_INPUT, 'echo done', 'exit 0'], async (env) => {
    assert.equal(await runner(['api', 'x'], { input: BIG, env }), 'done\n');
  });

  fake('a program that fails before it reads its input gives its own message and exit code', [CLOSE_INPUT, 'echo "HTTP 401: Bad credentials" >&2', 'exit 4'], async (env) => {
    await assert.rejects(() => runner(['api', 'x'], { input: BIG, env }), { message: `${cli} api x failed: HTTP 401: Bad credentials`, code: 4 });
  });

  fake('a program that closes its input and goes on is waited for', [CLOSE_INPUT, '/bin/sleep 0.3', 'echo late', 'exit 0'], async (env) => {
    assert.equal(await runner(['api', 'x'], { input: BIG, env }), 'late\n');
  });

  fake('a program that reads its input gets all of it', ['exec /bin/cat'], async (env) => {
    assert.equal(await runner(['api', 'x'], { input: BIG, env }) === BIG, true);
    assert.equal(await runner(['api', 'x'], { env }), '', 'no input is an empty input');
  });

  test(`[${cli}] a missing program is ENOENT, also with an input`, () => withProgram(cli, null, async (env) => {
    await assert.rejects(() => runner(['api', 'x'], { input: BIG, env }), (e) => {
      assert.equal(e.code, 'ENOENT');
      assert.match(e.message, new RegExp(`^${cli} api x failed: .*ENOENT`));
      return true;
    });
  }));

  fake('any other failure of the write is an error of the call, never an output', ['/bin/cat >/dev/null', 'echo done', 'exit 0'], async (env) => {
    breakNextInput();
    await assert.rejects(() => runner(['api', 'x'], { input: BIG, env }), { message: `${cli} api x failed: write EIO`, code: 'EIO' });
  });

  fake('the error of the program itself comes before a failure of the write', ['/bin/cat >/dev/null', 'echo "HTTP 500" >&2', 'exit 1'], async (env) => {
    breakNextInput();
    await assert.rejects(() => runner(['api', 'x'], { input: BIG, env }), { message: `${cli} api x failed: HTTP 500`, code: 1 });
  });
}
