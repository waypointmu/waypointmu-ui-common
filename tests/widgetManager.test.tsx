import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useSessions, useUi } from '../src/state/stores';
import { useUserWidgets } from '../src/widgets/userWidgets';
import { WidgetManager } from '../src/widgets/WidgetManager';
import { usePkgNav } from '../src/components/dialogs/PackageDialogs';
import type { UserWidget, UserWidgets } from '../src/api/types';

const base = { enabled: false, loaded: false, all: false, suggested: false };
const chat: UserWidget = {
  ...base, id: 'chat', name: 'Chat', icon: '✉', package: 'c/waypointmu/waypoint-chat', region: 'bottom', builtIn: true,
  when: { kind: 'oob', values: ['Comm.Channel'] }, never: null,
  defaults: { source: 'manifest', hash: 'a', name: 'Chat', icon: '✉', region: 'bottom', when: { kind: 'oob', values: ['Comm.Channel'] }, never: null },
};
const map: UserWidget = {
  ...base, id: 'map', name: 'Map', icon: '◈', package: 'c/waypointmu/waypoint-mapper', region: 'right', builtIn: true,
  when: { op: 'any', items: [{ kind: 'game', values: ['diku', 'lp'] }, { kind: 'oob', values: ['Room.Info'] }] }, never: { kind: 'game', values: ['mush'] },
  defaults: { source: 'manifest', hash: 'b', name: 'Map', icon: '◈', region: 'right', when: { op: 'any', items: [{ kind: 'game', values: ['diku', 'lp'] }, { kind: 'oob', values: ['Room.Info'] }] }, never: { kind: 'game', values: ['mush'] } },
};
const objectsFree: UserWidget = { ...base, id: 'party', name: 'Party', icon: '☺', script: '/x/party.js', region: 'left', when: { kind: 'text', values: ['party:'] }, never: null };

let data: UserWidgets;
const engine = {
  userWidgets: vi.fn(async () => data),
  userWidgetSave: vi.fn(async () => undefined),
  userWidgetSwitch: vi.fn(async () => ''),
  userWidgetApplyDefaults: vi.fn(async () => undefined),
  userWidgetKeepMine: vi.fn(async () => undefined),
  userWidgetSetDefault: vi.fn(async () => ''),
  listWorlds: vi.fn(async () => [{ id: 'w-1', name: 'Dune' }]),
  on: vi.fn(() => () => undefined),
};

async function open(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^.*${name}`) }));
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  data = {
    world: 'dune', widgets: [chat, map, objectsFree], packages: [],
    choices: [{ value: 'mush', label: 'MUSH-type (every game of the family)', group: 'family' }, { value: 'diku', label: 'diku (every game of the family)', group: 'family' }, { value: 'tiny.mush', label: 'TinyFugue world type tiny.mush', group: 'tf' }],
  };
  useUi.setState({ engine } as never);
  useSessions.setState({ fg: 'dune', sessions: { dune: { name: 'Dune' } } } as never);
  useUserWidgets.setState({ by: {} } as never);
});

describe('Widget Manager', () => {
  it('shows each widget its own values when the selection changes', async () => {
    render(<WidgetManager />);
    await open('Chat');
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Chat');
    expect(screen.getByLabelText('Summary of the rules').textContent).toBe('Suggested when the game sends Comm.Channel.');
    await open('Map');
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Map');
    expect(screen.getByLabelText('Summary of the rules').textContent).toBe('Suggested when the game is any of diku, lp, or the game sends Room.Info. Never suggested when the game is mush.');
    await open('Party');
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Party');
    expect(screen.getByLabelText('Summary of the rules').textContent).toBe('Suggested when a line of text contains "party:".');
    await open('Chat');
    expect(screen.getByLabelText('Summary of the rules').textContent).toBe('Suggested when the game sends Comm.Channel.');
  });

  it('lets every field of a built-in widget be edited and saves an override', async () => {
    render(<WidgetManager />);
    await open('Map');
    const name = screen.getByLabelText('Name') as HTMLInputElement;
    expect(name.disabled).toBe(false);
    fireEvent.change(name, { target: { value: 'My map' } });
    expect(screen.getByText("Changed from the author's")).toBeTruthy();
    for (const g of ['Left', 'Top']) expect((screen.getByRole('button', { name: g }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Top' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(engine.userWidgetSave).toHaveBeenCalled());
    const [def, replacing] = engine.userWidgetSave.mock.calls[0] as unknown as [Record<string, unknown>, string];
    expect(replacing).toBe('map');
    expect(def).toMatchObject({ id: 'map', name: 'My map', region: 'top', never: { kind: 'game', values: ['mush'] } });
    expect(def.when).toMatchObject({ op: 'any' });
  });

  it('resets one field to the author value and applies all defaults', async () => {
    data.widgets = [{ ...map, name: 'My map', overridden: true, mine: ['name'] }];
    render(<WidgetManager />);
    await open('My map');
    fireEvent.click(screen.getByRole('button', { name: "Reset Name to the author's value" }));
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Map');
    expect(screen.queryByText("Changed from the author's")).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Apply defaults' }));
    await waitFor(() => expect(engine.userWidgetApplyDefaults).toHaveBeenCalledWith('map'));
  });

  it('says what to do when nothing is installed, and opens the Package Manager', async () => {
    data = { ...data, widgets: [] };
    render(<WidgetManager />);
    await screen.findByText('No widgets yet. Install a widget package from the Package Manager, or press New widget.');
    expect(screen.queryByRole('button', { name: /^Install/ })).toBeNull();
    expect(screen.queryByText(/available online|not yet published|click to install/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'New widget' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open the Package Manager' }));
    expect(useUi.getState().dialog).toBe('packages');
    expect(usePkgNav.getState().filter).toBe('widgets');
  });

  it('always links to the Package Manager, filtered to widget packages', async () => {
    render(<WidgetManager />);
    await screen.findByRole('button', { name: /^Chat/ });
    fireEvent.click(screen.getByRole('button', { name: 'Get more widgets: open Package Manager' }));
    expect(useUi.getState().dialog).toBe('packages');
    expect(usePkgNav.getState().filter).toBe('widgets');
  });

  it('has no install path for a widget whose package is gone', async () => {
    data = { ...data, widgets: [{ ...chat, package: 'me/chat', builtIn: false, missing: 'the package me/chat is not installed' }] };
    render(<WidgetManager />);
    await open('Chat');
    expect(screen.queryByRole('button', { name: /^Install/ })).toBeNull();
    expect(screen.getAllByText(/the package me\/chat is not installed/).length).toBeGreaterThan(0);
  });

  it('edits the rules in the builder, checks them before saving, and tests them', async () => {
    render(<WidgetManager />);
    await open('Party');
    const when = within(screen.getByRole('group', { name: 'Suggest when' }));
    fireEvent.change(when.getByLabelText('Recipes'), { target: { value: 'vitals' } });
    expect(screen.getByLabelText('Summary of the rules').textContent).toContain('a line of text contains "party:" or the game sends Char.Vitals');
    // an empty condition from a recipe cannot be saved
    fireEvent.change(when.getByLabelText('Recipes'), { target: { value: 'worlds' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText(/no value/)).toBeTruthy());
    expect(engine.userWidgetSave).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove condition' }));
    // the test panel
    fireEvent.click(screen.getByRole('button', { name: 'Test these rules' }));
    fireEvent.change(screen.getByLabelText('Messages the game sent'), { target: { value: 'Char.Vitals' } });
    expect(screen.getByRole('status', { name: 'Test result' }).textContent).toContain('Would be suggested');
    expect(screen.getAllByText('matched').length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Messages the game sent'), { target: { value: '' } });
    expect(screen.getByRole('status', { name: 'Test result' }).textContent).toContain('Would not be suggested');
    expect(screen.getAllByText('did not match').length).toBeGreaterThan(0);
    // a saved world is testable by name; never wins unless the world is named
    fireEvent.change(screen.getByLabelText('Test with'), { target: { value: 'w-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(engine.userWidgetSave).toHaveBeenCalled());
    const [def] = engine.userWidgetSave.mock.calls[0] as unknown as [{ when: { items: unknown[] } }];
    expect(def.when.items).toHaveLength(2);
  });

  it('keeps never ahead of when unless a chosen world wins (the test panel)', async () => {
    data.widgets = [{ ...map, when: { op: 'any', items: [{ kind: 'oob', values: ['Room.Info'] }, { kind: 'world', values: ['w-1'] }] } }];
    engine.listWorlds.mockResolvedValue([{ id: 'w-1', name: 'Dune', gameType: 'cobramush' }] as never);
    render(<WidgetManager />);
    await open('Map');
    fireEvent.click(screen.getByRole('button', { name: 'Test these rules' }));
    await waitFor(() => expect(screen.getByRole('option', { name: 'World: Dune' })).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Test with'), { target: { value: 'w-1' } });
    expect(screen.getByRole('status', { name: 'Test result' }).textContent).toContain('a world you named matched');
  });
});

describe('Widget Manager: on for', () => {
  const removedHere: UserWidget = { ...chat, enabled: false, all: true, activation: { known: true, active: false, byDefault: true, choice: 'off', removed: true } };
  const setup = (): void => {
    data = { world: 'dune', widgets: [removedHere], packages: [], choices: [] };
    useUi.setState({ engine } as never);
  };
  it('leads with this world: one button adds it; the default for other games is folded and separate', async () => {
    setup();
    render(<WidgetManager />);
    await open('Chat');
    expect(screen.getByRole('group', { name: 'In Dune' }).textContent).toContain('In Dune: Off');
    expect(screen.getByText('Off in Dune')).toBeTruthy(); // the list
    expect(screen.getByText('Other games (default: On)').closest('details')!.open).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Add to Dune' }));
    await waitFor(() => expect(engine.userWidgetSwitch).toHaveBeenCalledWith('dune', 'chat', true, false));
    // the already-highlighted default option is applied again, and it never touches this world
    fireEvent.click(screen.getByRole('button', { name: 'Other games: On', hidden: true }));
    await waitFor(() => expect(engine.userWidgetSetDefault).toHaveBeenCalledWith('chat', true));
    expect(engine.userWidgetSwitch).toHaveBeenCalledTimes(1);
  });

  it('two controls: removing here and the default off are separate calls; loads and suggestions are folded', async () => {
    setup();
    data.widgets = [{ ...removedHere, enabled: true, activation: { known: true, active: true, byDefault: true, choice: 'on' } }];
    render(<WidgetManager />);
    await open('Chat');
    fireEvent.click(screen.getByRole('button', { name: 'Remove from Dune' }));
    await waitFor(() => expect(engine.userWidgetSwitch).toHaveBeenCalledWith('dune', 'chat', false, false));
    fireEvent.click(screen.getByRole('button', { name: 'Other games: Off', hidden: true }));
    await waitFor(() => expect(engine.userWidgetSetDefault).toHaveBeenCalledWith('chat', false));
    for (const title of ['What it loads', 'Suggestions']) expect(screen.getByText(title).closest('details')!.open).toBe(false);
  });
});
