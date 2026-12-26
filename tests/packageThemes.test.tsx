import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useSessions, useSettings, useUi } from '../src/state/stores';
import { useTheme } from '../src/state/hooks';
import { usePublishTheme } from '../src/state/publishTheme';
import { allThemes, setThemes } from '../src/themes';
import { answerThemeOffer, followPackageThemes, undoPackageTheme, useAppliedTheme, useThemeOffers } from '../src/themes/packageThemes';
import { useTabThemes } from '../src/themes/tabThemes';

const A = 'pkg-mapper-0a1b2c-night';
const B = 'pkg-other-3d4e5f-sand';

/** An engine that keeps themes and worlds, and lets the test speak as the client's engine. */
function fakeEngine() {
  const base = allThemes()[0]!;
  const themes = [...allThemes()];
  const heard: Record<string, (p: never) => void> = {};
  const engine = {
    on: vi.fn((name: string, f: (p: never) => void) => {
      heard[name] = f;
      return () => delete heard[name];
    }),
    activate: vi.fn(async () => undefined),
    saveTheme: vi.fn(async (id: string, json: string) => {
      themes.push({ ...base, ...JSON.parse(json), id, chrome: base.chrome, ansi: base.ansi });
    }),
    listThemes: vi.fn(async () => ({ themes })),
    saveWorld: vi.fn(async (w) => w),
    saveSettings: vi.fn(async () => undefined),
    setClientThemes: vi.fn(async () => undefined),
  };
  const say = (name: string, p: unknown) => heard[name]!(p as never);
  const offer = (n: number, session: string, themeId: string, client = false) => {
    say('package-theme', { theme: { id: themeId, name: themeId, kind: 'dark' } });
    say('theme-offer', { offer: n, owner: 'pkg:x', session, client, themeId });
  };
  return { engine: engine as never, spy: engine, offer };
}

describe('package themes are per world', () => {
  const world = (id: string) => ({ id, name: id, host: 'h', port: 1 });
  let regular = '';
  const offs: (() => void)[] = [];
  const follow = (e: never) => offs.push(followPackageThemes(e));
  afterEach(() => offs.splice(0).forEach((off) => off()));
  beforeEach(() => {
    localStorage.clear();
    useTabThemes.setState({ by: {} });
    setThemes({ themes: allThemes().filter((t) => !t.id.startsWith('pkg-')), problems: [] });
    useThemeOffers.setState({ queue: [] });
    useAppliedTheme.setState({ applied: undefined });
    regular = allThemes()[1]!.id;
    useSettings.setState({ settings: { ...useSettings.getState().settings, theme: regular } });
    useUi.setState({ worlds: [world('a'), world('b'), world('c')] } as never);
    useSessions.setState({ fg: 'ta', sessions: { ta: { id: 'ta', worldId: 'a' }, tb: { id: 'tb', worldId: 'b' }, tc: { id: 'tc', worldId: 'c' } } } as never);
  });

  it('two themed worlds and one unthemed, switching among them', async () => {
    const { engine, spy, offer } = fakeEngine();
    useUi.setState({ engine } as never);
    follow(engine);
    const shown = renderHook(() => {
      usePublishTheme(engine);
      return useTheme().id;
    });
    const show = (tab: string) => act(() => useSessions.setState({ fg: tab }));

    offer(1, 'ta', A);
    offer(2, 'tb', B);
    // a world with no theme of the player's takes its package's without a question
    await waitFor(() => expect(spy.saveWorld).toHaveBeenCalledTimes(2));
    expect(useThemeOffers.getState().queue).toHaveLength(0);

    for (const [tab, want] of [['ta', A], ['tb', B], ['tc', regular], ['ta', A], ['tc', regular]] as const) {
      show(tab);
      expect(shown.result.current, tab).toBe(want);
    }
    expect(useSettings.getState().settings.theme).toBe(regular);
    expect(spy.saveSettings).not.toHaveBeenCalled();
    const [all, by] = spy.setClientThemes.mock.lastCall as unknown as [{ id: string }, Record<string, { id: string }>];
    expect([all.id, by.ta?.id, by.tb?.id, by.tc]).toEqual([regular, A, B, undefined]);
    // closing every tab leaves the regular theme
    act(() => useSessions.setState({ fg: '', sessions: {} }));
    expect(shown.result.current).toBe(regular);
  });

  it('a client-wide theme is the regular one; a themed world still shows its own; no is remembered', async () => {
    const { engine, offer } = fakeEngine();
    useUi.setState({ engine, worlds: [{ ...world('a'), theme: allThemes()[2]!.id }, world('c')] } as never);
    follow(engine);
    const shown = renderHook(() => useTheme().id);
    offer(1, '', B, true);
    await waitFor(() => expect(useThemeOffers.getState().queue).toHaveLength(1));
    await act(() => answerThemeOffer(engine, useThemeOffers.getState().queue[0]!, true));
    expect(shown.result.current).toBe(allThemes()[2]!.id);
    act(() => useSessions.setState({ fg: 'tc' }));
    expect(shown.result.current).toBe(B);

    offer(2, 'tc', A);
    await waitFor(() => expect(useAppliedTheme.getState().applied?.themeId).toBe(A));
    await act(() => undoPackageTheme(engine, useAppliedTheme.getState().applied!));
    offer(3, 'tc', A);
    await new Promise((r) => setTimeout(r, 20));
    expect(useThemeOffers.getState().queue).toHaveLength(0);
    expect(shown.result.current).toBe(B);
  });

  it('a tab with no saved world takes it for that tab, and keeps it when the world is saved', async () => {
    const { engine, spy, offer } = fakeEngine();
    useUi.setState({ engine, toasts: [] } as never);
    useSessions.setState({ fg: 'q', sessions: { q: { id: 'q' }, tc: { id: 'tc', worldId: 'c' } } } as never);
    follow(engine);
    const shown = renderHook(() => {
      usePublishTheme(engine);
      return useTheme().id;
    });
    offer(1, 'q', A);
    await waitFor(() => expect(shown.result.current).toBe(A));
    expect(useThemeOffers.getState().queue).toHaveLength(0);
    act(() => useSessions.setState({ fg: 'tc' }));
    expect(shown.result.current).toBe(regular);
    act(() => useSessions.setState({ fg: 'q' }));
    expect(spy.saveWorld).not.toHaveBeenCalled();
    act(() => useSessions.setState({ fg: 'q', sessions: { q: { id: 'q', worldId: 'c' } } } as never));
    await waitFor(() => expect(spy.saveWorld).toHaveBeenCalledWith(expect.objectContaining({ id: 'c', theme: A })));
    expect(shown.result.current).toBe(A);
  });

  it('Undo goes back and is remembered; over the player\'s own theme it asks', async () => {
    const { engine, offer } = fakeEngine();
    useUi.setState({ engine, toasts: [], worlds: [world('a'), { ...world('b'), theme: allThemes()[2]!.id }] } as never);
    follow(engine);
    offer(1, 'ta', A);
    await waitFor(() => expect(useAppliedTheme.getState().applied?.themeId).toBe(A));
    await act(() => undoPackageTheme(engine, useAppliedTheme.getState().applied!));
    expect(useUi.getState().worlds[0]!.theme).toBeUndefined();
    offer(2, 'ta', A);
    await waitFor(() => expect(useUi.getState().toasts.map((t) => t.text).join()).toContain('keep yours'));
    expect(useUi.getState().worlds[0]!.theme).toBeUndefined();

    offer(3, 'tb', B);
    await waitFor(() => expect(useThemeOffers.getState().queue).toHaveLength(1));
    expect(useUi.getState().worlds[1]!.theme).toBe(allThemes()[2]!.id);
  });
});
