import test from 'node:test';
import assert from 'node:assert/strict';
import { createReleaseTools, applyEnv, publishGithub } from '../src/index.ts';

const cfg = { RELKIT_PROVIDER: 'openai', RELKIT_DB_NAME: 'rk', RELKIT_OUTPUT: 'R.md', RELKIT_API_KEY: 'k', RELKIT_DB_URI: 'mongodb://x' };

test('tools run in order and publish only on call', async () => {
  let published = '';
  const [analyze, bump, draft, publish] = createReleaseTools({
    config: cfg,
    getCommits: () => [{ subject: 'feat(a): one', body: '' }, { subject: 'fix: two', body: '' }],
    publish: (n) => { published = n; return 'R.md'; },
  });
  const call = (t: unknown, p: object) => (t as { handler: (p: object) => Promise<{ data: any }> }).handler(p);
  await assert.rejects(call(bump, { current: '1.0.0' }), /analyze_release first/);
  assert.equal((await call(analyze, { from: 'v1', to: 'HEAD' })).data.commits, 2);
  const b = (await call(bump, { current: '1.3.2' })).data;
  assert.equal(b.to, '1.4.0');
  await call(draft, { version: b.to, highlights: 'Hi.' });
  assert.equal(published, '');
  await call(publish, {});
  assert.match(published, /## 1.4.0\n\nHi\./);
});

test('applyEnv maps provider key and db', () => {
  const env: NodeJS.ProcessEnv = {};
  applyEnv(cfg, env);
  assert.equal(env.OPENAI_API_KEY, 'k');
  assert.equal(env.OPENLOOPS_DB_URI, 'mongodb://x');
});

test('publishGithub posts release and surfaces errors', async () => {
  const real = globalThis.fetch; let seen: any;
  globalThis.fetch = (async (u: string, init: any) => { seen = { u, init }; return new Response(JSON.stringify({ html_url: 'https://gh/r' }), { status: 201 }); }) as any;
  assert.equal(await publishGithub({ token: 't', repo: 'a/b', tag: 'v1.0.0', notes: 'n' }), 'https://gh/r');
  assert.equal(seen.u, 'https://api.github.com/repos/a/b/releases');
  assert.equal(JSON.parse(seen.init.body).tag_name, 'v1.0.0');
  globalThis.fetch = (async () => new Response('nope', { status: 401 })) as any;
  await assert.rejects(publishGithub({ token: 't', repo: 'a/b', tag: 'v1', notes: 'n' }), /401/);
  globalThis.fetch = real;
});
