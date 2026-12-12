#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { execFileSync } from 'node:child_process';
import { parseCommit, classifyCommits } from './commits.ts';
import { suggestBump } from './version.ts';
import { renderNotes } from './notes.ts';
import { isGitRepo, latestTag, readCommits, lastVersionCommit, fetchTags } from './git.ts';
import { currentVersion, detectVersionFiles, readRc, writeRc } from './detect.ts';
import { loadConfig, saveConfig, unsetConfig, configPath, resolveSettingKey, maskValue, SETTINGS } from './config.ts';
import { runConfigTui, buildRows } from './tui.ts';
import { createReleaseAgent } from './agent.ts';
import { publishFile, publishGithub, repoFromRemote } from './publish.ts';

const HELP = `relkit - draft release notes and pick the next version from git commits

Usage: relkit [command] [flags]

Commands:
  draft            Show the next version and notes; save only if you answer y (default)
  publish          Draft, then publish after you confirm (file, or GitHub release with --github)
  ask "<question>" Ask the agent about this release (needs an AI key and MongoDB)
  init             Save your AI key, provider, MongoDB URI and GitHub token
  config           Edit settings in a full-screen terminal (or: config list|get|set|unset|path)
  doctor           Check git, the version source and which settings are used
  help             Show this help

Flags:
  --from <ref>       First commit boundary (default: latest tag)
  --to <ref>         Last commit to include (default: HEAD)
  --current <ver>    Version you are releasing from (default: tag, else version file)
  --out <file>       Where notes are saved (default: RELEASE_NOTES.md)
  --github           Publish as a GitHub release (needs RELKIT_GITHUB_TOKEN)
  --ai               Add an AI-written Highlights paragraph (needs key and MongoDB)
  --json             Print the result as JSON
  --dry-run          Never save or publish anything
  --yes              Skip confirmations (for CI)
  --model <name>     Use another model for this run
  -h, --help         Show this help
  -v, --version      Show the version
`;
let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      from: { type: 'string' }, to: { type: 'string', default: 'HEAD' }, current: { type: 'string' },
      out: { type: 'string' }, github: { type: 'boolean' }, json: { type: 'boolean' },
      'dry-run': { type: 'boolean' }, ai: { type: 'boolean' }, yes: { type: 'boolean' }, model: { type: 'string' },
      help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
    },
  });
} catch (e) {
  console.error(`${(e as Error).message.split('.')[0]}. Run relkit --help.`);
  process.exit(1);
}
const { values: f, positionals } = parsed;
if (f.version) {
  console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  process.exit(0);
}
if (f.help || positionals[0] === 'help') { console.log(HELP); process.exit(0); }
const cwd = process.cwd();
const cmd = positionals[0] ?? 'draft';
const log = (s: string) => (f.json ? undefined : console.log(s));
const ask = async (q: string) => { const rl = createInterface({ input: process.stdin, output: process.stdout }); const a = await rl.question(q); rl.close(); return a.trim(); };
const confirm = async (q: string) => f.yes || /^y(es)?$/i.test(await ask(`${q} [y/N] `));

async function pickVersionFile(configured?: string): Promise<string | undefined> {
  const remembered = configured ?? readRc(cwd).versionFile;
  if (remembered || f.current || latestTag(cwd)) return remembered;
  const files = detectVersionFiles(cwd);
  if (files.length < 2 || !process.stdin.isTTY) return undefined;
  files.forEach((x, i) => console.log(`${i + 1}. ${x.source} (${x.version})`));
  const n = Number(await ask('Which file holds the real version? ')) - 1;
  const chosen = files[n]?.source;
  if (chosen) writeRc(cwd, { versionFile: chosen });
  return chosen;
}

async function draft() {
  if (!isGitRepo(cwd)) throw new Error('Not a git repository. cd into the project.');
  const { config } = loadConfig(cwd, { ...(f.out && { RELKIT_OUTPUT: f.out }), ...(f.model && { RELKIT_MODEL: f.model }) });
  if (!f.from) fetchTags(cwd);
  const cur = currentVersion(cwd, f.current, await pickVersionFile(config.RELKIT_VERSION_FILE));
  if (!cur) throw new Error('No tags found. Add --current 0.0.0, or create a first tag.');
  const fileSource = cur.source.includes('.') && !cur.source.startsWith('tag') && cur.source !== '--current' ? cur.source : null;
  const from = f.from ?? latestTag(cwd) ?? (fileSource ? lastVersionCommit(cwd, fileSource, cur.version) : null);
  const raw = readCommits(cwd, from, f.to);
  if (!raw.length) throw new Error(`No commits since ${from ?? 'the start'}. Commit something, or check --from.`);
  const groups = classifyCommits(raw.map((c) => parseCommit(c.subject, c.body)));
  const bump = suggestBump(cur.version, groups);
  let highlights: string | undefined;
  if (f.ai) {
    if (!config.RELKIT_API_KEY || !config.RELKIT_DB_URI) throw new Error('--ai needs RELKIT_API_KEY and RELKIT_DB_URI. Run relkit config.');
    const agent = createReleaseAgent({ config, getCommits: () => raw, publish: () => '' });
    const list = raw.map((c) => `- ${c.subject}`).join('\n');
    highlights = (await agent.ask(`Write a 2-3 sentence highlights paragraph for release ${bump.to} from these commits. Reply with only the paragraph, no tools.\n${list}`)).text.trim();
  }
  const notes = renderNotes({ version: bump.to, groups, highlights });
  return { config, bump, notes, out: config.RELKIT_OUTPUT };
}

async function main() {
  if (cmd === 'init') {
    // One reader for every question: a reader per question drops lines that arrive before the next prompt.
    const rl = createInterface({ input: process.stdin });
    const lines = rl[Symbol.asyncIterator]();
    const next = async (q: string) => { process.stdout.write(`${q}: `); const r = await lines.next(); return r.done ? '' : String(r.value).trim(); };
    const v: Record<string, string> = {};
    for (const [k, q] of [['RELKIT_API_KEY', 'AI API key'], ['RELKIT_PROVIDER', 'Provider (anthropic/openai/google)'], ['RELKIT_DB_URI', 'MongoDB URI'], ['RELKIT_GITHUB_TOKEN', 'GitHub token (optional)']]) {
      const a = await next(q); if (a) v[k] = a;
    }
    rl.close();
    console.log(`\nSaved to ${saveConfig(v)}`); return;
  }
  if (cmd === 'config') {
    const [, sub, name, value] = positionals;
    const setting = name ? resolveSettingKey(name) : undefined;
    const need = () => { if (!setting) throw new Error(`Unknown setting${name ? ` "${name}"` : ''}. Known: ${SETTINGS.map((x) => x.key.replace('RELKIT_', '').toLowerCase()).join(', ')}.`); return setting; };
    if (!sub) {
      if (!process.stdin.isTTY || !process.stdout.isTTY) { console.log('relkit config needs a terminal. Use: relkit config list | get | set | unset | path'); process.exitCode = 1; return; }
      await runConfigTui(cwd); return;
    }
    if (sub === 'path') { console.log(configPath()); return; }
    if (sub === 'list') {
      const rows = buildRows(cwd);
      if (f.json) { console.log(JSON.stringify(Object.fromEntries(rows.map((r) => [r.key, { value: maskValue(r.value, r.secret) || null, source: r.source }])))); return; }
      for (const r of rows) console.log(`${r.key.padEnd(22)} ${(maskValue(r.value, r.secret) || '(not set)').padEnd(34)} [${r.source}]`);
      return;
    }
    if (sub === 'get') {
      const v = (loadConfig(cwd).config as unknown as Record<string, string | undefined>)[need().key];
      if (!v) { process.exitCode = 1; return; }
      console.log(v); return;
    }
    if (sub === 'set') {
      const st = need();
      if (!value) throw new Error(`Usage: relkit config set ${name} <value>`);
      if (st.options && !st.options.includes(value)) throw new Error(`${name} must be one of: ${st.options.join(', ')}.`);
      saveConfig({ [st.key]: value }); console.log(`Saved ${st.key} to ${configPath()}`); return;
    }
    if (sub === 'unset') { const st = need(); unsetConfig([st.key]); console.log(`Removed ${st.key} from ${configPath()}`); return; }
    throw new Error(`Unknown config command: ${sub}. Use list, get, set, unset or path.`);
  }
  if (cmd === 'doctor') {
    const { config, sources } = loadConfig(cwd);
    const repo = isGitRepo(cwd);
    console.log(`${repo ? 'ok  ' : 'FAIL'} git repository${repo ? '' : ' -> cd into a project'}`);
    if (repo) fetchTags(cwd);
    const cur = repo ? currentVersion(cwd, undefined, config.RELKIT_VERSION_FILE) : null;
    if (repo) console.log(`${cur ? 'ok  ' : 'warn'} current version${cur ? `: ${cur.version} (${cur.source})` : ' not found -> use --current 0.0.0 or add a tag'}`);
    const optional: [string, boolean][] = [['RELKIT_API_KEY', !!config.RELKIT_API_KEY], ['RELKIT_DB_URI', !!config.RELKIT_DB_URI], ['RELKIT_GITHUB_TOKEN', !!config.RELKIT_GITHUB_TOKEN]];
    const need = { RELKIT_API_KEY: '--ai and ask', RELKIT_DB_URI: '--ai and ask', RELKIT_GITHUB_TOKEN: '--github' } as Record<string, string>;
    for (const [n, ok] of optional) console.log(`${ok ? 'ok  ' : 'info'} ${n}${ok ? '' : ` not set (only needed for ${need[n]})`}`);
    for (const [k, src] of Object.entries(sources)) console.log(`     ${k} from ${src}`);
    process.exitCode = repo ? 0 : 1; return;
  }
  if (cmd === 'ask') {
    const question = positionals.slice(1).join(' ');
    if (!question) throw new Error('Usage: relkit ask "<question>"');
    if (!isGitRepo(cwd)) throw new Error('Not a git repository. cd into the project.');
    const { config } = loadConfig(cwd, { ...(f.model && { RELKIT_MODEL: f.model }) });
    if (!config.RELKIT_API_KEY) throw new Error('RELKIT_API_KEY is not set. Run relkit config.');
    if (!config.RELKIT_DB_URI) throw new Error('RELKIT_DB_URI is not set. Run relkit config.');
    const cur = currentVersion(cwd, f.current, config.RELKIT_VERSION_FILE);
    const agent = createReleaseAgent({
      config,
      getCommits: (from, to) => readCommits(cwd, from || latestTag(cwd), to || 'HEAD'),
      publish: (notes) => publishFile(config.RELKIT_OUTPUT, notes),
    });
    const context = `Project version: ${cur?.version ?? 'unknown'}. Latest tag: ${latestTag(cwd) ?? 'none'}. `;
    let r = await agent.ask(context + question);
    while (r.status === 'awaiting_user_confirmation' || r.status === 'awaiting_user_input') {
      console.log(r.text);
      r = await agent.ask(await ask('> '));
    }
    console.log(r.text);
    process.exit(0);
  }
  if (cmd !== 'draft' && cmd !== 'publish') throw new Error(`Unknown command: ${cmd}`);

  const d = await draft();
  if (f.json) console.log(JSON.stringify({ from: d.bump.from, to: d.bump.to, reason: d.bump.reason, notes: d.notes }));
  else log(`${d.bump.from} -> ${d.bump.to} (${d.bump.reason})\n\n${d.notes}`);
  if (f['dry-run']) return;

  if (cmd === 'draft') {
    if (await confirm(`Save to ${d.out}?`)) log(`Saved ${publishFile(d.out, d.notes)}`);
    return;
  }
  if (!(await confirm(f.github ? 'Publish as a GitHub release?' : `Write ${d.out}?`))) { log('Cancelled.'); return; }
  if (f.github) {
    if (!d.config.RELKIT_GITHUB_TOKEN) throw new Error('GitHub token missing. Set RELKIT_GITHUB_TOKEN.');
    const repo = repoFromRemote(execFileSync('git', ['remote', 'get-url', 'origin'], { cwd, encoding: 'utf8' }));
    if (!repo) throw new Error('origin is not a GitHub remote.');
    log(`Released: ${await publishGithub({ token: d.config.RELKIT_GITHUB_TOKEN, repo, tag: `v${d.bump.to}`, notes: d.notes })}`);
  } else log(`Wrote ${publishFile(d.out, d.notes)}`);
}
main().then(() => { if (f.ai) process.exit(process.exitCode ?? 0); }).catch((e) => { console.error(e.message); process.exit(1); });
