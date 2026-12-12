import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { initialState, reduce, render, parseKeys, buildRows, type Key, type State } from '../src/tui.ts';
import { maskValue, resolveSettingKey } from '../src/config.ts';

const rows = () => {
  process.env.XDG_CONFIG_HOME = mkdtempSync(join(tmpdir(), 'relkit-tui-'));
  return buildRows(mkdtempSync(join(tmpdir(), 'relkit-cwd-')));
};
const press = (s: State, ...keys: Key[]) => keys.reduce((acc, k) => { const r = reduce(acc.state, k); return { state: r.state, effect: r.effect ?? acc.effect }; }, { state: s, effect: undefined as ReturnType<typeof reduce>['effect'] });
const text = (t: string): Key => ({ name: 'text', text: t });

test('arrow keys wrap around the list', () => {
  const s = initialState(rows());
  assert.equal(press(s, { name: 'up' }).state.index, s.rows.length - 1);
  assert.equal(press(s, { name: 'down' }).state.index, 1);
});

test('provider opens a chooser and saves the picked option', () => {
  const r = press(initialState(rows()), { name: 'enter' });
  assert.equal(r.state.mode, 'select');
  const done = press(r.state, { name: 'down' }, { name: 'enter' });
  assert.deepEqual(done.effect, { type: 'save', key: 'RELKIT_PROVIDER', value: 'openai' });
  assert.equal(done.state.mode, 'list');
});

test('typing then Enter saves; empty Enter and Esc change nothing', () => {
  const atModel = press(initialState(rows()), { name: 'down' }, { name: 'down' }, { name: 'enter' });
  assert.equal(atModel.state.mode, 'edit');
  assert.deepEqual(press(atModel.state, text('gpt-5'), { name: 'enter' }).effect, { type: 'save', key: 'RELKIT_MODEL', value: 'gpt-5' });
  assert.equal(press(atModel.state, { name: 'enter' }).effect, undefined);
  assert.equal(press(atModel.state, text('x'), { name: 'escape' }).effect, undefined);
  assert.equal(press(atModel.state, text('abc'), { name: 'backspace' }).state.input, 'ab');
});

test('d removes only what the config file holds; q quits', () => {
  assert.match(press(initialState(rows()), text('d')).state.message, /not saved/);
  const withFile = initialState(rows()); withFile.rows[0] = { ...withFile.rows[0], fileValue: 'openai' };
  assert.deepEqual(press(withFile, text('d')).effect, { type: 'unset', key: 'RELKIT_PROVIDER' });
  assert.deepEqual(press(initialState(rows()), text('q')).effect, { type: 'quit' });
});

test('secrets are masked in the list and while typing', () => {
  const s = initialState(rows());
  s.rows[1] = { ...s.rows[1], value: 'sk-abcdef123456', source: 'config', fileValue: 'sk-abcdef123456' };
  const screen = render(s, false);
  assert.match(screen, /••••3456/);
  assert.doesNotMatch(screen, /sk-abcdef/);
  const typing = press({ ...s, index: 1 }, { name: 'enter' }, text('hunter2'));
  assert.doesNotMatch(render(typing.state, false), /hunter2/);
  assert.match(render(typing.state, false), /•••••••/);
});

test('a value set elsewhere is flagged as overriding the config file', () => {
  const s = initialState(rows()); s.rows[0] = { ...s.rows[0], value: 'google', source: 'env', fileValue: 'openai' };
  assert.match(render(s, false), /overridden by shell env/);
});

test('parseKeys understands arrows, Enter, Esc and pasted text', () => {
  assert.deepEqual(parseKeys('\x1b[A'), [{ name: 'up' }]);
  assert.deepEqual(parseKeys('\x1b'), [{ name: 'escape' }]);
  assert.deepEqual(parseKeys('mongodb://x\r'), [{ name: 'text', text: 'mongodb://x' }, { name: 'enter' }]);
});

test('maskValue hides passwords and keeps only a tail of keys', () => {
  assert.equal(maskValue('mongodb://u:pw@host:1', true), 'mongodb://u:••••@host:1');
  assert.equal(maskValue('mongodb://localhost:27017', true), 'mongodb://localhost:27017');
  assert.equal(maskValue('short', true), '••••');
  assert.equal(resolveSettingKey('provider')?.key, 'RELKIT_PROVIDER');
  assert.equal(resolveSettingKey('nope'), undefined);
});

test('config set, get, unset and list work from the command line', () => {
  const cfg = mkdtempSync(join(tmpdir(), 'relkit-cfgcli-'));
  const run = (...a: string[]) => execFileSync('node', ['--experimental-strip-types', resolve('src/cli.ts'), 'config', ...a], { encoding: 'utf8', env: { ...process.env, XDG_CONFIG_HOME: cfg }, stdio: ['ignore', 'pipe', 'pipe'] });
  run('set', 'provider', 'google');
  assert.equal(run('get', 'provider').trim(), 'google');
  assert.throws(() => run('set', 'provider', 'nope'), /must be one of/);
  assert.match(run('list'), /RELKIT_PROVIDER\s+google\s+\[config\]/);
  run('unset', 'provider');
  assert.match(run('list'), /RELKIT_PROVIDER\s+anthropic\s+\[default\]/);
  assert.deepEqual(JSON.parse(readFileSync(join(cfg, 'relkit', 'config.json'), 'utf8')), {});
  writeFileSync(join(cfg, 'x'), '');
});
