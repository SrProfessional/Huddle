// Issue #579, docs/design.md §25: Codex skips a startup hook that nobody trusted without a word, so the doctor says whether Huddle's is trusted and how to do it.
// Codex keeps that trust in its config.toml. Here everything is a temporary folder: nothing reads or writes the real one, and no `codex` command runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../../lib/cli/run.mjs';
import { harness } from './harness.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const POSIX = process.platform !== 'win32';
const KEY = 'huddle@huddle:hooks/hooks.json:session_start:0:0';
/** What Codex 0.180.0-alpha.5 itself answered (`hooks/list` of its app server) for the plugin that `person` installs below. */
const HOOK = 'sha256:7ebf8017daf42a8a0bd26778279dadef5de814dace3e8f4a9ddf98a3d53fbb77';
const CONTENT_POSIX = 'sha256:b4455c458ee201a5ecbedb7d22ae9cc39e02ae0f53d5fc58365acfa782ebd4c3';
/**
 * The same files on Windows (Issue #599). Codex hashes the name of each file as the system writes it (`relative_path.as_os_str().as_encoded_bytes()` in its
 * plugin_fingerprint.rs, tag rust-v0.180.0), so `lib\\a.txt` there: another hash. It was calculated from that source, not answered by a Codex on Windows, with a
 * program that is not Huddle's and that gives CONTENT_POSIX for the names with `/`.
 */
const CONTENT_WINDOWS = 'sha256:e13440a9ce9807cc2d0b40447eef7f788e892990845f8502c92d841daa5edda5';
const CONTENT = POSIX ? CONTENT_POSIX : CONTENT_WINDOWS;
const OTHER = `sha256:${'0'.repeat(64)}`;
const HOOKS = `{
  "hooks": {
    "SessionStart": [
      {
        "matcher": "startup|resume|clear",
        "hooks": [
          {
            "type": "command",
            "command": "node \\"\${CLAUDE_PLUGIN_ROOT}/bin/huddle\\" hook",
            "timeout": 45
          }
        ]
      }
    ]
  }
}
`;
const FILES = {
  '.claude-plugin/marketplace.json': '{"name":"huddle","owner":{"name":"x"},"plugins":[{"name":"huddle","source":"./","description":"d"}]}\n',
  '.claude-plugin/plugin.json': '{"name":"huddle","version":"9.9.9"}',
  'hooks/hooks.json': HOOKS, 'lib/B.txt': 'a\n', 'lib/a.txt': 'b\n', 'lib/sub/\u00e9.txt': 'x', 'lib/__pycache__/x.pyc': 'z', 'bin/huddle': 'run\n', 'lib.txt': 'c',
};
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const trusted = (hook = HOOK, content = CONTENT) => `model = "x"\n\n[hooks.state."${KEY}"]\ntrusted_hash = "${hook}"\n${content ? `trusted_content_hash = "${content}"\n` : ''}`;

async function inTemp(fn) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'huddle-trust-')));
  try { return await fn(dir); } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
}

/** A computer with Codex and Huddle in it; `doctor` gives all the lines, `line` the one of the hook. */
function person(dir, { config, version = '9.9.9', state = { codex: '/usr/local/bin/codex', installed: true }, tool = 'claude', platform = 'darwin', project, main = null } = {}) {
  const root = path.join(dir, 'repo');
  if (project !== undefined) put(path.join(root, '.codex', 'config.toml'), project);
  const home = path.join(dir, 'codex');
  const plugin = path.join(home, 'plugins', 'cache', 'huddle', 'huddle', version);
  for (const [name, text] of Object.entries(FILES)) put(path.join(plugin, name), text);
  const file = path.join(home, 'config.toml');
  if (config !== undefined) put(file, config);
  const doctor = async () => {
    const h = harness();
    Object.assign(h.ctx, { tool, platform, codexState: () => state, capFiles: () => ({ codex: state.codex || tool === 'codex' ? file : null, claude: null }) });
    if (project !== undefined) {
      const { readFile } = h.ctx;
      const git = h.ctx.git;
      Object.assign(h.ctx, { root, readFile: (f) => readFile(f.replace(root, harness().ctx.root)) });
      if (main) h.ctx.git = (a, o) => (a[0] === 'worktree' && a[1] === 'list' ? `worktree ${main}\nHEAD x\nbranch refs/heads/main\n\nworktree ${root}\nHEAD x\nbranch refs/heads/i\n` : git(a, o));
    }
    await run(['doctor'], h.ctx);
    return h.text();
  };
  return { home, plugin, file, root, doctor, line: async () => /^.*codex hook: .*$/m.exec(await doctor())?.[0] ?? null };
}
const HOW = /Open a terminal in this project and run codex --no-daemon\. If it says «Hooks need review», choose Review hooks; if not, type \/hooks\. Go to SessionStart and press Enter\. Go to the hook whose Source is «Plugin - huddle@huddle» and press t \(the last line of that screen shows the key: «t trust»\)\. Then press Esc until the list closes, type \/exit and open a new Codex chat\.$/;
/** Everything under a folder, to see that nothing was written. */
const snapshot = (dir) => fs.readdirSync(dir, { recursive: true }).sort().map((name) => { const s = fs.statSync(path.join(dir, name)); return [name, s.size, s.mtimeMs]; });

test('the trust for the Huddle installed now is said, right after the line that says Huddle is installed', () => inTemp(async (dir) => {
  const p = person(dir, { config: trusted() });
  assert.match(await p.doctor(), /\n✔ codex: Huddle is installed in Codex too\n✔ codex hook: Huddle's startup hook is trusted in Codex, for the Huddle installed now\. After an update of Huddle, Codex asks for it again\n/);
  put(p.file, `[hooks.state]\n"${KEY}" = { trusted_hash = '${HOOK}', enabled = true, trusted_content_hash = "${CONTENT}", }\n`);
  assert.match(await p.line(), /^✔/, 'however the table is written');
  put(path.join(p.plugin, 'lib', '__pycache__', 'y.pyc'), 'new');
  assert.match(await p.line(), /^✔/, 'Codex does not count these files');
}));

test('with no trust it says that Codex skips the hook without a word, that it is once, and how, in plain words', () => inTemp(async (dir) => {
  for (const config of [undefined, '', 'model = "x"\n', `[hooks.state."other@other:hooks/hooks.json:session_start:0:0"]\ntrusted_hash = "${HOOK}"\n`, `[hooks.state."${KEY}"]\nenabled = true\n`]) {
    const line = await person(fs.mkdtempSync(path.join(dir, 'p-')), { config }).line();
    assert.match(line, /^⚠ codex hook: Codex does not start Huddle yet: you must trust Huddle's startup hook once, and until then Codex skips it without telling you\. /, String(config));
    assert.match(line, HOW);
  }
}));

test('a trust given to another version of the hook or of Huddle is never shown as given', () => inTemp(async (dir) => {
  const p = person(dir, { config: trusted() });
  const changed = async (what) => {
    const line = await p.line();
    assert.match(line, /^⚠ codex hook: the trust that Codex has for Huddle's startup hook does not match the Huddle installed now, as after an update, so Codex may skip the hook without telling you until you trust it again\. /, what);
    assert.match(line, HOW);
  };
  for (const [hook, content] of [[OTHER, CONTENT], [HOOK, OTHER], [OTHER, null]]) { put(p.file, trusted(hook, content)); await changed(`${hook} ${content}`); }
  put(p.file, trusted());
  put(path.join(p.plugin, 'bin', 'huddle'), 'ran\n');
  await changed('a file of the plugin changed');
  put(path.join(p.plugin, 'bin', 'huddle'), 'run\n');
  assert.match(await p.line(), /^✔/);
  put(path.join(p.plugin, 'hooks', 'hooks.json'), HOOKS.replace('|clear', ''));
  await changed('the hook changed');
  put(path.join(p.plugin, 'hooks', 'hooks.json'), HOOKS);
  for (const [name, text] of Object.entries(FILES)) put(path.join(path.dirname(p.plugin), '9.10.0', name), `${text} `);
  await changed('Codex runs the newest version it has');
}));

test('a trust from a Codex that did not look at the files of the plugin', () => inTemp(async (dir) => {
  const p = person(dir, { config: trusted(HOOK, null) });
  assert.match(await p.line(), /^✔/, 'both an old and a new Codex accept it');
  const id = createHash('sha256');
  for (const part of [p.file, 'huddle@huddle']) { const size = Buffer.alloc(8); size.writeBigUInt64LE(BigInt(Buffer.byteLength(part))); id.update(size).update(part); }
  const baseline = put(path.join(p.home, '.hook-trust', id.digest('hex')), CONTENT);
  assert.match(await p.line(), /^✔/);
  put(baseline, OTHER);
  assert.match(await p.line(), /^⚠ codex hook: the trust that Codex has .* does not match/);
  fs.renameSync(baseline, `${baseline.slice(0, -4)}0000`);
  assert.match(await p.line(), /^⚠ codex hook: Huddle could not check/, 'a record that may be this one under another path');
}));

test('a hook that was turned off is said', () => inTemp(async (dir) => {
  const line = await person(dir, { config: `${trusted()}enabled = false\n` }).line();
  assert.match(line, /^⚠ codex hook: Huddle's startup hook is turned off in Codex, so Huddle does not start there\. Open a terminal in this project and run codex --no-daemon\. .*Go to the hook whose Source is «Plugin - huddle@huddle» and press the space bar to turn it on \(the last line of that screen says «toggle»\)\. Then press Esc until the list closes, type \/exit/);
}));

// --- Codex has its hooks, its plugins or Huddle's plugin turned off (Issue #586): the trust is of no use then ------------------------------------

const ON = 'enabled = true\n';
const PLUGIN = '[plugins."huddle@huddle"]\n';
const OFF = [
  ['its hooks', '[features]\nhooks = false\n', /^⚠ codex hook: Codex has its hooks turned off \(hooks = false under \[features\] in .*config\.toml\), so Huddle does not start there\. /],
  ['its hooks, by the older name', '[features]\ncodex_hooks = false\n', /has its hooks turned off \(codex_hooks = false/],
  ['its hooks, in one line', 'features = { hooks = false }\n', /has its hooks turned off/],
  ['its hooks, by the newer name when both are there', '[features]\ncodex_hooks = true\nhooks = false\n', /has its hooks turned off \(hooks = false/],
  ['all its plugins', '[features]\nplugins = false\n', /^⚠ codex hook: Codex has its plugins turned off \(plugins = false under \[features\]/],
  ['the plugin of Huddle', `${PLUGIN}enabled = false\n`, /^⚠ codex hook: Codex has the Huddle plugin turned off \(enabled = false under \[plugins\."huddle@huddle"\] in /],
];
const top = (config, more) => (/^\[/.test(config) ? `${more}\n${config}` : `${config}\n${more}`); // a key with no table goes first

test('hooks or plugins turned off in Codex are said, with why and what to change, also when the hook is trusted', () => inTemp(async (dir) => {
  for (const [what, config, says] of OFF) {
    for (const more of [trusted(), 'model = "x"\n']) {
      const p = person(fs.mkdtempSync(path.join(dir, 'p-')), { config: top(config, more) });
      const before = snapshot(p.home);
      const line = await p.line();
      assert.match(line, says, what);
      assert.match(line, /To turn (it|them) on, change that to true and open a new Codex chat\. Then run huddle doctor again/, what);
      assert.doesNotMatch(await p.doctor(), /✔ codex hook/, what);
      assert.deepEqual(snapshot(p.home), before, 'nothing is written');
    }
  }
}));

test('hooks and plugins that are on, or that nobody set, change nothing', () => inTemp(async (dir) => {
  for (const config of ['[features]\nhooks = true\nplugins = true\n', '[features]\ncodex_hooks = false\nhooks = true\n', '[features]\nplugin_hooks = false\n', `${PLUGIN}${ON}`, PLUGIN, '[plugins."other@other"]\nenabled = false\n']) {
    assert.match(await person(fs.mkdtempSync(path.join(dir, 'p-')), { config: `${trusted()}\n${config}` }).line(), /^✔/, config);
  }
}));

test('the config of a project counts only when Codex trusts the project, and then it wins', () => inTemp(async (dir) => {
  const line = async (user, project, { level = 'trusted', at = (p) => p.root, main } = {}) => {
    const own = fs.mkdtempSync(path.join(dir, 'p-'));
    const where = main ? path.join(own, 'main') : at({ root: path.join(own, 'repo') });
    return person(own, { config: `${trusted()}\n${user}\n${level ? `[projects.${JSON.stringify(where)}]\ntrust_level = "${level}"\n` : ''}`, project, main: main ? where : null }).line();
  };
  const off = `${PLUGIN}enabled = false\n`;
  const on = `${PLUGIN}${ON}`;
  assert.match(await line(off, on), /^✔/, 'on only in this project, which is what huddle-setup writes');
  assert.match(await line(off, on, { main: true }), /^✔/, 'a worktree of a project that is trusted');
  assert.match(await line(off, on, { level: null }), /the Huddle plugin turned off/, 'Codex does not read the config of this project');
  assert.match(await line(off, on, { level: 'untrusted' }), /the Huddle plugin turned off/);
  assert.match(await line(on, '[features]\nhooks = false\n'), /has its hooks turned off \(hooks = false under \[features\] in \.codex\/config\.toml of this project\)/);
  assert.match(await line(on, '[features]\nhooks = false\n', { level: null }), /^✔/);
  assert.match(await line(on, '[broken\n'), /^⚠ codex hook: Huddle could not check .*\.codex\/config\.toml of this project: it cannot be read as TOML/);
  assert.match(await line(on, '[broken\n', { level: null }), /^✔/);
}));

test('when the trust cannot be read the line says so and why, and never that all is well', () => inTemp(async (dir) => {
  const cases = [
    [/config\.toml of Codex: it cannot be read as TOML/, (p) => put(p.file, '[broken\n')],
    [/config\.toml of Codex: it is a folder, not a file/, (p) => fs.mkdirSync(p.file)],
    [/Codex wrote it in a way this Huddle does not know/, (p) => put(p.file, trusted('v2:abc'))],
    [/Codex wrote it in a way this Huddle does not know/, (p) => put(p.file, trusted(HOOK, 'v2:abc'))],
    [/the installed plugin could not be read/, (p) => { put(p.file, trusted()); fs.rmSync(path.join(p.plugin, 'hooks'), { recursive: true }); }],
    [/the installed plugin could not be read/, (p) => { put(p.file, trusted()); put(path.join(p.plugin, 'hooks', 'hooks.json'), '{'); }],
    [/the installed plugin could not be read/, (p) => { put(p.file, trusted()); fs.rmSync(path.dirname(p.plugin), { recursive: true }); }],
    [/the installed plugin could not be read/, (p) => { put(p.file, trusted()); put(path.join(p.plugin, 'hooks', 'hooks.json'), HOOKS.replace('"timeout"', '"brandNew": 1, "timeout"')); }],
  ];
  if (POSIX) cases.push([/the installed plugin could not be read/, (p) => { put(p.file, trusted()); fs.symlinkSync('lib', path.join(p.plugin, 'link')); }]);
  if (POSIX && process.getuid?.() !== 0) cases.push([/Huddle has no permission to read it/, (p) => fs.chmodSync(put(p.file, trusted()), 0)]);
  for (const [why, spoil] of cases) {
    const p = person(fs.mkdtempSync(path.join(dir, 'p-')));
    spoil(p);
    const line = await p.line();
    assert.match(line, /^⚠ codex hook: Huddle could not check whether you trusted its startup hook in Codex \(.*\)\. Codex needs that once, and skips the hook without telling you until it has it\. To make sure: Open/);
    assert.match(line, why);
    assert.match(line, HOW);
    assert.doesNotMatch(await p.doctor(), /✔ codex hook/);
  }
  const h = harness();
  h.ctx.codexState = () => ({ codex: '/x/codex', installed: true });
  await run(['doctor'], h.ctx);
  assert.match(h.text(), /⚠ codex hook: Huddle could not check/, 'nobody said where the settings of Codex are');
}));

test("the hook that Huddle ships is one whose trust can be read", () => inTemp(async (dir) => {
  const p = person(dir, { config: trusted() });
  fs.copyFileSync(path.join(ROOT, 'hooks', 'hooks.json'), path.join(p.plugin, 'hooks', 'hooks.json'));
  assert.doesNotMatch(await p.line(), /could not check/);
}));

test('Huddle only reads: nothing under the folder of Codex changes, and no line speaks of a way around the trust', () => inTemp(async (dir) => {
  for (const config of [undefined, '', trusted(), trusted(OTHER), trusted(HOOK, null), '[broken\n', `${trusted()}enabled = false\n`]) {
    const p = person(fs.mkdtempSync(path.join(dir, 'p-')), { config });
    const before = snapshot(p.home);
    assert.doesNotMatch(await p.doctor(), /bypass|dangerously|skip-|trusted_hash|hooks\.state/i);
    assert.deepEqual(snapshot(p.home), before);
  }
  for (const file of ['lib/cli/run.mjs', 'lib/setup/codex-config.mjs', 'skills/huddle-setup/SKILL.md', 'skills/huddle-team/SKILL.md']) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, file), 'utf8'), /bypass-hook-trust/, file);
}));

test('with no Codex on the computer, or no Huddle in it, there is no line about the hook', () => inTemp(async (dir) => {
  assert.doesNotMatch(await person(path.join(dir, 'a'), { config: trusted(), state: { codex: null, installed: false } }).doctor(), /codex/i);
  const missing = await person(path.join(dir, 'b'), { config: trusted(), state: { codex: '/x/codex', installed: false } }).doctor();
  assert.match(missing, /⚠ codex: Codex is on this machine but Huddle is not installed in it/);
  assert.doesNotMatch(missing, /codex hook/);
}));

test('a session of Codex has the line also when its command is not found; the steps name the program of the VS Code extension', () => inTemp(async (dir) => {
  assert.match(await person(path.join(dir, 'a'), { tool: 'codex', state: { codex: null, installed: false } }).line(), /^⚠ codex hook: .*must trust/);
  const codex = '/home/x/.vscode/extensions/openai.chatgpt-1.2.3/bin/linux-x64/codex';
  assert.match(await person(path.join(dir, 'b'), { state: { codex, installed: true } }).line(), new RegExp(`run "${codex}" --no-daemon\\.`));
  assert.match(await person(path.join(dir, 'c'), { state: { codex, installed: true }, platform: 'win32' }).line(), new RegExp(`run & "${codex}" --no-daemon\\.`));
}));

test('the real command finds the folder by CODEX_HOME, runs no codex and writes nothing there', { skip: !POSIX }, () => inTemp((dir) => {
  const p = person(dir, { config: trusted() });
  const bin = path.join(dir, 'bin');
  const ran = path.join(dir, 'ran');
  for (const name of ['codex', 'claude', 'gh', 'glab']) fs.chmodSync(put(path.join(bin, name), `#!/bin/sh\n[ ${name} = codex ] && echo ran >> "${ran}"\nexit 1\n`), 0o755);
  const repo = path.join(dir, 'repo');
  const home = path.join(dir, 'home');
  fs.mkdirSync(home);
  put(path.join(repo, 'huddle.json'), harness().huddleJson());
  const env = { PATH: `${bin}:/usr/bin:/bin`, HOME: home, CODEX_HOME: p.home, CLAUDE_CONFIG_DIR: path.join(home, '.claude'), TMPDIR: dir };
  const before = snapshot(p.home);
  const doctor = () => spawnSync(process.execPath, ['--import', "data:text/javascript,globalThis.fetch=async()=>{throw new Error('no network in a test')}", path.join(ROOT, 'bin', 'huddle'), 'doctor'], { cwd: repo, env, encoding: 'utf8', timeout: 60000 }).stdout;
  assert.match(doctor(), /✔ codex: Huddle is installed in Codex too\n✔ codex hook: /);
  assert.deepEqual(snapshot(p.home), before);
  put(p.file, 'model = "x"\n');
  assert.match(doctor(), /⚠ codex hook: Codex does not start Huddle yet/);
  assert.equal(fs.existsSync(ran), false);
}));
