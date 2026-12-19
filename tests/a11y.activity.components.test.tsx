import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';
import { announce, resetAnnouncements, useAnnouncements } from '../src/a11y/announce';
import { A11yToolbar, TOOLBAR_ITEMS } from '../src/a11y/Toolbar';
import { A11yWatchers } from '../src/a11y/Watchers';
import { resetA11y, useA11y } from '../src/a11y/store';
import { getBuffer, resetStores, useSessions, useUi } from '../src/state/stores';
import type { SessionInfo } from '../src/api/types';
import { mkLine } from './helpers';

expect.extend(axeMatchers);
declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}

const sess = (id: string, name: string, unread = 0): SessionInfo =>
  ({ id, name, host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1_700_000_000_000, unread }) as SessionInfo;

const heard = (): string[] => useAnnouncements.getState().polite.map((m) => m.text);

function worlds(): void {
  useSessions.getState().upsert(sess('a', 'Home'));
  useSessions.getState().upsert(sess('b', 'Trek'));
  useSessions.getState().setFg('a');
}
let seq = 0;
function arrive(id: string, text: string): void {
  act(() => {
    getBuffer(id).merge([mkLine(id, ++seq, text)]);
    const cur = useSessions.getState().sessions[id];
    useSessions.getState().upsert({ ...cur, unread: cur.unread + 1 });
    useSessions.getState().bump([id]);
  });
}

beforeEach(() => {
  resetStores();
  resetAnnouncements();
  resetA11y();
  seq = 0;
  useA11y.getState().set({ enabled: true, asked: true, nativeNotify: false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  resetA11y();
});

describe('activity in other worlds (watchers)', () => {
  it('says "Activity detected in Trek" once until the world is visited, and never for the world you are in', () => {
    worlds();
    render(<A11yWatchers />);
    arrive('a', 'a line in the world I am in');
    expect(heard()).toEqual([]);
    arrive('b', 'The wind blows.');
    arrive('b', 'It blows again.');
    expect(heard()).toEqual(['Activity detected in Trek']);
    act(() => useSessions.getState().setFg('b'));
    act(() => useSessions.getState().setFg('a'));
    arrive('b', 'More wind.');
    expect(heard().filter((t) => t === 'Activity detected in Trek')).toHaveLength(2);
  });
  it('an important line is announced at once with the world name, even for a world set to Never', () => {
    useA11y.getState().set({ activityFreq: 'never', importantWords: 'dragon' });
    worlds();
    render(<A11yWatchers />);
    arrive('b', 'The wind blows.');
    expect(heard()).toEqual([]);
    arrive('b', 'Bob pages: are you there?');
    expect(heard()).toEqual(['Trek: Bob pages: are you there?']);
    vi.useFakeTimers();
    arrive('b', 'A dragon appears.'); // within 2 s: held, summarised
    expect(heard()).toHaveLength(1);
    act(() => void vi.advanceTimersByTime(2100));
    expect(heard().at(-1)).toBe('Trek: 1 more important line');
  });
  it('Important only: ordinary text says nothing, a page does', () => {
    useA11y.getState().set({ worldFreq: { Trek: 'important' } });
    worlds();
    render(<A11yWatchers />);
    arrive('b', 'The wind blows.');
    expect(heard()).toEqual([]);
    arrive('b', 'Al whispers: hi');
    expect(heard()).toEqual(['Trek: Al whispers: hi']);
  });
  it('the master switch off says nothing at all; the mode off says nothing', () => {
    useA11y.getState().set({ speakOtherWorlds: false });
    worlds();
    const { unmount } = render(<A11yWatchers />);
    arrive('b', 'Bob pages: hi');
    expect(heard()).toEqual([]);
    unmount();
    useA11y.getState().set({ speakOtherWorlds: true, enabled: false });
    render(<A11yWatchers />);
    arrive('b', 'Bob pages: hi');
    expect(heard()).toEqual([]);
  });
});

describe('the accessible toolbar', () => {
  it('is not rendered when the mode is off', () => {
    useA11y.getState().set({ enabled: false });
    render(<A11yToolbar />);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });
  it('is a labelled horizontal toolbar with one tab stop, text labels and key shortcuts', async () => {
    render(<A11yToolbar />);
    const bar = screen.getByRole('toolbar', { name: 'Accessibility commands' });
    expect(bar).toHaveAttribute('aria-orientation', 'horizontal');
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(TOOLBAR_ITEMS.length);
    expect(buttons.filter((b) => b.tabIndex === 0)).toHaveLength(1);
    for (const b of buttons) expect((b.textContent ?? '').trim()).not.toBe('');
    expect(screen.getByRole('button', { name: 'Review output' })).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+R');
    expect(screen.getByRole('button', { name: 'Activity in other worlds' })).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+W');
    expect(document.activeElement).toBe(document.body); // it never takes the focus
    expect(heard()).toEqual([]); // and says nothing when it appears
    expect(await axe(document.body, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })).toHaveNoViolations();
  });
  it('roving tabindex: Left, Right (wrapping), Home and End', () => {
    render(<A11yToolbar />);
    const b = screen.getAllByRole('button');
    b[0].focus();
    fireEvent.keyDown(b[0], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(b[1]);
    expect(b[1].tabIndex).toBe(0);
    expect(b[0].tabIndex).toBe(-1);
    fireEvent.keyDown(b[1], { key: 'End' });
    expect(document.activeElement).toBe(b[b.length - 1]);
    fireEvent.keyDown(b[b.length - 1], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(b[0]);
    fireEvent.keyDown(b[0], { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(b[b.length - 1]);
    fireEvent.keyDown(b[b.length - 1], { key: 'Home' });
    expect(document.activeElement).toBe(b[0]);
  });
  it('the commands announce their results through the announcer', () => {
    worlds();
    useSessions.getState().upsert(sess('b', 'Trek', 12));
    getBuffer('a').merge([mkLine('a', 1, 'You are in a room.'), mkLine('a', 2, 'Exits: north.')]);
    useSessions.getState().bump(['a']);
    render(<A11yToolbar />);
    const click = (n: string): void => void fireEvent.click(screen.getByRole('button', { name: n }));
    click('Activity in other worlds');
    expect(heard().at(-1)).toBe('Home none; Trek 12 new lines');
    click('Status');
    expect(heard().at(-1)).toMatch(/^Accessibility mode is on\. Home, connected\./);
    click('Time');
    expect(heard().at(-1)).toMatch(/^It is /);
    click('Read newest line');
    expect(heard().at(-1)).toBe('Exits: north.');
    click('Read last lines');
    expect(heard().at(-1)).toBe('You are in a room.\nExits: north.');
    announce('pending');
    click('Stop speech');
    expect(heard()).toEqual(['Quiet.']);
    useUi.setState({ consoleOpen: false });
    click('Review output');
    expect(useA11y.getState().reviewOpen).toBe(true);
    click('History');
    expect(useUi.getState().dialog).toBe('history');
    click('Preferences');
    expect(useUi.getState().dialog).toBe('settings');
    expect(useUi.getState().prefsTarget).toBe('accessibility');
    click('Turn off Accessibility mode');
    expect(useA11y.getState().enabled).toBe(false);
  });
  it('Switch world and Quick Access ask the host; with no host the worlds dialog or a note', () => {
    render(<A11yToolbar />);
    const asked = vi.fn((e: Event) => void ((e as CustomEvent).detail.handled = true));
    window.addEventListener('wpmu:quick-access', asked);
    fireEvent.click(screen.getByRole('button', { name: 'Switch world' }));
    fireEvent.click(screen.getByRole('button', { name: 'Quick Access' }));
    expect(asked).toHaveBeenCalledTimes(2);
    window.removeEventListener('wpmu:quick-access', asked);
    fireEvent.click(screen.getByRole('button', { name: 'Switch world' }));
    expect(useUi.getState().dialog).toBe('worlds');
  });
  it('Escape leaves for the input line', () => {
    render(
      <>
        <A11yToolbar />
        <div className="inputline">
          <textarea aria-label="Command input" />
        </div>
      </>,
    );
    const b = screen.getAllByRole('button')[0];
    b.focus();
    fireEvent.keyDown(b, { key: 'Escape' });
    expect(document.activeElement).toBe(screen.getByLabelText('Command input'));
  });
});
