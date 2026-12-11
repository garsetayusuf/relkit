import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { latestTag } from './git.ts';

const VER = '(\\d+\\.\\d+\\.\\d+)';
const first = (text: string, re: RegExp) => re.exec(text)?.[1] ?? null;

const FILES: [string, (t: string) => string | null][] = [
  ['package.json', (t) => { try { return JSON.parse(t).version ?? null; } catch { return null; } }],
  ['composer.json', (t) => { try { return JSON.parse(t).version ?? null; } catch { return null; } }],
  ['pyproject.toml', (t) => first(t, new RegExp(`^version\\s*=\\s*"${VER}`, 'm'))],
  ['Cargo.toml', (t) => first(t, new RegExp(`^version\\s*=\\s*"${VER}`, 'm'))],
  ['pom.xml', (t) => first(t.replace(/<parent>[\s\S]*?<\/parent>/, ''), new RegExp(`<version>${VER}`))],
  ['build.gradle', (t) => first(t, new RegExp(`version\\s*=?\\s*['"]${VER}`))],
  ['build.gradle.kts', (t) => first(t, new RegExp(`version\\s*=\\s*"${VER}`))],
  ['CMakeLists.txt', (t) => first(t, new RegExp(`project\\([^)]*VERSION\\s+${VER}`, 'i'))],
  ['pubspec.yaml', (t) => first(t, new RegExp(`^version:\\s*${VER}`, 'm'))],
];

export interface Detected { version: string; source: string }

export function detectVersionFiles(cwd: string): Detected[] {
  const found: Detected[] = [];
  const read = (name: string, fn: (t: string) => string | null) => {
    const p = join(cwd, name);
    if (!existsSync(p)) return;
    const v = fn(readFileSync(p, 'utf8'));
    if (v) found.push({ version: v, source: name });
  };
  for (const [name, fn] of FILES) read(name, fn);
  for (const f of readdirSync(cwd)) {
    if (f.endsWith('.csproj')) read(f, (t) => first(t, new RegExp(`<Version>${VER}`)));
    if (f.endsWith('.gemspec')) read(f, (t) => first(t, new RegExp(`version\\s*=\\s*['"]${VER}`)));
  }
  return found;
}

/** Order: --current flag, latest git tag, version file. */
export function currentVersion(cwd: string, flag?: string, versionFile?: string): Detected | null {
  if (flag) return { version: flag.replace(/^v/, ''), source: '--current' };
  const tag = latestTag(cwd);
  const m = tag && /^v?(\d+\.\d+\.\d+)$/.exec(tag);
  if (m) return { version: m[1], source: `tag ${tag}` };
  const files = detectVersionFiles(cwd);
  const pick = versionFile ? files.find((f) => f.source === versionFile) : files[0];
  return pick ?? null;
}

/** Remembered answer to "which file holds the real version?". */
export function readRc(cwd: string): { versionFile?: string } {
  try { return JSON.parse(readFileSync(join(cwd, '.relkitrc'), 'utf8')); } catch { return {}; }
}
export function writeRc(cwd: string, rc: { versionFile?: string }) {
  writeFileSync(join(cwd, '.relkitrc'), JSON.stringify(rc, null, 2) + '\n');
}
