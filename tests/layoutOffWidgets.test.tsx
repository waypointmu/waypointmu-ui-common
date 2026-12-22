import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useSessions, useUi } from '../src/state/stores';
import { useWidgets } from '../src/widgets/store';
import { useUserWidgets } from '../src/widgets/userWidgets';
import { LayoutToolButton } from '../src/widgets/LayoutButton';
import type { UserWidget } from '../src/api/types';

const base = { enabled: false, loaded: false, all: true, suggested: false };
const chat: UserWidget = { ...base, id: 'chat', name: 'Chat', activation: { known: true, active: false, byDefault: true, choice: 'off', removed: true } };

describe('Layout menu: widgets turned off in this world', () => {
  beforeEach(() => {
    cleanup();
    const engine = { userWidgets: vi.fn(async () => ({ world: 'dune', widgets: [chat], packages: [] })), userWidgetSwitch: vi.fn(async () => ''), on: vi.fn(() => () => undefined) };
    useUi.setState({ engine, consoleOpen: false } as never);
    useSessions.setState({ fg: 'dune', sessions: { dune: { name: 'Dune' } } } as never);
    useUserWidgets.setState({ by: { dune: { world: 'dune', widgets: [chat], packages: [] } } } as never);
    (globalThis as { __e?: unknown }).__e = engine;
  });
  it('lists a widget turned off here under Show widget, and one click turns it on', async () => {
    render(<LayoutToolButton />);
    useWidgets.getState().setMenu(true);
    const show = await screen.findByRole('menuitem', { name: /Show widget \(1 closed\)/ });
    fireEvent.click(show);
    fireEvent.click(await screen.findByRole('menuitem', { name: /Chat \(turned off in this world: turn on\)/ }));
    const e = (globalThis as unknown as { __e: { userWidgetSwitch: ReturnType<typeof vi.fn> } }).__e;
    await waitFor(() => expect(e.userWidgetSwitch).toHaveBeenCalledWith('dune', 'chat', true, false));
  });
});
