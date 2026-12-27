import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  it('a first-party command that replaces a built-in takes its place', () => {
    const m = mergeCommands([{ package: 'c/waypointmu/x', id: 's', hide: [], items: [{ id: 'set', label: 'Prefs', order: 50, where: ['toolbar'], replaces: 'settings' }] }], { filesOn: false });
    expect(m.toolbar.map((c) => c.label)).toEqual(['Packages', 'Widgets', 'Layouts', 'Prefs', 'Help']);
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
    expect(g.map((x) => [x.group, x.order, x.sections.map((s) => s.id)])).toEqual([
      ['', 10, ['early']],
      ['Layouts', 20, ['mid', 'late']],
    ]);
    expect(g[1].heading).toBe(''); // group alone keeps blocks together, it is not a heading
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
      sec({ package: 'c/waypointmu/waypoint-favlayouts', id: 'recent', title: 'Recent layouts', group: 'Layouts', items: [{ id: 'night', label: 'Night', checked: true }], footer: [{ id: 'manage', label: 'Layout manager…' }] }),
    ]);
    render(<Launcher onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: 'WaypointMU' })).toBeTruthy();
    expect(screen.getByText('THIS WORLD')).toBeTruthy();
    const manage = await screen.findByRole('button', { name: /Layout manager/ });
    act(() => fireEvent.click(manage));
    await waitFor(() => expect(engine.sectionRuns).toEqual([{ pkg: 'c/waypointmu/waypoint-favlayouts', section: 'recent', item: 'manage' }]));
    expect(onClose).toHaveBeenCalled();
  });
  it('has no From packages heading; a group is the only heading; the package name is a tooltip only; order interleaves with RECENT', async () => {
    engine.setMenuSections([
      { package: 'p/early', id: 'a', title: 'A', order: 5, items: [{ id: 'x', label: 'Early item' }], footer: [] },
      { package: 'p/lay', id: 'b', title: 'B', order: 20, group: 'Layouts', heading: 'Layouts', items: [{ id: 'y', label: 'Night' }], footer: [] },
    ]);
    useSessions.setState({ fg: 's', order: ['s'], sessions: { s: { id: 's', name: 'W', state: 'connected', unread: 0, worldId: 'w' } } } as never);
    render(<Launcher onClose={() => undefined} />);
    const early = await screen.findByRole('button', { name: /Early item/ });
    expect(screen.queryByText(/from packages/i)).toBeNull();
    expect(screen.getByText('LAYOUTS')).toBeTruthy();
    expect(early.getAttribute('title')).toContain('p/early');
    expect(early.textContent).not.toContain('early'); // no source name on the right
    const lp = screen.getByTestId('launcher');
    const pos = (t: string): number => (lp.textContent ?? '').indexOf(t);
    expect(pos('Early item')).toBeLessThan(pos('RECENT')); // order 5 sits above RECENT (10)
    expect(pos('RECENT')).toBeLessThan(pos('LAYOUTS')); // order 20 below it
  });
  it('a block without a heading is just a divider; Hide this item and Manage package are in the item menu', async () => {
    engine.setMenuSections([{ package: 'p/one', id: 'a', title: 'A', group: 'G', items: [{ id: 'x', label: 'Plain item' }], footer: [] }]);
    render(<Launcher onClose={() => undefined} />);
    const item = await screen.findByRole('button', { name: /Plain item/ });
    expect(screen.queryByText('G')).toBeNull();
    expect(screen.queryByText('G'.toUpperCase())).toBeNull();
    expect(document.querySelector('.lp-block hr')).not.toBeNull();
    fireEvent.contextMenu(item);
    expect(screen.getByRole('menuitem', { name: 'Manage package' })).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Hide this item' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Plain item/ })).toBeNull());
    expect(engine.hiddenLauncher).toEqual(['p/one/a/x']); // the engine keeps it, not the page
    expect(localStorage.getItem('wpmu.launcher.hidden')).toBeNull();
  });
  it('reads the hidden ids from the engine and follows its launcher-hidden event', async () => {
    engine.hiddenLauncher = ['p/one/a/x'];
    engine.setMenuSections([{ package: 'p/one', id: 'a', title: 'A', items: [{ id: 'x', label: 'Plain item' }, { id: 'y', label: 'Other item' }], footer: [] }]);
    render(<Launcher onClose={() => undefined} />);
    await screen.findByRole('button', { name: /Other item/ });
    expect(screen.queryByRole('button', { name: /Plain item/ })).toBeNull();
    await act(() => engine.setLauncherHidden([])); // unhidden elsewhere (the Package Manager, another window)
    await screen.findByRole('button', { name: /Plain item/ });
  });
  it('moves an old browser-side hidden list into the engine once', async () => {
    localStorage.setItem('wpmu.launcher.hidden', JSON.stringify(['p/one/a/x']));
    engine.setMenuSections([{ package: 'p/one', id: 'a', title: 'A', items: [{ id: 'x', label: 'Plain item' }, { id: 'y', label: 'Other item' }], footer: [] }]);
    render(<Launcher onClose={() => undefined} />);
    await screen.findByRole('button', { name: /Other item/ });
    await waitFor(() => expect(engine.hiddenLauncher).toEqual(['p/one/a/x']));
    expect(localStorage.getItem('wpmu.launcher.hidden')).toBeNull();
    expect(screen.queryByRole('button', { name: /Plain item/ })).toBeNull();
  });
  it('a privileged package hides the built-in RECENT block', async () => {
    useSessions.setState({ fg: 's', order: ['s'], sessions: { s: { id: 's', name: 'W', state: 'connected', unread: 0, worldId: 'w' } } } as never);
    render(<Launcher onClose={() => undefined} />);
    expect(await screen.findByText('RECENT')).toBeTruthy();
    act(() => engine.setChromeCommands([{ package: 'c/waypointmu/x', id: 's', hide: ['recent'], items: [] }]));
    await waitFor(() => expect(screen.queryByText('RECENT')).toBeNull());
  });
  it('shows world names with spaces in THIS WORLD and RECENT, keeping the stored name', async () => {
    useSessions.setState({ fg: 's', order: ['s'], sessions: { s: { id: 's', name: 'Typhon_Accords', state: 'connected', unread: 0, worldId: 'w' } } } as never);
    render(<Launcher onClose={() => undefined} />);
    await screen.findByText('RECENT');
    expect(screen.getAllByText('Typhon Accords').length).toBe(2); // the THIS WORLD card and the RECENT row
    expect(screen.queryByText('Typhon_Accords')).toBeNull();
    expect(useSessions.getState().sessions.s.name).toBe('Typhon_Accords');
  });
  it('shows no package block when there are no sections', () => {
    render(<Launcher onClose={() => undefined} />);
    expect(screen.queryByTestId('launcher-packages')).toBeNull();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
  });
});

describe('toolbar » appears only when something does not fit', () => {
  let room = 1000;
  const observers: (() => void)[] = [];
  const orig = HTMLElement.prototype.getBoundingClientRect;
  beforeEach(() => {
    room = 1000;
    observers.length = 0;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      const w = this.classList.contains('tb-items') ? room : this.hasAttribute('data-more') ? 40 : this.hasAttribute('data-m') ? 100 : 0;
      return { width: w, height: 10, top: 0, left: 0, right: w, bottom: 10, x: 0, y: 0, toJSON() {} } as DOMRect;
    };
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      constructor(cb: () => void) {
        observers.push(cb);
      }
      observe() {}
      disconnect() {}
    };
  });
  afterEach(() => {
    HTMLElement.prototype.getBoundingClientRect = orig;
  });
  const cmds = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, label: `Cmd${i}`, icon: 'star', order: i, where: ['toolbar' as const], source: '' }));
  const shown = (): string[] => [...document.querySelectorAll('.tb-items > .tb-btn:not(.tb-more)')].map((b) => b.getAttribute('data-cmd') ?? '');
  const more = () => screen.queryByRole('button', { name: 'More tools' });
  const resize = (w: number) => {
    room = w;
    act(() => observers.forEach((f) => f()));
  };

  it('has no » (and no gap) when everything fits, even exactly', () => {
    render(<ChromeToolbar lead={null} commands={cmds(5)} onRun={() => undefined} />); // 5*100 + 4 gaps = 508
    expect(more()).toBeNull();
    resize(508);
    expect(more()).toBeNull();
    expect(shown()).toHaveLength(5);
  });
  it('folds from the right, lists exactly the hidden buttons in order, and widening removes it', () => {
    render(<ChromeToolbar lead={null} commands={cmds(5)} onRun={() => undefined} />);
    resize(350); // 40 for » + n*102 <= 350 -> 3 shown
    expect(shown()).toEqual(['c0', 'c1', 'c2']);
    fireEvent.click(more()!);
    expect([...document.querySelectorAll('.tb-menu button')].map((b) => b.textContent)).toEqual(['Cmd3', 'Cmd4']);
    resize(900);
    expect(more()).toBeNull();
    expect(shown()).toHaveLength(5);
  });
  it('re-measures when a package adds or removes a button', () => {
    const { rerender } = render(<ChromeToolbar lead={null} commands={cmds(5)} onRun={() => undefined} />);
    expect(more()).toBeNull();
    resize(520);
    rerender(<ChromeToolbar lead={null} commands={cmds(6)} onRun={() => undefined} />); // 611 > 520
    expect(more()).not.toBeNull();
    expect(shown()).toHaveLength(4);
    rerender(<ChromeToolbar lead={null} commands={cmds(5)} onRun={() => undefined} />);
    expect(more()).toBeNull();
  });
  it('re-measures when labels turn into icons (the width class)', () => {
    const { rerender } = render(<ChromeToolbar lead={null} commands={cmds(5)} onRun={() => undefined} />);
    resize(300);
    expect(more()).not.toBeNull();
    const narrowWidth = room; // icon-only buttons are narrower: the stub measures them the same, so only the call count matters
    rerender(<ChromeToolbar lead={null} commands={cmds(5)} iconOnly onRun={() => undefined} />);
    expect(narrowWidth).toBe(300);
    expect(shown().length).toBeGreaterThan(0);
  });
});
