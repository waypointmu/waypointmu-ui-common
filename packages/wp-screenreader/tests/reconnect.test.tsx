import './testHost';
// Disconnect and reconnect in the accessible shell: the notice, the toolbar button, the key, the slash command, Quick Access, the words.
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';
import { MockEngine } from '../../../src/api/mock';
import { resetAnnouncements, useAnnouncements } from '../../../src/a11y/announce';
import { resetA11y, useA11y } from '../../../src/a11y/store';
import { A11Y_KEYS, a11yKeyAction } from '../../../src/a11y/keys';
import { runAccessibilityCommand } from '../../../src/a11y/commands';
import { transitions } from '../../../src/a11y/transitions';
import type { Snap } from '../../../src/a11y/transitions';
import { reconnecting, useReconnectState } from '../../../src/a11y/reconnect';
import { resetStores, useSessions, useUi } from '../../../src/state/stores';
import type { SessionInfo } from '../../../src/api/types';
import { ScreenReaderShell } from '../src/ScreenReaderShell';
import { ControllerContext } from '../../../src/state/controller-context';
import type { Controller } from '../../../src/state/controller';
import { checkVoiceNames } from './voice';
import { controls } from './readout';

expect.extend(axeMatchers);
declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
const AXE = { rules: { 'color-contrast': { enabled: false } } };
const sess = (id: string, name: string, over: Partial<SessionInfo> = {}): SessionInfo => ({ id, name, host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1_700_000_000_000, unread: 0, ...over }) as SessionInfo;
const heard = (): string[] => useAnnouncements.getState().polite.map((m) => m.text);
const controller = { switchTo: (id: string) => useSessions.getState().setFg(id), closeEnded: async (id: string) => useSessions.getState().remove(id) } as unknown as Controller;
const renderShell = () => render(<ControllerContext.Provider value={controller}><ScreenReaderShell /></ControllerContext.Provider>);

let engine: MockEngine;
beforeEach(() => {
  resetStores();
  resetAnnouncements();
  resetA11y();
  window.localStorage.clear();
  reconnecting.clear();
  useReconnectState.setState({ busy: {}, why: {}, dismissed: {} });
  engine = new MockEngine({ scenario: 'empty' });
  useUi.setState({ engine, consoleOpen: false });
  useSessions.getState().upsert(sess('a', 'Cairn'));
  useSessions.getState().upsert(sess('b', 'Trek'));
  useSessions.getState().setFg('a');
  useA11y.getState().set({ enabled: true, asked: true, nativeNotify: false });
  document.documentElement.dataset.a11y = 'on';
});
afterEach(() => {
  cleanup();
  engine.dispose();
  delete document.documentElement.dataset.a11y;
});
const disconnect = (id = 'a', reason = 'remote_closed'): void => useSessions.getState().upsert(sess(id, id === 'a' ? 'Cairn' : 'Trek', { state: 'ended', endedAt: 1_700_000_100_000, endReason: reason }));

describe('the words', () => {
  const snap = (state: SessionInfo['state'], endReason?: string): Snap => ({ fg: 'a', sessions: { a: { name: 'Cairn', state, unread: 0, endReason } }, paused: undefined });
  const prefs = { announceConnection: true, announcePause: true };
  it('a disconnect is said once, with the key that was chosen; a reconnect says it once and the connect notices stay quiet', () => {
    const said = transitions(snap('connected'), snap('ended', 'remote_closed'), { ...prefs, autoReconnect: 'ask' }, { at: {} }, 0);
    expect(said).toEqual(['Disconnected from Cairn. Alt+Shift+K reconnects.']);
    expect(A11Y_KEYS.KeyK.label).toBe('Alt+Shift+K');
    // while it reconnects, the new session's notices are left to the reconnect
    const fresh: Snap = { fg: 'c', sessions: { c: { name: 'Cairn', state: 'connecting', unread: 0 } }, paused: undefined };
    expect(transitions({ fg: 'c', sessions: {}, paused: undefined }, fresh, { ...prefs, quiet: new Set(['Cairn']) }, { at: {} }, 0)).toEqual([]);
    expect(transitions({ fg: 'c', sessions: {}, paused: undefined }, fresh, prefs, { at: {} }, 0)).toEqual(['Connecting to Cairn.']);
  });
  it('with automatic reconnect on, an unexpected loss says so; one you made does not', () => {
    expect(transitions(snap('connected'), snap('ended', 'remote_closed'), { ...prefs, autoReconnect: 'on' }, { at: {} }, 0)).toEqual(['Disconnected from Cairn. Reconnecting.']);
    expect(transitions(snap('connected'), snap('ended', 'client_quit'), { ...prefs, autoReconnect: 'on' }, { at: {} }, 0)).toEqual(['Disconnected from Cairn. Alt+Shift+K reconnects.']);
  });
});

describe('the notice', () => {
  it('is a status region with the world, no time, and buttons that say what they are; Close is last; focus stays where it was', async () => {
    renderShell();
    const input = document.querySelector<HTMLElement>('.inputline textarea, .inputline input');
    input?.focus();
    act(() => disconnect());
    const note = screen.getByTestId('disconnect-notice');
    expect(note).toHaveAttribute('role', 'alert'); // an unexpected loss
    expect(note).toHaveTextContent('Disconnected from Cairn');
    expect(note.textContent).not.toMatch(/\d{1,2}:\d{2}|AM|PM/);
    expect([...note.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Reconnect', 'Dismiss', 'Close Cairn']);
    expect(document.activeElement).toBe(input);
    checkVoiceNames(note.parentElement as HTMLElement, ['Reconnect']); // the toolbar's Reconnect is the same command
    expect(controls(note).every((c) => c.name !== '×' && c.name !== '')).toBe(true);
    expect(await axe(document.body, AXE)).toHaveNoViolations();
  });
  it('a disconnect you made is a plain status', () => {
    renderShell();
    act(() => disconnect('a', 'client_quit'));
    expect(screen.getByTestId('disconnect-notice')).toHaveAttribute('role', 'status');
  });
  it('Dismiss hides it; Close asks only when there is unsent text, and then in one line', async () => {
    const user = userEvent.setup();
    renderShell();
    act(() => disconnect());
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByTestId('disconnect-notice')).toBeNull();
    act(() => disconnect('b'));
    act(() => useSessions.getState().setFg('b'));
    const box = document.querySelector<HTMLTextAreaElement>('.inputline textarea, .inputline input') as HTMLTextAreaElement;
    await user.type(box, 'say hi');
    await user.click(screen.getByRole('button', { name: 'Close Trek' }));
    expect(screen.getByTestId('disconnect-notice')).toHaveTextContent('Unsent text will be lost.');
    expect(useSessions.getState().sessions.b).toBeDefined();
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    await user.clear(box);
    await user.click(screen.getByRole('button', { name: 'Close Trek' }));
    await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
    expect(useSessions.getState().sessions.b).toBeUndefined();
  });
});

describe('Reconnect: toolbar, key, command, Quick Access', () => {
  it('the toolbar button is there only while the world is disconnected, right after Switch world', () => {
    renderShell();
    const names = () => [...document.querySelectorAll('[role=toolbar] button')].map((b) => b.textContent);
    expect(names()).not.toContain('Reconnect');
    act(() => disconnect());
    expect(names().slice(0, 2)).toEqual(['Switch world', 'Reconnect']);
    act(() => useSessions.getState().upsert(sess('a', 'Cairn')));
    expect(names()).not.toContain('Reconnect');
  });
  it('when it goes away with the focus on it, the focus moves to the next toolbar button', () => {
    renderShell();
    act(() => disconnect());
    const btn = within(screen.getByRole('toolbar')).getByRole('button', { name: 'Reconnect' });
    act(() => btn.focus());
    act(() => useSessions.getState().upsert(sess('a', 'Cairn')));
    expect(document.activeElement).toHaveTextContent('Review output');
  });
  it('Alt+Shift+K and /accessibility reconnect reconnect it, and say so once', async () => {
    expect(a11yKeyAction({ key: 'k', altKey: true, shiftKey: true, code: 'KeyK' }, true)).toBe('reconnect');
    expect(a11yKeyAction({ key: 'k', altKey: true, shiftKey: true, code: 'KeyK' }, false)).toBeNull();
    const reconnect = vi.spyOn(engine, 'reconnect').mockResolvedValue(sess('c', 'Cairn'));
    renderShell();
    act(() => disconnect());
    await act(async () => {
      runAccessibilityCommand('reconnect');
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(reconnect).toHaveBeenCalledWith('a');
    expect(heard().filter((t) => /Reconnect/.test(t))).toEqual(['Reconnected to Cairn.']);
    expect(useSessions.getState().sessions.c).toBeDefined();
    expect(useSessions.getState().sessions.a).toBeUndefined(); // the ended one is closed
  });
  it('a failure says "Reconnect failed" with the reason, once', async () => {
    vi.spyOn(engine, 'reconnect').mockRejectedValue(new Error('refused'));
    renderShell();
    act(() => disconnect());
    await act(async () => {
      runAccessibilityCommand('reconnect');
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(heard()).toEqual(['Reconnect failed: refused']);
    expect(screen.getByTestId('disconnect-notice')).toHaveTextContent('Failed: refused');
  });
  it('says it is not disconnected when it is not', async () => {
    renderShell();
    await act(async () => runAccessibilityCommand('reconnect'));
    expect(heard()).toEqual(['Not disconnected.']);
  });
  it('Quick Access lists Reconnect only while disconnected', async () => {
    const user = userEvent.setup();
    renderShell();
    act(() => disconnect());
    await user.click(screen.getByRole('button', { name: 'Quick Access' }));
    const dlg = screen.getByRole('dialog', { name: 'Quick Access' });
    expect(within(dlg).getByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
    // the worlds list says so, too
    const names = [...dlg.querySelectorAll('.finder-list button')].map((b) => b.textContent);
    expect(names).toContain('Cairn, disconnected, current');
    expect(names.filter((n) => n?.startsWith('Cairn'))).toHaveLength(1); // not again under Saved
  });
});
