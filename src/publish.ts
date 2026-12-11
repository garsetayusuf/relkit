import { writeFileSync } from 'node:fs';

export function publishFile(path: string, notes: string) { writeFileSync(path, notes); return path; }

export async function publishGithub(o: { token: string; repo: string; tag: string; notes: string }) {
  const res = await fetch(`https://api.github.com/repos/${o.repo}/releases`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${o.token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ tag_name: o.tag, name: o.tag, body: o.notes }),
  });
  if (!res.ok) throw new Error(`GitHub release failed: ${res.status} ${await res.text()}`);
  return (await res.json() as { html_url: string }).html_url;
}

export function repoFromRemote(url: string): string | null {
  return /github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/.exec(url.trim())?.[1] ?? null;
}
