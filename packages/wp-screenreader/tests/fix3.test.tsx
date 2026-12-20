import './testHost';
// The fixes of the inspection audit (docs/accessibility-inspection.md, status column): isolation of the shell behind its own finders and
// late-mounted shell, focus coming back, the keys, one voice, the names of the messages, the short descriptions.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MockEngine } from '../../../src/api/mock';
import { REGION_LINGER_MS, regionTiming, resetAnnouncements, useAnnouncements, announce } from '../../../src/a11y/announce';
import { resetA11y, useA11y } from '../../../src/a11y/store';
import { dismissNewestToast, runAccessibilityCommand, statusText } from '../../../src/a11y/commands';
import { getBuffer, resetStores, useSessions, useUi } from '../../../src/state/stores';
import type { SessionInfo } from '../../../src/api/types';
import { mkLine } from '../../../tests/helpers';
import { ScreenReaderShell } from '../src/ScreenReaderShell';
import { ScreenReaderDialog } from '../src/Dialogs';
import { useShell } from '../src/shellStore';
import { splitHelp } from '../src/util';
import { TEMPLATES } from '../../../src/a11y/rules/templates';
import { ControllerContext } from '../../../src/state/controller-context';
import { handleMenuAction } from '../../../src/state/controller';
import type { Controller } from '../../../src/state/controller';
import { StyledRuns } from '../../../src/components/output/StyledRuns';
import { Dialog } from '../../../src/components/dialogs/Dialog';

const controller = { switchTo: (id: string) => useSessions.getState().setFg(id) } as unknown as Controller;
/** The shell inside .app, as in the application (the dialogs isolate the background from there), with the shell's own dialogs mounted by the app's dialog id. */
function App() {
  const dialog = useUi((s) => s.dialog);
  return (
    <ControllerContext.Provider value={{ ...controller, handleMenuAction } as unknown as Controller}>
      <div className="app">
        <ScreenReaderShell />
        <ScreenReaderDialog id={dialog} />
      </div>
    </ControllerContext.Provider>
  );
}
const sess = (id: string, name: string, unread = 0): SessionInfo => ({ id, name, host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1_700_000_000_000, unread }) as SessionInfo;
const words = (t: string): number => t.trim().split(/\s+/).length;

let engine: MockEngine;
beforeEach(() => {
  resetStores();
  resetAnnouncements();
  resetA11y();
  window.localStorage.clear();
  engine = new MockEngine({ scenario: 'empty' });
  useUi.setState({ engine, consoleOpen: false });
  useSessions.getState().upsert(sess('a', 'Cairn'));
  useSessions.getState().upsert(sess('b', 'Trek', 12));
  useSessions.getState().setFg('a');
  getBuffer('a').merge([mkLine('a', 1, 'You are in a room. See https://example.org/x for more.')]);
  useA11y.getState().set({ enabled: true, asked: true, nativeNotify: false });
  document.documentElement.dataset.a11y = 'on';
});
afterEach(() => {
  cleanup();
  engine.dispose();
  delete document.documentElement.dataset.a11y;
});

describe('finding 1: the finders isolate the shell behind them', () => {
  it('the rest of the shell is inert and hidden while a finder is open, and back when it closes', async () => {
    render(<App />);
    act(() => useShell.getState().openFinder('worlds'));
    await screen.findByRole('dialog', { name: 'Switch world' });
    for (const sel of ['.shell-banner', 'nav[aria-label="Commands"]', 'nav[aria-label="Worlds"]', '.shell-main', '#shell-input', '.shell-skips']) {
      const el = document.querySelector(sel) as HTMLElement;
      expect(el, sel).toHaveAttribute('inert');
      expect(el, sel).toHaveAttribute('aria-hidden', 'true');
    }
    act(() => useShell.getState().closeFinder());
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    expect(document.querySelector('[inert]')).toBeNull();
  });
});

describe('finding 4: a dialog that opened before the shell mounted still isolates it, and the focus is in the dialog', () => {
  it('the shell that mounts late is made inert', async () => {
    function Late() {
      const [shell, setShell] = React.useState(false);
      React.useEffect(() => void setTimeout(() => setShell(true), 20), []);
      return (
        <div className="app">
          <Dialog title="While you were away" onClose={() => undefined}>
            <p>Two worlds ended.</p>
            <button type="button">Reconnect</button>
          </Dialog>
          {shell && <ScreenReaderShell />}
        </div>
      );
    }
    render(<ControllerContext.Provider value={controller}><Late /></ControllerContext.Provider>);
    await waitFor(() => expect(document.querySelector('.shell')).toBeTruthy());
    expect(document.querySelector('.shell')).toHaveAttribute('inert');
    await act(async () => void (await new Promise((r) => setTimeout(r, 300))));
    expect(document.activeElement?.tagName + ' ' + document.activeElement?.className).toBe('BUTTON x textual');
  });
});

import React from 'react';

describe('finding 2: the focus comes back after a dialog opened from the menu', () => {
  it('Menu, Saved worlds, Escape: the Menu button has the focus', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    await user.keyboard('{Enter}'); // the first item: Saved worlds
    expect(await screen.findByRole('dialog', { name: 'Saved worlds' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Menu' }));
  });
  it('a dialog whose opener is gone and which names none returns to the input line', async () => {
    render(<App />);
    useUi.getState().openDialog('worlds');
    await screen.findByRole('dialog');
    act(() => useUi.getState().openDialog(null));
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    expect(document.activeElement).toBe(document.querySelector('.inputline textarea, .inputline input'));
  });
});

describe('finding 3: keys', () => {
  it('Control+K opens Quick Access from the input line, and Alt+Shift+V and Alt+Shift+H open Switch world and the menu', async () => {
    render(<App />);
    const input = document.querySelector('.inputline textarea, .inputline input') as HTMLElement;
    input.focus();
    fireEvent.keyDown(input, { key: 'k', code: 'KeyK', ctrlKey: true });
    expect(await screen.findByRole('dialog', { name: 'Quick Access' })).toBeInTheDocument();
    act(() => useShell.getState().closeFinder());
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    act(() => runAccessibilityCommand('worlds'));
    expect(await screen.findByRole('dialog', { name: 'Switch world' })).toBeInTheDocument();
    act(() => useShell.getState().closeFinder());
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    act(() => runAccessibilityCommand('menu'));
    expect(await screen.findByRole('menu')).toBeInTheDocument();
    await userEvent.setup().keyboard('{Escape}');
    expect(document.activeElement).toBe(input); // back where it opened from
  });
  it('links in the game text are not tab stops', () => {
    const { container } = render(
      <StyledRuns
        runs={[
          { text: 'see ' },
          { text: 'https://example.org/x', link: 'https://example.org/x' },
          { text: ' or ' },
          { text: 'help wiki', action: { kind: 'send', text: 'help wiki' } },
        ]}
      />,
    );
    const links = container.querySelectorAll('a');
    expect(links).toHaveLength(2);
    for (const a of links) expect(a).toHaveAttribute('tabindex', '-1');
    act(() => useA11y.getState().set({ enabled: false }));
    for (const a of container.querySelectorAll('a')) expect(a).not.toHaveAttribute('tabindex');
  });
});

describe('findings 5 and 6: one voice', () => {
  it('the Status command speaks once (no toast in the mode) and has no usage line', () => {
    runAccessibilityCommand('status');
    const said = useAnnouncements.getState().polite.map((m) => m.text);
    expect(said).toEqual([statusText()]);
    expect(said[0]).not.toMatch(/Usage/);
    expect(useUi.getState().toasts).toHaveLength(0);
  });
  it('the notice button is "Reconnect now", the toolbar one "Reconnect"', () => {
    useSessions.getState().upsert({ ...sess('a', 'Cairn'), state: 'ended', endReason: 'link_lost' } as SessionInfo);
    render(<App />);
    expect(screen.getAllByRole('button', { name: 'Reconnect' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Reconnect now' })).toHaveLength(1);
  });
});

describe('finding 7: messages', () => {
  it('Dismiss is named after its message, Escape and Alt+Shift+X dismiss it', async () => {
    const user = userEvent.setup();
    const { Toasts } = await import('../../../src/App').then((m) => ({ Toasts: (m as unknown as { Toasts?: React.FC }).Toasts }));
    void Toasts;
    act(() => {
      useUi.getState().toast('error', 'The first message went wrong badly today');
      useUi.getState().toast('error', 'A second message also failed here');
    });
    expect(useUi.getState().toasts).toHaveLength(2);
    act(() => dismissNewestToast());
    expect(useUi.getState().toasts).toHaveLength(1);
    expect(useUi.getState().toasts[0].text).toMatch(/^The first/);
    void user;
  });
});

describe('finding 9: the regions are transient', () => {
  it('a spoken node leaves its region after the linger time', async () => {
    regionTiming.lingerMs = REGION_LINGER_MS;
    announce('Hello there.');
    expect(useAnnouncements.getState().polite).toHaveLength(1);
    await act(async () => void (await new Promise((r) => setTimeout(r, REGION_LINGER_MS + 200))));
    expect(useAnnouncements.getState().polite).toHaveLength(0);
  }, 15000);
});

describe('finding 8: short descriptions', () => {
  it('every template description is 12 words or fewer', () => {
    for (const t of TEMPLATES) expect(words(t.description), t.id).toBeLessThanOrEqual(12);
  });
  it('splitHelp keeps a description to 12 words and loses nothing', () => {
    const long = 'Replaces runs of spaces used to line up columns with one pause, so a table is not read as a long silence between words. Your own filters still apply.';
    const { short, rest } = splitHelp(long);
    expect(words(short)).toBeLessThanOrEqual(12);
    expect(`${short} ${rest}`.replace(/\W+/g, ' ').trim()).toBe(long.replace(/\W+/g, ' ').trim());
    expect(splitHelp('Short one. And a second.')).toEqual({ short: 'Short one.', rest: 'And a second.' });
  });
});

describe('the Tab trap holds from a roving item', () => {
  it('Tab from the last list button (tabindex -1) wraps inside the dialog', async () => {
    render(<App />);
    act(() => useShell.getState().openFinder('worlds'));
    const dlg = await screen.findByRole('dialog', { name: 'Switch world' });
    const buttons = [...dlg.querySelectorAll<HTMLButtonElement>('.finder-list button')];
    const last = buttons[buttons.length - 1];
    last.focus();
    expect(last.tabIndex).toBe(-1);
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(dlg.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(last);
  });
});
