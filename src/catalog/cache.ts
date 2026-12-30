/**
 * A lasting index of the catalog entries and result pages a player has seen, for a client that opts in (the
 * phone app). Saved answers come first, old ones are asked for again behind them, changed and removed entries
 * are settled with `catalog_changes`, and without a network the saved games still show. It never asks for
 * more than the page wanted. Web and desktop do not use it.
 */
import { rpc } from './api';
import { getListed, search, type Entry, type Filters, type Page, type Sort } from './data';

/** Where the index lives: one text, kept by the client. */
export interface CatalogStore {
  load(): Promise<string | null>;
  save(text: string): Promise<void>;
}

/** The catalog client throws this (or anything with `offline`) when the site cannot be reached. */
export class CatalogUnreachable extends Error {
  readonly offline = true;
}
const unreachable = (e: unknown): boolean => (e as { offline?: unknown } | null)?.offline === true;

export interface Answer<T> {
  value: T;
  /** From the index, not asked for now. */
  cached?: true;
  /** Old: ask again with `fresh` for the site's answer. */
  stale?: true;
  /** The site cannot be reached. */
  offline?: true;
}

export interface Query {
  q: string;
  filters: Filters;
  sort: Sort;
  after: string | null;
}

interface Kept<T> {
  v: T;
  at: number;
  used: number;
}
interface Index {
  format: 1;
  synced: number;
  entries: Record<string, Kept<Entry>>;
  pages: Record<string, Kept<{ ids: string[]; next: string | null }>>;
  other: Record<string, Kept<unknown>>;
}

const MINUTE = 60_000;
const JUST = 5_000;
const PAGE_OLD = 5 * MINUTE;
const ENTRY_OLD = 60 * MINUTE;
const SYNC_EVERY = 60 * MINUTE;
/** In characters of the saved text: about a thousand games. */
export const MAX_SIZE = 2_000_000;

const empty = (): Index => ({ format: 1, synced: 0, entries: {}, pages: {}, other: {} });

export function catalogCache(store: CatalogStore, { now = Date.now, maxSize = MAX_SIZE } = {}) {
  let index: Promise<Index> | null = null;
  let saving: Promise<void> = Promise.resolve();
  let syncing: Promise<void> | null = null;
  const asking = new Map<string, Promise<unknown>>();

  const open = (): Promise<Index> =>
    (index ??= store.load().then(
      (text) => {
        try {
          const i = JSON.parse(text ?? '') as Index;
          return i?.format === 1 ? i : empty();
        } catch {
          return empty();
        }
      },
      () => empty(),
    ));

  const kept = <T,>(v: T): Kept<T> => ({ v, at: now(), used: now() });

  /** Drops what was used longest ago until the text fits: pages before entries of the same age. */
  const fit = (i: Index): string => {
    let text = JSON.stringify(i);
    if (text.length <= maxSize) return text;
    const all = [i.pages, i.entries, i.other]
      .flatMap((map) => Object.entries(map as Record<string, Kept<unknown>>).map(([key, k]) => ({ map, key, used: k.used, size: JSON.stringify(k).length + key.length + 4 })))
      .sort((a, b) => a.used - b.used);
    let over = text.length - maxSize;
    for (const x of all) {
      if (over <= 0) break;
      delete (x.map as Record<string, unknown>)[x.key];
      over -= x.size;
    }
    text = JSON.stringify(i);
    return text;
  };

  // a store that cannot write (full, or gone) leaves a working index in memory
  const save = (i: Index): void => {
    saving = saving.then(() => store.save(fit(i))).catch(() => undefined);
  };

  /** One request at a time for the same thing. */
  const once = <T,>(key: string, ask: () => Promise<T>): Promise<T> => {
    let p = asking.get(key) as Promise<T> | undefined;
    if (!p) {
      p = ask().finally(() => asking.delete(key));
      asking.set(key, p);
    }
    return p;
  };

  /** Saved first; old ones are asked for behind the answer. `fresh` waits for the site. */
  async function answer<T>(key: string, had: { v: T; at: number } | undefined, old: number, fresh: boolean, ask: () => Promise<T>): Promise<Answer<T>> {
    if (had && !fresh) {
      if (now() - had.at < old) return { value: had.v, cached: true };
      void once(key, ask).catch(() => undefined);
      return { value: had.v, cached: true, stale: true };
    }
    // what the background ask has just brought is fresh enough
    if (had && now() - had.at < JUST) return { value: had.v };
    try {
      return { value: await once(key, ask) };
    } catch (e) {
      if (had && unreachable(e)) return { value: had.v, cached: true, offline: true };
      throw e;
    }
  }

  const forget = (i: Index, id: string): void => {
    delete i.entries[id];
    delete i.other[`activity:${id}`];
    for (const p of Object.values(i.pages)) p.v.ids = p.v.ids.filter((x) => x !== id);
  };

  /** Offline and never asked: what is saved and fits, as one page. */
  const fromEntries = (i: Index, { q, filters, sort }: Query): Page => {
    const want = q.trim().toLowerCase();
    const items = Object.values(i.entries)
      .map((k) => k.v)
      .filter((e) => !want || `${e.name} ${e.tagline}`.toLowerCase().includes(want))
      .filter((e) => (filters.genres ?? []).every((g) => e.genres.includes(g)))
      .filter((e) => !filters.codebase || e.codebase === filters.codebase)
      .filter((e) => !filters.languages?.length || !e.language || filters.languages.includes(e.language))
      .sort((a, b) => (sort === 'name' ? 0 : b.followers - a.followers) || a.name.localeCompare(b.name));
    return { items, next: null } as Page;
  };

  return {
    async search(query: Query, fresh = false): Promise<Answer<Page>> {
      const i = await open();
      const key = JSON.stringify([query.q, query.filters, query.sort, query.after]);
      const page = i.pages[key];
      let had: { v: Page; at: number } | undefined;
      if (page) {
        page.used = now();
        const items = page.v.ids.flatMap((id) => {
          const e = i.entries[id];
          if (e) e.used = now();
          return e ? [e.v] : [];
        });
        // a page that has lost most of itself to the size cap is asked for again
        if (items.length === page.v.ids.length) had = { v: { items, next: page.v.next } as Page, at: page.at };
      }
      try {
        return await answer(`page:${key}`, had, PAGE_OLD, fresh, async () => {
          const got = await search(query.q, query.filters, query.sort, query.after);
          for (const e of got.items) i.entries[e.id] = kept(e);
          i.pages[key] = kept({ ids: got.items.map((e) => e.id), next: got.next ?? null });
          save(i);
          return got;
        });
      } catch (e) {
        if (!unreachable(e) || query.after || !Object.keys(i.entries).length) throw e;
        return { value: fromEntries(i, query), cached: true, offline: true };
      }
    },

    async entry(id: string, fresh = false): Promise<Answer<Entry>> {
      const i = await open();
      const had = i.entries[id];
      if (had) had.used = now();
      return answer(`entry:${id}`, had, ENTRY_OLD, fresh, async () => {
        const e = await getListed(id);
        i.entries[id] = kept(e);
        save(i);
        return e;
      });
    },

    /** Anything else worth keeping (the facets, a game's activity). */
    async keep<T>(key: string, old: number, ask: () => Promise<T>): Promise<Answer<T>> {
      const i = await open();
      const had = i.other[key] as Kept<T> | undefined;
      if (had) had.used = now();
      return answer(`other:${key}`, had, old, false, async () => {
        const v = await ask();
        i.other[key] = kept(v);
        save(i);
        return v;
      });
    },

    /** Asks what changed among the saved entries, at most hourly. Failure waits for the next call. */
    sync(): Promise<void> {
      syncing ??= (async () => {
        const i = await open();
        if (now() - i.synced < SYNC_EVERY) return;
        const ids = Object.keys(i.entries);
        for (let at = 0; at < ids.length; at += 1000) {
          const part = ids.slice(at, at + 1000);
          const out = await rpc<(Entry | { id: string; state: 'gone' })[]>('catalog_changes', {
            ids: part,
            versions: part.map((id) => Number((i.entries[id]?.v as { version?: number } | undefined)?.version) || 0),
          });
          for (const e of out) {
            if (e.state === 'gone') forget(i, e.id);
            else if (i.entries[e.id]) i.entries[e.id] = { ...i.entries[e.id], v: e as Entry, at: now() };
          }
        }
        i.synced = now();
        save(i);
      })()
        .catch(() => undefined)
        .finally(() => {
          syncing = null;
        });
      return syncing;
    },

    /** Resolves when everything asked for so far is written. */
    settled: (): Promise<void> => saving,
  };
}

export type CatalogCache = ReturnType<typeof catalogCache>;
