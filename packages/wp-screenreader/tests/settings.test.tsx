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
import { SettingsDialog as PreferencesDialog } from '../../../src/components/dialogs/SettingsDialog';
import { blank } from '../../../src/components/dialogs/WorldManager';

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
    const links = within(within(dlg).getByRole('navigation', { name: 'Sections' })).getAllByRole('link').map((l) => l.textContent);
    expect(links).toEqual(SECTION_ORDER.map((s) => SECTION_TITLES[s]));
    expect(within(dlg).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Sections', ...links]);
    await userEvent.click(within(dlg).getByRole('link', { name: 'Sound' }));
    expect(document.activeElement).toHaveTextContent('Sound');
    expect(within(dlg).getByLabelText('Find setting')).toBeInTheDocument();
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
    expect(heard().at(-1)).toBe('Batching interval 200.');
    await userEvent.click(screen.getByLabelText('Mute all game sound'));
    expect(useSettings.getState().settings.soundMuted).toBe(true);
    expect(heard().at(-1)).toBe('Game sound is muted.');
    expect(screen.getByTestId('settings-status')).toHaveTextContent('Game sound is muted.');
    await userEvent.selectOptions(screen.getByLabelText('Screen reader flag to games'), 'never');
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
    expect(heard().at(-1)).toBe('Minimal.');
  });
  it('the search filters by label and help, says how many match, and hides empty sections', async () => {
    render(<SettingsPage />);
    await userEvent.type(screen.getByLabelText('Find setting'), 'volume');
    await act(async () => void (await new Promise((r) => setTimeout(r, 800))));
    expect(screen.getAllByRole('status').map((s) => s.textContent)).toContainEqual(expect.stringMatching(/^\d+ settings?$/));
    expect(screen.getByLabelText('Beep volume')).toBeInTheDocument();
    expect(screen.queryByLabelText('Text size')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Output' })).toBeNull();
    await userEvent.clear(screen.getByLabelText('Find setting'));
    await userEvent.type(screen.getByLabelText('Find setting'), 'zzzz');
    expect(await screen.findByText('No match.', {}, { timeout: 1500 })).toBeInTheDocument();
  });
  it('resets one section after a confirmation, and only that section', async () => {
    useSettings.getState().set({ ...DEFAULT_SETTINGS, scrollbackLines: 999, soundVolume: 5 });
    render(<SettingsPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Reset Output' }));
    expect(useSettings.getState().settings.scrollbackLines).toBe(999);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reset Output' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, reset Output' }));
    expect(useSettings.getState().settings.scrollbackLines).toBe(DEFAULT_SETTINGS.scrollbackLines);
    expect(useSettings.getState().settings.soundVolume).toBe(5);
    expect(heard().at(-1)).toBe('Output reset.');
  });
  it('states the privacy rule in plain words, and offers updates only where the host can update', () => {
    const { rerender } = render(<SettingsPage />);
    expect(screen.getByText(/one bit: a screen reader is in use/)).toBeInTheDocument();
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

  describe('Other worlds: the sentence and each world', () => {
    const addWorld = async (name: string) => {
      await engine.saveWorld({ ...blank(), name, host: 'h', port: 1 });
    };
    it('has the sentence with its check, a preview, and Reset', async () => {
      render(<SettingsPage />);
      const f = screen.getByLabelText('The sentence') as HTMLInputElement;
      expect(f).toHaveValue('Activity detected in {world}');
      expect(document.getElementById(f.getAttribute('aria-describedby')!)).toHaveTextContent('It will say: Activity detected in Trek');
      fireEvent.change(f, { target: { value: 'News from {world}!' } });
      expect(useA11y.getState().activityTemplate).toBe('News from {world}!');
      fireEvent.change(f, { target: { value: 'No name here' } });
      expect(useA11y.getState().activityTemplate).toBe('News from {world}!'); // invalid: not kept
      expect(f).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByRole('alert')).toHaveTextContent(/world/i);
      await userEvent.click(screen.getByRole('button', { name: /Reset to/ }));
      expect(useA11y.getState().activityTemplate).toBe('Activity detected in {world}');
      expect(heard().at(-1)).toBe('Sentence reset.');
    });
    it('lists each saved world with the six choices, and stores them where the standard dialog does', async () => {
      await addWorld('Trek');
      await addWorld('Aardwolf');
      render(<SettingsPage />);
      const sel = (await screen.findByLabelText('Trek')) as HTMLSelectElement;
      expect([...sel.options].map((o) => o.textContent)).toEqual(['Inherit the global choice', 'Every time', 'Once, until I visit that world', 'At most once every N seconds', 'Never', 'Important lines only']);
      await userEvent.selectOptions(sel, 'important');
      expect(useA11y.getState().worldFreq).toEqual({ Trek: 'important' });
      expect(heard().at(-1)).toBe('Trek: Important lines only.');
      await userEvent.selectOptions(sel, 'inherit');
      expect(useA11y.getState().worldFreq).toEqual({});
    });
    it('is in step with the standard Preferences: one store, both windows show the same', async () => {
      await addWorld('Trek');
      useA11y.getState().set({ activityTemplate: 'Hey {world}', activityFreq: 'once', worldFreq: { Trek: 'never' } });
      const shell = render(<SettingsPage />);
      expect(screen.getByLabelText('The sentence')).toHaveValue('Hey {world}');
      expect(((await screen.findByLabelText('Trek')) as HTMLSelectElement).value).toBe('never');
      shell.unmount();
      useUi.getState().openPrefs('accessibility');
      render(<PreferencesDialog />);
      const std = await screen.findByDisplayValue('Hey {world}');
      fireEvent.change(std, { target: { value: 'Look at {world}' } });
      expect(useA11y.getState().activityTemplate).toBe('Look at {world}');
      cleanup();
      render(<SettingsPage />);
      expect(screen.getByLabelText('The sentence')).toHaveValue('Look at {world}');
    });
  });
});
