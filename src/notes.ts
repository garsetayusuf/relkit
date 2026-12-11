import type { Groups, ParsedCommit } from './commits.ts';

const line = (c: ParsedCommit) => `- ${c.scope ? `**${c.scope}:** ` : ''}${c.description}`;

export function renderNotes(o: { version: string; groups: Groups; highlights?: string }): string {
  const { groups: g } = o;
  const out = [`## ${o.version}`];
  if (o.highlights) out.push('', o.highlights);
  const sections: [string, ParsedCommit[]][] = [
    ['Breaking changes', g.breaking], ['Features', g.features], ['Fixes', g.fixes],
    ['Performance', g.performance], ['Docs', g.docs], ['Other', g.other],
  ];
  for (const [title, items] of sections) {
    if (items.length) out.push('', `### ${title}`, ...items.map(line));
  }
  return out.join('\n') + '\n';
}
