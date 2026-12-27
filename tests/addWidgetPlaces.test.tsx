import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AddWidgetButton } from '../src/widgets/AddWidgetButton';
import { LayoutToolButton } from '../src/widgets/LayoutButton';
import { useWidgets } from '../src/widgets/store';
import { useUserWidgets } from '../src/widgets/userWidgets';
import { useSessions, useUi } from '../src/state/stores';

const chat = { id: 'chat', name: 'Chat', enabled: false, all: false, source: 'off' };

function world(id: string): void {
  const engine = {
    userWidgets: vi.fn(async () => ({ world: id, widgets: [chat], packages: [], choices: [] })),
    userWidgetSwitch: vi.fn(async () => ''),
  };
  useUi.setState({ engine, consoleOpen: false } as never);
  useSessions.setState({ fg: id, sessions: { [id]: { id, name: 'Dune' } } } as never);
  useUserWidgets.setState({ menu: false, by: { [id]: { world: id, widgets: [chat], packages: [], choices: [] } } } as never);
}

afterEach(() => {
  cleanup();
  useUserWidgets.setState({ menu: false, by: {} } as never);
  useWidgets.getState().setMenu(false);
});

describe('adding a standard widget', () => {
  it('the + button works for a world on a relay too', () => {
    world('@home/dune');
    render(<AddWidgetButton />);
    expect((screen.getByRole('button', { name: 'Add a widget' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('the Layout menu has the same list, with its switches', async () => {
    world('dune');
    render(<LayoutToolButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Layout' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Add a widget/ }));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Chat' }));
    expect((useUi.getState().engine as unknown as { userWidgetSwitch: ReturnType<typeof vi.fn> }).userWidgetSwitch).toHaveBeenCalledWith('dune', 'chat', true, false);
    expect(screen.getByRole('menuitem', { name: 'Widget Manager...' })).toBeTruthy();
  });
});
