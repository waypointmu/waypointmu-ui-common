import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useUi } from '../src/state/stores';
import { useWidgets } from '../src/widgets/store';
import { defaultArrangement } from '../src/widgets/tree';
import { PackageDetail, PackagePanels } from '../src/widgets/PackagePanels';
import { packageGroups } from '../src/widgets/providedPanels';

const offered = [
  { id: 'win:mf-comms', title: 'Comms', pkg: 'game' },
  { id: 'win:mf-quest-cp', title: 'Campaign', pkg: 'game' },
  { id: 'win:waypoint-chat', title: 'Chat', pkg: 'c/waypointmu/waypoint-chat' },
  { id: 'win:mine', title: 'Mine', pkg: 'old/plain' },
];
vi.mock('../src/widgets/sources', () => ({ useOfferedWidgets: () => offered }));

const screens = [
  {
    package: 'game',
    panels: [
      { role: 'chat', window: 'win:mf-comms', title: 'Comms' },
      { role: 'other', window: 'win:mf-quest', title: 'Quest' },
      { role: 'other', window: 'win:mf-loot', title: 'Loot' },
      { role: 'map', window: 'win:map', title: 'Map' },
    ],
  },
];

describe('the widgets a package provides', () => {
  it('are all listed, declared or only opened', () => {
    const g = packageGroups(offered, screens);
    expect(g.map((x) => [x.pkg, x.panels.map((p) => p.title)])).toEqual([
      ['game', ['Comms', 'Campaign', 'Loot']],
      ['old/plain', ['Mine']],
    ]);
  });

  it('switch off and on here, and hand their part back to ours', () => {
    const activate = vi.fn(async () => undefined);
    useUi.setState({ engine: { activate } } as never);
    useWidgets.setState({ by: { dune: defaultArrangement() } } as never);
    const pick = vi.fn();
    const data = { world: 'dune', widgets: [], packages: [], screens, roles: [{ role: 'chat', owner: 'game', providers: ['c/waypointmu/waypoint-chat', 'game'] }] };
    const ui = render(<PackagePanels world="dune" data={data} picked={null} pick={pick} />);
    expect(screen.getByRole('switch', { name: 'Loot' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('switch', { name: 'Comms' }));
    expect(useWidgets.getState().by.dune!.closed).toEqual(['win:mf-comms']);
    fireEvent.click(screen.getByRole('button', { name: /^Comms/ }));
    expect(pick).toHaveBeenCalledWith({ pkg: 'game', key: 'win:mf-comms' });
    ui.unmount();
    render(<PackageDetail world="dune" data={data} picked={{ pkg: 'game', key: 'win:mf-comms' }} done={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: /bottom/i }));
    expect(useWidgets.getState().by.dune!.closed).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Use ours' }));
    expect(activate).toHaveBeenCalledWith('', expect.objectContaining({ value: { event: 'choose', session: 'dune', role: 'chat', package: 'c/waypointmu/waypoint-chat' } }));
  });
});
