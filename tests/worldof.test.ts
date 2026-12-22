import { describe, expect, it } from 'vitest';
import { isTab, tabKeyOf, worldOf } from '../src/lib/worldof';
import { worldKey } from '../src/lib/worldkey';

describe('worldOf: the one rule for a tab\'s local world', () => {
  it('reads worldId for a tab of this computer', () => expect(worldOf({ worldId: 'w1' })).toBe('w1'));
  it('reads localWorldId for a relay tab, whose worldId is empty', () => {
    expect(worldOf({ worldId: '', localWorldId: 'w2' })).toBe('w2');
    expect(worldOf({ localWorldId: 'w2' })).toBe('w2');
  });
  it('prefers worldId when both are there', () => expect(worldOf({ worldId: 'a', localWorldId: 'b' })).toBe('a'));
  it('is empty for a tab with no saved world, or no tab', () => {
    expect(worldOf({})).toBe('');
    expect(worldOf(undefined)).toBe('');
    expect(worldOf(null)).toBe('');
  });
});

describe('tab keys', () => {
  it('uses the tab key, the session id when there is none', () => {
    expect(tabKeyOf({ id: '@sq/1', tabKey: 'h|w:w1|1' })).toBe('h|w:w1|1');
    expect(tabKeyOf({ id: 'Hub' })).toBe('Hub');
  });
  it('knows a tab by its id, its key or an alias', () => {
    const t = { id: '@sq/2', tabKey: 'k', tabAliases: ['@sq/1'] };
    expect(isTab(t, '@sq/2')).toBe(true);
    expect(isTab(t, 'k')).toBe(true);
    expect(isTab(t, '@sq/1')).toBe(true);
    expect(isTab(t, 'other')).toBe(false);
    expect(isTab(t, '')).toBe(false);
  });
});

describe('worldKey (history and drafts)', () => {
  it('follows the local world of a relay tab, else the address', () => {
    expect(worldKey({ worldId: '', localWorldId: 'w9', host: 'H', port: 1 })).toBe('w-w9');
    expect(worldKey({ worldId: '', host: 'H', port: 1 })).toBe('h-h:1');
    expect(worldKey({ worldId: 'w1', host: 'H', port: 1 })).toBe('w-w1');
  });
});
