import type { FilterOutput } from './types';

/** A plain-language account of what the filter did to a line ("why was this changed"), one sentence per line of text. */
export function explain(o: FilterOutput): string {
  const lines: string[] = [];
  if (o.errors && o.errors.length > 0) lines.push(`A rule failed (${o.errors.join('; ')}), so the line is spoken without filtering.`);
  if (o.changes.length === 0) lines.push(o.speech === null ? 'Nothing is spoken for this line.' : 'The line was not changed.');
  else {
    lines.push(`${o.changes.length === 1 ? 'One rule' : `${o.changes.length} rules`} changed this line (confidence ${Math.round(o.confidence * 100)} percent).`);
    for (const c of o.changes) lines.push(`${c.rule}: ${c.reason} "${c.before}" became ${c.after === '' ? 'nothing' : `"${c.after}"`}.`);
  }
  if (o.speech === null && o.changes.length > 0) lines.push('Nothing is spoken for this line; it is still in the review view.');
  if (o.sound) lines.push(`Sound: ${o.sound}.`);
  if (o.category) lines.push(`Category: ${o.category}.`);
  return lines.join('\n');
}

/** Short ids of the rules that touched a line, for a status line: "T0-4, T1-3". */
export function ruleIds(o: FilterOutput): string[] {
  return [...new Set(o.changes.map((c) => c.rule))];
}
