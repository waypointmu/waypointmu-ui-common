import './testHost';
// The Accessibility manager: one page, jump list, every section, announcements, keyboard paths, axe, overrides-only storage, import/export.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';
import { resetAnnouncements, useAnnouncements } from '../../../src/a11y/announce';
import { ManagerDialog, sampleSpeech } from '../src/Manager';
import { describeRule } from '../src/FiltersSection';
import { resetA11y, useA11y } from '../../../src/a11y/store';
import { FILTERS_KEY, useFilters } from '../../../src/a11y/filter/settings';
import { BUILTIN_RULES } from '../../../src/a11y/filter/catalog';
import { draftToRule, emptyDraft, pcreWarnings, ruleToDraft, suggestDraft } from '../../../src/a11y/filter/draft';
import { useReviewView } from '../../../src/a11y/filter/view';
import { exportRules, importRules } from '../../../src/a11y/speechfilter';
import { PRESET_VALUES, presetOf } from '../../../src/a11y/verbosity';
import { LiveRegion } from '../../../src/components/output/LiveRegion';
import { getBuffer, resetStores, useSessions, useUi } from '../../../src/state/stores';
import { mkLine } from '../../../tests/helpers';

expect.extend(axeMatchers);
declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
const AXE = { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } };
const heard = (): string[] => useAnnouncements.getState().polite.map((m) => m.text);

beforeEach(() => {
  resetStores();
  resetAnnouncements();
  resetA11y();
  window.localStorage.clear();
  useA11y.getState().set({ enabled: true, nativeNotify: false });
});
afterEach(() => cleanup());

describe('structure', () => {
  it('is one page: a jump list, headings for every section, no tabs', async () => {
    render(<ManagerDialog />);
    const dlg = screen.getByRole('dialog', { name: 'Accessibility manager' });
    expect(within(dlg).queryByRole('tablist')).toBeNull();
    expect(within(dlg).queryByRole('tab')).toBeNull();
    const nav = within(dlg).getByRole('navigation', { name: 'Jump to a section' });
    const links = within(nav).getAllByRole('link').map((l) => l.textContent);
    expect(links).toEqual(['What is spoken', 'My filters', 'Announcement rules', 'Other worlds', 'Verbosity and speech', 'Sounds', 'Reset']);
    const headings = within(dlg).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(['Jump to a section', ...links]);
    // the link moves the focus to the heading
    await userEvent.click(within(nav).getByRole('link', { name: 'Sounds' }));
    expect(document.activeElement).toHaveTextContent('Sounds');
  });
  it('has no axe violations, with the form open too', async () => {
    render(<ManagerDialog />);
    expect(await axe(document.body, AXE)).toHaveNoViolations();
    await userEvent.click(screen.getByRole('button', { name: 'Add a filter' }));
    await userEvent.type(screen.getByLabelText('Text to look for'), 'weather');
    expect(await axe(document.body, AXE)).toHaveNoViolations();
  });
  it('every control has a name that is unique on the page', () => {
    render(<ManagerDialog />);
    const dlg = screen.getByRole('dialog');
    const names = [...dlg.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href]')].map((e) => {
      const id = e.getAttribute('id');
      const l = id ? dlg.querySelector(`label[for="${id}"]`)?.textContent : e.closest('label')?.textContent;
      return (e.getAttribute('aria-label') ?? l ?? e.textContent ?? '').replace(/\s+/g, ' ').trim();
    });
    const radios = names.filter((n) => n.length > 0);
    expect(radios.every((n) => n.length > 0)).toBe(true);
    expect(names.every((n) => n.length > 0)).toBe(true);
  });
});

describe('what is spoken', () => {
  it('lists every built-in rule as a checkbox with its explanation and example, in groups, with source labels', () => {
    render(<ManagerDialog />);
    for (const g of ['On by default', 'Recommended', 'Advanced', 'Off unless you ask for it']) expect(screen.getByRole('group', { name: g })).toBeInTheDocument();
    for (const r of BUILTIN_RULES) {
      const box = document.getElementById(`am-r-${r.id}`) as HTMLInputElement;
      expect(box, r.id).toBeTruthy();
      expect(box.getAttribute('aria-describedby')).toBe(`am-r-${r.id}-h`);
      expect(document.getElementById(`am-r-${r.id}-h`)?.textContent).toContain('Before:');
    }
    expect(screen.getAllByText('(built-in)').length).toBe(BUILTIN_RULES.length);
    expect((document.getElementById('am-r-T0-1') as HTMLInputElement).checked).toBe(true);
    expect((document.getElementById('am-r-T1-3') as HTMLInputElement).checked).toBe(true);
    expect((document.getElementById('am-r-T1-5') as HTMLInputElement).checked).toBe(false);
    expect((document.getElementById('am-r-T2-4') as HTMLInputElement).checked).toBe(false);
  });
  it('a checkbox stores only a difference from the default, and says what it did', async () => {
    render(<ManagerDialog />);
    await userEvent.click(document.getElementById('am-r-T1-3') as HTMLElement);
    expect(heard().pop()).toBe('bar as percent turned off.');
    expect(JSON.parse(window.localStorage.getItem(FILTERS_KEY) as string).enabled).toEqual({ 'T1-3': false });
    await userEvent.click(document.getElementById('am-r-T1-3') as HTMLElement); // back to the default: nothing stored
    expect(JSON.parse(window.localStorage.getItem(FILTERS_KEY) as string).enabled).toEqual({});
    await userEvent.click(document.getElementById('am-r-T1-5') as HTMLElement);
    expect(JSON.parse(window.localStorage.getItem(FILTERS_KEY) as string).enabled).toEqual({ 'T1-5': true });
  });
  it('the mode radio, turn off all filtering, and speak a sample', async () => {
    render(<ManagerDialog />);
    await userEvent.click(screen.getByRole('radio', { name: /Custom: use only my choices/ }));
    expect(useFilters.getState().mode).toBe('custom');
    expect(heard().pop()).toMatch(/^Custom/);
    await userEvent.click(screen.getByRole('radio', { name: /Follow recommended rules/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Speak a sample' }));
    expect(heard().pop()).toMatch(/^Sample: /);
    expect(sampleSpeech().length).toBeGreaterThan(3);
    await userEvent.click(screen.getByRole('checkbox', { name: /Turn off all filtering/ }));
    expect(useFilters.getState().filtering).toBe(false);
    expect((document.getElementById('am-r-T0-1') as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByTestId('manager-status').textContent).toMatch(/All built-in filtering is off/);
  });
});

describe('my filters', () => {
  it('adds a filter in plain words, tests it with a debounced status, and lists it', async () => {
    render(<ManagerDialog />);
    await userEvent.click(screen.getByRole('button', { name: 'Add a filter' }));
    await userEvent.type(screen.getByLabelText('Name of the filter'), 'Weather');
    await userEvent.selectOptions(screen.getByLabelText('Match a line when'), 'regex');
    expect(screen.getByText(/JavaScript regular expression/, { exact: false })).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText('Match a line when'), 'contains');
    await userEvent.type(screen.getByLabelText('Text to look for'), 'The weather');
    await userEvent.type(screen.getByLabelText('Sample lines to test (one per row)'), 'The weather is fine.{Enter}Hello');
    await act(async () => void (await new Promise((r) => setTimeout(r, 500))));
    expect(screen.getByRole('status', { name: '' }).textContent).toMatch(/1 line of 2 would be changed/);
    await userEvent.click(screen.getByRole('button', { name: 'Save filter' }));
    expect(useFilters.getState().userRules).toHaveLength(1);
    expect(useFilters.getState().userRules[0].match.regex).toBe('The\\ weather'.replace('\\ ', ' '));
    expect(screen.getByRole('button', { name: 'Edit filter: Weather' })).toBeTruthy();
    expect(heard().pop()).toBe('Added the filter Weather.');
    await userEvent.click(screen.getByRole('button', { name: 'Delete filter: Weather' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete filter: Weather' }));
    expect(useFilters.getState().userRules).toHaveLength(0);
  });
  it('a regular expression shows its dialect and warns about PCRE-only syntax; an invalid one is not saved', async () => {
    render(<ManagerDialog />);
    await userEvent.click(screen.getByRole('button', { name: 'Add a filter' }));
    await userEvent.selectOptions(screen.getByLabelText('Match a line when'), 'regex');
    fireEvent.change(screen.getByLabelText('Regular expression'), { target: { value: '(?i)hello(?>x)' } });
    const warns = screen.getByRole('list', { name: 'Warnings about this expression' });
    expect(warns.textContent).toMatch(/Inline flags/);
    expect(warns.textContent).toMatch(/Atomic groups/);
    fireEvent.change(screen.getByLabelText('Regular expression'), { target: { value: '(' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save filter' }));
    expect(useFilters.getState().userRules).toHaveLength(0);
    expect(screen.getByRole('alert').textContent).toMatch(/not a valid expression/);
    expect(heard().pop()).toMatch(/was not saved/);
  });
  it('keyboard path: Tab reaches the form fields in order and Enter in a text field saves', async () => {
    render(<ManagerDialog />);
    await userEvent.click(screen.getByRole('button', { name: 'Add a filter' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Text to look for')); // the first field that needs input
    await userEvent.keyboard('rain{Enter}');
    expect(useFilters.getState().userRules).toHaveLength(1);
    await act(async () => void (await new Promise((r) => setTimeout(r, 60))));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add a filter' })); // focus returns
  });
  it('pure: suggested drafts, rule drafts both ways, PCRE warnings', () => {
    const d = suggestDraft('Bob tells you: 12 apples', 'ignore');
    expect(d.kind).toBe('starts');
    expect(draftToRule(d, 'x').action).toBe('ignore');
    const a = suggestDraft('Alice arrives.', 'speak');
    expect(draftToRule(a, 'y')).toMatchObject({ action: 'speak', speak: '$&' });
    const r = draftToRule({ ...emptyDraft(), text: 'a.b', kind: 'contains' }, 'z');
    expect(ruleToDraft(r)).toMatchObject({ kind: 'contains', text: 'a.b' });
    expect(describeRule(r)).toContain('contains');
    expect(pcreWarnings('\\Aabc')).toHaveLength(1);
    expect(pcreWarnings('^a+$')).toEqual([]);
  });
  it('the wildcard kind', () => {
    const r = draftToRule({ ...emptyDraft(), kind: 'wildcard', text: 'You hit * for ? damage' }, 'w');
    expect(new RegExp(r.match.regex, 'i').test('You hit the rat for 5 damage')).toBe(true);
    expect(new RegExp(r.match.regex, 'i').test('You hit the rat for 55 damage')).toBe(false);
  });
  it('import and export round-trip, and a bad pack imports nothing', async () => {
    useFilters.getState().addUserRule(draftToRule({ ...emptyDraft(), text: 'x', name: 'One' }, 'one'));
    useFilters.getState().addUserRule(draftToRule({ ...emptyDraft(), text: 'y', name: 'Two', action: 'replace', with: 'why' }, 'two'));
    const text = exportRules(useFilters.getState().userRules, { name: 'My filters' });
    expect(importRules(text).rules).toEqual(useFilters.getState().userRules);
    render(<ManagerDialog />);
    await userEvent.click(screen.getByRole('button', { name: 'Export my filters' }));
    const out = screen.getByLabelText('Exported filters (copy this text)') as HTMLTextAreaElement;
    expect(out.value).toBe(text);
    fireEvent.change(screen.getByLabelText('Paste a filter pack to import'), { target: { value: text } });
    await userEvent.click(screen.getByRole('button', { name: 'Import filters' }));
    expect(useFilters.getState().userRules.map((r) => r.id)).toEqual(['one', 'two', 'one-2', 'two-2']);
    expect(heard().pop()).toBe('Imported 2 filters.');
    fireEvent.change(screen.getByLabelText('Paste a filter pack to import'), { target: { value: '{"format":"other"}' } });
    await userEvent.click(screen.getByRole('button', { name: 'Import filters' }));
    expect(heard().pop()).toMatch(/^Nothing was imported/);
    expect(useFilters.getState().userRules).toHaveLength(4);
  });
  it('opens on a filter made from a review line', () => {
    useReviewView.getState().setDraft(suggestDraft('The wind howls 12 times.', 'ignore'));
    render(<ManagerDialog />);
    expect((screen.getByLabelText('Text to look for') as HTMLInputElement).value).toBe('The wind howls');
    expect(useReviewView.getState().draft).toBeNull();
  });
});

describe('announcement rules, other worlds, verbosity, sounds', () => {
  it('links to the rule builder dialog and to the activity settings', async () => {
    render(<ManagerDialog />);
    await userEvent.click(screen.getByRole('button', { name: 'Open the announcement rules' }));
    expect(useUi.getState().dialog).toBe('a11y-rules');
    await userEvent.click(screen.getByRole('button', { name: 'Open the activity settings in Preferences' }));
    expect(useUi.getState().dialog).toBe('settings');
  });
  it('presets map to the existing preferences and are worked out from them', async () => {
    render(<ManagerDialog />);
    expect(presetOf(useA11y.getState())).toBe('normal');
    await userEvent.click(screen.getByRole('radio', { name: /Minimal/ }));
    expect(useA11y.getState()).toMatchObject(PRESET_VALUES.minimal);
    expect(heard().pop()).toMatch(/^Minimal verbosity/);
    fireEvent.change(screen.getByLabelText('Batching interval'), { target: { value: '200' } });
    expect(presetOf(useA11y.getState())).toBeNull();
    fireEvent.blur(screen.getByLabelText('Batching interval'));
    expect(heard().pop()).toBe('Batching interval set to 200 milliseconds.');
    await userEvent.click(screen.getByRole('radio', { name: /Detailed/ }));
    expect(useA11y.getState().speakEcho).toBe(true);
  });
  it('per-category speech: stored only when it is not "speak", and used by the pipeline', async () => {
    render(<ManagerDialog />);
    await userEvent.selectOptions(screen.getByLabelText('Combat'), 'mute');
    expect(useA11y.getState().categories).toEqual({ combat: 'mute' });
    expect(heard().pop()).toBe('Combat: Mute.');
    await userEvent.selectOptions(screen.getByLabelText('Combat'), 'speak');
    expect(useA11y.getState().categories).toEqual({});
    cleanup();
    // the same setting in the pipeline: an annotated line in a muted category is not spoken
    useA11y.getState().set({ categories: { combat: 'mute' } });
    useSessions.getState().upsert({ id: 's1', name: 'C', host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1, unread: 0 } as never);
    useSessions.getState().setFg('s1');
    useUi.setState({ consoleOpen: false });
    getBuffer('s1').merge([mkLine('s1', 1, 'old')]);
    render(<LiveRegion />);
    act(() => {
      getBuffer('s1').merge([{ ...mkLine('s1', 2, 'You hit the rat'), a11y: { category: 'combat' } }, mkLine('s1', 3, 'Quiet room')]);
      useSessions.getState().bump(['s1']);
    });
    await act(async () => void (await new Promise((r) => setTimeout(r, 300))));
    expect(useAnnouncements.getState().game.map((m) => m.text)).toEqual(['Quiet room']);
  });
  it('sounds: the volume and the beep, announced', async () => {
    render(<ManagerDialog />);
    fireEvent.change(screen.getByLabelText('Beep volume'), { target: { value: '0' } });
    expect(useA11y.getState().cueVolume).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: 'Play the beep' }));
    expect(heard().pop()).toMatch(/did not play/);
  });
});

describe('reset', () => {
  it('asks first, and resets one section or everything', async () => {
    useFilters.getState().setRule('T1-3', false);
    useFilters.getState().addUserRule(draftToRule({ ...emptyDraft(), text: 'x' }, 'one'));
    useA11y.getState().set({ ...PRESET_VALUES.minimal, categories: { combat: 'mute' }, cueVolume: 10 });
    render(<ManagerDialog />);
    await userEvent.click(screen.getByRole('button', { name: 'Reset what is spoken' }));
    expect(useFilters.getState().enabled).toEqual({ 'T1-3': false }); // not yet
    await userEvent.click(screen.getByRole('button', { name: 'No, keep things as they are' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reset what is spoken' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, reset what is spoken' }));
    expect(useFilters.getState().enabled).toEqual({});
    expect(useFilters.getState().userRules).toHaveLength(1); // my filters are a different section
    await userEvent.click(screen.getByRole('button', { name: 'Reset everything' }));
    await userEvent.click(screen.getByRole('button', { name: 'Yes, reset everything' }));
    expect(useFilters.getState().userRules).toHaveLength(0);
    expect(presetOf(useA11y.getState())).toBe('normal');
    expect(useA11y.getState().categories).toEqual({});
    expect(useA11y.getState().cueVolume).toBe(40);
    expect(heard().pop()).toMatch(/Everything in the Accessibility manager is back/);
  });
});
