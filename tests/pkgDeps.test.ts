// The dependency helpers: versions and ranges, the install plan, who needs a package, the removal and update order.
import { describe, expect, it } from 'vitest';
import type { LibraryItem, RegistryItem } from '../src/api/mudlet';
import { dependentsOf, installedVersions, orderUpdates, planDeps, removalOrder, satisfies } from '../src/lib/pkgDeps';

const reg = (name: string, over: Partial<RegistryItem> = {}): RegistryItem => ({
  id: `c/waypointmu/${name}`, namespace: 'c/waypointmu', name, title: name, version: '1.0.0', kind: 'package', packageKind: 'world', platforms: [], installed: false, ...over,
});
const lib = (name: string, over: Partial<LibraryItem> = {}): LibraryItem =>
  ({ id: `c/waypointmu/${name}`, title: name, kind: 'wpk', version: '1.0.0', worlds: [], ...over }) as LibraryItem;

describe('satisfies', () => {
  it('reads caret, tilde, >= and exact ranges', () => {
    expect(satisfies('0.1.4', '^0.1.4')).toBe(true);
    expect(satisfies('0.1.9', '^0.1.4')).toBe(true);
    expect(satisfies('0.1.3', '^0.1.4')).toBe(false);
    expect(satisfies('0.2.0', '^0.1.4')).toBe(false);
    expect(satisfies('1.9.0', '^1.2.0')).toBe(true);
    expect(satisfies('2.0.0', '^1.2.0')).toBe(false);
    expect(satisfies('1.2.9', '~1.2.0')).toBe(true);
    expect(satisfies('1.3.0', '~1.2.0')).toBe(false);
    expect(satisfies('2.0.0', '>=1.0.0')).toBe(true);
    expect(satisfies('1.0.1', '1.0.0')).toBe(false);
    expect(satisfies('0.0.1', undefined)).toBe(true);
    expect(satisfies(undefined, '^1.0.0')).toBe(false);
  });
});

describe('planDeps', () => {
  const core = reg('layout-core', { kind: 'library', version: '0.1.4' });
  const art = reg('art-kit', { kind: 'library', version: '0.1.0', requires: [{ id: 'c/waypointmu/layout-core', range: '^0.1.0' }] });
  const chat = reg('chat', { requires: [{ id: 'c/waypointmu/art-kit', range: '^0.1.0' }, { id: 'c/waypointmu/layout-core', range: '^0.1.4' }, { id: 'c/waypointmu/gone' }] });

  it('lists the deepest library first, once each, and marks have / too old / missing', () => {
    const have = installedVersions([lib('layout-core', { version: '0.1.3' })], []);
    const rows = planDeps(chat, [core, art, chat], have);
    expect(rows.map((r) => r.id)).toEqual(['c/waypointmu/layout-core', 'c/waypointmu/art-kit', 'c/waypointmu/gone']);
    expect(rows[0]).toMatchObject({ tooOld: true, have: false, installedVersion: '0.1.3' });
    expect(rows[1]).toMatchObject({ have: false, tooOld: false });
    expect(rows[2]).toMatchObject({ missing: true });
  });

  it('says have when the installed version fits, and gives nothing when the item needs nothing (or the field is absent)', () => {
    const have = installedVersions([lib('layout-core', { version: '0.1.5' })], []);
    expect(planDeps(chat, [core, art, chat], have)[0].have).toBe(true);
    expect(planDeps(reg('plain'), [core], have)).toEqual([]);
  });
});

describe('who needs what', () => {
  const items = [
    lib('layout-core', { kind: 'lib', dependents: ['c/waypointmu/chat'] }),
    lib('chat', { requires: [{ id: 'c/waypointmu/layout-core' }] }),
    lib('bar', { requires: [{ id: 'c/waypointmu/chat' }] }),
  ];
  it('uses the report dependents and the others requires', () => {
    expect(dependentsOf('c/waypointmu/layout-core', items).map((d) => d.id)).toEqual(['chat'].map((x) => `c/waypointmu/${x}`));
    expect(dependentsOf('c/waypointmu/bar', items)).toEqual([]);
  });
  it('removal order puts the furthest dependent first and never lists the package itself', () => {
    expect(removalOrder('c/waypointmu/layout-core', items).map((d) => d.id)).toEqual(['c/waypointmu/bar', 'c/waypointmu/chat']);
  });
  it('degrades to nothing when no field says anything', () => {
    expect(dependentsOf('c/waypointmu/chat', [lib('chat'), lib('x')])).toEqual([]);
  });
});

describe('orderUpdates', () => {
  it('puts libraries first, then the packages that need them, keeping the given order otherwise', () => {
    const e = [
      { id: 'c/waypointmu/chat', kind: 'package' as const, requires: [{ id: 'c/waypointmu/layout-core' }] },
      { id: 'c/waypointmu/other', kind: 'package' as const },
      { id: 'c/waypointmu/layout-core', kind: 'library' as const },
    ];
    expect(orderUpdates(e).map((x) => x.id)).toEqual(['c/waypointmu/layout-core', 'c/waypointmu/chat', 'c/waypointmu/other']);
  });
  it('puts a package after a package it needs', () => {
    const e = [
      { id: 'a', kind: 'package' as const, requires: [{ id: 'b' }] },
      { id: 'b', kind: 'package' as const },
    ];
    expect(orderUpdates(e).map((x) => x.id)).toEqual(['b', 'a']);
  });
});
