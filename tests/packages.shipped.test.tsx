// Packages that come with WaypointMU: listed when not installed with a working Restore, filtered as
// widgets, and never removed (Disable instead of Remove, no Uninstall).
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import type { LibraryItem } from '../src/api/mudlet';
import { useUi } from '../src/state/stores';
import { PackageManager, usePkgNav } from '../src/components/dialogs/PackageDialogs';

let engine: MockEngine;
const base = {
  kind: 'wpk', scope: 'world', scopes: ['world'], trust: 'official', version: '0.1.1', versions: ['0.1.1'], activeIn: [], worlds: [],
  where: 'not installed', canWorld: true, canGlobal: false, screenItems: false,
} as unknown as LibraryItem;
const room: LibraryItem = {
  ...base, id: 'c/waypointmu/waypoint-room', title: 'Waypoint Room', state: 'notinstalled', stateText: 'Not installed: comes with WaypointMU',
  restorable: true, widget: true, builtin: true, note: 'This package comes with WaypointMU.',
} as LibraryItem;
const other: LibraryItem = { ...base, id: 'me/tool', title: 'Tool', state: 'installed', stateText: 'Installed', where: 'not active' } as LibraryItem;

beforeEach(() => {
  engine = new MockEngine();
  vi.spyOn(engine, 'library').mockResolvedValue([room, other]);
  useUi.setState({ engine });
  usePkgNav.setState({ world: '', selected: '', filter: '' });
});
afterEach(() => act(() => useUi.setState({ engine: null, dialog: null })));

describe('packages that come with WaypointMU', () => {
  it('lists a missing one as not installed, filters widgets, and Restore installs it', async () => {
    const op = vi.spyOn(engine, 'libraryOp').mockResolvedValue('% c/waypointmu/waypoint-room is installed.');
    usePkgNav.setState({ filter: 'widgets' });
    render(<PackageManager />);
    const row = await screen.findByTestId('pkg-row-c/waypointmu/waypoint-room');
    expect(row.textContent).toContain('Not installed: comes with WaypointMU');
    expect(screen.queryByTestId('pkg-row-me/tool')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Waypoint Room' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    expect(op).toHaveBeenCalledWith({ op: 'restore', id: 'c/waypointmu/waypoint-room' });
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('is installed'));
  });
});
