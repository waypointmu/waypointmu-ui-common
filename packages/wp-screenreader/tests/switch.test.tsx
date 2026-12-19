import './testHost';
// Live switching: the standard window -> the accessible shell -> the standard window, in the same window and with the same stores.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../src/App';
import { MockEngine } from '../../../src/api/mock';
import { registerParts } from '../../../src/parts';
import { resetScreenReaderLoader } from '../../../src/a11y/screenReader';
import { resetA11y, useA11y } from '../../../src/a11y/store';
import { clearHistories } from '../../../src/state/history';
import { getBuffer, resetStores, useSessions, useSettings, useUi } from '../../../src/state/stores';
import { stubLayout } from '../../../tests/helpers';
import { loadScreenReader } from '../src/index';
import { testHost } from './testHost';

let restore: () => void;
let engine: MockEngine;
beforeEach(() => {
  restore = stubLayout();
  resetStores();
  resetA11y();
  resetScreenReaderLoader();
  clearHistories();
  window.localStorage.clear();
  registerParts({ loadScreenReader: () => loadScreenReader(testHost()) });
});
afterEach(() => {
  cleanup();
  engine?.dispose();
  restore();
});

describe('switching the window between the standard shell and the accessible shell', () => {
  it('keeps sessions, scrollback and unsent text, lands in the input, and goes back the same way', async () => {
    engine = new MockEngine({ scenario: 'demo' });
    render(<App engine={engine} />);
    await waitFor(() => expect(useSettings.getState().loaded).toBe(true));
    useA11y.getState().set({ asked: true, nativeNotify: false });
    if (useUi.getState().dialog) act(() => useUi.getState().openDialog(null)); // a dialog makes the page behind it inert
    const fg = await waitFor(() => {
      const id = useSessions.getState().fg;
      expect(id).toBeTruthy();
      return id as string;
    });
    await waitFor(() => expect(getBuffer(fg).lines.length).toBeGreaterThan(0));
    // the standard window: its tab strip and header; nothing of the accessible shell
    expect(screen.getByRole('tablist', { name: 'Sessions' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Worlds' })).toBeNull();
    const before = { sessions: Object.keys(useSessions.getState().sessions), lines: getBuffer(fg).lines.length, fg };
    const input = screen.getByLabelText('Command input') as HTMLTextAreaElement;
    await userEvent.type(input, 'say half a sent');

    // to the accessible shell (the package is loaded now, not before)
    act(() => useA11y.getState().setEnabled(true));
    await screen.findByRole('navigation', { name: 'Worlds' });
    expect(screen.queryByRole('tablist', { name: 'Sessions' })).toBeNull();
    expect(Object.keys(useSessions.getState().sessions)).toEqual(before.sessions);
    expect(useSessions.getState().fg).toBe(before.fg);
    expect(getBuffer(fg).lines.length).toBeGreaterThanOrEqual(before.lines);
    const box = (await screen.findAllByLabelText('Command input')).find((e) => e.tagName === 'TEXTAREA' || e.tagName === 'INPUT') as HTMLTextAreaElement;
    expect(box.value).toBe('say half a sent'); // the unsent text came along
    await waitFor(() => expect(document.activeElement).toBe(box)); // and the focus is in the input
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(useSessions.getState().sessions[fg].name);

    // and back
    act(() => useA11y.getState().setEnabled(false));
    await screen.findByRole('tablist', { name: 'Sessions' });
    expect(screen.queryByRole('navigation', { name: 'Worlds' })).toBeNull();
    expect(Object.keys(useSessions.getState().sessions)).toEqual(before.sessions);
    expect((screen.getByLabelText('Command input') as HTMLTextAreaElement).value).toBe('say half a sent');
  });
});
