import { execFileSync } from 'node:child_process';

export interface RawCommit { subject: string; body: string }

const git = (cwd: string, args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

export function isGitRepo(cwd: string): boolean {
  try { return git(cwd, ['rev-parse', '--is-inside-work-tree']).trim() === 'true'; } catch { return false; }
}

export function latestTag(cwd: string): string | null {
  try { return git(cwd, ['describe', '--tags', '--abbrev=0']).trim() || null; } catch { return null; }
}

export function readCommits(cwd: string, from: string | null, to = 'HEAD'): RawCommit[] {
  const range = from ? `${from}..${to}` : to;
  const out = git(cwd, ['log', '--no-merges', '--format=%s%x1f%b%x1e', range]);
  return out.split('\x1e').map((r) => r.trim()).filter(Boolean).map((r) => {
    const [subject, body = ''] = r.split('\x1f');
    return { subject: subject.trim(), body: body.trim() };
  });
}

/** Newest commit whose diff added `version` to `file`; the natural start when a repo has no tags. */
export function lastVersionCommit(cwd: string, file: string, version: string): string | null {
  try {
    const out = git(cwd, ['log', '--format=%H', '-n1', '-G', `"?version"?[[:space:]]*[:=][[:space:]]*"?${version.replace(/\./g, '\\.')}`, '--', file]).trim();
    return out || null;
  } catch { return null; }
}

/** Best effort: a release made on GitHub leaves a tag the local clone has not seen yet. */
export function fetchTags(cwd: string): void {
  try { execFileSync('git', ['fetch', '--tags', '--quiet', 'origin'], { cwd, stdio: 'ignore', timeout: 10_000 }); } catch { /* offline or no origin */ }
}
