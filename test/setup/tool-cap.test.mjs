// Issue #571, docs/design.md §24: `huddle limit <n>` raises the tool's own cap of subagents (Codex: config.toml, Claude Code: settings.json) to the chosen number.
// Those are the person's own files, so everything here works in a temporary folder: nothing reads or writes the real ~/.codex, ~/.claude or ~/.huddle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../../lib/cli/run.mjs';
import { claudeVersion, replaceFile } from '../../lib/cli/main.mjs';
import { codexCap, withCodexCap } from '../../lib/setup/codex-config.mjs';
import { claudeCap, raiseCap, readCap, withClaudeCap } from '../../lib/setup/tool-cap.mjs';

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'bin', 'huddle');
const KEY = 'max_concurrent_threads_per_session';
const ENV = 'CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS';
const GIB = 1024 ** 3;
const POSIX = process.platform !== 'win32';

function inTemp(fn) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'huddle-cap-')));
  const end = () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  let r;
  try { r = fn(dir); } catch (e) { end(); throw e; }
  return r instanceof Promise ? r.finally(end) : (end(), r);
}
const read = (file) => fs.readFileSync(file, 'utf8');
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const mode = (file) => fs.statSync(file).mode & 0o777;

/** A person with both tools; `cli` runs a command with the size of the machine and the shared folder faked, and the tools' files in `dir`. */
function person(dir, { tools = ['codex', 'claude'], memory = 16 * GIB, replace = replaceFile, version = () => '2.1.349', shared = path.join(dir, 'shared'), change = () => {} } = {}) {
  let asked = 0;
  const codex = path.join(dir, 'codex', 'config.toml');
  const claude = path.join(dir, 'claude', 'settings.json');
  const root = path.join(dir, 'repo');
  fs.mkdirSync(root, { recursive: true });
  const cli = async (...args) => {
    const out = [];
    const err = [];
    const ctx = {
      root, sharedDir: shared, hardware: () => ({ cores: 10, memory }),
      statfs: () => ({ bsize: 4096, blocks: 6e7, bavail: 3e7 }), loadAverage: () => [1], availableMemory: () => memory / 2,
      readFile: (p) => { try { return read(p); } catch { return null; } },
      writeFile: put, replaceFile: replace, removeFile: (p) => fs.rmSync(p, { force: true }), fileMtime: (p) => { try { return fs.statSync(p).mtimeMs; } catch { return null; } },
      createExclusive: (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); try { fs.writeFileSync(p, text, { flag: 'wx' }); return true; } catch (e) { if (e.code === 'EEXIST') return false; throw e; } },
      sleep: (ms) => new Promise((r) => { setTimeout(r, ms); }),
      capFiles: () => ({ codex: tools.includes('codex') ? codex : null, claude: tools.includes('claude') ? claude : null }),
      claudeVersion: () => { asked += 1; return version(); },
      createPlatform: () => { throw new Error('no platform here'); },
      out: (s) => out.push(s), err: (s) => err.push(s),
    };
    change(ctx);
    const code = await run(args, ctx);
    return { code, out: out.join('\n'), err: err.join('\n') };
  };
  return { codex, claude, root, asked: () => asked, cli, json: async (...args) => JSON.parse((await cli(...args, '--json')).out) };
}

// --- the text of config.toml ------------------------------------------------------------------------------------------------------------

test('Codex: only the number changes; comments, order, spacing and the other keys stay', () => {
  const before = `# my Codex\nmodel = "gpt-5.6"   # the good one\n\n[agents]\n# how many\n  ${KEY}   =  4  # was 3\nenabled = true\n\n[agents.reviewer]\ndescription = """\n[agents]\n${KEY} = 1\n"""\n\n[mcp_servers."a.b"]\nargs = [\n  "x", # one\n  'y',\n]\n`;
  assert.equal(codexCap(before), 4);
  assert.equal(withCodexCap(before, 8), before.replace('=  4  #', '=  8  #'));
});

test('Codex: the old name is raised where it is, and the new name is never added next to it', () => {
  const before = '[agents]\nmax_threads = 6\nmax_depth = 1\n';
  assert.equal(codexCap(before), 6);
  assert.equal(withCodexCap(before, 9), '[agents]\nmax_threads = 9\nmax_depth = 1\n');
  const both = `[agents]\nmax_threads = 2\n${KEY} = 3\n`;
  assert.equal(codexCap(both), 3, 'with both, the new one');
  assert.equal(withCodexCap(both, 9), `[agents]\nmax_threads = 2\n${KEY} = 9\n`);
});

test('Codex: where the key goes when it is not there, in every way to write the table', () => {
  for (const [before, after] of [
    ['', `[agents]\n${KEY} = 8\n`],
    ['# only a comment', `# only a comment\n\n[agents]\n${KEY} = 8\n`],
    ['model = "x"\n', `model = "x"\n\n[agents]\n${KEY} = 8\n`],
    ['[agents] # mine\nenabled = true\n[b]\nc = 1\n', `[agents] # mine\n${KEY} = 8\nenabled = true\n[b]\nc = 1\n`],
    ['[ "agents" ]', `[ "agents" ]\n${KEY} = 8\n`],
    ['[agents.reviewer]\ndescription = "r"\n', `[agents.reviewer]\ndescription = "r"\n\n[agents]\n${KEY} = 8\n`],
    ['agents.enabled = true\nmodel = "x"\n[b]\nc = 1\n', `agents.enabled = true\nagents.${KEY} = 8\nmodel = "x"\n[b]\nc = 1\n`],
    ['agents = { enabled = true }\n', `agents = { ${KEY} = 8, enabled = true }\n`],
    ['agents = {}\n', `agents = { ${KEY} = 8 }\n`],
    [`agents = { ${KEY} = 2 }\n`, `agents = { ${KEY} = 8 }\n`],
    [`agents.${KEY} = 2\n`, `agents.${KEY} = 8\n`],
    ['[other]\nmax_threads = 2\r\n', `[other]\nmax_threads = 2\r\n\r\n[agents]\r\n${KEY} = 8\r\n`],
    ['[a]\r\nb = 1\r\n[agents]\r\n', `[a]\r\nb = 1\r\n[agents]\r\n${KEY} = 8\r\n`],
  ]) {
    assert.equal(codexCap(before) === null || codexCap(before) === 2, true, before);
    assert.equal(withCodexCap(before, 8), after, JSON.stringify(before));
    assert.equal(codexCap(after), 8, after);
  }
});

test('Codex: TOML that is valid but unusual is read whole, and only its number changes', () => {
  const before = `"quoted key" = 'C:\\no\\escape'\nwhen = 2026-12-23T10:00:00Z\nday = 2026-12-23\nnumbers = [ 1_000, 0xff, -3.5e2, inf, [ true, false ], { a.b = 1 } ]\ntext = "say \\"[agents]\\" \\u00e9"\nraw = '''\n[agents]\n'''\n[[hooks.Stop]]\nname = "a"\n[[hooks.Stop]]\nname = "b"\n[hooks.Stop.more]\nx = 1\n[agents]\n${KEY} = 1_0\n`;
  assert.equal(codexCap(before), 10);
  assert.equal(withCodexCap(before, 20), before.replace('1_0\n', '20\n'));
});

test('Codex: an inline table over several lines, with comments or a comma at the end, which Codex accepts, is read and edited (Issue #579)', () => {
  for (const [before, after] of [
    ['agents = {\n  enabled = true,\n}\n', `agents = {\n  ${KEY} = 8,\n  enabled = true,\n}\n`],
    ['agents = {\r\n\tenabled = true # yes\r\n}\r\n', `agents = {\r\n\t${KEY} = 8,\r\n\tenabled = true # yes\r\n}\r\n`],
    ['agents = { enabled = true, }\n', `agents = { ${KEY} = 8, enabled = true, }\n`],
    ['agents = {enabled = true}\n', `agents = { ${KEY} = 8, enabled = true}\n`],
    ['agents = {\n  # none yet\n}\n', `agents = { ${KEY} = 8\n  # none yet\n}\n`],
    ['agents = { # mine\n  enabled = true }\n', `agents = { ${KEY} = 8, # mine\n  enabled = true }\n`],
    [`agents = {\n  enabled = true,\n  ${KEY} = 2, # few\n}\nmodel = "x"\n`, `agents = {\n  enabled = true,\n  ${KEY} = 8, # few\n}\nmodel = "x"\n`],
    ['x = { a = [\n 1,\n], b = {\n c = 1,\n}, }\n[agents]\n', `x = { a = [\n 1,\n], b = {\n c = 1,\n}, }\n[agents]\n${KEY} = 8\n`],
  ]) {
    assert.equal(withCodexCap(before, 8), after, JSON.stringify(before));
    assert.equal(codexCap(after), 8, after);
  }
  for (const text of ['agents = { , }\n', 'agents = { a = 1,, b = 2 }\n', 'agents = {\n  a = 1\n  b = 2\n}\n', 'agents = { a = 1,\n', 'agents = { a\n= 1 }\n']) assert.equal(withCodexCap(text, 8), null, JSON.stringify(text));
});

test('Codex: what is not valid TOML, or not a number there, is never edited', () => {
  for (const text of [
    '[agents\nmax_threads = 2\n', 'model = "x\n[agents]\n', 'model = x\n', 'model\n', '= 3\n', 'a = 1 b = 2\n', 'a = [1, 2\n', 'a = """x\n', "a = '''x\n", 'a = { b = 1\n', 'a = "\\q"\n',
    '[agents]\nmax_threads = 2\n[agents]\nenabled = true\n', '[agents]\nmax_threads = 2\nmax_threads = 3\n', 'agents = 3\n', 'agents = 3\n[agents.x]\na = 1\n', 'agents.enabled = true\n[agents]\n', '[[agents]]\nx = 1\n',
    `[agents]\n${KEY} = "4"\n`, `[agents]\n${KEY} = 4.5\n`, `<<<<<<< HEAD\n[agents]\n`, 'a = 01\n', 'a = 1\u0000\n',
  ]) {
    assert.equal(withCodexCap(text, 8), null, JSON.stringify(text));
  }
});

// --- the text of settings.json ----------------------------------------------------------------------------------------------------------

test('Claude Code: only the value changes, or one entry is added in the style of the file', () => {
  for (const [before, after] of [
    ['', `{\n  "env": {\n    "${ENV}": "100"\n  }\n}\n`],
    ['{}', `{\n  "env": {\n    "${ENV}": "100"\n  }\n}\n`],
    [`{\n  "b": [1,2,   3],\n  "env": {\n    "Z": "1",\n    "${ENV}": "10",\n    "A": "\\u00e9"\n  },\n  "a": 1\n}`, `{\n  "b": [1,2,   3],\n  "env": {\n    "Z": "1",\n    "${ENV}": "100",\n    "A": "\\u00e9"\n  },\n  "a": 1\n}`],
    [`{"env":{"${ENV}":10}}`, `{"env":{"${ENV}":"100"}}`],
    ['{\n    "env": {\n        "Z": "}{\\""\n    },\n    "a": 1\n}\n', `{\n    "env": {\n        "Z": "}{\\"",\n        "${ENV}": "100"\n    },\n    "a": 1\n}\n`],
    ['{\n\t"env": {},\n\t"a": 1\n}\n', `{\n\t"env": {\n\t\t"${ENV}": "100"\n\t},\n\t"a": 1\n}\n`],
    ['{\r\n  "a": 1\r\n}\r\n', `{\r\n  "a": 1,\r\n  "env": {\r\n    "${ENV}": "100"\r\n  }\r\n}\r\n`],
    ['{"a":{"env":{}}}', `{"a":{"env":{}},"env":{"${ENV}":"100"}}`],
  ]) {
    assert.equal(withClaudeCap(before, 100), after, JSON.stringify(before));
    assert.equal(claudeCap(after), 100);
  }
  assert.equal(claudeCap('{"env":{"A":"1"}}'), null);
  for (const ignored of ['"abc"', '"-3"', '"0"', '"1e3"', '""', 'null']) assert.equal(claudeCap(`{"env":{"${ENV}":${ignored}}}`), null, `Claude Code ignores ${ignored}`);
});

test('Claude Code: what is not a JSON object, or has an env that is not one, is never edited', () => {
  for (const text of ['{', '[]', '3', 'null', '{"a":1,}', '// mine\n{}', '{"env":null}', '{"env":[]}', '{"env":"x"}', '\ufeff{}']) assert.equal(withClaudeCap(text, 100), null, text);
});

// --- the files --------------------------------------------------------------------------------------------------------------------------

test('huddle limit <n> raises both, keeps a backup next to each file, and says what, where and from when', () => inTemp(async (dir) => {
  const p = person(dir);
  const toml = put(p.codex, `# mine\n[agents]\n${KEY} = 4\n`) && read(p.codex);
  const json = put(p.claude, `{\n  "model": "opus",\n  "env": {\n    "${ENV}": "5"\n  }\n}\n`) && read(p.claude);
  const { code, out } = await p.cli('limit', '8');
  assert.equal(code, 0);
  assert.equal(read(p.codex), toml.replace('= 4', '= 8'));
  assert.equal(read(p.claude), json.replace('"5"', '"8"'));
  assert.equal(read(`${p.codex}.huddle-backup`), toml);
  assert.equal(read(`${p.claude}.huddle-backup`), json);
  assert.deepEqual([fs.readdirSync(path.dirname(p.codex)).sort(), fs.readdirSync(path.dirname(p.claude)).sort()], [['config.toml', 'config.toml.huddle-backup'], ['settings.json', 'settings.json.huddle-backup']]);
  assert.match(out, /Codex: Huddle raised its own cap from 4 to 8 .*config\.toml.*all your projects.*new Codex chat/);
  assert.match(out, /Claude Code: Huddle raised its own cap from 5 to 8 .*settings\.json.*all your projects.*restart Claude Code/i);
  const again = await p.cli('limit', '8');
  assert.doesNotMatch(again.out, /raised/, 'nothing left to raise');
  assert.match(again.out, /Codex: its own cap is 8/);
  assert.equal(read(`${p.codex}.huddle-backup`), toml, 'nothing changed, so the backup is still the file as it was');
}));

test('it never lowers a value, and Claude Code is written only above its default of 64', () => inTemp(async (dir) => {
  const p = person(dir);
  put(p.codex, `[agents]\n${KEY} = 20\n`);
  await p.cli('limit', '8');
  assert.equal(read(p.codex), `[agents]\n${KEY} = 20\n`);
  assert.equal(fs.existsSync(p.claude), false, '8 is below the default of 64: nothing to raise');
  await p.cli('limit', '64');
  assert.equal(fs.existsSync(p.claude), false);
  assert.equal(codexCap(read(p.codex)), 64);
  await p.cli('limit', '65');
  assert.equal(claudeCap(read(p.claude)), 65);
  await p.cli('limit', '3');
  assert.deepEqual([codexCap(read(p.codex)), claudeCap(read(p.claude))], [65, 65]);
}));

test('huddle limit none writes 1000 in both, also with no files yet; a later number does not lower it', () => inTemp(async (dir) => {
  const p = person(dir);
  const { out } = await p.cli('limit', 'none');
  assert.equal(read(p.codex), `[agents]\n${KEY} = 1000\n`);
  assert.deepEqual(JSON.parse(read(p.claude)), { env: { [ENV]: '1000' } });
  assert.match(out, /Codex: Huddle set its own cap to 1000 \(it had none\)/);
  assert.equal(fs.existsSync(`${p.codex}.huddle-backup`), false, 'there was no file to keep');
  await p.cli('limit', '4');
  assert.deepEqual([codexCap(read(p.codex)), claudeCap(read(p.claude))], [1000, 1000]);
}));

test('only the tools installed here are touched, and only when a number is set', () => inTemp(async (dir) => {
  const none = person(dir, { tools: [] });
  assert.doesNotMatch((await none.cli('limit', 'none')).out, /own cap/);
  assert.equal((await none.json('limit')).caps, undefined);
  const one = person(dir, { tools: ['codex'] });
  await one.cli('limit', 'none');
  assert.deepEqual([fs.existsSync(one.codex), fs.existsSync(one.claude)], [true, false]);
  fs.rmSync(one.codex);
  for (const args of [['limit'], ['limit', 'reset'], ['limit', '--anyway'], ['limit', '--anyway', 'off'], ['limit', 'abc'], ['doctor']]) await one.cli(...args);
  assert.equal(fs.existsSync(one.codex), false);
  assert.doesNotMatch((await one.cli('limit', '--anyway')).out, /Codex/, 'it says nothing of the caps, so it reads no file of the tools');
}));

test('a file that cannot be read as TOML or JSON stays as it is, with no backup, and the exact line to add is shown', () => inTemp(async (dir) => {
  const p = person(dir);
  const latin = Buffer.from([0x23, 0x20, 0xe9, 0x0a]); // a comment that is not UTF-8: writing the file back would change it
  for (const [toml, json] of [['[agents\n', '{ "env": {'], [latin, latin]]) {
    put(p.codex, toml);
    put(p.claude, json);
    const { code, out } = await p.cli('limit', '100');
    assert.equal(code, 0, 'the number itself was saved');
    assert.deepEqual([fs.readFileSync(p.codex), fs.readFileSync(p.claude)], [Buffer.from(toml), Buffer.from(json)]);
    assert.match(out, new RegExp(`Codex: .*could not .*config\\.toml.*nothing in it changed.*\\[agents\\].*: ${KEY} = 100`));
    assert.match(out, new RegExp(`Claude Code: .*could not .*settings\\.json.*nothing in it changed.*"env".*: "${ENV}": "100"`));
    assert.deepEqual(fs.readdirSync(path.dirname(p.codex)), ['config.toml']);
    assert.match((await p.cli('limit')).out, /Codex: .*cannot be read/);
  }
  assert.equal((await p.json('limit')).limit, 100);
}));

test('the permissions stay, on the file and on the backup, whatever the umask', { skip: !POSIX }, () => inTemp((dir) => {
  const file = put(path.join(dir, 'config.toml'), 'token = "secret"\n');
  for (const bits of [0o600, 0o640, 0o664]) {
    fs.chmodSync(file, bits);
    const before = codexCap(read(file)) ?? 1;
    const old = process.umask(0o022);
    try { assert.equal(raiseCap('codex', file, before + 1, { replace: replaceFile }).raised, true); } finally { process.umask(old); }
    assert.deepEqual([mode(file), mode(`${file}.huddle-backup`)], [bits, bits]);
  }
}));

test('a new file with no permissions to copy is readable only by its owner', { skip: !POSIX }, () => inTemp((dir) => {
  const file = path.join(dir, 'new', 'settings.json');
  raiseCap('claude', file, 100, { replace: replaceFile });
  assert.equal(mode(file), 0o600);
}));

test('a settings file that is a link stays a link: the file it points to is changed, and the backup is next to the link', { skip: !POSIX }, () => inTemp(async (dir) => {
  const p = person(dir);
  const real = put(path.join(dir, 'dotfiles', 'settings.json'), `{"env":{"${ENV}":"5"}}`);
  fs.mkdirSync(path.dirname(p.claude), { recursive: true });
  fs.symlinkSync(path.join('..', 'dotfiles', 'settings.json'), p.claude);
  await p.cli('limit', '9');
  assert.equal(fs.lstatSync(p.claude).isSymbolicLink(), true);
  assert.equal(read(real), `{"env":{"${ENV}":"9"}}`);
  assert.equal(read(`${p.claude}.huddle-backup`), `{"env":{"${ENV}":"5"}}`);
  assert.deepEqual(fs.readdirSync(path.dirname(real)), ['settings.json']);
  fs.rmSync(real);
  assert.match((await p.cli('limit', '99')).out, /Claude Code: .*could not/, 'a link to nothing');
  assert.equal(fs.existsSync(real), false);
}));

test('a write that fails leaves the original whole and no temporary file, and the number is saved all the same', () => inTemp(async (dir) => {
  const text = `[agents]\n${KEY} = 4\n`;
  const failing = (file, body, options) => replaceFile(file, body, /config\.toml$/.test(file) ? { ...options, waitMs: 0, rename: () => { throw Object.assign(new Error('ENOSPC: /secret/path'), { code: 'ENOSPC' }); } } : options);
  const p = person(dir, { replace: failing });
  put(p.codex, text);
  const { code, out, err } = await p.cli('limit', '8');
  assert.deepEqual([code, err, read(p.codex)], [0, '', text]);
  assert.match(out, /Codex: .*could not .*the disk is full.*nothing in it changed/);
  assert.doesNotMatch(out, /ENOSPC/);
  assert.deepEqual(fs.readdirSync(path.dirname(p.codex)).filter((f) => /tmp/.test(f)), []);
  assert.equal((await p.json('limit')).limit, 8);
  // With no backup there is no change either.
  const noBackup = person(path.join(dir, 'two'), { replace: (file, ...rest) => { if (/backup$/.test(file)) throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); return replaceFile(file, ...rest); } });
  put(noBackup.codex, text);
  assert.match((await noBackup.cli('limit', '8')).out, /Codex: .*could not .*may not write/);
  assert.equal(read(noBackup.codex), text);
}));

test('a file the person made read-only is not replaced', { skip: !POSIX || process.getuid?.() === 0 }, () => inTemp(async (dir) => {
  const p = person(dir);
  put(p.codex, `[agents]\n${KEY} = 4\n`);
  fs.chmodSync(p.codex, 0o444);
  assert.match((await p.cli('limit', '8')).out, /Codex: .*could not .*may not write/);
  assert.equal(codexCap(read(p.codex)), 4);
}));

test('a change that the tool saves at the same moment is not lost', () => inTemp((dir) => {
  const file = put(path.join(dir, 'config.toml'), `[agents]\n${KEY} = 4\n`);
  let once = true;
  const replace = (to, ...rest) => { if (once && /backup$/.test(to)) { once = false; fs.appendFileSync(file, '\n[projects."/x"]\ntrust_level = "trusted"\n'); } return replaceFile(to, ...rest); };
  assert.equal(raiseCap('codex', file, 8, { replace }).raised, true);
  assert.equal(read(file), `[agents]\n${KEY} = 8\n\n[projects."/x"]\ntrust_level = "trusted"\n`);
  assert.equal(read(`${file}.huddle-backup`), `[agents]\n${KEY} = 4\n\n[projects."/x"]\ntrust_level = "trusted"\n`);
}));

test('of two changes at the same moment the higher number stays, also when the other one comes just before the file takes its place (Issue #579)', () => inTemp((dir) => {
  for (const [tool, name, text] of [['codex', 'config.toml', (n) => `[agents]\n${KEY} = ${n}\n`], ['claude', 'settings.json', (n) => `{"env":{"${ENV}":"${n}"}}`]]) {
    for (const moment of [/backup$/, /config\.toml$|settings\.json$/]) {
      const file = put(path.join(dir, name), text(4));
      let once = true;
      const other = (to) => { if (once && moment.test(to)) { once = false; put(file, text(20)); } };
      const replace = (to, body, options = {}) => replaceFile(to, body, { ...options, rename: (from, at) => { other(to); (options.rename ?? fs.renameSync)(from, at); } });
      const r = raiseCap(tool, file, 8, { replace });
      assert.equal(read(file), text(20), `${tool} ${moment}`);
      assert.deepEqual([r.cap, r.raised], [20, undefined]);
      assert.deepEqual(fs.readdirSync(dir).filter((f) => /tmp/.test(f)), []);
      put(file, text(4));
      once = true;
      assert.deepEqual([raiseCap(tool, file, 30, { replace }).from, read(file)], [20, text(30)], 'a higher number goes on, from the one that is there now');
    }
  }
}));

// --- the lock (Issue #586): the read and the write of a cap are one step for the other sessions ----------------------------------------------

const LOCK = 'tool-caps.lock';

test('a change that comes between the last look at the file and the write waits for it, so the higher number stays', () => inTemp(async (dir) => {
  const home = path.join(dir, 'home');
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^path$/i.test(k))), PATH: path.join(dir, 'no-commands'), HOME: home, USERPROFILE: home, CODEX_HOME: path.join(dir, 'codex'), CLAUDE_CONFIG_DIR: path.join(dir, 'claude'), CODEX_THREAD_ID: 'T1' };
  let other = null;
  const replace = (file, body, options = {}) => replaceFile(file, body, !/config\.toml$/.test(file) ? options : { ...options, rename: (from, to) => {
    options.rename(from, `${to}.checked`); // the last look at the file says that nobody changed it
    other = once(spawn(process.execPath, [BIN, 'limit', '20'], { cwd: dir, env, windowsHide: true, stdio: 'ignore' }), 'close');
    for (const until = Date.now() + 15000; Date.now() < until && !/20/.test(read(path.join(home, '.huddle', 'limit.json')));) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 700); // the other session saved its number and is at the cap
    fs.renameSync(`${to}.checked`, to);
  } });
  const p = person(dir, { tools: ['codex'], replace, shared: path.join(home, '.huddle') });
  put(p.codex, `[agents]\n${KEY} = 4\n`);
  assert.equal((await p.cli('limit', '8')).code, 0);
  assert.deepEqual((await other)[0], 0);
  assert.equal(codexCap(read(p.codex)), 20);
  assert.deepEqual(fs.readdirSync(path.join(home, '.huddle')), ['limit.json'], 'no lock is left');
}));

test('a lock that a killed run left is taken over; one that stays held, or cannot be made, never loses the number nor hangs the command', () => inTemp(async (dir) => {
  let slept = 0;
  const one = async (name, spoil, change = () => {}) => {
    slept = 0;
    const at = path.join(dir, name);
    const lock = path.join(at, 'shared', LOCK);
    const p = person(at, { tools: ['codex'], change: (ctx) => { ctx.sleep = async (ms) => { slept += ms; }; change(ctx); } });
    put(p.codex, `[agents]\n${KEY} = 4\n`);
    spoil(lock);
    const r = await p.cli('limit', '8');
    assert.equal(r.code, 0, name);
    assert.equal((await p.json('limit')).limit, 8, `${name}: the number is saved`);
    assert.equal(codexCap(read(p.codex)), 8, `${name}: the cap goes up`);
    return lock;
  };
  const dead = await one('dead', (lock) => put(lock, JSON.stringify({ pid: 99999999, at: Date.now() })));
  assert.deepEqual([slept, fs.existsSync(dead)], [0, false], 'its process is gone: no wait');
  const cut = await one('cut', (lock) => fs.utimesSync(put(lock, ''), new Date(0), new Date(0)));
  assert.deepEqual([slept, fs.existsSync(cut)], [0, false], 'killed before it wrote its name in it');
  // The clock of the holder is ahead, and its process lives: nothing says that it was left behind.
  const held = JSON.stringify({ pid: process.pid, at: Date.now() + 24 * 3600 * 1000 });
  assert.equal(read(await one('held', (lock) => put(lock, held))), held, 'the lock of another one is not removed');
  assert.ok(slept > 0 && slept <= 15000, `it waited ${slept} ms and went on`);
  await one('none', () => {}, (ctx) => { ctx.createExclusive = () => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); }; });
  await one('folder', (lock) => fs.mkdirSync(lock, { recursive: true }));
  assert.ok(slept <= 15000);
}));

test('only a choice of a number takes the lock', () => inTemp(async (dir) => {
  const taken = [];
  const p = person(dir, { change: (ctx) => { const make = ctx.createExclusive; ctx.createExclusive = (f, t) => { taken.push(path.basename(f)); return make(f, t); }; } });
  for (const args of [['limit'], ['doctor'], ['limit', 'reset'], ['limit', '--anyway']]) await p.cli(...args);
  assert.deepEqual(taken.filter((f) => f === LOCK), []);
  await p.cli('limit', '8');
  assert.deepEqual(taken.filter((f) => f === LOCK), [LOCK]);
}));

// --- what limit and doctor say ----------------------------------------------------------------------------------------------------------

test('huddle limit and huddle doctor show each cap, and say when one is below the number', () => inTemp(async (dir) => {
  const p = person(dir);
  await p.cli('limit', '8');
  for (const command of ['limit', 'doctor']) {
    const { out } = await p.cli(command);
    assert.match(out, /Codex( cap)?: its own cap is 8/, command);
    assert.match(out, /Claude Code( cap)?: its own cap is 64, the default/, command);
    assert.doesNotMatch(out, /below/, command);
  }
  put(p.codex, `[agents]\n${KEY} = 3\n`);
  put(p.claude, `{"env":{"${ENV}":"2"}}`);
  for (const command of ['limit', 'doctor']) {
    const { out } = await p.cli(command);
    assert.match(out, /Codex( cap)?: its own cap is 3, below the 8 of huddle limit, so no more than 3 run at once.*huddle limit 8/, command);
    assert.match(out, /Claude Code( cap)?: its own cap is 2, below the 8/, command);
  }
  assert.match((await p.cli('doctor')).out, /^⚠ Codex cap: /m);
  const { caps } = await p.json('limit');
  assert.deepEqual(caps.codex, { file: p.codex, cap: 3, below: true });
  put(p.codex, 'model = "x"\n');
  assert.match((await p.cli('limit')).out, /Codex: its own cap is not set, so Codex chooses the number, and it may be lower than 8.*huddle limit 8/);
  assert.deepEqual((await p.json('limit')).caps.codex, { file: p.codex, cap: null, below: false });
  await p.cli('limit', 'none');
  put(p.codex, `[agents]\n${KEY} = 500\n`);
  assert.match((await p.cli('limit')).out, /Codex: its own cap is 500, below the 1000 .*huddle limit none/);
}));

test('a cap that cannot be read says the real reason, and what to do about it (Issue #579)', () => inTemp(async (dir) => {
  const p = person(dir);
  const both = async () => [(await p.cli('limit')).out, (await p.cli('limit', '8')).out, (await p.cli('doctor')).out];
  const codexSays = async (text, why, line) => {
    put(p.codex, text);
    const [show, raise, doctor] = await both();
    for (const out of [show, raise, doctor]) { assert.match(out, why, text); assert.doesNotMatch(out, /as TOML/, text); }
    assert.match(show, /Codex: its own cap is not known/);
    assert.match(raise, /Codex: its own cap could not be raised to 8 .*nothing in it changed/);
    assert.match(raise, line);
    assert.equal(read(p.codex), text);
  };
  await codexSays(`[agents]\n${KEY} = "4"\n`, /its max_concurrent_threads_per_session is in quotes, so Codex does not read it as a number/, /The line there must be: max_concurrent_threads_per_session = 8/);
  await codexSays("[agents]\nmax_threads = '4'\n", /its max_threads is in quotes/, /The line there must be: max_threads = 8/);
  await codexSays(`[agents]\n${KEY} = 4.5\n`, /is not a whole number/, /The line there must be/);
  await codexSays('agents = 3\n', /its agents is not a table/, /could not be raised/);
  put(p.codex, '[broken\n');
  assert.match((await both())[0], /Codex: its own cap is not known: .*cannot be read as TOML/);
  put(p.claude, '{"env":[]}');
  for (const out of await both()) { assert.match(out, /its "env" is not a group of settings/); assert.doesNotMatch(out, /cannot be read as JSON/); }
  for (const file of [p.codex, p.claude]) { fs.rmSync(file); fs.mkdirSync(file); }
  for (const out of await both()) { assert.equal(out.match(/it is a folder, not a file/g).length, 2); assert.doesNotMatch(out, /as TOML|as JSON|line to add/); }
}));

test('a file with no permission to read says so', { skip: !POSIX || process.getuid?.() === 0 }, () => inTemp(async (dir) => {
  const p = person(dir, { tools: ['codex'] });
  put(p.codex, '[agents]\nmax_threads = 4\n');
  fs.chmodSync(p.codex, 0);
  for (const args of [['limit'], ['limit', '8'], ['doctor']]) {
    const { out } = await p.cli(...args);
    assert.match(out, /Huddle has no permission to read it/, args.join(' '));
    assert.doesNotMatch(out, /TOML/);
  }
}));

test("a project's .codex/config.toml below the number is said, by its file, and never changed", () => inTemp(async (dir) => {
  const p = person(dir);
  const file = put(path.join(p.root, '.codex', 'config.toml'), '[agents]\nmax_threads = 2\n');
  for (const args of [['limit', '8'], ['limit'], ['doctor']]) {
    assert.match((await p.cli(...args)).out, /This project.*: its \.codex\/config\.toml sets 2, below the 8/, args.join(' '));
  }
  assert.equal(read(file), '[agents]\nmax_threads = 2\n');
  assert.deepEqual((await p.json('limit')).caps.project, { file, cap: 2, below: true });
  for (const text of ['[agents]\nmax_threads = 9\n', 'model = "x"\n', '[broken\n']) {
    put(file, text);
    assert.doesNotMatch((await p.cli('limit')).out, /This project/, text);
  }
}));

test('--json says what was raised, what could not be, and the line to add', () => inTemp(async (dir) => {
  const p = person(dir);
  put(p.codex, `[agents]\n${KEY} = 4\n`);
  put(p.claude, '{');
  const { limit, caps } = await p.json('limit', '100');
  assert.equal(limit, 100);
  assert.deepEqual(caps.codex, { file: p.codex, cap: 100, below: false, raised: true, from: 4, backup: `${p.codex}.huddle-backup` });
  assert.deepEqual([caps.claude.cap, caps.claude.raised, caps.claude.add], [null, false, `"${ENV}": "100"`]);
  assert.equal(readCap('codex', path.join(dir, 'nowhere.toml')).cap, null);
}));

// --- the default of Claude Code (decision of the Coach on Issue #571) ----------------------------------------------------------------------

/** What `huddle limit <n>` leaves in a settings.json that sets no cap: the number, or null when nothing was written. */
const chosen = (dir, n, options) => {
  const p = person(fs.mkdtempSync(path.join(dir, 'p-')), { tools: ['claude'], ...options });
  return p.cli('limit', String(n)).then(({ code, out }) => { assert.equal(code, 0); return { cap: fs.existsSync(p.claude) ? claudeCap(read(p.claude)) : null, out, p }; });
};

test('with no cap in the file the number is written only above the default: 64, 32 with 4 GB of memory or less, 20 for an old version', () => inTemp(async (dir) => {
  const none = () => null;
  for (const [options, written] of [
    [{}, [65]],
    [{ version: () => '2.1.350' }, [65]],
    [{ version: none }, [65]],
    [{ version: () => { throw new Error('ETIMEDOUT'); } }, [65]],
    [{ version: () => 'who knows' }, [65]],
    [{ memory: 0 }, [65]],
    [{ memory: undefined }, [65]],
    [{ memory: 4 * GIB }, [33, 64, 65]],
    [{ memory: 3.8 * GIB, version: none }, [33, 64, 65]],
    [{ memory: 4 * GIB + 1 }, [65]],
    [{ version: () => '2.1.348' }, [21, 32, 33, 64, 65]],
    [{ version: () => '1.9.999', memory: 2 * GIB }, [21, 32, 33, 64, 65]],
  ]) {
    for (const n of [20, 21, 32, 33, 64, 65]) {
      const { cap } = await chosen(dir, n, 'memory' in options ? { ...options, memory: options.memory ?? NaN } : options);
      assert.equal(cap, written.includes(n) ? n : null, `${n} with ${options.version?.toString()} and ${options.memory}`);
    }
  }
}));

test('a value in the file follows its own rule, and the version is not asked', () => inTemp(async (dir) => {
  const p = person(dir, { version: () => '2.1.348', memory: 4 * GIB });
  for (const [set, n, after] of [[50, 40, 50], [30, 40, 40], [10, 12, 12]]) {
    put(p.claude, `{"env":{"${ENV}":"${set}"}}`);
    await p.cli('limit', String(n));
    await p.cli('limit');
    await p.cli('doctor');
    assert.equal(claudeCap(read(p.claude)), after);
  }
  assert.equal(p.asked(), 0);
}));

test('the version is asked only when it can change the answer: no cap in the file and a number above 20', () => inTemp(async (dir) => {
  const p = person(dir);
  await p.cli('limit', '20');
  for (const args of [['limit'], ['doctor'], ['limit', 'reset'], ['limit'], ['limit', '--anyway']]) await p.cli(...args);
  assert.equal(p.asked(), 0);
  await p.cli('limit', '21');
  assert.equal(p.asked(), 1);
  await p.cli('limit');
  assert.equal(p.asked(), 2);
  await p.cli('limit', '65');
  assert.equal(p.asked(), 2, 'above every default: it is written whatever the version');
  const other = person(path.join(dir, 'other'), { tools: ['codex'] });
  await other.cli('limit', '40');
  assert.equal(other.asked(), 0, 'no Claude Code here');
}));

test('the text says the default that applies, and that updating an old Claude Code also fixes it when it does', () => inTemp(async (dir) => {
  const say = async (n, options) => { // the number is there already and nobody raised the cap: the file was written by hand, or on another version
    const p = person(fs.mkdtempSync(path.join(dir, 'p-')), { tools: ['claude'], ...options });
    put(path.join(path.dirname(path.dirname(p.claude)), 'shared', 'limit.json'), JSON.stringify({ limit: n }));
    return { ...p, out: (await p.cli('limit')).out };
  };
  assert.match((await say(40)).out, /Claude Code: its own cap is 64, the default\./);
  assert.match((await say(30, { memory: 4 * GIB })).out, /Claude Code: its own cap is 32, the default on this computer\./);
  assert.match((await say(40, { memory: 4 * GIB })).out, /its own cap is 32, the default on this computer, below the 40 of huddle limit, so no more than 32 run at once.*huddle limit 40/);
  const old = await say(40, { version: () => '2.1.348' });
  assert.match(old.out, /Claude Code: its own cap is not set, and version 2\.1\.348 may allow only 20 at once, below the 40 of huddle limit\. To raise it: huddle limit 40\. Updating Claude Code also fixes it\./);
  assert.match((await old.cli('doctor')).out, /^⚠ Claude Code cap: .*may allow only 20/m);
  const { file, ...rest } = (await old.json('limit')).caps.claude;
  assert.deepEqual(rest, { cap: 20, standard: true, version: '2.1.348', updating: true, below: true });
  for (const options of [{}, { memory: 4 * GIB }]) assert.doesNotMatch((await say(options.memory ? 40 : 100, { ...options, version: () => '2.1.348' })).out, /Updating/, 'a new version would not be enough');
  const raised = await chosen(dir, 40, { version: () => '2.1.348' });
  assert.match(raised.out, /Huddle set its own cap to 40 \(it had none, and version 2\.1\.348 may allow only 20; updating Claude Code also fixes that\) in /);
}));

test('claude --version: no shell, a time limit, no output of its own; anything but a version is null', () => {
  const asked = [];
  const says = (r) => claudeVersion({ run: (...args) => { asked.push(args); if (r instanceof Error) throw r; return r; } });
  const ok = (stdout) => ({ status: 0, stdout });
  for (const [r, version] of [
    [ok('2.1.348 (Claude Code)\n'), '2.1.348'], [ok('2.1.349\n'), '2.1.349'], [ok('10.0.1 (Claude Code)'), '10.0.1'],
    [ok(''), null], [ok(undefined), null], [ok('Welcome! Please log in'), null], [ok('node v22.1.0'), null], [ok('2.1'), null], [ok('2.1.3.4'), null], [ok('99999999999999999999.1.1'), null],
    [{ status: 1, stdout: '2.1.348' }, null], [{ status: null, signal: 'SIGKILL', error: Object.assign(new Error('x'), { code: 'ETIMEDOUT' }), stdout: '2.1.348' }, null],
    [{ status: null, error: Object.assign(new Error('x'), { code: 'ENOENT' }) }, null], [new Error('boom'), null], [undefined, null],
  ]) assert.equal(says(r), version, JSON.stringify(r));
  const [command, args, options] = asked[0];
  assert.deepEqual([command, args, Boolean(options.shell)], ['claude', ['--version'], false]);
  assert.ok(options.timeout > 0 && options.timeout <= 5000);
  assert.equal(options.env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC, '1');
});

test('a claude command that hangs is stopped at the time limit', { skip: !POSIX }, () => inTemp((dir) => {
  const command = put(path.join(dir, 'claude'), '#!/bin/sh\ntrap "" TERM\necho 2.1.348\n/bin/sleep 5\n');
  fs.chmodSync(command, 0o755);
  const started = Date.now();
  assert.equal(claudeVersion({ command, timeoutMs: 200 }), null);
  assert.ok(Date.now() - started < 4000, 'also when a process it started keeps its output open');
}));

test('the real command finds the files by CODEX_HOME and CLAUDE_CONFIG_DIR, and by the home folder without them', () => inTemp((dir) => {
  const huddle = (home, env, ...args) => {
    const clean = { ...process.env };
    for (const key of Object.keys(clean)) if (/^(path|codex_home|claude_config_dir)$/i.test(key)) delete clean[key];
    Object.assign(clean, { PATH: bin, HOME: home, USERPROFILE: home, CLAUDECODE: '1', CODEX_THREAD_ID: 'T1', ...env });
    const r = spawnSync(process.execPath, [BIN, 'limit', ...args], { cwd: home, env: clean, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  const one = path.join(dir, 'one');
  const bin = path.join(dir, 'bin'); // the only commands it can find: the real claude and codex never run
  const two = path.join(dir, 'two');
  for (const d of [one, two]) fs.mkdirSync(d);
  huddle(one, {}, '100');
  assert.deepEqual([codexCap(read(path.join(one, '.codex', 'config.toml'))), claudeCap(read(path.join(one, '.claude', 'settings.json')))], [100, 100]);
  assert.doesNotMatch(huddle(one, {}), /This project/, 'run from the home folder, its own file is not a project');
  huddle(two, { CODEX_HOME: path.join(dir, 'cx'), CLAUDE_CONFIG_DIR: path.join(dir, 'cc') }, '200');
  assert.deepEqual([codexCap(read(path.join(dir, 'cx', 'config.toml'))), claudeCap(read(path.join(dir, 'cc', 'settings.json')))], [200, 200]);
  assert.deepEqual(fs.readdirSync(two), ['.huddle'], 'nothing in the home folder but the number');
  if (!POSIX) return;
  fs.chmodSync(put(path.join(bin, 'claude'), '#!/bin/sh\necho "2.1.348 (Claude Code)"\n'), 0o755);
  const three = path.join(dir, 'three');
  fs.mkdirSync(three);
  assert.match(huddle(three, {}, '40'), /version 2\.1\.348 may allow only 20/);
  assert.equal(claudeCap(read(path.join(three, '.claude', 'settings.json'))), 40);
}));
