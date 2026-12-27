import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useSessions, useUi } from '../src/state/stores';
import { useWidgets } from '../src/widgets/store';
import { useUserWidgets } from '../src/widgets/userWidgets';
import { AddWidgetButton } from '../src/widgets/AddWidgetButton';
import { defaultArrangement } from '../src/widgets/tree';

vi.mock('../src/widgets/sources', () => ({ useOfferedWidgets: () => [{ id: 'win:waypoint-chat', title: 'Chat' }, { id: 'win:mf-game-quest', title: 'Quest' }] }));

describe('Add a widget', () => {
  it('lists a running window that is closed here, and one click shows it', async () => {
    const engine = { userWidgets: vi.fn(async () => ({ world: 'dune', widgets: [], packages: [] })), on: vi.fn(() => () => undefined) };
    useUi.setState({ engine, consoleOpen: false } as never);
    useSessions.setState({ fg: 'dune', sessions: { dune: { name: 'Dune' } } } as never);
    useWidgets.setState({ by: { dune: { ...defaultArrangement(), closed: ['win:waypoint-chat'] } } } as never);
    render(<AddWidgetButton />);
    useUserWidgets.getState().setMenu(true);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Chat' }));
    expect(useWidgets.getState().by.dune!.closed).toEqual([]);
  });
});
