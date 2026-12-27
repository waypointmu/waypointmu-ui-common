// The Package Manager's detail pane, the dependency checklist, remove-with-dependents and update ordering,
// and that none of it breaks (or shows "undefined") when an engine does not send the new fields. A fake engine.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import type { LibraryItem, RegistryItem, RegistryListing } from '../src/api/mudlet';
import { useSessions, useUi } from '../src/state/stores';
import { PackageManager, usePkgNav } from '../src/components/dialogs/PackageDialogs';

expect.extend(axeMatchers);

const lib = (name: string, over: Partial<LibraryItem> = {}): LibraryItem =>
  ({
    kind: 'wpk', scope: 'world', scopes: ['world'], trust: 'official', version: '1.0.0', versions: ['1.0.0'], activeIn: [], worlds: [],
    where: 'Nexus', canWorld: true, canGlobal: false, state: 'active', stateText: 'Running', id: `c/waypointmu/${name}`, title: name, ...over,
  }) as LibraryItem;
const reg = (name: string, over: Partial<RegistryItem> = {}): RegistryItem => ({
  id: `c/waypointmu/${name}`, namespace: 'c/waypointmu', name, title: name, version: '1.0.0', kind: 'package', packageKind: 'world', platforms: [], installed: false, ...over,
});

const core = reg('layout-core', { title: 'Layout core', kind: 'library', packageKind: 'library', version: '0.1.4', installed: true, installedVersion: '0.1.3', update: true });
const art = reg('art-kit', { title: 'Art Kit', kind: 'library', packageKind: 'library', version: '0.1.0', installed: true, installedVersion: '0.1.0' });
const chat = reg('chat', {
  title: 'Chat', version: '0.2.14', installed: true, installedVersion: '0.2.2', update: true, widget: true, description: 'Channels in one window.',
  requires: [{ id: 'c/waypointmu/layout-core', range: '^0.1.4' }, { id: 'c/waypointmu/art-kit', range: '^0.1.0' }],
  signer: { keyId: 'k1', name: 'The registry', certified: true },
  permissions: [{ name: 'send', reason: 'To send what you type' }],
  changelog: 'Pop-out windows remember where they were.', publishedAt: '2026-12-18T09:00:00Z',
});
const room = reg('room', { title: 'Room', version: '0.1.8', requires: [{ id: 'c/waypointmu/layout-core', range: '^0.1.4' }, { id: 'c/waypointmu/art-kit' }, { id: 'c/waypointmu/extras', kind: 'optional' }] });
const extras = reg('extras', { title: 'Extras', kind: 'library', packageKind: 'library' });

let engine: MockEngine;
const setup = (library: LibraryItem[], items: RegistryItem[]): void => {
  vi.spyOn(engine, 'library').mockResolvedValue(library);
  vi.spyOn(engine, 'packageWorlds').mockResolvedValue(['Nexus']);
  vi.spyOn(engine, 'registryPackages').mockResolvedValue({ items } as RegistryListing);
};
beforeEach(() => {
  engine = new MockEngine();
  useUi.setState({ engine });
  useSessions.setState({ fg: 'Nexus' });
  usePkgNav.setState({ world: '', selected: '', filter: '' });
});
afterEach(() => act(() => useUi.setState({ engine: null, dialog: null })));

describe('detail pane', () => {
  it('shows every section the engine sent, with the one primary action', async () => {
    setup([lib('chat', { title: 'Chat', version: '0.2.2' }), lib('layout-core', { title: 'Layout core', kind: 'lib', version: '0.1.3' })], [core, art, chat]);
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('button', { name: 'Chat' }));
    const pane = await screen.findByTestId('pkg-detail');
    expect(within(pane).getByRole('heading', { name: 'Chat' })).toBeTruthy();
    expect(within(pane).getByText('Update available')).toBeTruthy();
    expect(within(pane).getByText(/Signed by The registry/)).toBeTruthy();
    const needs = within(pane).getByTestId('pkg-needs');
    expect(needs.textContent).toContain('Installed 0.1.3, too old');
    expect(needs.textContent).toContain('Installed 0.1.0');
    expect(within(pane).getByTestId('pkg-perms').textContent).toContain('To send what you type');
    expect(pane.textContent).toContain('Pop-out windows remember where they were.');
    expect(pane.textContent).toContain('2026-12-18');
    expect(within(pane).getAllByRole('button', { name: /^(Update|Install|Reinstall) / })).toHaveLength(1);
    expect(within(pane).getByRole('button', { name: 'Update Chat' }).className).toContain('primary');
  });

  it('shows what uses a library and moves to a dependency when it is clicked', async () => {
    setup([lib('chat', { title: 'Chat', requires: [{ id: 'c/waypointmu/layout-core' }] }), lib('layout-core', { title: 'Layout core', kind: 'lib', dependents: ['c/waypointmu/chat'] })], [core, art, chat]);
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('button', { name: 'Layout core' }));
    const used = within(await screen.findByTestId('pkg-detail')).getByTestId('pkg-usedby');
    await userEvent.click(within(used).getByRole('button', { name: 'Chat' }));
    expect(within(screen.getByTestId('pkg-detail')).getByRole('heading', { name: 'Chat' })).toBeTruthy();
  });

  it('hides the sections it has no data for and never prints undefined', async () => {
    const bare = reg('plain', { title: 'Plain', installed: true, installedVersion: '1.0.0' });
    setup([lib('plain', { title: 'Plain' })], [bare]);
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('button', { name: 'Plain' }));
    const pane = await screen.findByTestId('pkg-detail');
    for (const name of ['What it needs', 'What uses it', 'What it may do', 'What is new', 'Source and trust']) expect(within(pane).queryByRole('region', { name })).toBeNull();
    expect(pane.textContent).not.toMatch(/undefined|null|NaN/);
  });

  it('has no axe violations with every section filled in', async () => {
    setup([lib('chat', { title: 'Chat', version: '0.2.2' })], [core, art, chat]);
    const { container } = render(<PackageManager />);
    await userEvent.click(await screen.findByRole('button', { name: 'Chat' }));
    await screen.findByTestId('pkg-needs');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('is reachable by keyboard: the row name takes Enter, the pane buttons come after the list', async () => {
    setup([lib('chat', { title: 'Chat', version: '0.2.2' })], [core, art, chat]);
    render(<PackageManager />);
    const name = await screen.findByRole('button', { name: 'Chat' });
    name.focus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByTestId('pkg-detail')).toBeTruthy();
    expect(name.getAttribute('aria-current')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'Close details' }));
    expect(screen.queryByTestId('pkg-needs')).toBeNull();
  });
});

describe('dependency checklist', () => {
  it('lists required libraries locked and checked, marks installed ones, leaves optional ones to the player, and installs libraries before the package', async () => {
    setup([], [core, art, extras, room]);
    const inst = vi.spyOn(engine, 'packageInstall').mockResolvedValue('% done');
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Browse registry' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Install Room' }));
    const deps = screen.getByTestId('pkg-deps');
    const boxes = within(deps).getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes).toHaveLength(3);
    const core1 = within(screen.getByTestId('pkg-dep-c/waypointmu/layout-core')).getByRole('checkbox') as HTMLInputElement;
    expect(core1.checked).toBe(true);
    expect(core1.disabled).toBe(true);
    expect(screen.getByTestId('pkg-dep-c/waypointmu/layout-core').textContent).toContain('Updated first');
    expect(screen.getByTestId('pkg-dep-c/waypointmu/art-kit').textContent).toContain('Already installed (0.1.0)');
    const opt = within(screen.getByTestId('pkg-dep-c/waypointmu/extras')).getByRole('checkbox') as HTMLInputElement;
    expect(opt.checked).toBe(false);
    expect(opt.disabled).toBe(false);
    await userEvent.click(opt);
    await userEvent.click(screen.getByRole('button', { name: /^Install with 2 libraries$/ }));
    await waitFor(() => expect(inst).toHaveBeenCalledTimes(3));
    expect(inst.mock.calls.map((c) => c[1])).toEqual(['c/waypointmu/layout-core', 'c/waypointmu/extras', 'c/waypointmu/room']);
  });

  it('stops at the first failure and says what was and was not installed', async () => {
    setup([], [core, art, room]);
    const inst = vi.spyOn(engine, 'packageInstall').mockRejectedValue(new Error('the download failed'));
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Browse registry' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Install Room' }));
    await userEvent.click(screen.getByRole('button', { name: /^Install with 1 library$/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('the download failed');
    expect(inst).toHaveBeenCalledTimes(1);
    const r = screen.getByTestId('pkg-results').textContent ?? '';
    expect(r).toContain('Failed: Layout core');
    expect(r).toContain('Not installed: Room');
  });

  it('keeps Install off and says why when a required library is not in the registry', async () => {
    setup([], [reg('lonely', { title: 'Lonely', requires: [{ id: 'c/waypointmu/nowhere' }] })]);
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Browse registry' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Install Lonely' }));
    const go = screen.getByRole('button', { name: 'Install' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    expect(go.title).toContain('does not list');
  });

  it('installs a package without requirements as before: no checklist', async () => {
    setup([], [reg('plain', { title: 'Plain' })]);
    const inst = vi.spyOn(engine, 'packageInstall').mockResolvedValue('% done');
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Browse registry' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Install Plain' }));
    expect(screen.queryByTestId('pkg-deps')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Install' }));
    await waitFor(() => expect(inst).toHaveBeenCalledWith('Nexus', 'c/waypointmu/plain', ''));
  });

  it('has no axe violations in the dialog', async () => {
    setup([], [core, art, room]);
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('tab', { name: 'Browse registry' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Install Room' }));
    expect(await axe(screen.getByTestId('pkg-apply'))).toHaveNoViolations();
  });
});

describe('update ordering', () => {
  it('Update all updates libraries first, then the packages that need them, whatever order the registry lists them', async () => {
    setup([], [chat, core, art]);
    const inst = vi.spyOn(engine, 'packageInstall').mockResolvedValue('% done');
    render(<PackageManager />);
    const banner = await screen.findByTestId('pkg-updates-banner');
    await waitFor(() => expect(banner.textContent).toContain('2 updates are ready.'));
    await userEvent.click(within(banner).getByRole('button', { name: 'Update all' }));
    await userEvent.click(screen.getByRole('button', { name: 'Update 2 packages' }));
    await waitFor(() => expect(inst).toHaveBeenCalledTimes(2));
    expect(inst.mock.calls.map((c) => c[1])).toEqual(['c/waypointmu/layout-core', 'c/waypointmu/chat']);
  });

  it('updating one package whose library is too old updates the library first', async () => {
    setup([], [{ ...core, update: false, installedVersion: '0.1.3' }, art, chat]);
    const inst = vi.spyOn(engine, 'packageInstall').mockResolvedValue('% done');
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('tab', { name: /Updates/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Update Chat' }));
    expect(screen.getByTestId('pkg-dep-c/waypointmu/layout-core').textContent).toContain('too old');
    await userEvent.click(screen.getByRole('button', { name: /^Update with 1 library$/ }));
    await waitFor(() => expect(inst).toHaveBeenCalledTimes(2));
    expect(inst.mock.calls.map((c) => c[1])).toEqual(['c/waypointmu/layout-core', 'c/waypointmu/chat']);
  });
});

describe('uninstall with dependents', () => {
  const items = (): LibraryItem[] => [
    lib('layout-core', { title: 'Layout core', kind: 'lib', dependents: ['c/waypointmu/chat', 'c/waypointmu/room'] }),
    lib('chat', { title: 'Chat', requires: [{ id: 'c/waypointmu/layout-core' }] }),
    lib('room', { title: 'Room', requires: [{ id: 'c/waypointmu/layout-core' }] }),
  ];
  const open = async (): Promise<void> => {
    await userEvent.click(await screen.findByRole('button', { name: 'Layout core' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Uninstall Layout core' }));
  };

  it('lists the dependents, and Uninstall all removes them first, then the library', async () => {
    setup(items(), []);
    const op = vi.spyOn(engine, 'libraryOp').mockResolvedValue('% gone');
    render(<PackageManager />);
    await open();
    const list = screen.getByTestId('pkg-remove-dependents');
    expect(within(list).getAllByRole('listitem').map((l) => l.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('Chat'), expect.stringContaining('Room')]));
    expect(screen.getByRole('alert').textContent).toContain('2 installed packages need Layout core');
    await userEvent.click(screen.getByRole('button', { name: 'Uninstall all 3' }));
    await waitFor(() => expect(op).toHaveBeenCalledTimes(3));
    expect(op.mock.calls.map((c) => c[0].id).pop()).toBe('c/waypointmu/layout-core');
    expect(op.mock.calls.every((c) => c[0].op === 'uninstall')).toBe(true);
  });

  it('Cancel uninstalls nothing', async () => {
    setup(items(), []);
    const op = vi.spyOn(engine, 'libraryOp').mockResolvedValue('% gone');
    render(<PackageManager />);
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(op).not.toHaveBeenCalled();
  });

  it('asks a plain question when nothing needs the package', async () => {
    setup([lib('solo', { title: 'Solo' })], []);
    const op = vi.spyOn(engine, 'libraryOp').mockResolvedValue('% gone');
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('button', { name: 'Solo' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Uninstall Solo' }));
    expect(screen.queryByTestId('pkg-remove-dependents')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Uninstall' }));
    await waitFor(() => expect(op).toHaveBeenCalledWith({ op: 'uninstall', id: 'c/waypointmu/solo', keepData: true }));
  });
});
