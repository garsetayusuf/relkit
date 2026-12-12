import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fetchTags, lastVersionCommit, readCommits, latestTag, isGitRepo, currentVersion, detectVersionFiles } from '../src/index.ts';

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd });

function repo() {
  const d = mkdtempSync(join(tmpdir(), 'relkit-'));
  sh(d, 'init', '-q');
  return d;
}

test('reads commits since last tag', () => {
  const d = repo();
  sh(d, 'commit', '--allow-empty', '-m', 'feat: old');
  sh(d, 'tag', 'v1.3.2');
  sh(d, 'commit', '--allow-empty', '-m', 'fix: new', '-m', 'BREAKING CHANGE: x');
  assert.ok(isGitRepo(d));
  assert.equal(latestTag(d), 'v1.3.2');
  const c = readCommits(d, 'v1.3.2');
  assert.equal(c.length, 1);
  assert.equal(c[0].subject, 'fix: new');
  assert.match(c[0].body, /BREAKING CHANGE/);
  assert.deepEqual(currentVersion(d), { version: '1.3.2', source: 'tag v1.3.2' });
});

test('falls back to version file, flag wins', () => {
  const d = repo();
  writeFileSync(join(d, 'Cargo.toml'), '[package]\nname="a"\nversion = "0.4.1"\n');
  assert.deepEqual(detectVersionFiles(d), [{ version: '0.4.1', source: 'Cargo.toml' }]);
  assert.equal(currentVersion(d)?.version, '0.4.1');
  assert.equal(currentVersion(d, '0.0.0')?.version, '0.0.0');
});

test('versionFile choice selects among several files', () => {
  const d = repo();
  writeFileSync(join(d, 'package.json'), '{"version":"2.0.0"}');
  writeFileSync(join(d, 'composer.json'), '{"version":"1.5.0"}');
  assert.equal(currentVersion(d)?.version, '2.0.0');
  assert.equal(currentVersion(d, undefined, 'composer.json')?.version, '1.5.0');
});

test('no tags: range starts at the commit that set the file version', () => {
  const d = repo();
  sh(d, 'commit', '--allow-empty', '-m', 'feat: ancient');
  writeFileSync(join(d, 'package.json'), '{\n  "version": "1.2.0"\n}');
  sh(d, 'add', '.'); sh(d, 'commit', '-m', 'release: 1.2.0');
  sh(d, 'commit', '--allow-empty', '-m', 'fix: recent');
  const from = lastVersionCommit(d, 'package.json', '1.2.0');
  assert.ok(from);
  assert.deepEqual(readCommits(d, from).map((c) => c.subject), ['fix: recent']);
});

test('fetchTags brings in a tag that only exists on the remote', () => {
  const remote = repo();
  sh(remote, 'commit', '--allow-empty', '-m', 'feat: a'); sh(remote, 'tag', 'v1.0.0');
  const local = mkdtempSync(join(tmpdir(), 'relkit-clone-'));
  execFileSync('git', ['clone', '-q', '--no-tags', remote, local]);
  assert.equal(latestTag(local), null);
  fetchTags(local);
  assert.equal(latestTag(local), 'v1.0.0');
});
