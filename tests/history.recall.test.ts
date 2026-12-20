import { beforeEach, describe, expect, it } from 'vitest';
import { clearHistories, getHistory, recordHistory, seedHistory } from '../src/state/history';
import { historyUnavailable } from '../src/components/history/HistoryBrowser';
import type { EngineAPI } from '../src/api/types';

const fake = (stored: string[], opts: { fail?: string } = {}) =>
  ({
    recordHistory: async (_id: string, t: string) => {
      if (opts.fail) throw new Error(opts.fail);
      stored.push(t);
    },
    history: async () => {
      if (opts.fail) throw new Error(opts.fail);
      return { entries: [...stored].reverse().map((text, id) => ({ id, ts: id, text })), total: stored.length };
    },
    setsSecretSetting: async () => false,
  }) as unknown as EngineAPI;

describe('the recall list of a world', () => {
  beforeEach(() => clearHistories());

  it('survives leaving the world and coming back (seed on switch)', async () => {
    const stored: string[] = [];
    const e = fake(stored);
    recordHistory(e, '@home/trek', 'look');
    recordHistory(e, '@home/trek', 'north');
    await seedHistory(e, '@home/trek');
    recordHistory(e, '@home/mush', 'who');
    await seedHistory(e, '@home/mush');
    await seedHistory(e, '@home/trek'); // back in trek
    expect(getHistory('@home/trek')).toEqual(['look', 'north', 'who'].slice(0, 2).concat(['who']));
  });

  it('records and recalls for a relay-held world, and reads what the store gained while it was away', async () => {
    const stored: string[] = [];
    const e = fake(stored);
    const id = '@relay/x:beta';
    await seedHistory(e, id); // opened with nothing stored
    expect(getHistory(id)).toEqual([]);
    recordHistory(e, id, 'look');
    expect(getHistory(id)).toEqual(['look']);
    stored.unshift('written elsewhere'); // another window / the relay's own store
    await seedHistory(e, id); // coming back to the world
    expect(getHistory(id)).toEqual(['written elsewhere', 'look']);
  });

  it('is not wiped when the store behind it has nothing or cannot be read', async () => {
    const lost = fake([], {});
    recordHistory(lost, '@home/trek', 'look');
    recordHistory(lost, '@home/trek', 'north');
    const empty = { ...lost, recordHistory: async () => undefined, history: async () => ({ entries: [], total: 0 }) } as unknown as EngineAPI;
    await seedHistory(empty, '@home/trek');
    expect(getHistory('@home/trek')).toEqual(['look', 'north']);
    const broken = fake([], { fail: 'no session' });
    await seedHistory(broken, '@home/trek');
    expect(getHistory('@home/trek')).toEqual(['look', 'north']);
  });

  it('is emptied by the dialog after a clear (authoritative seed)', async () => {
    const stored: string[] = [];
    const e = fake(stored);
    recordHistory(e, 's', 'look');
    await seedHistory(e, 's');
    stored.length = 0;
    await seedHistory(e, 's', { authoritative: true });
    expect(getHistory('s')).toEqual([]);
  });
});

describe('the history dialog when the store cannot answer', () => {
  it('says why, instead of "No commands remembered yet"', () => {
    expect(historyUnavailable(new Error('no session x'))).toBe('History is not available for this world: no session x');
    expect(historyUnavailable('History is not available for this world: relay gone')).toBe(
      'History is not available for this world: relay gone',
    );
  });
});
