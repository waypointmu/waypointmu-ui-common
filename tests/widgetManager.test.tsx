import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useSessions, useUi } from '../src/state/stores';
import { useUserWidgets } from '../src/widgets/userWidgets';
import { WidgetManager } from '../src/widgets/WidgetManager';
import { ruleProblem } from '../src/widgets/RulesEditor';
import type { UserWidget, UserWidgets } from '../src/api/types';

const base = { enabled: false, loaded: false, all: false, suggested: false };
const chat: UserWidget = {
  ...base, id: 'chat', name: 'Chat', icon: '✉', package: 'waypointmu/waypoint-chat', region: 'bottom', builtIn: true,
  rules: [{ kind: 'oob', value: 'Comm.Channel' }], notIn: [],
  missing: 'the package waypointmu/waypoint-chat is not installed', online: true, install: 'waypointmu/waypoint-chat',
  defaults: { source: 'builtin', hash: 'a', name: 'Chat', icon: '✉', region: 'bottom', rules: [{ kind: 'oob', value: 'Comm.Channel' }], notIn: [] },
};
const map: UserWidget = {
  ...base, id: 'map', name: 'Map', icon: '◈', package: 'waypointmu/waypoint-mapper', region: 'right', builtIn: true,
  rules: [{ kind: 'game', value: 'diku' }, { kind: 'oob', value: 'Room.Info' }], notIn: ['mush'],
  defaults: { source: 'builtin', hash: 'b', name: 'Map', icon: '◈', region: 'right', rules: [{ kind: 'game', value: 'diku' }, { kind: 'oob', value: 'Room.Info' }], notIn: ['mush'] },
};
const objectsFree: UserWidget = { ...base, id: 'party', name: 'Party', icon: '☺', script: '/x/party.js', region: 'left', rules: [{ kind: 'text', value: 'party:' }], notIn: [] };

let data: UserWidgets;
const engine = {
  userWidgets: vi.fn(async () => data),
  userWidgetSave: vi.fn(async () => undefined),
  userWidgetSwitch: vi.fn(async () => ''),
  userWidgetApplyDefaults: vi.fn(async () => undefined),
  userWidgetKeepMine: vi.fn(async () => undefined),
  userWidgetInstall: vi.fn(async () => 'ok'),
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
    expect(screen.getByText('The game sends Comm.Channel')).toBeTruthy();
    await open('Map');
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Map');
    expect(screen.queryByText('The game sends Comm.Channel')).toBeNull();
    expect(screen.getByText('The game sends Room.Info')).toBeTruthy();
    const hold = screen.getByRole('list', { name: 'Do not suggest in' });
    expect(within(hold).getByText(/MUSH-type/)).toBeTruthy();
    await open('Party');
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Party');
    expect(screen.queryByText('The game sends Room.Info')).toBeNull();
    expect(screen.getByText(`The game's text contains "party:"`)).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Do not suggest in' })).getByText(/Nowhere/)).toBeTruthy();
    await open('Chat');
    expect(screen.queryByText(`The game's text contains "party:"`)).toBeNull();
    expect(screen.getByText('The game sends Comm.Channel')).toBeTruthy();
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
    expect(def).toMatchObject({ id: 'map', name: 'My map', region: 'top', notIn: ['mush'] });
    expect(def.rules).toHaveLength(2);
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

  it('offers a widget whose package is missing for install, and never installs by itself', async () => {
    render(<WidgetManager />);
    await open('Chat');
    expect(engine.userWidgetInstall).not.toHaveBeenCalled();
    expect(screen.getAllByText(/Available online/).length).toBeGreaterThan(1);
    fireEvent.click(screen.getByRole('button', { name: 'Install Chat' }));
    await waitFor(() => expect(engine.userWidgetInstall).toHaveBeenCalledWith('dune', 'chat'));
  });

  it('adds and removes rules of each kind and checks them', async () => {
    render(<WidgetManager />);
    await open('Party');
    const add = within(screen.getByRole('group', { name: 'Add rule' }));
    const kind = add.getByLabelText('New rule');
    fireEvent.change(kind, { target: { value: 'oob' } });
    fireEvent.change(add.getByLabelText('Message name'), { target: { value: 'Char.Vitals' } });
    fireEvent.click(add.getByRole('button', { name: 'Add rule' }));
    expect(screen.getByText('The game sends Char.Vitals')).toBeTruthy();
    fireEvent.change(kind, { target: { value: 'game' } });
    fireEvent.change(add.getByLabelText('Game type'), { target: { value: 'tiny.mush' } });
    fireEvent.click(add.getByRole('button', { name: 'Add rule' }));
    expect(screen.getByText('The game is TinyFugue world type tiny.mush')).toBeTruthy();
    fireEvent.change(kind, { target: { value: 'world' } });
    await waitFor(() => expect(add.getByRole('option', { name: 'Dune' })).toBeTruthy());
    fireEvent.change(add.getByLabelText('World'), { target: { value: 'w-1' } });
    fireEvent.click(add.getByRole('button', { name: 'Add rule' }));
    expect(screen.getByText('The world Dune')).toBeTruthy();
    fireEvent.change(kind, { target: { value: 'text' } });
    fireEvent.click(add.getByLabelText(/Pattern/));
    fireEvent.change(add.getByLabelText('Text'), { target: { value: '(' } });
    fireEvent.click(add.getByRole('button', { name: 'Add rule' }));
    expect(screen.getByRole('alert').textContent).toContain('not a valid pattern');
    fireEvent.change(add.getByLabelText('Text'), { target: { value: '^HP: \\d+' } });
    fireEvent.click(add.getByRole('button', { name: 'Add rule' }));
    expect(screen.getByText('The game\'s text matches the pattern ^HP: \\d+')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove rule: The game sends Char.Vitals' }));
    expect(screen.queryByText('The game sends Char.Vitals')).toBeNull();
    act(() => undefined);
  });

  it('validates a rule before it is added', () => {
    expect(ruleProblem({ kind: 'oob', value: 'a b' })).toMatch(/spaces/);
    expect(ruleProblem({ kind: 'world', value: '' })).toMatch(/world/);
    expect(ruleProblem({ kind: 'text', value: 'x'.repeat(201) })).toMatch(/200/);
    expect(ruleProblem({ kind: 'game', value: 'Not Valid!' })).not.toBe('');
    expect(ruleProblem({ kind: 'game', value: 'tiny.mush' })).toBe('');
  });
});
