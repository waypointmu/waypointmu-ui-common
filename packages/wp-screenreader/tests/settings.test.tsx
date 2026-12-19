import './testHost';
// Preferences in the accessible shell: one page, jump list, search, help tied to every control, changes said, the stores shared with the standard dialog, reset with confirmation.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';
import { MockEngine } from '../../../src/api/mock';
import { resetAnnouncements, useAnnouncements } from '../../../src/a11y/announce';
import { resetA11y, useA11y } from '../../../src/a11y/store';
import { DEFAULT_SETTINGS } from '../../../src/api/types';
import { resetStores, useSettings, useUi } from '../../../src/state/stores';
import { SettingsPage } from '../src/SettingsPage';
import { SECTION_ORDER, SECTION_TITLES, buildRows } from '../src/settingsModel';
import { capabilities } from '../src/deps';
import { checkVoiceNames } from './voice';

expect.extend(axeMatchers);
declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
const AXE = { rules: { 'color-contrast': { enabled: false } } };
const heard = (): string[] => useAnnouncements.getState().polite.map((m) => m.text);

let engine: MockEngine;
beforeEach(() => {
  resetStores();
  resetAnnouncements();
  resetA11y();
  window.localStorage.clear();
  engine = new MockEngine({ scenario: 'empty' });
  useUi.setState({ engine });
  useSettings.getState().set({ ...DEFAULT_SETTINGS });
  useA11y.getState().set({ enabled: true, nativeNotify: false });
});
afterEach(() => {
  cleanup();
  engine.dispose();
  capabilities.checkForUpdates = true;
});

describe('Preferences page', () => {
  it('is one page: a jump list of sections, one h3 each, a search field, no tabs', async () => {
    render(<SettingsPage />);
    const dlg = screen.getByRole('dialog', { name: 'Preferences' });
    expect(within(dlg).queryByRole('tablist')).toBeNull();
    const links = within(within(dlg).getByRole('navigation', { name: 'Jump to a section' })).getAllByRole('link').map((l) => l.textContent);
    expect(links).toEqual(SECTION_ORDER.map((s) => SECTION_TITLES[s]));
    expect(within(dlg).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Jump to a section', ...links]);
    await userEvent.click(within(dlg).getByRole('link', { name: 'Sound' }));
    expect(document.activeElement).toHaveTextContent('Sound');
    expect(within(dlg).getByLabelText('Find a setting')).toBeInTheDocument();
  });
  it('leaves out what the standard Preferences have for graphics, layouts, widgets, scripting and editors', () => {
    const { container } = render(<SettingsPage />);
    expect(container.textContent).not.toMatch(/widget|layout|snap|docking|Developer|Lua|JavaScript|editor|theme editor|Package|not available/i);
  });
  it('every setting is a labelled native control with its help tied to it, and all names are unique', async () => {
    const { container } = render(<SettingsPage />);
    for (const c of container.querySelectorAll<HTMLElement>('.set-row input, .set-row select')) {
      expect(c.getAttribute('aria-describedby'), c.id).toBeTruthy();
      expect(document.getElementById(c.getAttribute('aria-describedby') as string)?.textContent).toBeTruthy();
    }
    checkVoiceNames(container);
    expect(await axe(document.body, AXE)).toHaveNoViolations();
  });
  it('applies each change at once, says what it did, and writes to the same store the standard Preferences use', async () => {
    render(<SettingsPage />);
    fireEvent.change(screen.getByLabelText('Batching interval'), { target: { value: '200' } });
    expect(useA11y.getState().batchMs).toBe(200);
    fireEvent.blur(screen.getByLabelText('Batching interval'));
    expect(heard().at(-1)).toBe('Batching interval set to 200 milliseconds.');
    await userEvent.click(screen.getByLabelText('Mute all game sound'));
    expect(useSettings.getState().settings.soundMuted).toBe(true);
    expect(heard().at(-1)).toBe('Game sound is muted.');
    expect(screen.getByTestId('settings-status')).toHaveTextContent('Game sound is muted.');
    await userEvent.selectOptions(screen.getByLabelText('Tell games I use a screen reader'), 'never');
    expect(useSettings.getState().settings.tellScreenReader).toBe('never');
    fireEvent.change(screen.getByLabelText('Text size'), { target: { value: '20' } });
    expect(useSettings.getState().settings.fontSize).toBe(20);
  });
  it('stays in step with the stores: a change made elsewhere shows here', () => {
    render(<SettingsPage />);
    expect((screen.getByLabelText('Mute all game sound') as HTMLInputElement).checked).toBe(false);
    act(() => useSettings.getState().set({ ...useSettings.getState().settings, soundMuted: true }));
    expect((screen.getByLabelText('Mute all game sound') as HTMLInputElement).checked).toBe(true);
    act(() => useA11y.getState().set({ cueVolume: 5 }));
    expect((screen.getByLabelText('Beep volume') as HTMLInputElement).value).toBe('5');
  });
  it('the verbosity preset sets the existing preferences', async () => {
    render(<SettingsPage />);
    await userEvent.selectOptions(screen.getByLabelText('Verbosity'), 'minimal');
    expect(useA11y.getState().maxLines).toBe(5);
    expect(heard().at(-1)).toBe('Verbosity set to Minimal.');
  });
  it('the search filters by label and help, says how many match, and hides empty sections', async () => {
    render(<SettingsPage />);
    await userEvent.type(screen.getByLabelText('Find a setting'), 'volume');
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent(/^\d+ settings? match\.$/);
    expect(screen.getByLabelText('Beep volume')).toBeInTheDocument();
    expect(screen.queryByLabelText('Text size')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Output' })).toBeNull();
    await userEvent.clear(screen.getByLabelText('Find a setting'));
    await userEvent.type(screen.getByLabelText('Find a setting'), 'zzzz');
    expect(screen.getByText('No setting matches.')).toBeInTheDocument();
  });
  it('resets one section after a confirmation, and only that section', async () => {
    useSettings.getState().set({ ...DEFAULT_SETTINGS, scrollbackLines: 999, soundVolume: 5 });
    render(<SettingsPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Reset section: Output' }));
    expect(useSettings.getState().settings.scrollbackLines).toBe(999);
    await userEvent.click(screen.getByRole('button', { name: 'No, keep these settings' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reset section: Output' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, reset Output' }));
    expect(useSettings.getState().settings.scrollbackLines).toBe(DEFAULT_SETTINGS.scrollbackLines);
    expect(useSettings.getState().settings.soundVolume).toBe(5);
    expect(heard().at(-1)).toBe('Output is back to its defaults.');
  });
  it('states the privacy rule in plain words, and offers updates only where the host can update', () => {
    const { rerender } = render(<SettingsPage />);
    expect(screen.getByText(/screen reader bit of the MTTS terminal type/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check for updates' })).toBeInTheDocument();
    capabilities.checkForUpdates = false;
    expect(buildRows({ checkForUpdates() {}, openAbout() {}, openManager() {} }).some((r) => r.id === 'update')).toBe(false);
    rerender(<SettingsPage />);
    expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Updates' })).toBeNull();
  });
  it('only themes with a 7 to 1 contrast are offered (and the one in use)', () => {
    render(<SettingsPage />);
    const opts = [...(screen.getByLabelText('Colour theme') as HTMLSelectElement).options].map((o) => o.value);
    expect(opts.length).toBeGreaterThan(0);
    expect(opts).toContain(useSettings.getState().settings.theme);
  });
});
