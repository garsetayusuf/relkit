import type { Groups } from './commits.ts';

export interface Bump { from: string; to: string; reason: string }

export function suggestBump(version: string, groups: Groups): Bump {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!m) throw new Error(`Invalid version: ${version}`);
  const [maj, min, pat] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const breaking = groups.breaking.length;
  const feats = groups.features.length;
  let to: string;
  if (breaking > 0) to = maj === 0 ? `0.${min + 1}.0` : `${maj + 1}.0.0`;
  else if (feats > 0) to = `${maj}.${min + 1}.0`;
  else to = `${maj}.${min}.${pat + 1}`;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  return { from: `${maj}.${min}.${pat}`, to, reason: `${plural(feats, 'feature')}, ${breaking} breaking` };
}
