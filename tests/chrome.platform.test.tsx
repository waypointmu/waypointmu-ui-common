import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useSessions, useUi } from '../src/state/stores';
import { MockEngine } from '../src/api/mock';
import { resolveMenuStyle, desktopEnvOf, widthClassOf } from '../src/components/chrome/chromeStyle';
import { BUILTIN_COMMANDS, mergeCommands } from '../src/components/chrome/commands';
import { fitCount, ChromeToolbar } from '../src/components/chrome/Toolbar';
import { Launcher, launcherGroups } from '../src/components/chrome/Launcher';
import { defaultRecentSource } from '../src/components/chrome/recentWorlds';
import type { ChromeCommandSet, MenuSection } from '../src/api/types';

describe('menu style', () => {
  it('follows platform, desktop and width; an explicit choice wins', () => {
    expect(resolveMenuStyle('auto', 'mac', 'other', 1200)).toBe('native');
    expect(resolveMenuStyle('hamburger', 'mac', 'other', 1200)).toBe('native');
    expect(resolveMenuStyle('menubar', 'web', 'other', 1200)).toBe('hamburger');
    expect(resolveMenuStyle('auto', 'windows', 'other', 1200)).toBe('menubar');
    expect(resolveMenuStyle('auto', 'windows', 'other', 700)).toBe('hamburger');
    expect(resolveMenuStyle('auto', 'linux', 'kde', 1200)).toBe('menubar');
    expect(resolveMenuStyle('auto', 'linux', 'gnome', 1200)).toBe('hamburger');
    expect(resolveMenuStyle('menubar', 'linux', 'gnome', 1200)).toBe('menubar');
    expect(resolveMenuStyle('menubar', 'windows', 'other', 700)).toBe('menubar');
    expect(resolveMenuStyle('menubar', 'windows', 'other', 400)).toBe('hamburger');
    expect(resolveMenuStyle('hamburger', 'windows', 'other', 1600)).toBe('hamburger');
  });
  it('reads the desktop and the width class', () => {
    expect(desktopEnvOf('KDE')).toBe('kde');
    expect(desktopEnvOf('ubuntu:GNOME')).toBe('gnome');
    expect(desktopEnvOf('')).toBe('other');
    expect([widthClassOf(500), widthClassOf(900), widthClassOf(1400)]).toEqual(['narrow', 'medium', 'wide']);
  });
});

describe('command registry', () => {
  const set: ChromeCommandSet = {
    package: 'p/one',
    id: 's',
    hide: ['help'],
    items: [
      { id: 'map', label: 'Map', icon: 'map', order: 25, where: ['toolbar', 'palette'] },
      { id: 'menuonly', label: 'Menu only', order: 5, where: ['menu'] },
    ],
  };
  it('has the built-ins in order, Files only when on', () => {
    const m = mergeCommands([], { filesOn: false });
    expect(m.toolbar.map((c) => c.id)).toEqual(['packages', 'widgets', 'layouts', 'settings', 'help']);
    expect(mergeCommands([], { filesOn: true }).toolbar.map((c) => c.id)).toContain('files');
    expect(BUILTIN_COMMANDS.length).toBe(6);
  });
  it('adds package commands where they say, and hides built-ins by id', () => {
    const m = mergeCommands([set], { filesOn: false });
    expect(m.toolbar.map((c) => c.label)).toEqual(['Packages', 'Widgets', 'Map', 'Layouts', 'Settings']);
    expect(m.menu.map((c) => c.label)).toEqual(['Menu only']);
    expect(m.palette.some((c) => c.label === 'Map')).toBe(true);
    expect(m.all.find((c) => c.label === 'Map')?.source).toBe('p/one');
  });
});

describe('toolbar overflow', () => {
  it('fits what it can and keeps room for the » button', () => {
    expect(fitCount([100, 100, 100], 400, 2, 40)).toBe(3);
    expect(fitCount([100, 100, 100], 250, 2, 40)).toBe(2);
    expect(fitCount([100, 100, 100], 130, 2, 40)).toBe(0);
    expect(fitCount([], 0, 2, 40)).toBe(0);
  });
  it('shows every button when there is no layout, and runs one', () => {
    const onRun = vi.fn();
    render(<ChromeToolbar lead={<b>lead</b>} commands={mergeCommands([], { filesOn: false }).toolbar} onRun={onRun} />);
    fireEvent.click(screen.getAllByRole('button', { name: /Packages/ })[0]);
    expect(onRun).toHaveBeenCalledWith(expect.objectContaining({ id: 'packages' }));
    expect(screen.queryByRole('button', { name: 'More tools' })).toBeNull();
  });
});

describe('launcher', () => {
  const sec = (over: Partial<MenuSection>): MenuSection => ({ package: 'p', id: 's', title: 'T', items: [], footer: [], ...over });
  it('orders sections, drops empty ones, groups by heading', () => {
    const g = launcherGroups([
      sec({ id: 'late', order: 50, group: 'Layouts', items: [{ id: 'a', label: 'A' }] }),
      sec({ id: 'empty', order: 1 }),
      sec({ id: 'early', order: 10, items: [{ id: 'b', label: 'B' }] }),
      sec({ id: 'mid', order: 20, group: 'Layouts', footer: [{ id: 'c', label: 'C' }] }),
    ]);
    expect(g.map((x) => [x.group, x.sections.map((s) => s.id)])).toEqual([
      ['', ['early']],
      ['Layouts', ['mid', 'late']],
    ]);
  });
  it('recent: open worlds first, then the quick-recent saved ones, no repeats', () => {
    const r = defaultRecentSource(
      {
        sessions: [{ id: 's1', worldId: 'w1', name: 'One', unread: 2, state: 'connected' }, { id: 's2', name: 'Gone', unread: 0, state: 'ended' }],
        saved: [{ id: 'w1', name: 'One' }, { id: 'w2', name: 'Two' }],
        recentIds: ['world:w1', 'world:w2', 'tab:x'],
      },
      4,
    );
    expect(r.map((x) => [x.name, x.open, x.unread])).toEqual([['One', true, 2], ['Two', false, 0]]);
  });

  let engine: MockEngine;
  beforeEach(() => {
    engine = new MockEngine();
    useUi.setState({ engine } as never);
    useSessions.setState({ fg: null, order: [], sessions: {} } as never);
  });
  it('draws the packages section, runs a script entry through the engine and closes', async () => {
    const onClose = vi.fn();
    engine.setMenuSections([
      sec({ package: 'waypointmu/waypoint-favlayouts', id: 'recent', title: 'Recent layouts', group: 'Layouts', items: [{ id: 'night', label: 'Night', checked: true }], footer: [{ id: 'manage', label: 'Layout manager…' }] }),
    ]);
    render(<Launcher onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'WaypointMU' })).toBeTruthy();
    expect(screen.getByText('THIS WORLD')).toBeTruthy();
    const manage = await screen.findByRole('button', { name: /Layout manager/ });
    act(() => fireEvent.click(manage));
    await waitFor(() => expect(engine.sectionRuns).toEqual([{ pkg: 'waypointmu/waypoint-favlayouts', section: 'recent', item: 'manage' }]));
    expect(onClose).toHaveBeenCalled();
  });
  it('shows nothing under From packages when there are no sections', () => {
    render(<Launcher onClose={() => undefined} />);
    expect(screen.queryByTestId('launcher-packages')).toBeNull();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
  });
});
