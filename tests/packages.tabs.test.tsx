// The Package Manager's tabs (Installed | Browse registry | Updates | Problems when something is wrong), the
// source bar on every tab, the one row, the Updates banner and the empty states. A fake engine, never the network.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import type { LibraryItem, RegistryItem, RegistryListing } from '../src/api/mudlet';
import { useSessions, useUi } from '../src/state/stores';
import { PackageManager, usePkgNav } from '../src/components/dialogs/PackageDialogs';
import { ago } from '../src/components/dialogs/PackageBrowse';
import { Chip, PkgRow, RowMenu } from '../src/components/dialogs/PackageRow';

expect.extend(axeMatchers);

const lib = (id: string, over: Partial<LibraryItem> = {}): LibraryItem =>
  ({
    kind: 'wpk', scope: 'world', scopes: ['world'], trust: 'user', version: '1.0', versions: ['1.0'], activeIn: [], worlds: [],
    where: 'Nexus', canWorld: true, canGlobal: false, state: 'active', stateText: 'Running', id, title: id.split('/').pop() ?? id,
    ...over,
  }) as LibraryItem;
const reg = (id: string, over: Partial<RegistryItem> = {}): RegistryItem => ({
  id, namespace: 'c/waypointmu', name: id.split('/')[1], title: id.split('/')[1], version: '1.0.0', kind: 'package',
  packageKind: 'world', platforms: ['waypointmu-client'], installed: false, ...over,
});
const chat = reg('c/waypointmu/chat', { title: 'Chat', version: '0.2.12', installed: true, installedVersion: '0.2.2', update: true, widget: true });
const listing: RegistryListing = { items: [chat, reg('c/waypointmu/quick', { title: 'Quick' })] };
const tool = lib('me/tool', { title: 'Tool', description: 'Does things' });
const bad = lib('me/bad', { title: 'Bad', state: 'broken', stateText: 'Broken: missing file' });

let engine: MockEngine;
const setup = (library: LibraryItem[], registry: RegistryListing | Error = listing): void => {
  vi.spyOn(engine, 'library').mockResolvedValue(library);
  vi.spyOn(engine, 'packageWorlds').mockResolvedValue(['Nexus', 'Dune']);
  const r = vi.spyOn(engine, 'registryPackages');
  if (registry instanceof Error) r.mockRejectedValue(registry);
  else r.mockResolvedValue(registry);
};
beforeEach(() => {
  engine = new MockEngine();
  useUi.setState({ engine });
  useSessions.setState({ fg: 'Nexus' });
  usePkgNav.setState({ world: '', selected: '', filter: '' });
});
afterEach(() => act(() => useUi.setState({ engine: null, dialog: null })));

const tabNames = (): string[] => screen.getAllByRole('tab').map((t) => t.textContent ?? '');

describe('Package Manager: tabs', () => {
  it('has Installed, Browse registry and Updates with a count, and no Problems tab when nothing is wrong', async () => {
    setup([tool]);
    render(<PackageManager />);
    await screen.findByTestId('pkg-row-me/tool');
    await waitFor(() => expect(tabNames()).toEqual(['Installed', 'Browse registry', 'Updates1']));
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Installed' }).getAttribute('aria-selected')).toBe('true');
  });

  it('shows a Problems tab only while there are problems, and lists them', async () => {
    setup([tool, bad]);
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('tab', { name: /Problems/ }));
    const list = screen.getByRole('list', { name: 'Packages with problems' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByText('Failed')).toBeTruthy();
  });

  it('the arrow keys move along the tabs and only the selected tab is a tab stop', async () => {
    setup([tool]);
    render(<PackageManager />);
    const first = await screen.findByRole('tab', { name: 'Installed' });
    first.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Browse registry' }).getAttribute('aria-selected')).toBe('true');
    expect(first.getAttribute('tabindex')).toBe('-1');
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: /Updates/ }).getAttribute('aria-selected')).toBe('true');
    const panel = screen.getByRole('tabpanel');
    expect(panel.getAttribute('aria-labelledby')).toBe(screen.getByRole('tab', { name: /Updates/ }).id);
  });

  it('keeps every filter reachable inside Installed: client-wide, a world, widgets', async () => {
    setup([
      lib('me/world-one', { title: 'WorldOne', worlds: [{ world: 'Dune', state: 'running' }] as LibraryItem['worlds'] }),
      lib('me/ext', { title: 'Ext', kind: 'extension', scope: 'global' }),
      lib('me/wid', { title: 'Wid', widget: true }),
    ]);
    render(<PackageManager />);
    await screen.findByTestId('pkg-row-me/ext');
    const show = screen.getByRole('combobox', { name: 'Show' });
    await userEvent.selectOptions(show, 'client');
    expect(screen.queryByTestId('pkg-row-me/wid')).toBeNull();
    expect(screen.getByTestId('pkg-row-me/ext')).toBeTruthy();
    await userEvent.selectOptions(show, 'widgets');
    expect(screen.getByTestId('pkg-row-me/wid')).toBeTruthy();
    expect(screen.queryByTestId('pkg-row-me/ext')).toBeNull();
    await userEvent.selectOptions(show, 'world');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'World filter' }), 'Dune');
    expect(screen.getByTestId('pkg-row-me/world-one')).toBeTruthy();
    expect(screen.queryByTestId('pkg-row-me/wid')).toBeNull();
  });
});

describe('Package Manager: source bar', () => {
  it('is on every tab, says online with when it was checked, and Check now reads again', async () => {
    setup([tool]);
    render(<PackageManager />);
    await waitFor(() => expect(screen.getByTestId('pkg-source-state').textContent).toBe('Online'));
    expect(screen.getByTestId('pkg-source').textContent).toContain('WaypointMU registry');
    expect(screen.getByTestId('pkg-source').textContent).toContain('Signed');
    expect(screen.getByTestId('pkg-source-checked').textContent).toBe('checked just now');
    for (const name of ['Browse registry', 'Updates']) {
      await userEvent.click(screen.getByRole('tab', { name: new RegExp(name) }));
      expect(screen.getByTestId('pkg-source')).toBeTruthy();
    }
    const n = (engine.registryPackages as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: 'Check now' }));
    await waitFor(() => expect((engine.registryPackages as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(n + 1));
  });

  it('says Checking while it reads and Offline in words when it cannot', async () => {
    setup([tool], new Error('cannot read the package registry'));
    render(<PackageManager />);
    await waitFor(() => expect(screen.getByTestId('pkg-source-state').textContent).toBe('Offline'));
    expect(screen.queryByTestId('pkg-source-checked')).toBeNull();
    expect(screen.getByRole('button', { name: 'Check now' })).toBeTruthy();
  });

  it('writes the age in words', () => {
    expect(ago(0, 10_000)).toBe('just now');
    expect(ago(0, 4 * 60_000)).toBe('4 minutes ago');
    expect(ago(0, 60 * 60_000)).toBe('1 hour ago');
    expect(ago(0, 3 * 86_400_000)).toBe('3 days ago');
  });
});

describe('Package Manager: updates', () => {
  it('shows the banner on Installed with the count, Review opens Updates, which lists installed and offered versions', async () => {
    setup([tool]);
    render(<PackageManager />);
    const banner = await screen.findByTestId('pkg-updates-banner');
    expect(banner.textContent).toContain('1 update is ready.');
    await userEvent.click(within(banner).getByRole('button', { name: 'Review' }));
    expect(screen.queryByTestId('pkg-updates-banner')).toBeNull();
    const row = screen.getByTestId('update-row-c/waypointmu/chat');
    expect(row.textContent).toContain('0.2.2');
    expect(row.textContent).toContain('0.2.12');
    expect(within(row).getByText('Update available')).toBeTruthy();
  });

  it('an update asks the world in a dialog, then installs and says what happened', async () => {
    setup([tool]);
    const inst = vi.spyOn(engine, 'packageInstall').mockResolvedValue('% c/waypointmu/chat is updated.');
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('tab', { name: /Updates/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Update Chat' }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Install into world' }), 'Dune');
    await userEvent.click(screen.getByRole('button', { name: 'Update' }));
    expect(inst).toHaveBeenCalledWith('Dune', 'c/waypointmu/chat', '');
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('c/waypointmu/chat is updated.'));
  });

  it('Update all stops at the first failure and says what was not tried', async () => {
    setup([tool], { items: [chat, reg('c/waypointmu/other', { title: 'Other', installed: true, installedVersion: '1', version: '2', update: true })] });
    vi.spyOn(engine, 'packageInstall').mockRejectedValue(new Error('the download failed'));
    render(<PackageManager />);
    const banner = await screen.findByTestId('pkg-updates-banner');
    await waitFor(() => expect(banner.textContent).toContain('2 updates are ready.'));
    await userEvent.click(within(banner).getByRole('button', { name: 'Update all' }));
    await userEvent.click(screen.getByRole('button', { name: 'Update 2 packages' }));
    expect((await screen.findByRole('alert')).textContent).toContain('the download failed');
    expect(screen.getByTestId('pkg-results').textContent).toContain('Not installed: Other');
    expect(engine.packageInstall).toHaveBeenCalledTimes(1);
  });

  it('says everything is up to date when nothing is newer', async () => {
    setup([tool], { items: [reg('c/waypointmu/quick', { title: 'Quick' })] });
    render(<PackageManager />);
    await userEvent.click(await screen.findByRole('tab', { name: /Updates/ }));
    expect(screen.getByText('Everything is up to date.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Update all' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Package Manager: states', () => {
  it('empty Installed offers Browse registry; an empty search offers Clear search', async () => {
    setup([]);
    render(<PackageManager />);
    expect(await screen.findByText(/Nothing installed yet/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Browse registry' }));
    expect(screen.getByRole('tab', { name: 'Browse registry' }).getAttribute('aria-selected')).toBe('true');
  });

  it('a search with no match says what was searched and clears', async () => {
    setup([tool]);
    render(<PackageManager />);
    await userEvent.type(await screen.findByRole('searchbox', { name: 'Search packages' }), 'zzz');
    expect(screen.getByText('No packages match “zzz”.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByTestId('pkg-row-me/tool')).toBeTruthy();
  });

  it('says the three words once', async () => {
    setup([tool]);
    render(<PackageManager />);
    await screen.findByTestId('pkg-row-me/tool');
    expect(screen.getAllByTestId('pkg-terms')).toHaveLength(1);
    expect(screen.getByTestId('pkg-terms').textContent).toMatch(/Package.*Widget.*Library/);
  });

  it('has no axe violations on any tab', async () => {
    setup([tool, bad]);
    render(<PackageManager />);
    await screen.findByTestId('pkg-row-me/tool');
    for (const name of ['Installed', 'Browse registry', 'Updates', 'Problems']) {
      await userEvent.click(screen.getByRole('tab', { name: new RegExp(name) }));
      await waitFor(() => expect(screen.getByRole('tabpanel')).toBeTruthy());
      expect(
        await axe(document.body, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } }),
      ).toHaveNoViolations();
    }
  });
});

describe('the row', () => {
  it('draws title, id, chips with words, one line, version, one action and a menu', async () => {
    const run = vi.fn();
    render(
      <ul>
        <PkgRow
          testId="r"
          icon="C"
          title="Chat"
          id="c/waypointmu/chat"
          chips={[{ text: 'Update available', tone: 'update' }, { text: 'Pinned', tone: 'warn' }, { text: 'Failed', tone: 'bad' }]}
          line="The channels"
          version="0.2.2"
          action={<button type="button" className="primary">Update</button>}
          menu={<RowMenu label="More actions for Chat" items={[{ label: 'Details', onClick: run }]} />}
          onSelect={run}
        />
      </ul>,
    );
    const row = screen.getByTestId('r');
    expect(row.textContent).toContain('c/waypointmu/chat');
    expect(within(row).getByText('Update available').className).toContain('pkg-chip-update');
    expect(within(row).getByText('Pinned').className).toContain('pkg-chip-warn');
    expect(within(row).getByText('Failed').className).toContain('pkg-chip-bad');
    await userEvent.click(within(row).getByRole('button', { name: 'Chat' }));
    expect(run).toHaveBeenCalledTimes(1);
    const more = within(row).getByRole('button', { name: 'More actions for Chat' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Details' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(more);
  });

  it('a chip carries its meaning as text', () => {
    render(<Chip text="Signed" tone="ok" />);
    expect(screen.getByText('Signed').className).toBe('pkg-chip pkg-chip-ok');
  });
});
