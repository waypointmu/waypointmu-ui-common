// Suggested filters, the app side: announced once, only when new, never applied, nothing stored but hashes.
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAnnouncements, useAnnouncements } from '../src/a11y/announce';
import { resetA11y, useA11y } from '../src/a11y/store';
import { FILTERS_KEY, resetFilters, useFilters } from '../src/a11y/filter/settings';
import { lookForNew, markTold, useSuggestions } from '../src/a11y/filter/suggestions';
import { resetWorldFilters } from '../src/a11y/filter/pipeline';
import { A11yWatchers } from '../src/a11y/Watchers';
import { getBuffer, resetStores, useSessions } from '../src/state/stores';
import { mkLine } from './helpers';

const said: string[] = [];
const heard = (): string[] => said;
const noise = (n: number, from = 0): string[] => Array.from({ length: n }, (_, i) => `The sensor reads ${100 + from + i} at 12:00:11`);
const WORDS = ['river', 'lantern', 'copper', 'whisper', 'harbour', 'meadow', 'cipher', 'orchid', 'granite', 'saddle'];
const calm = (n: number): string[] => Array.from({ length: n }, (_, i) => `The ${WORDS[i % 10]} and the ${WORDS[Math.floor(i / 10) % 10]} meet ${WORDS[Math.floor(i / 100) % 10]}`);
function fill(texts: string[], from = 1): void {
  useSessions.getState().upsert({ id: 's1', name: 'Cairn', host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1, unread: 0 } as never);
  useSessions.getState().setFg('s1');
  act(() => void getBuffer('s1').merge(texts.map((t, k) => mkLine('s1', from + k, t))));
}

beforeEach(() => {
  resetStores();
  resetAnnouncements();
  resetA11y();
  resetFilters();
  resetWorldFilters();
  window.localStorage.clear();
  useSuggestions.setState({ bySession: {}, told: [] });
  useA11y.getState().set({ enabled: true, nativeNotify: false });
  said.length = 0;
  unsub = useAnnouncements.subscribe((s) => {
    const t = s.polite.at(-1)?.text;
    if (t && said.at(-1) !== t) said.push(t);
  });
  vi.useFakeTimers();
});
let unsub = (): void => undefined;
afterEach(() => {
  unsub();
  cleanup();
  vi.useRealTimers();
});

describe('suggested filters announced', () => {
  it('says "N suggested filters. Alt+Shift+F opens the manager" once, when something new appears', () => {
    fill([...calm(30), ...noise(9)]);
    render(<A11yWatchers />);
    act(() => void vi.advanceTimersByTime(31_000));
    expect(heard().filter((t) => /suggested filter/.test(t))).toEqual(['1 suggested filter. Alt+Shift+F opens the manager.']);
    act(() => void vi.advanceTimersByTime(5 * 60_000));
    expect(heard().filter((t) => /suggested filter/.test(t))).toHaveLength(1); // the same ones: not again
  });
  it('says nothing when the switch is off, or the mode is off, or the suggestion was dismissed', () => {
    fill([...calm(30), ...noise(9)]);
    useFilters.getState().patch({ suggest: { on: false, dismissed: [] } });
    render(<A11yWatchers />);
    act(() => void vi.advanceTimersByTime(61_000));
    expect(heard().filter((t) => /suggested filter/.test(t))).toEqual([]);
    useFilters.getState().patch({ suggest: { on: true, dismissed: [] } });
    const first = lookForNew().fresh;
    expect(first).toHaveLength(1);
    useSuggestions.getState().dismiss(useSuggestions.getState().bySession.s1[0]);
    expect(lookForNew()).toEqual({ n: 0, fresh: [] });
  });
  it('a later, different kind of noise is new: told again; the same one is not', () => {
    fill([...calm(30), ...noise(9)]);
    const a = lookForNew();
    markTold(a.fresh);
    expect(lookForNew().fresh).toEqual([]);
    fill(Array.from({ length: 9 }, (_, i) => `Pip ${i} squeaks loudly`), 100);
    const b = lookForNew();
    expect(b.n).toBe(2);
    expect(b.fresh).toHaveLength(1);
  });
  it('keeps nothing in storage except dismissed hashes, and never applies a filter by itself', () => {
    fill([...calm(30), ...noise(9)]);
    lookForNew();
    expect(useFilters.getState().userRules).toEqual([]);
    useSuggestions.getState().dismiss(useSuggestions.getState().bySession.s1[0]);
    const stored = JSON.parse(window.localStorage.getItem(FILTERS_KEY)!);
    expect(stored.suggest.dismissed).toEqual([expect.stringMatching(/^s-[0-9a-f]{8}$/)]);
    expect(window.localStorage.getItem(FILTERS_KEY)).not.toMatch(/sensor/i);
    for (let i = 0; i < localStorage.length; i++) expect(localStorage.getItem(localStorage.key(i)!)).not.toMatch(/sensor reads/i);
  });
});
