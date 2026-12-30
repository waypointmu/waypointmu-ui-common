import { afterEach, expect, test } from 'vitest';
import { setCatalogApi } from '../src/catalog/api';
import { catalogCache, CatalogUnreachable, type CatalogStore, type Query } from '../src/catalog/cache';

const game = (id: string, more: object = {}) => ({ id, name: id, tagline: '', genres: ['fantasy'], codebase: 'rom', language: 'en', followers: 0, version: 1, ...more });
const q: Query = { q: '', filters: {}, sort: 'popular', after: null };

function fake() {
  const asked: { fn: string; args: Record<string, unknown> }[] = [];
  const site = { up: true, items: [game('a'), game('b')], changes: [] as object[] };
  setCatalogApi({
    rpc: async <T>(fn: string, args: object = {}): Promise<T> => {
      asked.push({ fn, args: args as Record<string, unknown> });
      if (!site.up) throw new CatalogUnreachable('no network');
      if (fn === 'catalog_search') return { items: site.items, next: 'two' } as T;
      if (fn === 'catalog_get') return game((args as { p_id: string }).p_id) as T;
      return site.changes as T;
    },
    rows: async () => [],
  });
  let text: string | null = null;
  const store: CatalogStore = { load: async () => text, save: async (t) => void (text = t) };
  let time = 1_000_000_000;
  const clock = { now: () => time, pass: (ms: number) => (time += ms) };
  return { asked, site, store, clock, size: () => text?.length ?? 0 };
}
afterEach(() => setCatalogApi(null));

test('a seen page is answered from the index, also after a restart', async () => {
  const f = fake();
  const first = catalogCache(f.store, { now: f.clock.now });
  expect((await first.search(q)).cached).toBeUndefined();
  await first.settled();
  const again = await catalogCache(f.store, { now: f.clock.now }).search(q);
  expect(again).toMatchObject({ cached: true, value: { next: 'two' } });
  expect(again.stale).toBeUndefined();
  expect(again.value.items.map((e) => e.id)).toEqual(['a', 'b']);
  expect(f.asked).toHaveLength(1);
});

test('an old page is answered at once and asked for behind; fresh waits for that answer', async () => {
  const f = fake();
  const c = catalogCache(f.store, { now: f.clock.now });
  await c.search(q);
  f.clock.pass(10 * 60_000);
  f.site.items = [game('c')];
  const old = await c.search(q);
  expect(old).toMatchObject({ cached: true, stale: true });
  expect(old.value.items.map((e) => e.id)).toEqual(['a', 'b']);
  expect((await c.search(q, true)).value.items.map((e) => e.id)).toEqual(['c']);
  expect(f.asked).toHaveLength(2);
});

test('offline: saved pages, else the saved games that fit', async () => {
  const f = fake();
  const c = catalogCache(f.store, { now: f.clock.now });
  await c.search(q);
  f.site.up = false;
  f.clock.pass(10_000);
  expect(await c.search(q, true)).toMatchObject({ offline: true, value: { next: 'two' } });
  const other = await c.search({ ...q, q: 'b' });
  expect(other).toMatchObject({ offline: true, value: { next: null } });
  expect(other.value.items.map((e) => e.id)).toEqual(['b']);
  await expect(c.search({ ...q, after: 'two' })).rejects.toThrow('no network');
  await expect(c.entry('zz')).rejects.toThrow('no network');
});

test('changed and removed games are settled with catalog_changes, by id and version', async () => {
  const f = fake();
  const c = catalogCache(f.store, { now: f.clock.now });
  await c.search(q);
  f.site.changes = [game('a', { name: 'renamed', version: 2 }), { id: 'b', state: 'gone' }];
  await c.sync();
  expect(f.asked.at(-1)).toEqual({ fn: 'catalog_changes', args: { ids: ['a', 'b'], versions: [1, 1] } });
  expect((await c.search(q)).value.items.map((e) => e.name)).toEqual(['renamed']);
  await c.sync(); // not again within the hour
  expect(f.asked.filter((a) => a.fn === 'catalog_changes')).toHaveLength(1);
});

test('the saved text is held under its cap, oldest first', async () => {
  const f = fake();
  const c = catalogCache(f.store, { now: f.clock.now, maxSize: 1500 });
  for (let i = 0; i < 30; i++) {
    f.clock.pass(1000);
    await c.entry(`game-${i}`);
  }
  await c.settled();
  expect(f.size()).toBeLessThanOrEqual(1500);
  expect((await c.entry('game-29')).cached).toBe(true);
  expect((await c.entry('game-0')).cached).toBeUndefined();
});
