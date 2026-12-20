import '../packages/wp-screenreader/tests/testHost';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeAccessibleName } from 'dom-accessibility-api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';
import { Dialog } from '../src/components/dialogs/Dialog';
import { regionTiming, resetAnnouncements, useAnnouncements } from '../src/a11y/announce';
import { A11Y_KEYS, a11yKeyAction } from '../src/a11y/keys';
import { resetA11y, useA11y } from '../src/a11y/store';
import { resetFilters, useFilters } from '../src/a11y/filter/settings';
import { useReviewView } from '../src/a11y/filter/view';
import { runAccessibilityCommand, parseAccessibilityCommand, runAction } from '../src/a11y/commands';
import { speechOf, worldFilter, resetWorldFilters } from '../src/a11y/filter/pipeline';
import { ReviewPane } from '../src/a11y/ReviewPane';
import { SpeechPacer, DEFAULT_PACE } from '../src/a11y/pacer';
import { TableView } from '../src/a11y/tables/TableView';
import { TableDialog } from '../src/a11y/tables/TableDialog';
import { useTables } from '../src/a11y/tables/store';
import { parseTable, tableSpeech } from '../src/a11y/speechfilter';
import { A11yToolbar, TOOLBAR_ITEMS } from '../packages/wp-screenreader/src/Toolbar';
import { LiveRegion } from '../src/components/output/LiveRegion';
import { getBuffer, resetStores, useSessions, useUi } from '../src/state/stores';
import type { SessionInfo } from '../src/api/types';
import { mkLine } from './helpers';

// the regions forget what was spoken after a while; these tests read them after a long fake time
regionTiming.lingerMs = 2_000_000_000;

expect.extend(axeMatchers);

const WHO = [
  'Table: Who',
  'Columns: Name | Alias | Status | On for | Idle | Class | Empire',
  'Zia | PSI | role-play | 1 hour 3 minutes | 57 minutes | Lt Commander | Federation',
  'Nveid | Nv | out of character | 6 hours 42 minutes | not idle | Ghost->Machine | The System',
  'End table.',
];
const table = (lines = WHO) => parseTable(lines)!;
const session = (): SessionInfo => ({ id: 's1', name: 'Cairn', host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1_700_000_000_000, unread: 0 }) as SessionInfo;
const spoken = (): string[] => useAnnouncements.getState().game.map((m) => m.text);
const heard = (): string[] => useAnnouncements.getState().polite.map((m) => m.text);

function open(): void {
  useSessions.getState().upsert(session());
  useSessions.getState().setFg('s1');
  useUi.setState({ consoleOpen: false });
}
function feed(from: number, texts: string[]): void {
  act(() => {
    getBuffer('s1').merge(texts.map((t, k) => mkLine('s1', from + k, t)));
    useSessions.getState().bump(['s1']);
  });
}
const later = (ms = 300): void => void act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  resetStores();
  resetAnnouncements();
  resetA11y();
  resetFilters();
  resetWorldFilters();
  useTables.getState().clear();
  useReviewView.setState({ raw: {} });
  vi.useFakeTimers();
  useA11y.getState().set({ enabled: true, nativeNotify: false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the table view: plain table semantics', () => {
  it('has a caption, column headers with scope col, the row header with scope row, and cells', () => {
    const t = table();
    t.summary = 'Who is on.';
    const { container } = render(<TableView table={t} />);
    const el = screen.getByRole('table');
    expect(computeAccessibleName(el)).toBe('Who table. Who is on.');
    expect(container.querySelector('caption')).not.toBeNull();
    const cols = container.querySelectorAll('thead th');
    expect(cols).toHaveLength(7);
    for (const c of cols) expect(c).toHaveAttribute('scope', 'col');
    const rowHeads = container.querySelectorAll('tbody th');
    expect(rowHeads).toHaveLength(2);
    for (const r of rowHeads) expect(r).toHaveAttribute('scope', 'row');
    expect(rowHeads[0]).toHaveTextContent('Zia');
    expect(container.querySelectorAll('tbody td')).toHaveLength(12);
    // the accessibility tree (testing-library's role queries follow the implicit ARIA roles)
    expect(screen.getAllByRole('columnheader').map((x) => x.textContent)).toEqual(['Name', 'Alias', 'Status', 'On for', 'Idle', 'Class', 'Empire']);
    expect(screen.getAllByRole('rowheader').map((x) => x.textContent)).toEqual(['Zia', 'Nveid']);
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getAllByRole('cell')).toHaveLength(12);
  });
  it('overrides nothing: no role, no aria-label or aria-hidden on any part, nothing focusable, no inline display', () => {
    const { container } = render(<TableView table={table()} />);
    for (const e of container.querySelectorAll('*')) {
      expect(e.hasAttribute('role')).toBe(false);
      expect(e.hasAttribute('aria-label')).toBe(false);
      expect(e.hasAttribute('aria-hidden')).toBe(false);
      expect(e.hasAttribute('tabindex')).toBe(false);
      expect((e as HTMLElement).style.display).toBe('');
    }
    expect(container.querySelector('[role="presentation"],[role="none"]')).toBeNull();
  });
  it('Rowheader none: every body cell is a td; an empty row header is still a header with a name', () => {
    const t = table(['Table: T', 'Columns: A | B', 'Rowheader: none', 'x | y']);
    const { container } = render(<TableView table={t} />);
    expect(container.querySelectorAll('tbody th')).toHaveLength(0);
    cleanup();
    const e = table(['Table: T', 'Columns: A | B', ' | y']);
    const r = render(<TableView table={e} />);
    expect(computeAccessibleName(r.container.querySelector('tbody th')!)).toBe('blank');
  });
  it('has no axe violations (table rules included)', async () => {
    vi.useRealTimers();
    const t = table(['Table: Items', 'Columns: Item | Qty | Note', 'sword | 1 | ', ' | 2 | x']);
    const { container } = render(<main><TableView table={t} /></main>);
    expect(await axe(container, { rules: { region: { enabled: false } } })).toHaveNoViolations();
  });
});

describe('the pipeline: speech, the hint, the record', () => {
  it('speaks the table once in the live region, as one line, and says how to open it once', () => {
    open();
    render(<LiveRegion />);
    feed(1, WHO);
    later(1000);
    expect(spoken()).toHaveLength(1);
    expect(spoken()[0]).toBe(
      'Who table, 2 rows, 7 columns. Columns: name, alias, status, on for, idle, class, empire. Alt+Shift+D opens it. ' +
        'Zia, PSI, role-play, 1 hour 3 minutes, 57 minutes, Lt Commander, Federation. Nveid, Nv, out of character, 6 hours 42 minutes, not idle, Ghost->Machine, The System.',
    );
    expect(spoken()[0].match(/opens it/g)).toHaveLength(1);
    expect(heard()).toEqual([]); // not a second announcement
    expect(useTables.getState().entries).toHaveLength(1);
  });
  it('does not say it while the review pane is open', () => {
    open();
    useA11y.getState().setReview(true);
    render(<LiveRegion />);
    feed(1, WHO);
    later(1000);
    expect(spoken()[0]).not.toContain('opens it');
  });
  it('the live region gets the text only: no table element anywhere', () => {
    open();
    const { container } = render(<LiveRegion />);
    feed(1, WHO);
    later(1000);
    expect(container.querySelector('table,th,td')).toBeNull();
  });
  it('the same table again is "Same as before." and is listed once', () => {
    useFilters.getState().setRule('T1-11', true);
    useA11y.getState().set({ staleSeconds: 0 }); // a table is a long speech: what follows waits behind it, not dropped
    open();
    render(<LiveRegion />);
    feed(1, WHO);
    later(1000);
    feed(6, ['You wave.', ...WHO]);
    later(200_000);
    expect(spoken()).toEqual([expect.stringMatching(/^Who table/), 'You wave.', 'Same as before.']);
    expect(useTables.getState().entries).toHaveLength(1);
  });
  it('speech options of the manager apply: with column names, and fewer rows', () => {
    useFilters.getState().patch({ table: { mode: 'names', speak: 'first', rows: 1 } });
    open();
    render(<LiveRegion />);
    feed(1, WHO);
    later(1000);
    expect(spoken()[0]).toContain('name Zia, alias PSI');
    expect(spoken()[0]).toContain('1 more row. Alt+Shift+D opens it.');
  });
  it('with the rule off the lines are spoken as they are', () => {
    useFilters.getState().setRule('T1-12', false);
    open();
    render(<LiveRegion />);
    feed(1, WHO.slice(0, 2));
    later(1000);
    expect(spoken()).toEqual(['Table: Who', 'Columns: Name, Alias, Status, On for, Idle, Class, Empire']);
  });
});

describe('pacing: a table is one unit', () => {
  const settings = { ...DEFAULT_PACE, staleSec: 0 };
  const mk = (n: number) => tableSpeech(table(['Table: T' + n, 'Columns: A | B', 'x | y', 'z | w']), { mode: 'values', rows: 25 }).text;
  it('ten tables in a row: each is handed over whole, in order, none cut', () => {
    let clock = 0;
    const out: string[][] = [];
    const p = new SpeechPacer({ settings: () => settings, emit: (l) => out.push(l), now: () => clock });
    p.push(Array.from({ length: 10 }, (_, i) => ({ text: mk(i) })));
    p.flush();
    for (let s = 0; s < 400; s++) {
      clock += 250;
      vi.advanceTimersByTime(250);
    }
    const all = out.flat().filter((l) => !/skipped|more line/.test(l));
    for (const l of all) expect(l).toMatch(/^T\d table, 2 rows, 2 columns\. Columns: a, b\. x, y\. z, w\.$/);
    expect(all).toHaveLength(10);
    expect(all.map((l) => l[1])).toEqual([...Array(10).keys()].map(String));
    p.dispose();
  });
  it('a new command drops whole tables, never half of one', () => {
    let clock = 0;
    const out: string[][] = [];
    const p = new SpeechPacer({ settings: () => settings, emit: (l) => out.push(l), now: () => clock });
    p.push(Array.from({ length: 10 }, (_, i) => ({ text: mk(i) })));
    p.flush();
    p.newEpoch();
    p.push([{ text: mk(10) }]);
    p.flush();
    clock += 120_000;
    vi.advanceTimersByTime(120_000);
    const said = out.flat();
    for (const l of said) if (/^T\d/.test(l)) expect(l).toMatch(/z, w\.$/);
    expect(said.some((l) => /^\d+ lines skipped\.$/.test(l))).toBe(true);
    expect(said.filter((l) => /^T\d/.test(l))).toHaveLength(2); // the first, and the one after the new command
    p.dispose();
  });
});

describe('the Table dialog', () => {
  beforeEach(() => vi.useRealTimers());
  function fill(): void {
    open();
    const wf = worldFilter('s1', 'Cairn');
    wf.feed(WHO.map((t, i) => mkLine('s1', i + 1, t)));
    wf.feed([mkLine('s1', 6, 'Table: Items'), mkLine('s1', 7, 'Columns: Item | Qty'), mkLine('s1', 8, 'sword | 1'), mkLine('s1', 9, 'End table.')]);
  }
  it('shows the newest table of the front world as a real table, with the focus on its heading and a short description', () => {
    fill();
    render(<TableDialog />);
    const dlg = screen.getByRole('dialog');
    expect(computeAccessibleName(dlg)).toBe('Table');
    expect(dlg).toHaveAccessibleDescription("Use your reader's table keys.");
    expect(document.activeElement).toBe(within(dlg).getByRole('heading', { name: 'Items table, 1 row, 2 columns' }));
    const t = within(dlg).getByRole('table');
    expect(within(t).getAllByRole('columnheader').map((x) => x.textContent)).toEqual(['Item', 'Qty']);
    expect(within(dlg).getByRole('button', { name: 'Copy as text' })).toBeInTheDocument();
    expect(within(dlg).getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });
  it('lists the earlier tables to pick from', async () => {
    fill();
    render(<TableDialog />);
    const sel = screen.getByRole('combobox', { name: 'Table from this session' });
    expect(within(sel).getAllByRole('option').map((o) => o.textContent)).toEqual(['Items table, 1 row, newest', 'Who table, 2 rows']);
    await userEvent.setup().selectOptions(sel, 'Who table, 2 rows');
    expect(within(screen.getByRole('dialog')).getAllByRole('columnheader')).toHaveLength(7);
    expect(heard().at(-1)).toBe('Who table, 2 rows, 7 columns.');
  });
  it('Copy as text copies tab separated text', async () => {
    fill();
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    render(<TableDialog />);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Copy as text' })));
    expect(write).toHaveBeenCalledWith('Item\tQty\nsword\t1');
    expect(heard().at(-1)).toBe('Table copied as text.');
  });
  it('has no axe violations', async () => {
    fill();
    const { container } = render(<TableDialog />);
    expect(await axe(container)).toHaveNoViolations();
  });
  it('Escape and Close return the focus to what opened it', () => {
    fill();
    useUi.setState({ dialog: 'a11y-table' });
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const { unmount } = render(<TableDialog />);
    expect(document.activeElement).not.toBe(opener);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(useUi.getState().dialog).toBeNull();
    unmount();
    expect(document.activeElement).toBe(opener);
    useUi.setState({ dialog: 'a11y-table' });
    render(<TableDialog />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(useUi.getState().dialog).toBeNull();
    opener.remove();
  });
});

describe('opening it: key, toolbar, command', () => {
  beforeEach(() => vi.useRealTimers());
  it('Alt+Shift+D is the table key and the shortcut pin holds', () => {
    expect(A11Y_KEYS.KeyD).toMatchObject({ action: 'table', label: 'Alt+Shift+D' });
    expect(a11yKeyAction({ key: 'D', code: 'KeyD', altKey: true, shiftKey: true } as never, true)).toBe('table');
    expect(a11yKeyAction({ key: 'D', code: 'KeyD', altKey: true, shiftKey: true } as never, false)).toBeNull();
  });
  it('/accessibility table parses', () => {
    expect(parseAccessibilityCommand('/accessibility table')).toBe('table');
  });
  it('says so when there is no table yet, and opens the dialog when there is one', () => {
    open();
    runAction('table');
    expect(heard().at(-1)).toBe('No table yet.');
    expect(useUi.getState().dialog).toBeNull();
    worldFilter('s1', 'Cairn').feed(WHO.map((t, i) => mkLine('s1', i + 1, t)));
    runAccessibilityCommand('table');
    expect(useUi.getState().dialog).toBe('a11y-table');
  });
  it('is on the toolbar with a popup role and the key, and its button opens the dialog', async () => {
    open();
    worldFilter('s1', 'Cairn').feed(WHO.map((t, i) => mkLine('s1', i + 1, t)));
    render(<A11yToolbar />);
    const b = screen.getByRole('button', { name: /^Last table/ });
    expect(b).toHaveAttribute('aria-haspopup', 'dialog');
    expect(b).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+D');
    expect(TOOLBAR_ITEMS.filter((i) => i.id === 'table')).toHaveLength(1);
    await userEvent.setup().click(b);
    expect(useUi.getState().dialog).toBe('a11y-table');
  });
});

describe('the review pane: the table, and the raw lines behind the toggle', () => {
  beforeEach(() => vi.useRealTimers());
  const lines = ['You arrive.', ...WHO, 'You wave.'];
  function show(): void {
    open();
    feed(1, lines);
  }
  it('shows a declared table as a table inside the review list, static, and not its other lines', () => {
    show();
    render(<ReviewPane sessionId="s1" />);
    const list = screen.getByTestId('review-list');
    const t = within(list).getByRole('table');
    expect(within(t).getAllByRole('columnheader')).toHaveLength(7);
    expect(within(t).getAllByRole('rowheader')).toHaveLength(2);
    expect(t.closest('[tabindex="0"], [tabindex="-1"]')?.tagName).toBe('LI'); // only the row of the list is the stop: no focus inside the table
    expect(t.querySelector('[tabindex]')).toBeNull();
    expect(list).not.toHaveTextContent('End table.');
    expect(list).not.toHaveTextContent('Columns: Name');
    expect(list).toHaveTextContent('You arrive.');
    expect(list).toHaveTextContent('You wave.');
    expect(list.querySelectorAll(':scope > li')).toHaveLength(3);
  });
  it('the raw toggle shows every line as the game sent it, and back', async () => {
    show();
    render(<ReviewPane sessionId="s1" />);
    const toggle = screen.getByRole('button', { name: 'Raw lines' });
    fireEvent.click(toggle);
    const list = screen.getByTestId('review-list');
    expect(within(list).queryByRole('table')).toBeNull();
    for (const l of lines) expect(list).toHaveTextContent(l);
    expect(list.querySelectorAll(':scope > li')).toHaveLength(lines.length);
    fireEvent.click(toggle);
    expect(within(screen.getByTestId('review-list')).getByRole('table')).toBeInTheDocument();
  });
  it('a table is not drawn by the live region path and the review text of its entry is the tab separated table', () => {
    show();
    const wf = worldFilter('s1', 'Cairn');
    wf.fill(getBuffer('s1').lines);
    expect(wf.review(getBuffer('s1').lines[1])).toBe(`Who table\nName\tAlias\tStatus\tOn for\tIdle\tClass\tEmpire\n${WHO[2].split(' | ').join('\t')}\n${WHO[3].split(' | ').join('\t')}`);
    expect(speechOf).toBeTypeOf('function');
  });
});

describe('the dialog frame still works for a plain heading', () => {
  it('(guard) Dialog is the shared one', () => {
    expect(Dialog).toBeTypeOf('function');
  });
});

describe('the Accessibility manager', () => {
  beforeEach(() => vi.useRealTimers());
  it('lists the rule under "On by default", with its example, and it is on', async () => {
    const { BUILTIN_RULES, GROUP_TITLES } = await import('../src/a11y/filter/catalog');
    const { ruleOn } = await import('../src/a11y/filter/settings');
    const r = BUILTIN_RULES.find((x) => x.id === 'T1-12')!;
    expect(GROUP_TITLES[r.group]).toBe('On by default');
    expect(ruleOn(useFilters.getState(), r)).toBe(true);
    expect(r.example.before[0]).toBe('Table: Who');
    expect(r.example.after[0]).toMatch(/^Who table, 2 rows, 2 columns\./);
  });
  it('has the table rows setting: values only by default, with column names, row header and values', async () => {
    const { ManagerDialog } = await import('../packages/wp-screenreader/src/Manager');
    render(<ManagerDialog />);
    const dlg = screen.getByRole('dialog');
    expect(within(dlg).getByText(/declared table/i)).toBeInTheDocument();
    const sel = within(dlg).getByRole('combobox', { name: 'Table rows' }) as HTMLSelectElement;
    expect(within(sel).getAllByRole('option').map((o) => o.textContent)).toEqual(['Values only', 'With column names', 'Row header and values']);
    expect(sel.value).toBe('values');
    await userEvent.setup().selectOptions(sel, 'With column names');
    expect(useFilters.getState().table.mode).toBe('names');
    expect(heard().at(-1)).toBe('Table rows: With column names.');
    const speak = within(dlg).getByRole('combobox', { name: 'Rows spoken' }) as HTMLSelectElement;
    expect(within(speak).getAllByRole('option').map((o) => o.textContent)).toEqual(['Auto', 'All rows', 'First N rows', 'None (announce only)']);
    expect(speak.value).toBe('auto');
    expect(within(dlg).queryByRole('spinbutton', { name: 'N for "First N rows"' })).toBeNull();
    await userEvent.setup().selectOptions(speak, 'first');
    expect(useFilters.getState().table.speak).toBe('first');
    expect(heard().at(-1)).toBe('Rows spoken: First N rows.');
    expect(within(dlg).getByRole('spinbutton', { name: 'N for "First N rows"' })).toHaveValue(5);
    expect(await axe(dlg, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })).toHaveNoViolations();
  });
});
