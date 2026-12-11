export type Group =
  | 'features' | 'fixes' | 'performance' | 'docs' | 'chores' | 'other';

export interface ParsedCommit {
  type: string | null;
  scope: string | null;
  breaking: boolean;
  description: string;
}

export interface Groups {
  features: ParsedCommit[];
  fixes: ParsedCommit[];
  performance: ParsedCommit[];
  docs: ParsedCommit[];
  chores: ParsedCommit[];
  other: ParsedCommit[];
  breaking: ParsedCommit[];
}

const HEADER = /^(\w+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/;
const CHORE_TYPES = new Set(['chore', 'ci', 'test', 'build', 'style', 'refactor']);

export function parseCommit(subject: string, body = ''): ParsedCommit {
  const footerBreaking = /^BREAKING[ -]CHANGE:/m.test(body);
  const m = HEADER.exec(subject.trim());
  if (!m) {
    return { type: null, scope: null, breaking: footerBreaking, description: subject.trim() };
  }
  return {
    type: m[1].toLowerCase(),
    scope: m[2] ?? null,
    breaking: m[3] === '!' || footerBreaking,
    description: m[4],
  };
}

export function classifyCommits(commits: ParsedCommit[]): Groups {
  const g: Groups = { features: [], fixes: [], performance: [], docs: [], chores: [], other: [], breaking: [] };
  for (const c of commits) {
    if (c.type === 'feat') g.features.push(c);
    else if (c.type === 'fix') g.fixes.push(c);
    else if (c.type === 'perf') g.performance.push(c);
    else if (c.type === 'docs') g.docs.push(c);
    else if (c.type && CHORE_TYPES.has(c.type)) g.chores.push(c);
    else g.other.push(c);
    if (c.breaking) g.breaking.push(c);
  }
  return g;
}
