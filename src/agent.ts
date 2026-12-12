import { Agent } from 'openloops/core';
import { AgiLoop } from 'openloops/loops';
import { Tool, type BaseParams } from 'openloops/tools';
import { Actor } from 'nanosaas/common';
import { configure } from 'nanosaas';
import { parseCommit, classifyCommits, type Groups } from './commits.ts';
import { suggestBump } from './version.ts';
import { renderNotes } from './notes.ts';
import type { RawCommit } from './git.ts';
import type { Config } from './config.ts';

export interface AgentOptions {
  config: Config;
  /** Returns commit messages for the range. */
  getCommits: (from: string, to: string) => RawCommit[] | Promise<RawCommit[]>;
  /** Called only after the user confirms. Returns where the notes went. */
  publish: (notes: string) => string | Promise<string>;
}

const KEY_VAR: Record<string, string> = { anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', google: 'GEMINI_API_KEY' };

/** Translate RELKIT_* settings into the variables openloops reads. */
export function applyEnv(c: Config, env: NodeJS.ProcessEnv = process.env) {
  if (c.RELKIT_API_KEY) env[KEY_VAR[c.RELKIT_PROVIDER] ?? 'ANTHROPIC_API_KEY'] = c.RELKIT_API_KEY;
  if (c.RELKIT_DB_URI) env.OPENLOOPS_DB_URI = c.RELKIT_DB_URI;
  env.OPENLOOPS_DB_NAME = c.RELKIT_DB_NAME;
  env.JWT_SECRET ??= 'relkit-local-' + (c.RELKIT_DB_NAME || 'relkit').padEnd(32, 'x');
}

const str = (description: string) => ({ type: 'string' as const, description });
const obj = (properties: Record<string, ReturnType<typeof str>>, required: string[] = []) => ({ type: 'object' as const, properties, required });

export function createReleaseTools(o: AgentOptions) {
  const state: { groups?: Groups } = {};
  const range = { from: str('First commit boundary, a tag'), to: str('Last ref, usually HEAD') };

  const analyze = new Tool({
    name: 'analyze_release', description: 'Read git commits in a range and group them by type.', destructive: false,
    parameters: obj(range, ['from', 'to']),
    handler: async (p: BaseParams & { from: string; to: string }) => {
      const commits = await o.getCommits(p.from, p.to);
      state.groups = classifyCommits(commits.map((c) => parseCommit(c.subject, c.body)));
      const n = (k: keyof Groups) => state.groups![k].length;
      return { data: { commits: commits.length, features: n('features'), fixes: n('fixes'), breaking: n('breaking') } };
    },
  });
  const bump = new Tool({
    name: 'suggest_bump', description: 'Apply SemVer rules to the analyzed commits.', destructive: false,
    parameters: obj({ current: str('Current version, such as 1.3.2') }, ['current']),
    handler: async (p: BaseParams & { current: string }) => {
      if (!state.groups) throw new Error('Run analyze_release first.');
      return { data: suggestBump(p.current, state.groups) };
    },
  });
  const draft = new Tool({
    name: 'draft_release_notes', description: 'Build the markdown notes. Pass a 2-3 sentence highlights paragraph.', destructive: false,
    parameters: obj({ version: str('Next version'), highlights: str('Short summary paragraph') }, ['version']),
    handler: async (p: BaseParams & { version: string; highlights?: string }) => {
      if (!state.groups) throw new Error('Run analyze_release first.');
      const notes = renderNotes({ version: p.version, groups: state.groups, highlights: p.highlights });
      (state as { notes?: string }).notes = notes;
      return { data: { notes } };
    },
  });
  const publish = new Tool({
    name: 'publish_release_notes', description: 'Publish the drafted notes. Asks the user to confirm.', destructive: true,
    parameters: obj({}, []),
    handler: async () => {
      const notes = (state as { notes?: string }).notes;
      if (!notes) throw new Error('Run draft_release_notes first.');
      return { data: { published: await o.publish(notes) } };
    },
  });
  return [analyze, bump, draft, publish];
}

export function createReleaseAgent(o: AgentOptions) {
  applyEnv(o.config);
  configure({ appName: 'openloops' });
  const agent = new Agent({
    loop: new AgiLoop(), tools: createReleaseTools(o),
    identity: { name: 'relkit', gender: 'Neutral', role: 'Release notes assistant' },
  });
  const actor = Actor.fromClaims({ userId: '6a65726b6974000000000001' }).withProfile({ firstName: 'relkit', role: 'user' });
  let chatId: string | undefined;
  return {
    async ask(message: string) {
      const { RELKIT_PROVIDER: provider, RELKIT_MODEL: model } = o.config;
      if (!model && provider !== 'anthropic') throw new Error(`Set RELKIT_MODEL: there is no default model for ${provider}.`);
      const options = model ? { modelProvider: provider, modelName: model } : {};
      const r = await agent.run({ input: { message, chatId }, options: options as never, actor });
      chatId = (r.data as { _id?: unknown } | undefined)?._id?.toString() ?? chatId;
      if (r.error) {
        const last = (r.data?.state as { lastError?: { code?: string; message?: string } } | undefined)?.lastError;
        throw new Error(last?.message ? `${last.code ?? 'ERROR'}: ${last.message}` : String(r.error));
      }
      return { text: String(r.data?.lastAnswer ?? ''), status: String(r.data?.state?.status ?? 'idle') };
    },
  };
}
