/**
 * T1-11 repeated block: a table, list, map or room look that is identical (after whitespace is normalised) to the previous
 * block of the same kind is spoken as "Same as before." ("Room unchanged." for a room); the review pane keeps every line.
 * `memory` holds the last block of each kind. Pure.
 */
import type { Decision, Item, PendingKind } from './blocks';

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

export const SAME_TEXT: Record<PendingKind, string> = { table: 'Same as before.', dtable: 'Same as before.', art: 'Same as before.', numbered: 'Same as before.', room: 'Room unchanged.' };

export function blockKey(items: readonly Item[]): string {
  return items.map((i) => norm(i.r.plain)).join('\n');
}

/** The decisions, or the same block said as "same as before" when it equals the last one of its kind. */
export function repeatedBlock(kind: PendingKind, items: readonly Item[], ds: (Decision | undefined)[], memory: Map<string, string>): (Decision | undefined)[] {
  const key = blockKey(items);
  const same = memory.get(kind) === key;
  memory.set(kind, key);
  if (!same) return ds;
  const text = SAME_TEXT[kind];
  let said = false;
  return ds.map((d, i) => {
    if (!d) return d;
    const first = !said && d.speech !== null;
    if (first) said = true;
    return {
      ...d,
      speech: first ? text : null,
      steps: [{ rule: 'T1-11', before: items[i].r.raw, after: first ? text : '' }],
      exclusive: true,
    };
  });
}
