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

export interface SettingMeta {
  key: keyof Config;
  label: string;
  hint: string;
  secret?: boolean;
  options?: string[];
}

/** What `relkit config` can edit, in screen order. */
export const SETTINGS: SettingMeta[] = [
  { key: 'RELKIT_PROVIDER', label: 'AI provider', hint: 'Which company runs the model for --ai and ask', options: ['anthropic', 'openai', 'google'] },
  { key: 'RELKIT_API_KEY', label: 'AI API key', hint: 'Key for the provider above', secret: true },
  { key: 'RELKIT_MODEL', label: 'Model', hint: 'Required for openai and google; anthropic has a default' },
  { key: 'RELKIT_DB_URI', label: 'MongoDB URI', hint: 'mongodb://localhost:27017 or an Atlas mongodb+srv:// string', secret: true },
  { key: 'RELKIT_DB_NAME', label: 'Database name', hint: 'Where openloops stores chats (default: relkit)' },
  { key: 'RELKIT_GITHUB_TOKEN', label: 'GitHub token', hint: 'Only needed for publish --github', secret: true },
  { key: 'RELKIT_OUTPUT', label: 'Notes file', hint: 'Where notes are saved (default: RELEASE_NOTES.md)' },
  { key: 'RELKIT_VERSION_FILE', label: 'Version file', hint: 'Force one file, such as composer.json (default: auto-detect)' },
];

/** `provider`, `RELKIT_PROVIDER` and `relkit_provider` all name the same setting. */
export function resolveSettingKey(name: string): SettingMeta | undefined {
  const k = name.trim().toUpperCase();
  const full = k.startsWith('RELKIT_') ? k : `RELKIT_${k}`;
  return SETTINGS.find((s) => s.key === full);
}

export function readConfigFile(): Record<string, string> {
  try { return JSON.parse(readFileSync(configPath(), 'utf8')); } catch { return {}; }
}

export function unsetConfig(keys: string[]): string {
  const p = configPath(); const prev = readConfigFile();
  for (const k of keys) delete prev[k];
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(prev, null, 2), { mode: 0o600 });
  return p;
}

/** Show enough of a secret to recognise it, never all of it. URI passwords are hidden. */
export function maskValue(value: string | undefined, secret?: boolean): string {
  if (!value) return '';
  if (!secret) return value;
  const uri = /^([a-z+]+:\/\/)([^:/@]+):([^@]+)@(.*)$/i.exec(value);
  if (uri) return `${uri[1]}${uri[2]}:••••@${uri[4]}`;
  if (/^[a-z+]+:\/\//i.test(value)) return value;
  return value.length > 8 ? `••••${value.slice(-4)}` : '••••';
}
