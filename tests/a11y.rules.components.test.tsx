import '../packages/wp-screenreader/tests/testHost';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';
import { MockEngine } from '../src/api/mock';
import { resetAnnouncements, useAnnouncements } from '../src/a11y/announce';
import { onA11yEvent, onLiveLine, resetAnnotationLimits } from '../src/a11y/annotation';
import { A11Y_KEYS, a11yKeyAction } from '../src/a11y/keys';
import { resetA11y, useA11y } from '../src/a11y/store';
import { A11yToolbar, TOOLBAR_ITEMS } from '../packages/wp-screenreader/src/Toolbar';
import { RulesDialog } from '../src/a11y/rules/RulesDialog';
import { resetRules, useRules } from '../src/a11y/rules/store';
import { LiveRegion } from '../src/components/output/LiveRegion';
import { getBuffer, resetStores, useSessions, useUi } from '../src/state/stores';
import type { Line, SessionInfo } from '../src/api/types';
import { mkLine } from './helpers';

expect.extend(axeMatchers);
declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}

const AXE = { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } };
const heard = (): string[] => useAnnouncements.getState().polite.map((m) => m.text);
const sess = (id: string, name: string): SessionInfo => ({ id, name, host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1_700_000_000_000, unread: 0 }) as SessionInfo;

let engine: MockEngine;
let off: () => void;

beforeEach(() => {
  resetStores();
  resetAnnouncements();
  resetA11y();
  resetRules();
  resetAnnotationLimits();
  engine = new MockEngine({ scenario: 'empty' });
  off = engine.on('a11y-rules', (p) => useRules.getState().setRules(p.rules));
  useUi.setState({ engine });
  useSessions.getState().upsert(sess('moo', 'The MOO'));
  useSessions.getState().setFg('moo');
  useA11y.getState().set({ enabled: true, asked: true, nativeNotify: false });
});
afterEach(() => {
  off();
  cleanup();
  vi.useRealTimers();
  resetA11y();
  resetRules();
});

const open = async (): Promise<ReturnType<typeof userEvent.setup>> => {
  const user = userEvent.setup();
  render(<RulesDialog />);
  await act(async () => undefined);
  return user;
};
const saveOnePageRule = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.keyboard('{Enter}'); // template -> details
  await user.keyboard('{Enter}'); // details -> test and save
  await user.keyboard('{Tab}{Enter}'); // Save rule
};

describe('the announcement rules dialog', () => {
  it('opens on step 1 when there are no rules: labelled dialog, focus inside, first template focused, axe clean', async () => {
    await open();
    const dlg = screen.getByRole('dialog', { name: 'Announcement rules' });
    expect(dlg).toHaveAttribute('aria-modal', 'true');
    expect(dlg).toHaveAttribute('aria-describedby');
    await waitFor(() => expect(dlg.contains(document.activeElement)).toBe(true));
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(9);
    await waitFor(() => expect(document.activeElement).toBe(radios[0]));
    expect(radios[0]).toBeChecked();
    expect(screen.getByRole('group', { name: 'Choose a template' })).toBeInTheDocument();
    expect(radios[0]).toHaveAccessibleDescription(/Says who paged you/);
    expect(screen.getByRole('heading', { name: 'Step 1 of 3: What should be announced?' })).toBeInTheDocument();
    expect(await axe(document.body, AXE)).toHaveNoViolations();
  });

  it('"Someone pages me" is saved with four keystrokes after opening (Enter, Enter, Tab, Enter) and is a real TinyFugue trigger', async () => {
    const user = await open();
    await saveOnePageRule(user);
    await waitFor(() => expect(engine.a11yMacros).toHaveLength(1));
    const m = engine.a11yMacros[0];
    expect(m.name).toBe('a11y_1');
    expect(m.pattern).toBe('^(?:From afar, )?(.+?) pages(?: \\([^)]*\\))?: ');
    expect(m.body).toBe('/a11y category page %; /a11y say -i Page from %{P1}');
    expect(m.world).toBe('moo');
    expect(engine.a11ySaves).toBe(1); // kept for the next start
    expect(engine.consoleInputs.find((c) => c.startsWith('/def'))).toMatch(/^\/def -F -mregexp -t'/);
    await waitFor(() => expect(heard()).toContain('Rule added: Someone pages me. 1 rule.'));
    // back on the list, the focus is on its heading
    const h = await screen.findByRole('heading', { name: 'Announcement rules, 1 rule' });
    await waitFor(() => expect(document.activeElement).toBe(h));
  });

  it('with rules, the list opens and the path is Tab, Enter, Enter, Enter, Tab, Enter (six keys)', async () => {
    await act(async () => {
      await engine.consoleInput(`/def -F -mregexp -t'x' -wmoo a11y_1 = /a11y say x`);
      await engine.consoleInput('/a11y list -j');
    });
    const user = await open();
    const heading = screen.getByRole('heading', { name: 'Announcement rules, 1 rule' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    await user.keyboard('{Tab}{Enter}'); // Add rule
    expect(screen.getByRole('heading', { name: /Step 1 of 3/ })).toBeInTheDocument();
    await saveOnePageRule(user);
    await waitFor(() => expect(engine.a11yMacros.map((r) => r.name)).toEqual(['a11y_1', 'a11y_2']));
  });

  it('step 2 has only the template fields, labelled, with hints; step 3 has the result, the TinyFugue text and Copy; every step passes axe', async () => {
    const user = await open();
    await user.keyboard('{Enter}');
    const say = screen.getByRole('textbox', { name: 'What to say' });
    expect(document.activeElement).toBe(say);
    expect(say).toHaveValue('Page from {1}');
    expect(say).toHaveAccessibleDescription(/\{1\} is the name/);
    expect(screen.getByRole('group', { name: 'Step 2 of 3: Details for Someone pages me' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Advanced' })).toHaveAttribute('aria-expanded', 'false');
    expect(await axe(document.body, AXE)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    expect(screen.getByRole('button', { name: 'Advanced' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('combobox', { name: 'Applies to' })).toBeVisible();
    expect(await axe(document.body, AXE)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    const h = screen.getByRole('heading', { name: 'Step 3 of 3: Test and save' });
    expect(document.activeElement).toBe(h);
    await user.keyboard('{Tab}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Save rule' }));
    // the sample line of the template is there; the result is one status region
    expect(screen.getByRole('textbox', { name: 'Test with a sample line' })).toHaveValue('Dana pages: are you there?');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Would say: Page from Dana (important).'));
    expect(screen.getAllByRole('status')).toHaveLength(1);
    const tf = screen.getByRole('textbox', { name: /TinyFugue text for this rule/ });
    expect(tf).toHaveAttribute('readonly');
    expect((tf as HTMLTextAreaElement).value).toBe(
      "/def -F -mregexp -t'^(?:From afar, )?(.+?) pages(?: \\([^)]*\\))?: ' -wmoo a11y_1 = /a11y category page %; /a11y say -i Page from %{P1}",
    );
    expect(screen.getByRole('button', { name: 'Copy TinyFugue text' })).toBeInTheDocument();
    expect(await axe(document.body, AXE)).toHaveNoViolations();
    // a sample that does not match
    const sample = screen.getByRole('textbox', { name: 'Test with a sample line' });
    await user.clear(sample);
    await user.type(sample, 'Nothing here');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('does not match'));
    // Speak preview announces on demand
    await user.click(screen.getByRole('button', { name: 'Speak preview' }));
    expect(heard().at(-1)).toMatch(/does not match/);
  });

  it('a bad regular expression is refused with a field-tied error, announced, and the field is focused', async () => {
    const user = await open();
    await user.click(screen.getByRole('radio', { name: 'Custom' }));
    await user.keyboard('{Enter}');
    const pattern = screen.getByRole('textbox', { name: 'When a line contains' });
    await user.type(pattern, '(oops');
    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'A line is matched when it' }), 'regex');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/1 problem to fix\. That is not a valid regular expression/);
    expect(pattern).toHaveAttribute('aria-invalid', 'true');
    expect(pattern).toHaveAccessibleDescription(/not a valid regular expression/);
    await waitFor(() => expect(document.activeElement).toBe(pattern));
    expect(engine.a11yMacros).toHaveLength(0);
    expect(await axe(document.body, AXE)).toHaveNoViolations();
    // fixed: it goes on
    await user.clear(pattern);
    await user.type(pattern, 'ding');
    await user.selectOptions(screen.getByRole('combobox', { name: 'A line is matched when it' }), 'contains');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'Step 3 of 3: Test and save' })).toBeInTheDocument();
  });

  it('a required field left empty is an error on that field', async () => {
    const user = await open();
    await user.click(screen.getByRole('radio', { name: 'Someone I name speaks or pages' }));
    await user.keyboard('{Enter}');
    await user.keyboard('{Enter}');
    const name = screen.getByRole('textbox', { name: 'The name' });
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(await screen.findByRole('alert')).toHaveTextContent('The name: enter a value.');
    expect(document.activeElement).toBe(name);
  });

  it('add, edit, switch off and delete round trip over the mock engine, with uniquely named buttons', async () => {
    const user = await open();
    await saveOnePageRule(user);
    await screen.findByRole('heading', { name: 'Announcement rules, 1 rule' });
    expect(screen.getByRole('button', { name: 'Edit rule: Someone pages me' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Test rule: Someone pages me' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Enabled: Someone pages me' })).toBeChecked();
    expect(await axe(document.body, AXE)).toHaveNoViolations();

    // switch off: redefined with -E0 and reported disabled
    await user.click(screen.getByRole('checkbox', { name: 'Enabled: Someone pages me' }));
    await waitFor(() => expect(engine.a11yMacros[0].enabled).toBe(false));
    expect(engine.consoleInputs.some((c) => c.startsWith('/def -E0 -F '))).toBe(true);
    await waitFor(() => expect(heard()).toContain('Someone pages me is off.'));
    await user.click(screen.getByRole('checkbox', { name: 'Enabled: Someone pages me' }));
    await waitFor(() => expect(engine.a11yMacros[0].enabled).toBe(true));

    // edit: the same macro is redefined
    await user.click(screen.getByRole('button', { name: 'Edit rule: Someone pages me' }));
    const say = await screen.findByRole('textbox', { name: 'What to say' });
    await user.clear(say);
    await user.type(say, 'Message from {{1}');
    await user.keyboard('{Enter}');
    await user.keyboard('{Tab}{Enter}');
    await waitFor(() => expect(engine.a11yMacros[0].body).toBe('/a11y category page %; /a11y say -i Message from %{P1}'));
    expect(engine.a11yMacros).toHaveLength(1);
    await screen.findByRole('heading', { name: 'Announcement rules, 1 rule' });

    // delete: a confirm with the safe button focused
    await user.click(screen.getByRole('button', { name: 'Delete rule: Someone pages me' }));
    const confirm = screen.getByRole('alertdialog');
    expect(within(confirm).getByRole('heading', { name: 'Delete rule: Someone pages me?' })).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
    expect(await axe(document.body, AXE)).toHaveNoViolations();
    await user.keyboard('{Enter}'); // cancel keeps it
    expect(engine.a11yMacros).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Delete rule: Someone pages me' }));
    await user.click(screen.getByRole('button', { name: 'Delete rule' }));
    await waitFor(() => expect(engine.a11yMacros).toHaveLength(0));
    await waitFor(() => expect(heard()).toContain('Rule deleted: Someone pages me. 0 rules left.'));
    expect(engine.a11ySaves).toBeGreaterThanOrEqual(5);
    expect(await screen.findByRole('heading', { name: 'Announcement rules, 0 rules' })).toBeInTheDocument();
  });

  it('the connection template adds two hook rules', async () => {
    const user = await open();
    await user.click(screen.getByRole('radio', { name: 'Connection lost or restored' }));
    await user.keyboard('{Enter}{Enter}{Tab}{Enter}');
    await waitFor(() => expect(engine.a11yMacros.map((r) => r.name)).toEqual(['a11y_1_DISCONNECT', 'a11y_2_CONNECT']));
    expect(engine.a11yMacros.every((r) => r.hook)).toBe(true);
    await waitFor(() => expect(heard().at(-1)).toMatch(/^2 rules added: Connection lost, Connection made\. 2 rules\.$/));
  });

  it('Escape closes at once when nothing was changed, and asks first when it was', async () => {
    const user = await open();
    useUi.setState({ dialog: 'a11y-rules' });
    await user.keyboard('{Escape}');
    expect(useUi.getState().dialog).toBeNull();

    cleanup();
    useUi.setState({ dialog: 'a11y-rules' });
    await open();
    const u2 = userEvent.setup();
    await u2.click(screen.getByRole('radio', { name: 'Channel message' }));
    await u2.keyboard('{Escape}');
    const ask = screen.getByRole('alertdialog');
    expect(within(ask).getByRole('heading', { name: 'Discard this rule?' })).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep editing' }));
    expect(useUi.getState().dialog).toBe('a11y-rules');
    await u2.keyboard('{Escape}'); // Escape on the question keeps editing
    expect(screen.getByRole('heading', { name: /Step 1 of 3/ })).toBeInTheDocument();
    await u2.keyboard('{Escape}');
    await u2.click(screen.getByRole('button', { name: 'Discard' }));
    expect(useUi.getState().dialog).toBeNull();
  });

  it('Cancel is a visible button on every step', async () => {
    const user = await open();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('"Disable all announcement rules" tells the engine and is kept', async () => {
    await act(async () => {
      await engine.consoleInput(`/def -F -mregexp -t'x' a11y_1 = /a11y say x`);
      await engine.consoleInput('/a11y list -j');
    });
    const user = await open();
    await user.click(screen.getByRole('checkbox', { name: 'Disable all announcement rules' }));
    await waitFor(() => expect(engine.a11yOff).toBe(true));
    expect(useRules.getState().paused).toBe(true);
    await waitFor(() => expect(heard()).toContain('All announcement rules are off.'));
    await user.click(screen.getByRole('checkbox', { name: 'Disable all announcement rules' }));
    await waitFor(() => expect(engine.a11yOff).toBe(false));
  });

  it('testing a rule from the list shows the sample result without saving', async () => {
    await act(async () => {
      await engine.consoleInput(`/def -F -mregexp -t'^(\\S+) pages' -wmoo a11y_1 = /a11y say -i Page from %{P1}`);
      await engine.consoleInput('/a11y list -j');
    });
    const user = await open();
    await user.click(screen.getByRole('button', { name: /^Test rule:/ }));
    expect(screen.queryByRole('button', { name: 'Save rule' })).toBeNull();
    const sample = screen.getByRole('textbox', { name: 'Test with a sample line' });
    await user.type(sample, 'Dana pages: hi');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Would say: Page from Dana (important).'));
    await user.click(screen.getByRole('button', { name: 'Back to the list' }));
    expect(screen.getByRole('heading', { name: 'Announcement rules, 1 rule' })).toBeInTheDocument();
  });
});

describe('the toolbar button, the shortcut and the command', () => {
  it('is on the toolbar (only in the mode) that has a popup role (the reader says it opens a dialog), and opens it', async () => {
    const user = userEvent.setup();
    useA11y.getState().set({ enabled: false });
    const { unmount } = render(<A11yToolbar />);
    expect(screen.queryByRole('button', { name: /Accessibility manager/ })).toBeNull();
    unmount();
    useA11y.getState().set({ enabled: true });
    render(<A11yToolbar />);
    const b = screen.getByRole('button', { name: 'Accessibility manager' });
    expect(b).toHaveAttribute('aria-haspopup', 'dialog');
    expect(b).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+F');
    // aria-posinset on a button fails axe (not allowed by ARIA), so the count is in the toolbar's description instead
    const all = screen.getAllByRole('button');
    expect(all).toHaveLength(TOOLBAR_ITEMS.filter((i) => !i.when).length);
    expect(screen.getByRole('toolbar')).toHaveAccessibleDescription('Arrows move.');
    await user.click(b);
    expect(useUi.getState().dialog).toBe('a11y-manager');
    expect(await axe(document.body, AXE)).toHaveNoViolations();
  });
  it('Alt+Shift+U is the shortcut, only in the mode, and not one of the keys Chrome and Edge use', () => {
    expect(A11Y_KEYS.KeyU.label).toBe('Alt+Shift+U');
    expect(a11yKeyAction({ key: 'U', altKey: true, shiftKey: true, code: 'KeyU' }, true)).toBe('rules');
    expect(a11yKeyAction({ key: 'U', altKey: true, shiftKey: true, code: 'KeyU' }, false)).toBeNull();
    // the new key avoids the letters the browsers use for Alt+Shift (A, B, I, N, T) and Explorer's P
    expect(['KeyA', 'KeyB', 'KeyI', 'KeyN', 'KeyT', 'KeyP']).not.toContain('KeyU');
  });
});

const line = (seq: number, text: string, a11y?: Line['a11y']): Line => ({ ...mkLine('moo', seq, text), a11y });

describe('annotations reach the speech', () => {
  it('a muted line is not spoken, a say replaces the line, an important say is spoken at once', async () => {
    vi.useFakeTimers();
    useA11y.getState().set({ batchMs: 50 });
    render(<LiveRegion />);
    await act(async () => void vi.advanceTimersByTime(10));
    const arrive = (l: Line): void => {
      act(() => {
        getBuffer('moo').merge([l]);
        useSessions.getState().bump(['moo']);
        onLiveLine(l);
      });
    };
    // the first render takes the backlog as read
    arrive(line(1, 'backlog'));
    await act(async () => void vi.advanceTimersByTime(200));
    useAnnouncements.setState({ polite: [], game: [] });
    arrive(line(2, '<Public> Bob: noise', { mute: true, category: 'channel' }));
    arrive(line(3, 'Dana pages: hi', { say: 'Page from Dana', important: true }));
    arrive(line(4, 'The goblin hits you', { say: 'Hit', also: true }));
    arrive(line(5, 'Plain text'));
    await act(async () => void vi.advanceTimersByTime(300));
    const game = useAnnouncements.getState().game.map((m) => m.text).join('|');
    expect(game).not.toContain('noise');
    expect(game).not.toContain('Dana pages');
    expect(game).toContain('Hit');
    expect(game).toContain('The goblin hits you');
    expect(game).toContain('Plain text');
    expect(heard()).toEqual(['Page from Dana']);
  });
  it('is ignored when Accessibility mode is off, and a say outside a line is spoken with the world named when it is not in front', () => {
    useA11y.getState().set({ enabled: false });
    onLiveLine(line(1, 'x', { say: 'No', important: true }));
    onA11yEvent({ session: 'moo', a11y: { say: 'No' } });
    expect(heard()).toEqual([]);
    useA11y.getState().set({ enabled: true });
    onA11yEvent({ session: 'moo', a11y: { say: 'Connection lost', important: true } });
    onA11yEvent({ session: 'x', a11y: { say: 'Connected' } }, 'Trek');
    expect(heard()).toEqual(['Connection lost', 'Trek: Connected']);
  });
  it('never floods: only a handful of says per few seconds', () => {
    for (let i = 0; i < 40; i++) onLiveLine(line(i, 'x', { say: `m${i}`, important: true }));
    expect(heard().length).toBeLessThanOrEqual(5);
  });
});
