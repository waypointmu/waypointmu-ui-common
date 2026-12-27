import { shortName } from './pkgState';

/** What a list calls each id: the short name, or the whole id when two listed packages share one. */
export function shortNames(ids: string[]): (id: string) => string {
  const seen = new Map<string, Set<string>>();
  for (const id of ids) {
    const k = shortName(id).toLowerCase();
    seen.set(k, (seen.get(k) ?? new Set()).add(id.toLowerCase()));
  }
  return (id) => ((seen.get(shortName(id).toLowerCase())?.size ?? 0) > 1 ? id : shortName(id));
}
