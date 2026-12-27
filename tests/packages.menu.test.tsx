// The row menu of the Package Manager: right-click, the ContextMenu key, Shift+F10 and the More button open the same
// ARIA menu; its items follow the package's state; Uninstall is last and asks (with who needs it); a package that comes
// with WaypointMU is switched off, not uninstalled. A fake engine.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import type { LibraryItem, RegistryItem } from '../src/api/mudlet';
import { useSessions, useUi } from '../src/state/stores';
import { PackageManager, usePkgNav } from '../src/components/dialogs/PackageDialogs';

const lib = (name: string, over: Partial<LibraryItem> = {}): LibraryItem =>
  ({
    kind: 'wpk', scope: 'world', scopes: ['world'], trust: 'official', version: '1.0.0', versions: ['1.0.0'], activeIn: [], worlds: [],
    where: 'Nexus', canWorld: true, canGlobal: true, state: 'active', stateText: 'Running', id: `c/waypointmu/${name}`, title: name, ...over,
  }) as LibraryItem;
const reg = (name: string, over: Partial<RegistryItem> = {}): RegistryItem => ({
  id: `c/waypointmu/${name}`, namespace: 'c/waypointmu', name, title: name, version: '1.0.0', kind: 'package', packageKind: 'world', platforms: [], installed: false, ...over,
});

let engine: MockEngine;
const setup = (library: LibraryItem[], items: RegistryItem[] = []): void => {
  vi.spyOn(engine, 'library').mockResolvedValue(library);
  vi.spyOn(engine, 'packageWorlds').mockResolvedValue(['Nexus']);
  vi.spyOn(engine, 'registryPackages').mockResolvedValue({ items });
};
beforeEach(() => {
  engine = new MockEngine();
  useUi.setState({ engine });
  useSessions.setState({ fg: 'Nexus' });
  usePkgNav.setState({ world: '', selected: '', filter: '' });
});
afterEach(() => act(() => useUi.setState({ engine: null, dialog: null })));

const names = (): string[] => within(screen.getByRole('menu')).getAllByRole('menuitem').map((i) => i.textContent ?? '');
const row = async (id: string): Promise<HTMLElement> => screen.findByTestId(`pkg-row-c/waypointmu/${id}`);

describe('row menu', () => {
  it('opens on right-click with the actions of a running package, Uninstall last and in the danger style', async () => {
    setup([lib('chat', { title: 'Chat' })]);
    render(<PackageManager />);
    fireEvent.contextMenu(await row('chat'));
    const m = names();
    expect(m).toEqual(['Open details', 'Switch off', 'Pin', 'Settings and configuration…', 'Run client-wide…', 'Show where it runs', 'Copy id', 'Uninstall…']);
    const un = screen.getByRole('menuitem', { name: 'Uninstall…' });
    expect(un.className).toContain('danger');
    expect(screen.getByRole('menu').getAttribute('aria-label')).toBe('Actions for Chat');
  });

  it('offers Switch on for a package that is off, Unpin for a pinned one, Update for one with an update, and Install for one not installed', async () => {
    setup(
      [lib('off', { state: 'suspended', stateText: 'Switched off' }), lib('pinned', { pinned: '1.0.0' }), lib('chat', { title: 'Chat' })],
      [reg('chat', { title: 'Chat', installed: true, installedVersion: '1.0.0', version: '1.1.0', update: true }), reg('new', { title: 'New' })],
    );
    render(<PackageManager />);
    fireEvent.contextMenu(await row('off'));
    expect(names()).toContain('Switch on');
    await userEvent.keyboard('{Escape}');
    fireEvent.contextMenu(await row('pinned'));
    expect(names()).toContain('Unpin');
    await userEvent.keyboard('{Escape}');
    fireEvent.contextMenu(await row('chat'));
    expect(names()).toContain('Update to 1.1.0');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('tab', { name: 'Browse registry' }));
    fireEvent.contextMenu(await screen.findByTestId('browse-row-c/waypointmu/new'));
    expect(names()).toEqual(['Open details', 'Install', 'Copy id']);
  });

  it('runs an action from the menu: Switch off calls the engine, Escape gives the focus back to the row', async () => {
    setup([lib('chat', { title: 'Chat' })]);
    const op = vi.spyOn(engine, 'libraryOp').mockResolvedValue('% off');
    render(<PackageManager />);
    const r = await row('chat');
    const name = within(r).getByRole('button', { name: 'Chat' });
    fireEvent.contextMenu(r);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Switch off' }));
    expect(op).toHaveBeenCalledWith({ op: 'suspend', id: 'c/waypointmu/chat' });
    fireEvent.contextMenu(r);
    expect(screen.getByRole('menu')).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(name));
  });

  it('opens from the keyboard: the ContextMenu key and Shift+F10 on the focused row, arrows move in it, the More button too', async () => {
    setup([lib('chat', { title: 'Chat' })]);
    render(<PackageManager />);
    const r = await row('chat');
    const name = within(r).getByRole('button', { name: 'Chat' });
    name.focus();
    await userEvent.keyboard('{ContextMenu}');
    const first = screen.getByRole('menuitem', { name: 'Open details' });
    expect(document.activeElement).toBe(first);
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Switch off' }));
    await userEvent.keyboard('{End}');
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Uninstall…' }));
    await userEvent.keyboard('{Escape}');
    name.focus();
    await userEvent.keyboard('{Shift>}{F10}{/Shift}');
    expect(screen.getByRole('menu')).toBeTruthy();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(within(r).getByRole('button', { name: 'More actions for Chat' }));
    expect(names()).toContain('Uninstall…');
  });

  it('Uninstall… asks first, names who needs a library, and Cancel changes nothing', async () => {
    setup([lib('core', { title: 'Core', kind: 'lib', dependents: ['c/waypointmu/chat'] }), lib('chat', { title: 'Chat', requires: [{ id: 'c/waypointmu/core' }] })]);
    const op = vi.spyOn(engine, 'libraryOp').mockResolvedValue('% gone');
    render(<PackageManager />);
    fireEvent.contextMenu(await row('core'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Uninstall…' }));
    expect(screen.getByTestId('pkg-remove-dependents').textContent).toContain('Chat');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(op).not.toHaveBeenCalled();
    fireEvent.contextMenu(await row('core'));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Uninstall…' }));
    await userEvent.click(screen.getByRole('button', { name: 'Uninstall all 2' }));
    await waitFor(() => expect(op).toHaveBeenCalledTimes(2));
    expect(op.mock.calls.map((c) => c[0].id)).toEqual(['c/waypointmu/chat', 'c/waypointmu/core']);
  });

  it('a package that comes with WaypointMU can be switched off but has no Uninstall, and says why', async () => {
    setup([lib('builtin', { title: 'Built in', shipped: true }), lib('ext', { title: 'Ext', kind: 'extension' })]);
    render(<PackageManager />);
    fireEvent.contextMenu(await row('builtin'));
    expect(names()).toContain('Switch off');
    expect(names()).not.toContain('Uninstall…');
    expect(screen.getByRole('menu').textContent).toContain('Cannot uninstall: It comes with WaypointMU');
    await userEvent.keyboard('{Escape}');
    fireEvent.contextMenu(await row('ext'));
    expect(screen.getByRole('menu').textContent).toContain('Cannot uninstall: A client extension');
  });

  it('the detail pane has Uninstall beside Switch off and Pin, and none for a built-in package', async () => {
    setup([lib('chat', { title: 'Chat' }), lib('builtin', { title: 'Built in', shipped: true })]);
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('button', { name: 'Chat' }));
    const pane = await screen.findByTestId('pkg-detail');
    for (const n of ['Switch off Chat', 'Pin Chat', 'Uninstall Chat']) expect(within(pane).getByRole('button', { name: n })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Built in' }));
    expect(within(screen.getByTestId('pkg-detail')).queryByRole('button', { name: 'Uninstall Built in' })).toBeNull();
  });
});
