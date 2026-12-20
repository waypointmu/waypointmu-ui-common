import './testHost';
// The viewer of the accessibility log (a section of the Accessibility manager): structure, filters, buttons, silence, axe.
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';
import { announce, announceAlert, resetAnnouncements, speakGame, useAnnouncements } from '../../../src/a11y/announce';
import { clearLog, getEntries, logDrop, logEvent, logFocus, resetDebugLog, setLogOn, useDebugLog } from '../../../src/a11y/debuglog';
import { resetA11y, useA11y } from '../../../src/a11y/store';
import { resetStores, useUi } from '../../../src/state/stores';
import { DebugLogSection } from '../src/DebugLogSection';
import { ManagerDialog } from '../src/Manager';

expect.extend(axeMatchers);
declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
const AXE = { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } };

beforeEach(() => {
  resetStores();
  resetAnnouncements();
  resetA11y();
  resetDebugLog();
  window.localStorage.clear();
  useA11y.getState().set({ enabled: true, nativeNotify: false });
});
afterEach(() => {
  cleanup();
  setLogOn(false);
  resetDebugLog();
});

describe('the Debug log section', () => {
  it('is off until turned on, says what it keeps, and the checkbox turns it on and off', async () => {
    const say = vi.fn();
    render(<DebugLogSection say={say} />);
    const box = screen.getByRole('checkbox', { name: 'Record an accessibility log' });
    expect(box).not.toBeChecked();
    expect(box).toHaveAccessibleDescription(/memory on this computer only/);
    expect(screen.getByText(/does not record which screen reader/)).toBeInTheDocument(); // the full statement is page text; the description is its short form
    expect(screen.getByText(/Turn on Record an accessibility log/)).toBeInTheDocument();
    await userEvent.click(box);
    expect(useDebugLog.getState().enabled).toBe(true);
    expect(say).toHaveBeenLastCalledWith('Accessibility log on.');
    announce('hello');
    expect(await screen.findByText('hello')).toBeInTheDocument();
    await userEvent.click(box);
    expect(useDebugLog.getState().enabled).toBe(false);
  });

  it('lists newest last with what a reader would hear and whether it was handed over', () => {
    setLogOn(true);
    announce('First thing');
    speakGame(['Second thing']);
    logDrop('flood cap', 3);
    render(<DebugLogSection say={() => undefined} />);
    const list = screen.getByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Accessibility log started');
    expect(items[1]).toHaveTextContent('First thing');
    expect(items[1]).toHaveTextContent('Would hear: First thing.');
    expect(items[1]).toHaveTextContent('handed over (live region), not seen in the page yet');
    expect(items[2]).toHaveTextContent('source: game line');
    expect(items[3]).toHaveTextContent('not handed over: flood cap');
    expect(items[1]).toHaveTextContent(/Pacer: queue=0 waiting=0s/);
    expect(screen.getByRole('region', { name: 'Log entries, newest last' })).toHaveAttribute('tabindex', '0');
  });

  it('filters by channel, world, dropped, focus and search', async () => {
    setLogOn(true);
    announce('alpha status');
    announceAlert('beta alert');
    logDrop('stale', 1, 'old');
    logFocus({ role: 'button', name: 'Mark', path: '', cause: 'user key: Tab' });
    render(<DebugLogSection say={() => undefined} />);
    const count = () => screen.getByText(/entries match/).textContent;
    await userEvent.selectOptions(screen.getByLabelText('Channel'), 'alert');
    expect(count()).toMatch(/^1 of 5/);
    await userEvent.selectOptions(screen.getByLabelText('Channel'), 'all');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Only dropped or silenced' }));
    expect(count()).toMatch(/^1 of 5/);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Only dropped or silenced' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Only focus' }));
    expect(count()).toMatch(/^1 of 5/);
    expect(screen.getByRole('list')).toHaveTextContent('Mark, button');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Only focus' }));
    await userEvent.type(screen.getByRole('searchbox'), 'ALPHA');
    expect(count()).toMatch(/^1 of 5/);
  });

  it('has a timeline as a table', async () => {
    setLogOn(true);
    for (let i = 0; i < 4; i++) announce('one two three four five six seven eight');
    render(<DebugLogSection say={() => undefined} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Timeline' }));
    const table = screen.getByRole('table');
    expect(within(table).getByText(/rising means a pile-up/)).toBeInTheDocument();
    expect(within(table).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Second', 'Items handed over', 'Estimated seconds of speech waiting', 'Dropped']);
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('+0s');
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('4');
  });

  it('Mark, Copy all, Save and Clear', async () => {
    const say = vi.fn();
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    const save = vi.fn().mockResolvedValue('/tmp/log.txt');
    useUi.setState({ engine: { saveTextFile: save } as never });
    setLogOn(true);
    announce('something');
    render(<DebugLogSection say={say} />);
    await userEvent.type(screen.getByLabelText('Marker note'), 'wrong room{Enter}');
    expect(getEntries().at(-2)?.text).toBe('MARK: wrong room');
    expect(screen.getByLabelText('Marker note')).toHaveValue('');
    await userEvent.click(screen.getByRole('button', { name: 'Mark' }));
    expect(getEntries().filter((e) => e.kind === 'mark')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Copy all' }));
    expect(write.mock.calls[0][0]).toContain('MARK: wrong room');
    expect(say).toHaveBeenLastCalledWith(expect.stringMatching(/^Copied \d+ entries\.$/));
    await userEvent.click(screen.getByRole('button', { name: 'Save as text' }));
    expect(save.mock.calls[0][0]).toMatch(/\.txt$/);
    await userEvent.click(screen.getByRole('button', { name: 'Save as JSON' }));
    expect(save.mock.calls[1][0]).toMatch(/\.json$/);
    expect(say).toHaveBeenLastCalledWith('Saved to /tmp/log.txt.');
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(getEntries().filter((e) => e.kind === 'announce')).toHaveLength(0);
    expect(say).toHaveBeenLastCalledWith('Accessibility log cleared.');
  });

  it('never announces its own entries, and has no live region', async () => {
    setLogOn(true);
    render(<DebugLogSection say={() => undefined} />);
    const heard = () => JSON.stringify(useAnnouncements.getState());
    const before = heard();
    act(() => {
      logEvent('dialog', 'dialog opened: x');
      logDrop('stale');
      logFocus({ role: 'button', name: 'B', path: '', cause: 'c' });
    });
    expect(await screen.findByText('dialog opened: x')).toBeInTheDocument();
    expect(heard()).toBe(before);
    expect(document.querySelector('[aria-live], [role="status"], [role="alert"], [role="log"]')).toBeNull();
  });

  it('has no axe violations (list, timeline, empty)', async () => {
    const { container } = render(<DebugLogSection say={() => undefined} />);
    expect(await axe(container, AXE)).toHaveNoViolations();
    act(() => {
      setLogOn(true);
      announce('one');
      logDrop('stale', 2);
    });
    expect(await axe(container, AXE)).toHaveNoViolations();
    await userEvent.click(screen.getByRole('radio', { name: 'Timeline' }));
    expect(await axe(container, AXE)).toHaveNoViolations();
  });

  it('the caption checkbox and the size field', async () => {
    render(<DebugLogSection say={() => undefined} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Caption of the last announcement' }));
    expect(useDebugLog.getState().caption).toBe(true);
    const size = screen.getByLabelText('Entries kept');
    await userEvent.clear(size);
    await userEvent.type(size, '500');
    expect(useDebugLog.getState().capacity).toBe(500);
    clearLog();
  });
});

describe('in the manager', () => {
  it('is a section with its own heading, in the jump list, and /accessibility log show opens at it', async () => {
    useDebugLog.setState({ showRequested: true });
    render(<ManagerDialog />);
    const dlg = screen.getByRole('dialog', { name: 'Accessibility manager' });
    expect(within(dlg).getByRole('link', { name: 'Debug log' })).toBeInTheDocument();
    expect(within(dlg).getByRole('heading', { level: 3, name: 'Debug log' })).toBeInTheDocument();
    await vi.waitFor(() => expect(document.activeElement).toHaveTextContent('Debug log'));
    expect(useDebugLog.getState().showRequested).toBe(false);
  });
});
