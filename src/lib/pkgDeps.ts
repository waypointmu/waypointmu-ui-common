// What the Package Manager works out about dependencies, with no engine call: which libraries an install
// needs (in the order they must go in), which installed packages need a package that is about to go, and
// the order an Update all runs in (libraries first, then what needs them). Every input field is optional:
// an engine that does not send `requires` or `dependents` gives plain, empty answers.
import type { LibraryItem, PkgRequire, RegistryItem } from '../api/mudlet';
import { shortName } from './pkgState';

/** "c/waypointmu/layout-core" and "layout-core" are the same package here. */
export const bare = (id: string): string => (id.split('/').pop() ?? id).toLowerCase();
export const sameId = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase() || bare(a) === bare(b);

const num = (s: string): number[] => s.split(/[-+]/)[0].split('.').map((x) => parseInt(x, 10) || 0);

/** -1, 0, 1 */
export function cmpVersion(a: string, b: string): number {
  const x = num(a);
  const y = num(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** Whether a version fits a range: ^1.2.3, ~1.2.3, >=1.2.3, =1.2.3, 1.2.3 or empty (anything). */
export function satisfies(version: string | undefined, range: string | undefined): boolean {
  const r = (range ?? '').trim();
  if (!r || r === '*') return true;
  if (!version) return false;
  if (r.startsWith('>=')) return cmpVersion(version, r.slice(2).trim()) >= 0;
  if (r.startsWith('^') || r.startsWith('~')) {
    const base = r.slice(1).trim();
    if (cmpVersion(version, base) < 0) return false;
    const b = num(base);
    const v = num(version);
    if (r.startsWith('~')) return (v[0] ?? 0) === (b[0] ?? 0) && (v[1] ?? 0) === (b[1] ?? 0);
    if ((b[0] ?? 0) > 0) return (v[0] ?? 0) === b[0];
    if ((b[1] ?? 0) > 0) return (v[0] ?? 0) === 0 && (v[1] ?? 0) === b[1];
    return (v[0] ?? 0) === 0 && (v[1] ?? 0) === 0 && (v[2] ?? 0) === (b[2] ?? 0);
  }
  return cmpVersion(version, r.replace(/^=/, '')) === 0;
}

/** One line of the dependency checklist. */
export interface DepRow {
  id: string;
  title: string;
  /** the version the install would bring (absent: the registry does not list it) */
  version?: string;
  range?: string;
  kind: 'library' | 'package';
  /** the version installed now */
  installedVersion?: string;
  /** installed and fits the range: nothing to do */
  have: boolean;
  /** installed, but too old for the range: it is updated first */
  tooOld: boolean;
  /** not in the registry: the install cannot go ahead */
  missing: boolean;
  /** the player may leave it out */
  optional: boolean;
}

/** What is installed, by id: the library's own list, then the registry's idea of it. */
export function installedVersions(lib: LibraryItem[] | null | undefined, reg: RegistryItem[] | undefined): Map<string, string> {
  const m = new Map<string, string>();
  for (const p of lib ?? []) if (p.version) m.set(bare(p.id), p.version);
  for (const i of reg ?? []) if (i.installed && i.installedVersion && !m.has(bare(i.id))) m.set(bare(i.id), i.installedVersion);
  return m;
}

/**
 * What installing (or updating) `item` needs first, in the order it must be installed: the deepest library first, `item` itself
 * left out. A requirement that is installed and fits comes back with have = true so the dialog can say so.
 */
export function planDeps(item: RegistryItem, reg: RegistryItem[], have: Map<string, string>): DepRow[] {
  const out: DepRow[] = [];
  const seen = new Set<string>([bare(item.id)]);
  const visit = (r: PkgRequire): void => {
    const k = bare(r.id);
    if (seen.has(k)) {
      // needed twice: the stricter range wins
      const row = out.find((x) => bare(x.id) === k);
      if (row && row.have && !satisfies(row.installedVersion, r.range)) Object.assign(row, { have: false, tooOld: true, range: r.range });
      return;
    }
    seen.add(k);
    const ri = reg.find((x) => sameId(x.id, r.id));
    for (const sub of ri?.requires ?? []) visit(sub);
    const cur = have.get(k);
    const fits = cur !== undefined && satisfies(cur, r.range);
    out.push({
      id: ri?.id ?? r.id,
      title: ri?.title || shortName(r.id),
      version: ri?.version,
      range: r.range,
      kind: ri?.kind ?? 'library',
      installedVersion: cur,
      have: fits,
      tooOld: cur !== undefined && !fits,
      missing: !ri && !fits,
      optional: r.kind === 'optional',
    });
  };
  for (const r of item.requires ?? []) visit(r);
  return out;
}

/** The installed packages that need `id`: the report's own `dependents`, else worked out from the others' `requires`. */
export function dependentsOf(id: string, installed: LibraryItem[], reg?: RegistryItem[]): { id: string; title: string }[] {
  const self = installed.find((p) => sameId(p.id, id));
  const names = new Set<string>((self?.dependents ?? []).map(bare));
  for (const p of installed) if (p.requires?.some((r) => sameId(r.id, id))) names.add(bare(p.id));
  for (const i of reg ?? []) {
    if (i.installed && i.requires?.some((r) => sameId(r.id, id))) names.add(bare(i.id));
    if (sameId(i.id, id) && i.installed) for (const d of i.dependents ?? []) names.add(bare(d));
  }
  names.delete(bare(id));
  return [...names].map((n) => {
    const p = installed.find((x) => bare(x.id) === n);
    const r = reg?.find((x) => bare(x.id) === n);
    return { id: p?.id ?? r?.id ?? n, title: p?.title || r?.title || shortName(n) };
  });
}

/** The full set that goes when `id` goes: its dependents, and theirs, the one furthest from it first (so each goes before what it needs). */
export function removalOrder(id: string, installed: LibraryItem[], reg?: RegistryItem[]): { id: string; title: string }[] {
  const out: { id: string; title: string }[] = [];
  const seen = new Set<string>([bare(id)]);
  const walk = (x: string): void => {
    for (const d of dependentsOf(x, installed, reg)) {
      if (seen.has(bare(d.id))) continue;
      seen.add(bare(d.id));
      walk(d.id);
      out.push(d);
    }
  };
  walk(id);
  return out;
}

/** Anything the Update all list needs ordered: an id, whether it is a library, and what it needs. */
export interface Orderable {
  id: string;
  kind: 'package' | 'library';
  requires?: PkgRequire[];
}

/** Libraries first, then the packages that need them: dependencies before dependents, the given order otherwise. */
export function orderUpdates<T extends Orderable>(entries: T[]): T[] {
  const out: T[] = [];
  const done = new Set<string>();
  const ids = new Set(entries.map((e) => bare(e.id)));
  const place = (e: T, trail: string[]): void => {
    const k = bare(e.id);
    if (done.has(k) || trail.includes(k)) return;
    for (const r of e.requires ?? []) {
      const d = entries.find((x) => sameId(x.id, r.id));
      if (d && ids.has(bare(d.id))) place(d, [...trail, k]);
    }
    done.add(k);
    out.push(e);
  };
  for (const e of entries.filter((x) => x.kind === 'library')) place(e, []);
  for (const e of entries.filter((x) => x.kind !== 'library')) place(e, []);
  return out;
}
