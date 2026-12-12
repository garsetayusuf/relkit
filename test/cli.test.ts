import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseDotenv, repoFromRemote } from '../src/index.ts';

const cli = resolve('src/cli.ts');
const git = (c: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: c });

test('dry-run json reports next version', () => {
  const d = mkdtempSync(join(tmpdir(), 'relkit-cli-')); git(d, 'init', '-q');
  git(d, 'commit', '--allow-empty', '-m', 'chore: init'); git(d, 'tag', 'v1.3.2');
  git(d, 'commit', '--allow-empty', '-m', 'feat(auth): add OAuth login');
  const out = JSON.parse(execFileSync('node', ['--experimental-strip-types', cli, 'draft', '--dry-run', '--json'], { cwd: d, encoding: 'utf8' }));
  assert.equal(out.to, '1.4.0'); assert.match(out.notes, /add OAuth login/);
});
test('dotenv and remote parsing', () => {
  assert.deepEqual(parseDotenv('RELKIT_API_KEY="abc"\n# x\nA=1'), { RELKIT_API_KEY: 'abc', A: '1' });
  assert.equal(repoFromRemote('https://github.com/garsetayusuf/relkit.git'), 'garsetayusuf/relkit');
  assert.equal(repoFromRemote('git@github.com:a/b.git'), 'a/b');
});

test('init reads every piped answer and saves them', () => {
  const cfg = mkdtempSync(join(tmpdir(), 'relkit-cfg-'));
  const out = execFileSync('node', ['--experimental-strip-types', cli, 'init'], {
    encoding: 'utf8', input: 'key-1\nopenai\nmongodb://x\n\n', env: { ...process.env, XDG_CONFIG_HOME: cfg },
  });
  assert.match(out, /Saved to/);
  const saved = JSON.parse(readFileSync(join(cfg, 'relkit', 'config.json'), 'utf8'));
  assert.deepEqual(saved, { RELKIT_API_KEY: 'key-1', RELKIT_PROVIDER: 'openai', RELKIT_DB_URI: 'mongodb://x' });
});

test('help, version and unknown flags are handled without a stack trace', () => {
  const run = (...a: string[]) => { try { return { out: execFileSync('node', ['--experimental-strip-types', cli, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), code: 0 }; } catch (e: any) { return { out: String(e.stderr), code: e.status }; } };
  for (const a of [['--help'], ['-h'], ['help']]) assert.match(run(...a).out, /Usage: relkit/);
  assert.match(run('--version').out.trim(), /^\d+\.\d+\.\d+$/);
  const bad = run('--nope');
  assert.equal(bad.code, 1);
  assert.match(bad.out, /Run relkit --help/);
  assert.doesNotMatch(bad.out, /ERR_PARSE_ARGS|at /);
});
