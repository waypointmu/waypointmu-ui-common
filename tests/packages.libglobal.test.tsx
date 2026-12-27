// A library, or any client-wide package, installs and updates for the whole client: its dialog never asks for a
// world, and Update all works with no world open. A world-scoped package still needs a world chosen.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import type { RegistryItem } from '../src/api/mudlet';
import { useSessions, useUi } from '../src/state/stores';
import { PackageManager, usePkgNav } from '../src/components/dialogs/PackageDialogs';

const reg = (id: string, over: Partial<RegistryItem> = {}): RegistryItem => ({
  id, namespace: 'c/waypointmu', name: id.split('/')[1], title: id.split('/')[1], version: '0.9.10', kind: 'library',
  packageKind: 'library', platforms: ['waypointmu-client'], installed: true, installedVersion: '0.9.9', update: true, ...over,
});
const cairnJs = reg('c/waypointmu/cairn-js', { title: 'cairn for JavaScript' });
const cairnLua = reg('c/waypointmu/cairn-lua', { title: 'cairn for Lua', version: '0.9.14', installedVersion: '0.9.13' });
const chat = reg('c/waypointmu/chat', { title: 'Chat', kind: 'package', packageKind: 'world', scope: 'world', version: '0.2.12', installedVersion: '0.2.2' });
const ext = reg('c/waypointmu/favs', { title: 'Layouts', kind: 'package', packageKind: 'extension', scope: 'global' });

let engine: MockEngine;
const setup = (items: RegistryItem[]): void => {
  vi.spyOn(engine, 'library').mockResolvedValue([]);
  vi.spyOn(engine, 'packageWorlds').mockResolvedValue([]); // no world is open
  vi.spyOn(engine, 'registryPackages').mockResolvedValue({ items });
};
beforeEach(() => {
  engine = new MockEngine();
  useUi.setState({ engine });
  useSessions.setState({ fg: '' });
  usePkgNav.setState({ world: '', selected: '', filter: '' });
});
afterEach(() => act(() => useUi.setState({ engine: null, dialog: null })));

const openUpdates = async (): Promise<void> => {
  render(<PackageManager />);
  await userEvent.click(await screen.findByRole('tab', { name: /Updates/ }));
};

describe('library and client-wide packages install without a world', () => {
  it('a library update with no world open: no picker, button enabled, applies globally', async () => {
    setup([cairnJs]);
    const inst = vi.spyOn(engine, 'packageInstall').mockResolvedValue('% c/waypointmu/cairn-js is updated.');
    await openUpdates();
    await userEvent.click(screen.getByRole('button', { name: 'Update cairn for JavaScript' }));
    expect(screen.queryByRole('combobox', { name: 'Install into world' })).toBeNull();
    expect(screen.queryByText(/Open a world to install into it/)).toBeNull();
    expect(screen.getByTestId('pkg-install-where').textContent).toContain('Installs for all worlds on this computer');
    const go = within(screen.getByTestId('pkg-apply').closest('[role="dialog"]') as HTMLElement).getByRole('button', { name: 'Update' }) as HTMLButtonElement;
    expect(go.disabled).toBe(false);
    await userEvent.click(go);
    expect(inst).toHaveBeenCalledWith('', 'c/waypointmu/cairn-js', '');
  });

  it('Update all with two libraries and no world installs both with no world', async () => {
    setup([cairnJs, cairnLua]);
    const inst = vi.spyOn(engine, 'packageInstall').mockResolvedValue('% done.');
    await openUpdates();
    await userEvent.click(screen.getByRole('button', { name: 'Update all' }));
    expect(screen.queryByRole('combobox', { name: 'Install into world' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Update 2 packages' }));
    await waitFor(() => expect(inst).toHaveBeenCalledTimes(2));
    expect(inst.mock.calls.map((c) => c[0])).toEqual(['', '']);
  });

  it('a client-wide extension needs no world either', async () => {
    setup([ext]);
    const inst = vi.spyOn(engine, 'packageInstall').mockResolvedValue('% ok');
    await openUpdates();
    await userEvent.click(screen.getByRole('button', { name: 'Update Layouts' }));
    expect(screen.queryByRole('combobox', { name: 'Install into world' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Update' }));
    expect(inst).toHaveBeenCalledWith('', 'c/waypointmu/favs', '');
  });

  it('a world-scoped package with no world still has to choose one, and is disabled until it does', async () => {
    setup([chat]);
    await openUpdates();
    await userEvent.click(screen.getByRole('button', { name: 'Update Chat' }));
    expect(screen.getByRole('combobox', { name: 'Install into world' })).toBeTruthy();
    expect(screen.getByText(/Open a world to install into it/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Update' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a library mixed with a world package in Update all still asks for the world, and the library goes in with none', async () => {
    setup([chat, cairnJs]);
    useSessions.setState({ fg: 'Nexus' });
    vi.spyOn(engine, 'packageWorlds').mockResolvedValue(['Nexus']);
    const inst = vi.spyOn(engine, 'packageInstall').mockResolvedValue('% ok');
    await openUpdates();
    await userEvent.click(screen.getByRole('button', { name: 'Update all' }));
    expect(screen.getByRole('combobox', { name: 'Install into world' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Update 2 packages' }));
    await waitFor(() => expect(inst).toHaveBeenCalledTimes(2));
    expect(inst.mock.calls).toEqual([['', 'c/waypointmu/cairn-js', ''], ['Nexus', 'c/waypointmu/chat', '']]);
  });
});
