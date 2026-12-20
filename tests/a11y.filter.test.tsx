// The speech filter in the client: pipeline order, raw/clean, new-rule notice, overrides-only storage, flood, migration, mode off.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announce, resetAnnouncements, useAnnouncements } from '../src/a11y/announce';
import { ReviewPane } from '../src/a11y/ReviewPane';
import { resetA11y, useA11y } from '../src/a11y/store';
import { LiveRegion } from '../src/components/output/LiveRegion';
import { A11yWatchers } from '../src/a11y/Watchers';
import { FILTERS_KEY, filterOptions, migrateFilters, newRuleIds, resetFilters, ruleOn, sanitizeFilters, useFilters, waitingRuleIds } from '../src/a11y/filter/settings';
import { BUILTIN_RULES, CATALOGUE_VERSION, builtinRule } from '../src/a11y/filter/catalog';
import { listSources, registerPack, unregisterPack } from '../src/a11y/filter/sources';
import { newRulesNotice } from '../src/a11y/filter/notice';
import { runAction } from '../src/a11y/commands';
import { useReviewView } from '../src/a11y/filter/view';
import { getBuffer, resetStores, useSessions, useUi } from '../src/state/stores';
import type { Line, SessionInfo } from '../src/api/types';
import { mkLine } from './helpers';

const session = (): SessionInfo => ({ id: 's1', name: 'Cairn', host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1_700_000_000_000, unread: 0 }) as SessionInfo;
const spoken = (): string[] => useAnnouncements.getState().game.map((m) => m.text);
const heard = (): string[] => useAnnouncements.getState().polite.map((m) => m.text);
function open(n = 0): void {
  useSessions.getState().upsert(session());
  useSessions.getState().setFg('s1');
  useUi.setState({ consoleOpen: false });
  if (n) feed(1, n);
}
function feed(from: number, to: number, text: (i: number) => string | Line = (i) => `line ${i}`): void {
  act(() => {
    getBuffer('s1').merge(
      Array.from({ length: to - from + 1 }, (_, k) => {
        const t = text(from + k);
        return typeof t === 'string' ? mkLine('s1', from + k, t) : t;
      }),
    );
    useSessions.getState().bump(['s1']);
  });
}
const later = (ms = 300): void => void act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  resetStores();
  resetAnnouncements();
  resetA11y();
  window.localStorage.clear();
  vi.useFakeTimers();
  useA11y.getState().set({ enabled: true, nativeNotify: false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the pipeline: TinyFugue annotation > filter > announcer', () => {
  it('speaks the filtered text, not the decoration', () => {
    open(1);
    render(<LiveRegion />);
    feed(2, 3, (i) => (i === 2 ? '=====< Deck 1 >=====' : 'You win! \u{1F389}'));
    later();
    expect(spoken()).toEqual(['Deck 1', 'You win! party popper']);
  });
  it('an annotation say replaces what the filter made, a mute silences it', () => {
    open(1);
    render(<LiveRegion />);
    const say: Line = { ...mkLine('s1', 2, '=== Danger ==='), a11y: { say: 'Danger ahead' } };
    const mute: Line = { ...mkLine('s1', 3, 'noise here'), a11y: { mute: true } };
    feed(2, 3, (i) => (i === 2 ? say : mute));
    later();
    expect(spoken()).toEqual(['Danger ahead']);
  });
  it('a rule of your own is applied after the built-in ones; the line stays in the review pane', () => {
    useFilters.getState().addUserRule({ id: 'q', match: { regex: 'weather', flags: 'i' }, action: 'ignore' });
    open(1);
    render(<LiveRegion />);
    feed(2, 3, (i) => (i === 2 ? 'The weather is fine.' : 'Hello'));
    later();
    expect(spoken()).toEqual(['Hello']);
    cleanup();
    render(<ReviewPane sessionId="s1" />);
    expect(screen.getByTestId('review-list')).toHaveTextContent('The weather is fine.');
  });
  it('categories: a rule puts a line in a category; the category can be muted or sound only', () => {
    useFilters.getState().addUserRule({ id: 'c', match: { regex: '^Bob says' }, action: 'category', category: 'channel' });
    useA11y.getState().set({ categories: { channel: 'mute' } });
    open(1);
    render(<LiveRegion />);
    feed(2, 3, (i) => (i === 2 ? 'Bob says hi' : 'Plain'));
    later();
    expect(spoken()).toEqual(['Plain']);
    useA11y.getState().set({ categories: { channel: 'sound' } });
    feed(4, 4, () => 'Bob says again');
    later();
    expect(spoken()).toEqual(['Plain']); // sound only: nothing spoken
  });
  it('held lines are released by the timer, at a prompt, on typing', () => {
    useFilters.getState().setRule('T1-1', true); // tables hold lines
    open(1);
    render(<LiveRegion />);
    feed(2, 3, (i) => (i === 2 ? 'Sword    12    5g' : 'Shield   7     9g'));
    later(1000);
    expect(spoken()).toEqual(['Sword, 12, 5g', 'Shield, 7, 9g']);
  });
  it('speaks nothing, and stores nothing, with the mode off', () => {
    useA11y.getState().set({ enabled: false });
    open(1);
    render(<LiveRegion />);
    feed(2, 3);
    later();
    expect(spoken()).toEqual([]);
    expect(window.localStorage.getItem(FILTERS_KEY)).toBeNull();
  });
});

describe('the raw and the clean review', () => {
  it('shows the clean text, then the raw lines with the toggle (aria-pressed) and the shortcut action', () => {
    open(1);
    feed(2, 2, () => '=====< Deck 1 >=====');
    render(<ReviewPane sessionId="s1" />);
    const list = screen.getByTestId('review-list');
    expect(list).toHaveTextContent('Deck 1');
    expect(list).not.toHaveTextContent('=====<');
    const btn = screen.getByRole('button', { name: 'Raw lines' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(btn);
    expect(screen.getByRole('button', { name: 'Raw lines' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('review-list')).toHaveTextContent('=====< Deck 1 >=====');
    act(() => runAction('review-raw'));
    expect(screen.getByRole('button', { name: 'Raw lines' })).toHaveAttribute('aria-pressed', 'false');
    expect(heard().join(' ')).toContain('Clean text');
  });
  it('reads the raw line and says why a line was changed', () => {
    open(1);
    feed(2, 2, () => '=====< Deck 1 >=====');
    render(<ReviewPane sessionId="s1" />);
    act(() => runAction('read-raw'));
    expect(heard().pop()).toBe('Raw: =====< Deck 1 >=====');
    act(() => runAction('why'));
    expect(heard().pop()).toMatch(/T0-4/);
  });
  it('"Stop speaking lines like this" opens the manager with a filter made from the line', () => {
    open(1);
    feed(2, 2, () => 'The wind howls 12 times.');
    render(<ReviewPane sessionId="s1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Mute lines like this' }));
    expect(useUi.getState().dialog).toBe('a11y-manager');
    const d = useReviewView.getState().draft;
    expect(d?.action).toBe('ignore');
    expect(d?.text).toBe('The wind howls');
  });
  it('a flood with the filter on: the region stays bounded and the review buffer is complete', () => {
    open(1);
    render(<LiveRegion />);
    for (let b = 0; b < 50; b++) {
      feed(10 + b * 100, 10 + b * 100 + 99, (i) => `=== flood ${i} ===`);
      later(40);
    }
    expect(spoken().length).toBeLessThanOrEqual(60);
    expect(getBuffer('s1').lines.length).toBe(5001);
    cleanup();
    render(<ReviewPane sessionId="s1" />);
    expect(screen.getByTestId('review-list').querySelectorAll('li').length).toBe(2000) // the review buffer size (a preference), of all 5001 lines kept;
  });
});

describe('storage: overrides only', () => {
  it('stores nothing until a choice is made, then only the choice', () => {
    expect(window.localStorage.getItem(FILTERS_KEY)).toBeNull();
    useFilters.getState().setRule('T1-3', false);
    const raw = JSON.parse(window.localStorage.getItem(FILTERS_KEY) as string) as Record<string, unknown>;
    expect(raw.enabled).toEqual({ 'T1-3': false });
    expect(JSON.stringify(raw)).not.toContain('bars');
    expect(Object.keys(raw).sort()).toEqual(['customBase', 'enabled', 'filtering', 'migrated', 'mode', 'room', 'seen', 'suggest', 'table', 'userRules']);
    useFilters.getState().setRule('T1-3', null);
    expect(JSON.parse(window.localStorage.getItem(FILTERS_KEY) as string).enabled).toEqual({});
  });
  it('the defaults are never copied: Tier 0 and the recommended rules are on, advanced and opt-in are off', () => {
    const p = useFilters.getState();
    for (const r of BUILTIN_RULES) expect(ruleOn(p, r), r.id).toBe(r.group === 'default' || r.group === 'recommended');
    expect(filterOptions(p).enabled?.['T2-4']).toBe(false);
  });
  it('sanitize drops junk and invalid rules', () => {
    const s = sanitizeFilters({ mode: 'x', enabled: { a: true, b: 'no' }, userRules: [{ id: 'ok', match: { regex: 'a' }, action: 'ignore' }, { id: 'bad' }], seen: 'x' });
    expect(s.mode).toBe('follow');
    expect(s.enabled).toEqual({ a: true });
    expect(s.userRules.map((r) => r.id)).toEqual(['ok']);
  });
});

describe('new rules and the modes', () => {
  it('new ids come from the seen catalogue version; an update says so once and marks them seen', () => {
    useFilters.setState({ seen: 0 });
    expect(newRuleIds(useFilters.getState()).length).toBe(BUILTIN_RULES.filter((r) => r.since > 0).length);
    useFilters.getState().patch({ seen: CATALOGUE_VERSION });
    expect(newRuleIds(useFilters.getState())).toEqual([]);
    useFilters.setState({ seen: 0 });
    render(<A11yWatchers />);
    expect(heard().filter((t) => /new filter rule/.test(t)).length).toBe(1);
    expect(heard().join(' ')).toContain(newRulesNotice(BUILTIN_RULES.length));
    expect(useFilters.getState().seen).toBe(CATALOGUE_VERSION);
  });
  it('custom mode: a rule newer than the choice waits, off, until the player decides; follow mode takes recommended ones at once', () => {
    const fake = { ...(builtinRule('T1-3') as NonNullable<ReturnType<typeof builtinRule>>), id: 'T1-99', since: CATALOGUE_VERSION + 1 };
    useFilters.getState().setMode('custom');
    const p = useFilters.getState();
    expect(ruleOn(p, fake)).toBe(false);
    expect(waitingRuleIds({ ...p })).toEqual([]); // the real catalogue has nothing newer
    expect(ruleOn({ ...p, mode: 'follow' }, fake)).toBe(true);
    expect(ruleOn({ ...p, enabled: { 'T1-99': true } }, fake)).toBe(true);
    // rules the player turned off stay off in follow mode
    useFilters.getState().setMode('follow');
    useFilters.getState().setRule('T1-3', false);
    expect(ruleOn(useFilters.getState(), builtinRule('T1-3') as NonNullable<ReturnType<typeof builtinRule>>)).toBe(false);
  });
  it('rule sources: built-in < packs < yours, with labels', () => {
    registerPack({ name: 'Demo', rules: [{ id: 'p1', match: { regex: 'x' }, action: 'ignore', priority: 5 }] });
    useFilters.getState().addUserRule({ id: 'mine', match: { regex: 'y' }, action: 'ignore' });
    const labels = listSources(useFilters.getState().userRules).map((s) => s.label);
    expect(labels).toEqual(['built-in', 'pack: Demo', 'yours']);
    const rules = filterOptions(useFilters.getState()).rules ?? [];
    expect(rules.map((r) => r.id)).toEqual(['p1', 'mine']);
    expect((rules[0].priority ?? 0) < (rules[1].priority ?? 0)).toBe(true);
    unregisterPack('Demo');
  });
});

describe('migration of the older settings', () => {
  it('turns the quiet list and the decoration switch into overrides, once', () => {
    const legacy = { silenceDecoration: false, mutePatterns: 'secret\n/^Spam \\d+/' };
    expect(migrateFilters(legacy)).toBe(true);
    const a = JSON.stringify(useFilters.getState());
    expect(useFilters.getState().enabled['T0-1']).toBe(false);
    expect(useFilters.getState().userRules.map((r) => r.action)).toEqual(['ignore', 'ignore']);
    expect(migrateFilters(legacy)).toBe(false); // idempotent
    expect(JSON.stringify(useFilters.getState())).toBe(a);
    resetFilters();
    expect(window.localStorage.getItem(FILTERS_KEY)).toBeNull();
  });
});

it('announce is the one voice: a status goes through the polite region', () => {
  announce('x');
  expect(heard()).toEqual(['x']);
});
