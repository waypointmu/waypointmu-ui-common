// The install dialog: a package whose own manifest says it belongs in every world installs with no world open, a narrowed
// choice switches it off in the others, a per-world-only package still needs a pick, and the dialog stays open through
// the steps and ends in Done or Failed with the real error and a Retry.
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import type { PackageStep, RegistryItem } from '../src/api/mudlet';
import { useUi } from '../src/state/stores';
import { ApplyDialog, fromRegistry } from '../src/components/dialogs/PackageApply';

let engine: MockEngine;
const reg = (name: string, over: Partial<RegistryItem> = {}): RegistryItem => ({
  id: `c/waypointmu/${name}`, namespace: 'c/waypointmu', name, title: name, version: '0.1.6', kind: 'package', packageKind: 'world', scope: 'world', platforms: [], installed: false, ...over,
});
const bar = reg('waypoint-quickbar', {
  title: 'Quick Actions Bar',
  defaults: { scope: 'all', heard: true, reason: "The Quick Actions Bar puts the room's exits one click away in every world." },
  requires: [{ id: 'c/waypointmu/waypoint-contrib', range: '^0.1.0' }],
});
const contrib = reg('waypoint-contrib', { title: 'waypoint-contrib', kind: 'library', packageKind: 'library', version: '0.1.1' });
const emit = (ev: PackageStep): void => act(() => (engine as unknown as { emit(n: string, e: PackageStep): void }).emit('package-step', ev));

const open = (item: RegistryItem, worlds: string[], initialWorld = '', extra: RegistryItem[] = []) => {
  const onDone = vi.fn();
  const onClose = vi.fn();
  render(
    <ApplyDialog entries={[fromRegistry(item)]} verb="Install" worlds={worlds} initialWorld={initialWorld} worldLabel={(w) => w.toUpperCase()} registry={[item, ...extra]} installed={[]} onClose={onClose} onDone={onDone} />,
  );
  return { onDone, onClose };
};

beforeEach(() => {
  engine = new MockEngine();
  useUi.setState({ engine });
});
afterEach(() => {
  cleanup();
  act(() => useUi.setState({ engine: null, dialog: null }));
});

describe('where a package installs', () => {
  it('installs a package that belongs in every world with no world open, saying why', async () => {
    const install = vi.spyOn(engine, 'packageInstall').mockResolvedValue('% Installed c/waypointmu/waypoint-quickbar 0.1.6. It is in your library.');
    open(bar, [], '', [contrib]);
    expect(screen.queryByRole('combobox', { name: 'Install into world' })).toBeNull();
    expect(screen.getByTestId('pkg-install-defaults').textContent).toMatch(/^Installs for all worlds .*: The Quick Actions Bar puts the room's exits/);
    const go = screen.getByRole('button', { name: /^Install with 1 library/ });
    expect((go as HTMLButtonElement).disabled).toBe(false);
    await userEvent.click(go);
    await waitFor(() => expect(screen.getByTestId('pkg-done')).toBeTruthy());
    // the library comes first, no world is named for either
    expect(install.mock.calls.map((c) => [c[0], c[1]])).toEqual([['', 'c/waypointmu/waypoint-contrib'], ['', 'c/waypointmu/waypoint-quickbar']]);
    expect(screen.getByTestId('pkg-done').textContent).toBe('Installed. Quick Actions Bar is now active in all worlds.');
  });

  it('"Only certain worlds" lists the known worlds, none open, and switches it off in the others', async () => {
    vi.spyOn(engine, 'packageInstall').mockResolvedValue('% Installed.');
    const ops = vi.spyOn(engine, 'libraryOp').mockResolvedValue('');
    open(bar, ['a', 'b', 'c'], '', [contrib]);
    await userEvent.click(screen.getByRole('checkbox', { name: /Only certain worlds/ }));
    const go = screen.getByRole('button', { name: /^Install/ }) as HTMLButtonElement;
    expect(go.disabled).toBe(true); // none ticked yet
    await userEvent.click(within(screen.getByRole('list', { name: 'Worlds' })).getByRole('checkbox', { name: 'B' }));
    await userEvent.click(go);
    await waitFor(() => expect(screen.getByTestId('pkg-done')).toBeTruthy());
    expect(ops.mock.calls.map((c) => [c[0].op, c[0].world]).sort()).toEqual([['deactivate', 'a'], ['deactivate', 'c']]);
    expect(screen.getByTestId('pkg-done').textContent).toContain('B');
  });

  it('a package with no defaults and a world scope still needs a pick, and says how to add a world', async () => {
    const plain = reg('plain', { title: 'Plain' });
    const install = vi.spyOn(engine, 'packageInstall').mockResolvedValue('% Installed.');
    const { unmount } = render(
      <ApplyDialog entries={[fromRegistry(plain)]} verb="Install" worlds={[]} initialWorld="" worldLabel={(w) => w} registry={[plain]} installed={[]} onClose={() => undefined} onDone={() => undefined} />,
    );
    expect((screen.getByRole('button', { name: /^Install/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/You have no worlds yet: add one/)).toBeTruthy();
    unmount();
    render(
      <ApplyDialog entries={[fromRegistry(plain)]} verb="Install" worlds={['a', 'b']} initialWorld="" worldLabel={(w) => w} registry={[plain]} installed={[]} onClose={() => undefined} onDone={() => undefined} />,
    );
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Install into world' }), 'b'); // the saved worlds are listed, open or not
    await userEvent.click(screen.getByRole('button', { name: /^Install/ }));
    await waitFor(() => expect(install).toHaveBeenCalledWith('b', 'c/waypointmu/plain', ''));
  });

  it('a defaults declaration the client does not honour keeps the picker', () => {
    open(reg('x', { defaults: { scope: 'all', heard: false } }), ['a']);
    expect(screen.getByRole('combobox', { name: 'Install into world' })).toBeTruthy();
  });

  it('names the game types a package is on in, and still needs no world', () => {
    open(reg('t', { defaults: { scope: 'gameTypes', gameTypes: ['cobramush'], heard: true, reason: 'Chat.' } }), []);
    expect(screen.getByTestId('pkg-install-defaults').textContent).toContain('on by default in cobramush games');
    expect(screen.queryByRole('combobox', { name: 'Install into world' })).toBeNull();
  });
});

describe('progress and outcome in the dialog', () => {
  it('walks downloading, installing the library, installing and done, in the one dialog', async () => {
    let release: (m: string) => void = () => undefined;
    let n = 0;
    vi.spyOn(engine, 'packageInstall').mockImplementation(() => {
      n++;
      return new Promise((res) => {
        release = res;
      });
    });
    const { onClose, onDone } = open(bar, [], '', [contrib]);
    await userEvent.click(screen.getByRole('button', { name: /^Install with 1 library/ }));
    // the library first: working, with the engine's steps
    const lib = await screen.findByTestId('pkg-step-c/waypointmu/waypoint-contrib');
    expect(lib.dataset.state).toBe('working');
    expect(screen.getByTestId('pkg-step-c/waypointmu/waypoint-quickbar').dataset.state).toBe('pending');
    emit({ arg: 'c/waypointmu/waypoint-contrib', step: 'resolving' });
    expect(screen.getByText('Resolving what it needs…')).toBeTruthy();
    emit({ arg: 'c/waypointmu/waypoint-contrib', step: 'downloaded', id: 'c/waypointmu/waypoint-contrib', version: '0.1.1', size: 7900 });
    expect(lib.textContent).toContain('Downloaded and checked the signature of 0.1.1 (8 KiB)');
    emit({ arg: 'c/waypointmu/waypoint-contrib', step: 'asking' });
    expect(lib.dataset.state).toBe('asking');
    expect(screen.getByText(/Nothing is installed without your yes/)).toBeTruthy();
    emit({ arg: 'c/waypointmu/waypoint-contrib', step: 'installing', id: 'c/waypointmu/waypoint-contrib', version: '0.1.1' });
    expect(lib.textContent).toContain('Installing 0.1.1');
    await act(async () => release('% Installed c/waypointmu/waypoint-contrib 0.1.1.'));
    await waitFor(() => expect(n).toBe(2));
    expect(lib.dataset.state).toBe('done');
    expect(screen.getByTestId('pkg-step-c/waypointmu/waypoint-quickbar').dataset.state).toBe('working');
    await act(async () => release('% Installed c/waypointmu/waypoint-quickbar 0.1.6.'));
    await waitFor(() => expect(screen.getByTestId('pkg-done')).toBeTruthy());
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled(); // it stays open until the player closes it
    expect(screen.getByRole('button', { name: 'Open settings' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('shows the real error when a step fails, stops there, and Retry goes back to the question', async () => {
    const install = vi.spyOn(engine, 'packageInstall').mockRejectedValue(new Error('c/waypointmu/layout-core is managed by the app and cannot be installed or changed here'));
    const { onDone } = open(bar, [], '', [contrib]);
    await userEvent.click(screen.getByRole('button', { name: /^Install with 1 library/ }));
    const failed = await screen.findByTestId('pkg-failed');
    expect(failed.textContent).toBe('Failed: c/waypointmu/layout-core is managed by the app and cannot be installed or changed here');
    expect(install).toHaveBeenCalledTimes(1); // the package itself was not tried
    expect(screen.getByTestId('pkg-step-c/waypointmu/waypoint-contrib').dataset.state).toBe('failed');
    expect(screen.getByText(/not tried after the failure: Quick Actions Bar/)).toBeTruthy();
    expect(onDone.mock.calls[0][0][0].error).toContain('managed by the app');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.getByRole('button', { name: /^Install with 1 library/ })).toBeTruthy();
  });
});

describe('uninstall shows what it is doing and how it ended', () => {
  it('lists each package, stays open, and shows the failure with a Retry', async () => {
    const { RemoveDialog } = await import('../src/components/dialogs/PackageRemove');
    const op = vi.spyOn(engine, 'libraryOp').mockResolvedValueOnce('').mockRejectedValueOnce(new Error('the library is in use'));
    const onClose = vi.fn();
    render(
      <RemoveDialog m={{ id: 'c/waypointmu/core', title: 'Core' } as never} dependents={[{ id: 'c/waypointmu/bar', title: 'Bar' }]} onClose={onClose} onDone={() => undefined} />,
    );
    await userEvent.click(screen.getByRole('button', { name: /^Uninstall all 2/ }));
    const res = await screen.findByTestId('pkg-remove-result');
    expect(res.textContent).toContain('Failed: the library is in use');
    expect(res.textContent).toContain('Uninstalled: Bar');
    expect(op).toHaveBeenCalledTimes(2);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('pkg-remove-steps').textContent).toContain('Uninstalled');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });
});
