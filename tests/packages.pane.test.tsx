// The detail pane's tabs (Settings, Worlds, Permissions, Versions are the old Manage page's parts), the inline
// "Run client-wide" question, a widget that is on counting as running, and what a package adds to the app's menus.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import type { LibraryItem } from '../src/api/mudlet';
import { useSessions, useUi } from '../src/state/stores';
import { PackageManager, usePkgNav } from '../src/components/dialogs/PackageDialogs';
import { contribOf, chromeTier } from '../src/lib/pkgContrib';

const lib = (name: string, over: Partial<LibraryItem> = {}): LibraryItem =>
  ({
    kind: 'wpk', scope: 'world', scopes: ['world'], trust: 'official', version: '1.0.0', versions: ['1.0.0'], activeIn: ['Nexus'], worlds: [],
    where: 'Nexus', canWorld: true, canGlobal: true, state: 'active', stateText: 'Running', id: `c/waypointmu/${name}`, title: name, ...over,
  }) as LibraryItem;

let engine: MockEngine;
const setup = (library: LibraryItem[]): void => {
  vi.spyOn(engine, 'library').mockResolvedValue(library);
  vi.spyOn(engine, 'packageWorlds').mockResolvedValue(['Nexus']);
  vi.spyOn(engine, 'registryPackages').mockResolvedValue({ items: [] });
};
beforeEach(() => {
  engine = new MockEngine();
  useUi.setState({ engine });
  useSessions.setState({ fg: 'Nexus' });
  usePkgNav.setState({ world: '', selected: '', filter: '', tab: '' });
});
afterEach(() => act(() => useUi.setState({ engine: null, dialog: null })));

const pick = async (testId: string): Promise<void> => {
  const r = await screen.findByTestId(testId);
  await userEvent.click(within(r).getAllByRole('button')[0]);
};

describe('detail pane tabs', () => {
  it('has Overview, Settings, Worlds, Permissions and Versions for a world package, and the Worlds tab holds the activation controls', async () => {
    setup([lib('chat', { title: 'Chat', worlds: [{ world: 'Nexus', state: 'running', position: 1, of: 1 }] as LibraryItem['worlds'] })]);
    render(<PackageManager />);
    await pick('pkg-row-c/waypointmu/chat');
    const tabs = within(await screen.findByRole('tablist', { name: 'Chat details' })).getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['Overview', 'Settings', 'Worlds', 'Permissions', 'Versions']);
    await userEvent.click(screen.getByRole('tab', { name: 'Worlds' }));
    expect(await screen.findByLabelText('Active in Nexus')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Move up in Nexus' })).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: 'Versions' }));
    expect(await screen.findByTestId('pkg-tab-versions')).toBeTruthy();
  });

  it('a library has no Settings or Versions tab', async () => {
    setup([lib('core', { title: 'Core', kind: 'lib', worlds: [] })]);
    render(<PackageManager />);
    await pick('pkg-row-c/waypointmu/core');
    const tabs = within(await screen.findByRole('tablist', { name: 'Core details' })).getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['Overview', 'Where it runs', 'Permissions']);
  });

  it('Run client-wide… in the row menu asks inside the Worlds tab (no dialog) and runs only after the box is ticked', async () => {
    setup([lib('chat', { title: 'Chat' })]);
    const op = vi.spyOn(engine, 'libraryOp').mockResolvedValue('% ok');
    render(<PackageManager />);
    fireEvent.contextMenu(await screen.findByTestId('pkg-row-c/waypointmu/chat'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Run client-wide…' }));
    const ask = await screen.findByTestId('client-prompt-inline');
    expect(screen.queryByRole('dialog', { name: /CLIENT EXTENSION/ })).toBeNull();
    const run = within(ask).getByRole('button', { name: 'Run client-wide' });
    expect((run as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(within(ask).getByRole('checkbox'));
    await userEvent.click(run);
    await waitFor(() => expect(op).toHaveBeenCalledWith({ op: 'scope', id: 'c/waypointmu/chat', arg: 'global', approved: true }));
  });

  it('the Worlds tab toggle asks and unticking cancels the question', async () => {
    setup([lib('chat', { title: 'Chat' })]);
    render(<PackageManager />);
    await pick('pkg-row-c/waypointmu/chat');
    await userEvent.click(screen.getByRole('tab', { name: 'Worlds' }));
    const box = await screen.findByRole('checkbox', { name: 'Run client-wide' });
    await userEvent.click(box);
    expect(await screen.findByTestId('client-prompt-inline')).toBeTruthy();
    await userEvent.click(box);
    expect(screen.queryByTestId('client-prompt-inline')).toBeNull();
  });

  it('the Worlds tab has no accessibility violations', async () => {
    setup([lib('chat', { title: 'Chat', worlds: [{ world: 'Nexus', state: 'running', position: 1, of: 1 }] as LibraryItem['worlds'] })]);
    const { container } = render(<PackageManager />);
    await pick('pkg-row-c/waypointmu/chat');
    await userEvent.click(screen.getByRole('tab', { name: 'Worlds' }));
    await screen.findByTestId('pkg-tab-worlds');
    expect((await axe(container, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([]);
  });

  it('opens on the Updates tab when the launcher strip asked for it', async () => {
    setup([lib('chat', { title: 'Chat' })]);
    usePkgNav.setState({ tab: 'updates' });
    render(<PackageManager />);
    expect(await screen.findByRole('tab', { name: /Updates/, selected: true })).toBeTruthy();
    expect(usePkgNav.getState().tab).toBe('');
  });
});

describe('a package that is on by default or by a widget', () => {
  it('shows the engine\'s recorded default state and reason, and lists in the World filter', async () => {
    setup([
      lib('chat', {
        title: 'Chat',
        activeIn: [],
        where: 'on by default',
        state: 'active',
        stateText: 'On by default',
        widget: true,
        scope: 'world',
        widgetOn: ['Nexus'],
        defaultState: { declared: true, on: true, text: 'On by default', reason: 'Chat is how the game talks to you.', worlds: [{ world: 'Nexus', on: true, source: 'package', text: 'on (package default)' }] },
      }),
    ]);
    render(<PackageManager />);
    const row = await screen.findByTestId('pkg-row-c/waypointmu/chat');
    expect(row.textContent).toContain('On by default');
    expect(row.textContent).not.toContain('not active');
    await pick('pkg-row-c/waypointmu/chat');
    expect((await screen.findByTestId('pkg-default')).textContent).toBe('On by default: Chat is how the game talks to you.');
    await userEvent.selectOptions(screen.getByLabelText('Show'), 'world');
    expect(screen.getByTestId('pkg-row-c/waypointmu/chat')).toBeTruthy();
  });
});

describe('what a package adds to the app', () => {
  it('lists launcher items and commands, and says the chrome tier', async () => {
    setup([lib('favlayouts', { title: 'Layouts' })]);
    engine.setMenuSections([{ package: 'c/waypointmu/favlayouts', id: 'l', title: 'Layouts', items: [{ id: 'a', label: 'Raid night' }], footer: [{ id: 's', label: 'Save layout...' }] }]);
    engine.setChromeCommands([{ package: 'c/waypointmu/favlayouts', id: 'c', items: [{ id: 'x', label: 'Layouts', order: 5, where: ['toolbar'] }], hide: ['layouts'] }]);
    render(<PackageManager />);
    await pick('pkg-row-c/waypointmu/favlayouts');
    const c = await screen.findByTestId('pkg-contrib');
    expect(c.textContent).toContain('Raid night, Save layout...');
    expect(c.textContent).toContain('in the toolbar');
    expect(c.textContent).toContain('layouts');
    expect(screen.getByTestId('pkg-chrome-tier').textContent).toContain('First-party');
  });

  it('shows a hidden launcher item as hidden with an Unhide action that clears it in the engine', async () => {
    setup([lib('favlayouts', { title: 'Layouts' })]);
    engine.hiddenLauncher = ['c/waypointmu/favlayouts/l/a'];
    engine.setMenuSections([{ package: 'c/waypointmu/favlayouts', id: 'l', title: 'Layouts', items: [{ id: 'a', label: 'Raid night' }], footer: [{ id: 's', label: 'Save layout...' }] }]);
    render(<PackageManager />);
    await pick('pkg-row-c/waypointmu/favlayouts');
    const c = await screen.findByTestId('pkg-contrib');
    await waitFor(() => expect(c.textContent).toContain('Raid night (hidden)'));
    expect(c.textContent).not.toContain('Save layout... (hidden)');
    await userEvent.click(screen.getByRole('button', { name: 'Unhide Raid night in the launcher' }));
    await waitFor(() => expect(engine.hiddenLauncher).toEqual([]));
    await waitFor(() => expect(c.textContent).not.toContain('(hidden)'));
  });

  it('contribOf matches by package and chromeTier reads ui:chrome.arrange', () => {
    expect(contribOf('a/b', [{ package: 'c/d', id: 'x', title: 'X', items: [], footer: [] }], [])).toEqual({ launcher: [], commands: [], hides: [] });
    expect(chromeTier('c/waypointmu/x', 'official', [{ name: 'waypointmu-engine/ui:chrome.arrange' }]).arrange).toBe(true);
    const third = chromeTier('someone/x', 'user', []);
    expect(third.firstParty).toBe(false);
    expect(third.text).toContain('cannot reorder');
  });
});

describe('registry detail', () => {
  it('reads permissions and the changelog lazily when a package is opened', async () => {
    setup([lib('chat', { title: 'Chat' })]);
    const item = { id: 'c/waypointmu/chat', namespace: 'c/waypointmu', name: 'chat', title: 'Chat', version: '1.0.0', kind: 'package', packageKind: 'world', platforms: [], installed: true, installedVersion: '1.0.0' };
    vi.spyOn(engine, 'registryPackages').mockResolvedValue({ items: [item] } as never);
    const detail = vi.spyOn(engine, 'registryItemDetail').mockResolvedValue({ ...item, permissions: [{ name: 'send', reason: 'to talk' }], changelog: 'Fixes a tab.' } as never);
    render(<PackageManager />);
    await pick('pkg-row-c/waypointmu/chat');
    expect(await screen.findByTestId('pkg-perms')).toBeTruthy();
    expect(detail).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Fixes a tab.')).toBeTruthy();
  });
});
