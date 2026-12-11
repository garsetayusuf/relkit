import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommit, classifyCommits, suggestBump, renderNotes } from '../src/index.ts';

const groups = (...s: string[]) => classifyCommits(s.map((x) => parseCommit(x)));

test('parseCommit reads type, scope, breaking', () => {
  assert.deepEqual(parseCommit('feat(api)!: remove v1'), { type: 'feat', scope: 'api', breaking: true, description: 'remove v1' });
  assert.equal(parseCommit('Update readme').type, null);
  assert.equal(parseCommit('fix: x', 'BREAKING CHANGE: y').breaking, true);
});

test('classify: chores separate, breaking also stays in own group', () => {
  const g = groups('feat(api)!: a', 'chore: b', 'wip');
  assert.equal(g.features.length, 1);
  assert.equal(g.breaking.length, 1);
  assert.equal(g.chores.length, 1);
  assert.equal(g.other.length, 1);
});

test('bump table from docs', () => {
  assert.equal(suggestBump('1.3.2', groups('feat!: x')).to, '2.0.0');
  assert.equal(suggestBump('0.4.1', groups('feat!: x')).to, '0.5.0');
  assert.equal(suggestBump('1.3.2', groups('feat: x')).to, '1.4.0');
  assert.equal(suggestBump('0.4.1', groups('feat: x')).to, '0.5.0');
  assert.equal(suggestBump('1.3.2', groups('fix: x', 'docs: y')).to, '1.3.3');
  assert.equal(suggestBump('0.4.1', groups('chore: x')).to, '0.4.2');
});

test('renderNotes omits chores and empty sections', () => {
  const md = renderNotes({ version: '1.4.0', groups: groups('feat(auth): add OAuth login', 'chore: deps') });
  assert.match(md, /### Features\n- \*\*auth:\*\* add OAuth login/);
  assert.doesNotMatch(md, /deps|Fixes/);
});
