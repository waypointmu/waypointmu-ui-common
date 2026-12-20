import './testHost';
// The accessible shell: landmarks, outline, tab order, menus, the two finders, no "not available" text, label in name, axe, structure.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { computeAccessibleName } from 'dom-accessibility-api';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';
import { MockEngine } from '../../../src/api/mock';
import { announce, resetAnnouncements, useAnnouncements } from '../../../src/a11y/announce';
import { resetA11y, useA11y } from '../../../src/a11y/store';
import { getBuffer, resetStores, useSessions, useUi } from '../../../src/state/stores';
import type { SessionInfo } from '../../../src/api/types';
import { mkLine } from '../../../tests/helpers';
import { ScreenReaderShell } from '../src/ScreenReaderShell';
import { ScreenReaderDialog } from '../src/Dialogs';
import { TOOLBAR_ITEMS } from '../src/Toolbar';
import { menuItems } from '../src/ShellMenu';
import { capabilities } from '../src/deps';
import { useShell } from '../src/shellStore';
import { checkVoiceNames, outline } from './voice';
import { ControllerContext } from '../../../src/state/controller-context';
import type { Controller } from '../../../src/state/controller';

// the window's controller, as far as the shell uses it
const controller = { switchTo: (id: string) => useSessions.getState().setFg(id) } as unknown as Controller;
const renderShell = (ui: React.ReactElement = <ScreenReaderShell />) => render(<ControllerContext.Provider value={controller}>{ui}</ControllerContext.Provider>);

expect.extend(axeMatchers);
declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
const AXE = { rules: { 'color-contrast': { enabled: false } } };
const sess = (id: string, name: string, unread = 0): SessionInfo => ({ id, name, host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1_700_000_000_000, unread }) as SessionInfo;
const heard = (): string[] => useAnnouncements.getState().polite.map((m) => m.text);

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
  getBuffer('a').merge([mkLine('a', 1, 'You are in a room.')]);
  useA11y.getState().set({ enabled: true, asked: true, nativeNotify: false });
  document.documentElement.dataset.a11y = 'on';
});
afterEach(() => {
  cleanup();
  engine.dispose();
  delete document.documentElement.dataset.a11y;
  capabilities.quit = true;
  capabilities.checkForUpdates = true;
});

describe('the shell', () => {
  it('has the landmarks of the design, and one h1: the world', () => {
    renderShell();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Commands' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Worlds' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAccessibleName('Cairn output');
    expect(screen.getByRole('form', { name: 'Input' })).toBeInTheDocument();
    expect(screen.getByRole('contentinfo', { name: 'Status' })).toBeInTheDocument();
    expect(screen.getByRole('toolbar', { name: 'Tools' })).toBeInTheDocument();
    const h = screen.getAllByRole('heading').map((x) => `${x.tagName.toLowerCase()}: ${x.textContent}`);
    expect(h).toEqual(['h1: Cairn', 'h2: Worlds', 'h2: Input']);
  });
  it('reads, to a screen reader, in this order (structure snapshot)', () => {
    const { container } = renderShell();
    const o = outline(container).filter((l) => !/^button "(Emoji|Open history|Multi-line mode)/.test(l));
    expect(o.slice(0, 23)).toEqual([
      'link "Skip to input"',
      'link "Skip to output"',
      'link "Skip to worlds"',
      'landmark header',
      'button "Menu"',
      'h1: Cairn',
      'landmark nav "Commands"',
      'button "Switch world"',
      'button "Review output"',
      'button "Last table"',
      'button "Read last lines"',
      'button "Read newest line"',
      'button "Status"',
      'button "Time"',
      'button "Activity in other worlds"',
      'button "Stop speech"',
      'button "Accessibility manager"',
      'button "History"',
      'button "Quick Access"',
      'button "Turn off Accessibility mode"',
      'landmark nav "Worlds"',
      'h2: Worlds',
      'button "Cairn"',
    ]);
    expect(o).toContain('button "Trek, 12 new"');
    expect(o.indexOf('landmark form "Input"')).toBeGreaterThan(o.indexOf('landmark nav "Worlds"'));
  });
  it('has a short, predictable tab order: skip links, menu, one stop for the toolbar, worlds, output, input', () => {
    const { container } = renderShell();
    const tabbable = [...container.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,[tabindex]')].filter((e) => e.getAttribute('tabindex') !== '-1' && !e.hasAttribute('disabled'));
    const names = tabbable.map((e) => computeAccessibleName(e).replace(/\s+/g, ' ').trim() || e.className);
    expect(names.slice(0, 8)).toEqual(['Skip to input', 'Skip to output', 'Skip to worlds', 'Menu', 'Switch world', 'Cairn', 'Trek, 12 new', expect.any(String)]);
    expect(container.querySelectorAll('[role=toolbar] button[tabindex="0"]').length).toBe(1);
    expect(tabbable.length).toBeLessThan(20);
  });
  it('has no axe violations', async () => {
    renderShell();
    expect(await axe(document.body, AXE)).toHaveNoViolations();
  });
  it('every control is native, named, says its visible text, and has a name of its own', () => {
    const { container } = renderShell();
    checkVoiceNames(container);
  });
  it('shows no hover-only control and no timer: nothing in it is a [title]-only name', () => {
    const { container } = renderShell();
    for (const e of container.querySelectorAll<HTMLElement>('button')) expect(computeAccessibleName(e)).not.toBe('');
    expect(container.querySelector('[onmouseover],[draggable=true]')).toBeNull();
  });
});

describe('with no world open', () => {
  it('says so in the h1 and keeps the home console', () => {
    useSessions.getState().setFg(null);
    useUi.setState({ consoleOpen: true });
    renderShell();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('No world open');
    expect(screen.getByRole('main', { name: 'Home' })).toBeInTheDocument();
  });
});

describe('the menu', () => {
  it('holds only what a blind player needs, in order, and none of the removed items', async () => {
    const user = userEvent.setup();
    const { container } = renderShell();
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    const items = screen.getAllByRole('menuitem').map((m) => m.textContent);
    expect(items).toEqual(['Saved worlds', 'Preferences', 'Accessibility manager', 'Help', 'About WaypointMU', 'Check for updates', 'Quit']);
    for (const gone of ['Developer Mode', 'Widget Manager', 'File Manager', 'Object Editor', 'Layouts', 'Package Manager'])
      expect(screen.queryByText(new RegExp(gone, 'i')), gone).toBeNull();
    expect(container.textContent).not.toMatch(/not available/i);
    checkVoiceNames(container, ['Accessibility manager']); // the same command as the toolbar's; the menu is a transient popup
    // Escape closes and the focus goes back to the button
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Menu' }));
  });
  it('arrow keys move, Enter chooses: Worlds opens the worlds page', async () => {
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    expect(document.activeElement).toHaveTextContent('Saved worlds');
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toHaveTextContent('Preferences');
    await user.keyboard('{End}');
    expect(document.activeElement).toHaveTextContent('Quit');
    await user.keyboard('{Home}{Enter}');
    expect(useUi.getState().dialog).toBe('worlds');
  });
  it('leaves out what the host cannot do: no entry, no words about it', async () => {
    capabilities.quit = false;
    capabilities.checkForUpdates = false;
    expect(menuItems()).toEqual(['Saved worlds', 'Preferences', 'Accessibility manager', 'Help', 'About WaypointMU']);
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.queryByRole('menuitem', { name: 'Quit' })).toBeNull();
  });
});

describe('the toolbar and the app say the same words', () => {
  it('every toolbar command is in Quick Access under the same name, and Quick Access lists nothing the mode lacks', async () => {
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole('button', { name: /^Quick Access/ }));
    const dlg = screen.getByRole('dialog', { name: 'Quick Access' });
    const labels = within(dlg).getAllByRole('button').map((b) => b.textContent ?? '').filter((t) => t !== 'Close dialog');
    for (const it of TOOLBAR_ITEMS) if (it.id !== 'quick' && !it.when) expect(labels, it.label).toContain(it.label);
    expect(labels).not.toContain('Reconnect'); // only while the world has disconnected
    const text = labels.join('\n');
    for (const gone of ['Widget', 'File Manager', 'Object Editor', 'Developer', 'layout', 'Package', 'snap'])
      expect(text, gone).not.toMatch(new RegExp(gone, 'i'));
    expect(dlg.textContent).not.toMatch(/not available/i);
    expect(labels).toContain('Close this world');
    checkVoiceNames(dlg);
  });
});

describe('Switch world: worlds only', () => {
  it('lists open worlds first with their state, then saved worlds; Enter switches and says so; Escape goes back to the toolbar', async () => {
    useA11y.getState().set({ enabled: true });
    await engine.saveWorld({ id: 'w9', name: 'Dungeon', host: 'd.example', port: 4300, tls: false, tlsVerify: 'strict', encoding: 'auto', via: 'direct' });
    const user = userEvent.setup();
    renderShell();
    useShell.getState().markImportant('b');
    const btn = screen.getByRole('button', { name: /^Switch world/ });
    btn.focus();
    await user.click(btn);
    const dlg = await screen.findByRole('dialog', { name: 'Switch world' });
    expect(within(dlg).queryByRole('button', { name: /Review output|Status/ })).toBeNull(); // worlds only
    const names = [...dlg.querySelectorAll('.finder-list button')].map((n) => n.textContent);
    expect(names.slice(0, 2)).toEqual(['Cairn, current', 'Trek, 12 new, important']);
    expect(names).toContain('Dungeon, saved');
    expect(names.slice(2).every((n) => n?.endsWith(', saved'))).toBe(true);
    expect(within(dlg).getByRole('heading', { name: 'Open' })).toBeInTheDocument();
    expect(within(dlg).getByRole('heading', { name: 'Saved' })).toBeInTheDocument();
    // an open world is never listed again among the saved ones
    expect(names.filter((n) => /^(Cairn|Trek)/.test(n ?? ''))).toHaveLength(2);
    checkVoiceNames(dlg);
    await user.type(within(dlg).getByLabelText('Find world'), 'tre');
    expect(dlg.querySelectorAll('.finder-list button')).toHaveLength(1);
    await user.keyboard('{Enter}');
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(useSessions.getState().fg).toBe('b');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('the count is said politely after typing, not when it opens; a digit switches to the Nth open world', async () => {
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole('button', { name: /^Switch world/ }));
    const dlg = await screen.findByRole('dialog', { name: 'Switch world' });
    const status = within(dlg).getByRole('status');
    expect(status).toHaveTextContent('');
    expect(dlg).toHaveAccessibleDescription('Type to filter. Arrows move. Enter switches.');
    await user.type(within(dlg).getByLabelText('Find world'), 'o');
    expect(status).toHaveTextContent('');
    await act(async () => void (await new Promise((r) => setTimeout(r, 800))));
    expect(status.textContent).toMatch(/^\d+ results$/);
    // the field is not empty: a digit is a search; from the list it switches
    await user.clear(within(dlg).getByLabelText('Find world'));
    await user.keyboard('2');
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(useSessions.getState().fg).toBe('b');
  });
  it('Escape closes it and the focus returns to the toolbar button', async () => {
    const user = userEvent.setup();
    renderShell();
    const btn = screen.getByRole('button', { name: /^Switch world/ });
    btn.focus();
    await user.click(btn);
    await screen.findByRole('dialog', { name: 'Switch world' });
    await user.keyboard('{Escape}');
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Switch world/ }));
  });
  it('/accessibility worlds opens it', async () => {
    renderShell();
    const { runAccessibilityCommand } = await import('../../../src/a11y/commands');
    act(() => runAccessibilityCommand('worlds'));
    expect(await screen.findByRole('dialog', { name: 'Switch world' })).toBeInTheDocument();
  });
});

describe('the dialogs the shell owns', () => {
  it('Worlds: a plain list with Connect, Edit, Delete; Add world opens a short form; unique names; axe', async () => {
    await engine.saveWorld({ id: 'w1', name: 'Dungeon', host: 'd.example', port: 4300, tls: true, tlsVerify: 'strict', encoding: 'auto', via: 'direct' });
    useUi.setState({ worlds: await engine.listWorlds() });
    const user = userEvent.setup();
    const { container } = renderShell(<ScreenReaderDialog id="worlds" />);
    const dlg = screen.getByRole('dialog', { name: 'Saved worlds' });
    for (const n of [/^Connect: /, /^Edit: /, /^Delete: /]) expect(within(dlg).getAllByRole('button', { name: n }).length).toBeGreaterThan(0);
    checkVoiceNames(container);
    expect(await axe(document.body, AXE)).toHaveNoViolations();
    await user.click(within(dlg).getByRole('button', { name: 'Add world' }));
    for (const l of ['Name', 'Host', 'Port', 'Character name', 'Password']) expect(within(dlg).getByLabelText(l)).toBeInTheDocument();
    expect(within(dlg).getByRole('checkbox', { name: /Encrypted/ })).toBeInTheDocument();
    await user.click(within(dlg).getByRole('button', { name: 'Save world' }));
    expect(within(dlg).getByRole('alert')).toHaveTextContent('Give the world a name.');
    await user.type(within(dlg).getByLabelText('Name'), 'Moon');
    await user.type(within(dlg).getByLabelText('Host'), 'moon.example');
    await user.click(within(dlg).getByRole('button', { name: 'Save world' }));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect((await engine.listWorlds()).map((w) => w.name)).toContain('Moon');
    expect(heard().at(-1)).toBe('Saved Moon.');
    await user.click(await within(dlg).findByRole('button', { name: 'Delete: Moon' }));
    await user.click(within(dlg).getByRole('button', { name: 'Yes, delete: Moon' }));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect((await engine.listWorlds()).map((w) => w.name)).not.toContain('Moon');
  });
  it('announce still works as the one voice', () => {
    announce('x');
    fireEvent.click(document.body);
    expect(heard()).toEqual(['x']);
  });
});
