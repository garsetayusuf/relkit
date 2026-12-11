import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';

export interface Config {
  RELKIT_API_KEY?: string; RELKIT_PROVIDER: string; RELKIT_MODEL?: string; RELKIT_BASE_URL?: string;
  RELKIT_DB_URI?: string; RELKIT_DB_NAME: string; RELKIT_GITHUB_TOKEN?: string;
  RELKIT_OUTPUT: string; RELKIT_VERSION_FILE?: string;
}
export type Source = 'flag' | 'env' | '.env' | 'config' | 'default';
export interface Resolved { config: Config; sources: Record<string, Source> }

const DEFAULTS = { RELKIT_PROVIDER: 'anthropic', RELKIT_DB_NAME: 'relkit', RELKIT_OUTPUT: 'RELEASE_NOTES.md' };
export const configPath = () => join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'relkit', 'config.json');

export function parseDotenv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of text.split('\n')) {
    const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

/** Precedence: flag > shell env > .env > config file > default. */
export function loadConfig(cwd: string, flags: Record<string, string> = {}, env = process.env): Resolved {
  const dot = existsSync(join(cwd, '.env')) ? parseDotenv(readFileSync(join(cwd, '.env'), 'utf8')) : {};
  const file: Record<string, string> = existsSync(configPath()) ? JSON.parse(readFileSync(configPath(), 'utf8')) : {};
  const keys = ['RELKIT_API_KEY', 'RELKIT_PROVIDER', 'RELKIT_MODEL', 'RELKIT_BASE_URL', 'RELKIT_DB_URI',
    'RELKIT_DB_NAME', 'RELKIT_GITHUB_TOKEN', 'RELKIT_OUTPUT', 'RELKIT_VERSION_FILE'];
  const config: Record<string, string> = {}; const sources: Record<string, Source> = {};
  for (const k of keys) {
    const layers: [Source, string | undefined][] = [['flag', flags[k]], ['env', env[k]], ['.env', dot[k]],
      ['config', file[k]], ['default', (DEFAULTS as Record<string, string>)[k]]];
    const hit = layers.find(([, v]) => v);
    if (hit) { config[k] = hit[1]!; sources[k] = hit[0]; }
  }
  return { config: config as unknown as Config, sources };
}

export function saveConfig(values: Record<string, string>): string {
  const p = configPath(); mkdirSync(dirname(p), { recursive: true });
  const prev = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
  writeFileSync(p, JSON.stringify({ ...prev, ...values }, null, 2), { mode: 0o600 });
  return p;
}
