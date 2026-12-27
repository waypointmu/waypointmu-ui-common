// Managed packages: part of the app (the build carries them; only the web client declares any). They show a Managed
// badge, never an Update button, are not in the Updates tab, its count or Update all, offer no Uninstall, Pin or
// version control, and Browse shows them installed and managed. An engine that sends no managed field changes nothing.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import type { LibraryItem, RegistryItem, RegistryListing } from '../src/api/mudlet';
import { useSessions, useUi } from '../src/state/stores';
import { PackageManager, usePkgNav, libraryChips } from '../src/components/dialogs/PackageDialogs';
import { registryChips } from '../src/components/dialogs/PackageBrowse';
import { MANAGED_HINT } from '../src/lib/pkgState';

const lib = (id: string, over: Partial<LibraryItem> = {}): LibraryItem =>
  ({
    kind: 'lib', scope: 'global', scopes: ['global'], trust: 'official', version: '0.9.10', versions: ['0.9.10'], activeIn: [], worlds: [],
    where: 'every Lua package', canWorld: false, canGlobal: true, state: 'active', stateText: 'Running', id, title: id,
    ...over,
  }) as LibraryItem;
const reg = (id: string, over: Partial<RegistryItem> = {}): RegistryItem => ({
  id, namespace: 'c/waypointmu', name: id.split('/')[1], title: id.split('/')[1], version: '1.0.0', kind: 'library',
  packageKind: 'library', platforms: ['waypointmu-client'], installed: false, ...over,
});

const cairn = lib('cairn-lua', { title: 'Cairn (Lua)', builtin: true, managed: true, managedVersion: '0.9.10' });
const cairnReg = reg('c/waypointmu/cairn-lua', { title: 'Cairn Lua', version: '0.9.14', installed: true, installedVersion: '0.9.10', update: true, managed: true, managedVersion: '0.9.10' });
const tool = lib('me/tool', { title: 'Tool', kind: 'wpk', scope: 'world', scopes: ['world'], version: '1.0.0', canWorld: true, canGlobal: false, where: 'Nexus' });
const toolReg = reg('me/tool', { title: 'Tool', kind: 'package', packageKind: 'world', version: '1.1.0', installed: true, installedVersion: '1.0.0', update: true });

let engine: MockEngine;
const setup = (library: LibraryItem[], registry: RegistryListing): void => {
  vi.spyOn(engine, 'library').mockResolvedValue(library);
  vi.spyOn(engine, 'packageWorlds').mockResolvedValue(['Nexus']);
  vi.spyOn(engine, 'registryPackages').mockResolvedValue(registry);
};
beforeEach(() => {
  engine = new MockEngine();
  useUi.setState({ engine });
  useSessions.setState({ fg: 'Nexus' });
  usePkgNav.setState({ world: '', selected: '', filter: '' });
});
afterEach(() => act(() => useUi.setState({ engine: null, dialog: null })));

describe('managed packages in the Package Manager', () => {
  it('has a Managed badge with the hover text, and no Update button', async () => {
    setup([cairn, tool], { items: [cairnReg, toolReg] });
    render(<PackageManager />);
    const row = await screen.findByTestId('pkg-row-cairn-lua');
    const badge = within(row).getByText('Managed');
    expect(badge.getAttribute('title')).toBe('Part of the app. Updated when the app is updated.');
    expect(within(row).queryByText('Update available')).toBeNull();
    expect(within(row).queryByRole('button', { name: /^Update/ })).toBeNull();
    await waitFor(() => expect(within(screen.getByTestId('pkg-row-me/tool')).getByRole('button', { name: 'Update Tool' })).toBeTruthy());
  });

  it('keeps managed packages out of the Updates tab, its count and Update all', async () => {
    setup([cairn, tool], { items: [cairnReg, toolReg] });
    render(<PackageManager />);
    await screen.findByTestId('pkg-row-cairn-lua');
    await waitFor(() => expect(screen.getByRole('tab', { name: /Updates/ }).textContent).toBe('Updates1'));
    await userEvent.click(screen.getByRole('tab', { name: /Updates/ }));
    const list = await screen.findByRole('list', { name: 'Updates' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByTestId('update-row-c/waypointmu/cairn-lua')).toBeNull();
    expect(screen.queryByTestId('update-row-cairn-lua')).toBeNull();
  });

  it('with only managed packages behind, there is no update and no banner', async () => {
    setup([cairn], { items: [cairnReg] });
    render(<PackageManager />);
    await screen.findByTestId('pkg-row-cairn-lua');
    await waitFor(() => expect(screen.getByRole('tab', { name: /Updates/ }).textContent).toBe('Updates0'));
    expect(screen.queryByTestId('pkg-updates-banner')).toBeNull();
  });

  it('offers no Uninstall, Pin, Reinstall or Update in the row menu or the pane', async () => {
    setup([cairn], { items: [cairnReg] });
    render(<PackageManager />);
    const row = await screen.findByTestId('pkg-row-cairn-lua');
    await userEvent.click(within(row).getByRole('button', { name: /More/ }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).queryByRole('menuitem', { name: /^Uninstall/ })).toBeNull();
    expect(within(menu).queryByRole('menuitem', { name: /^(Pin|Unpin|Reinstall|Update|Switch)/ })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Cairn (Lua)' }));
    const pane = await screen.findByTestId('pkg-detail');
    expect(within(pane).getByText('Managed')).toBeTruthy();
    for (const name of [/^Update/, /^Uninstall/, /^Pin/, /^Reinstall/, /^Switch/]) expect(within(pane).queryByRole('button', { name })).toBeNull();
    expect(within(pane).queryByRole('tab', { name: 'Versions' })).toBeNull();
    expect(pane.textContent).toContain('0.9.10');
    expect(pane.textContent).not.toContain('0.9.14');
  });

  it('shows a managed package installed and Managed in Browse, with no Update or Install', async () => {
    setup([cairn], { items: [cairnReg, reg('c/waypointmu/other', { title: 'Other' })] });
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Browse registry' }));
    const row = await screen.findByTestId('browse-row-c/waypointmu/cairn-lua');
    expect(within(row).getAllByText('Managed').length).toBe(2); // the badge and the status text
    expect(within(row).queryByText('Installed')).toBeNull();
    expect(within(row).queryByRole('button', { name: /^(Update|Install|Reinstall)/ })).toBeNull();
    // the registry's newer release is shown as text only
    expect(row.textContent).toContain('Registry has 0.9.14. Managed: this version is part of the app and updates when the app updates.');
    expect(within(row).getByText('Managed', { selector: '.pkg-state-ok' }).getAttribute('title')).toBe(MANAGED_HINT);
    expect(within(screen.getByTestId('browse-row-c/waypointmu/other')).getByRole('button', { name: 'Install Other' })).toBeTruthy();
  });

  it('an engine that sends no managed field changes nothing', () => {
    expect(libraryChips(lib('x')).some((c) => c.text === 'Managed')).toBe(false);
    expect(libraryChips(lib('x', { managed: true })).some((c) => c.text === 'Managed' && c.title === MANAGED_HINT)).toBe(true);
    expect(registryChips(reg('c/waypointmu/x', { installed: true, update: true, managed: true })).map((c) => c.text)).toEqual(['Managed']);
    expect(registryChips(reg('c/waypointmu/x', { installed: true, update: true })).map((c) => c.text)).toEqual(['Update available']);
  });
});

// A package whose manifest has no title is named by its id, never by a bare version or a "?".
describe('a package with no title', () => {
  const untitled = reg('c/waypointmu/waypoint-contrib', { title: '', name: 'waypoint-contrib', version: '0.1.1' });
  it('names a title-less dependency by its package name', async () => {
    const { planDeps } = await import('../src/lib/pkgDeps');
    const quick = reg('c/waypointmu/quickbar', { title: 'Quick Actions Bar', kind: 'package', requires: [{ id: 'c/waypointmu/waypoint-contrib', range: '>=0.1.0' }] });
    const rows = planDeps(quick, [quick, untitled], new Map());
    expect(rows.map((r) => r.title)).toEqual(['waypoint-contrib']);
  });
  it('names it in Browse (row and its icon letter) and the detail pane', async () => {
    setup([], { items: [untitled] });
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Browse registry' }));
    const row = await screen.findByTestId('browse-row-c/waypointmu/waypoint-contrib');
    expect(row.textContent).toContain('waypoint-contrib');
    expect(row.textContent).not.toContain('?');
    await userEvent.click(within(row).getAllByRole('button', { name: /waypoint-contrib/ })[0]);
    const pane = await screen.findByTestId('pkg-detail');
    expect(within(pane).getByRole('heading', { name: 'waypoint-contrib' })).toBeTruthy();
  });
});

// The detail answer carries only what the archive knows and leaves the rest empty; it must not blank the listing's title or kind.
describe('a registry detail answer', () => {
  it('does not blank the title or kind of a library, so a dependency keeps its name and the pane says Library', async () => {
    const contrib = reg('c/waypointmu/waypoint-contrib', { title: 'waypoint-contrib', version: '0.1.1', description: 'Contributions' });
    const quick = reg('c/waypointmu/quickbar', { title: 'Quick Actions Bar', kind: 'package', packageKind: 'world', requires: [{ id: 'c/waypointmu/waypoint-contrib', range: '^0.1.0' }] });
    setup([], { items: [quick, contrib] });
    // what the engine sends: only id, version, requires, signer, permissions, changelog
    vi.spyOn(engine, 'registryItemDetail').mockImplementation(async (id: string) => ({ id, version: '0.1.1', title: '', kind: '', packageKind: '', namespace: '', name: '', platforms: null, installed: false }) as unknown as RegistryItem);
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Browse registry' }));
    await userEvent.click(within(await screen.findByTestId('browse-row-c/waypointmu/waypoint-contrib')).getAllByRole('button', { name: /waypoint-contrib/ })[0]);
    const pane = await screen.findByTestId('pkg-detail');
    await waitFor(() => expect(engine.registryItemDetail).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(within(pane).getByRole('heading', { name: 'waypoint-contrib' })).toBeTruthy();
    expect(within(pane).getByText('Library')).toBeTruthy();
    expect(within(pane).queryByText('Package')).toBeNull();
  });
  it('an uninstalled library dependency shows its title in the install checklist', async () => {
    const { planDeps } = await import('../src/lib/pkgDeps');
    const contrib = reg('c/waypointmu/waypoint-contrib', { title: 'waypoint-contrib', version: '0.1.1' });
    const quick = reg('c/waypointmu/quickbar', { title: 'Quick', kind: 'package', requires: [{ id: 'c/waypointmu/waypoint-contrib', range: '^0.1.0' }] });
    const rows = planDeps(quick, [quick, contrib], new Map());
    expect(rows[0]).toMatchObject({ title: 'waypoint-contrib', kind: 'library', version: '0.1.1' });
  });
});
