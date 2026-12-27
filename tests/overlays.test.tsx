// Items scripts attach to windows, regions and the text area (wpmu.ui.target): modes, clipping,
// click-through, the owner badge, the player's controls (Show overlays, Esc Esc, dimming), the
// canvas content form, the permission warning and the Package Manager label.
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import { SLOT_TREE, SCREEN_ITEMS_TREE, type GfxCommand, type SlotEntry } from '../src/api/types';
import { useUi } from '../src/state/stores';
import { useSlots } from '../src/slots/store';
import { SlotRow } from '../src/slots/SlotRow';
import { SlotsFeed } from '../src/slots/SlotsFeed';
import { WindowItems } from '../src/surfaces/WindowItems';
import { SurfacesFeed } from '../src/surfaces/SurfacesFeed';
import { useOverlays } from '../src/surfaces/store';
import { overOpacity, overStyle, regionBand, stripSide } from '../src/surfaces/placement';
import { drawFrame, rgba } from '../src/surfaces/renderer';
import { PermissionPromptHost } from '../src/components/dialogs/PermissionPrompt';
import { PackageManager, usePkgNav } from '../src/components/dialogs/PackageDialogs';

let engine: MockEngine;
beforeEach(() => {
  engine = new MockEngine();
  useUi.setState({ engine });
  localStorage.clear();
  useSlots.getState().reset();
  useOverlays.getState().reset();
});
afterEach(() => {
  cleanup();
  useUi.setState({ engine: null, dialog: null });
  vi.restoreAllMocks();
});

const item = (extra: Partial<SlotEntry>): SlotEntry => ({
  package: 'room',
  world: 'w',
  slot: '',
  id: 'hud',
  order: 0,
  title: 'HUD',
  target: 'window:textport',
  window: 'textport',
  mode: 'over',
  items: [{ id: 'go', label: 'Go' }],
  ...extra,
});
const put = (...e: SlotEntry[]): void => act(() => useSlots.getState().apply('s1', e));
const textport = (): ReturnType<typeof render> =>
  render(
    <>
      <WindowItems session="s1" windowKey="textport">
        <div data-testid="text">the game text</div>
      </WindowItems>
      <input aria-label="input line" />
    </>,
  );

describe('items on a window', () => {
  it('draws nothing and does not move the content without items', () => {
    textport();
    expect(document.querySelector('.ov-on')).toBeNull();
    expect(document.querySelector('.ov-layer')).toBeNull();
    expect(screen.getByTestId('text')).toBeInTheDocument();
  });

  it('an over item is a layer inside the content rectangle, after the text, never with the input line', () => {
    put(item({ anchor: 'ne' }));
    textport();
    const content = document.querySelector('.ov-content')!;
    const layer = screen.getByTestId('ov-layer');
    expect(content.contains(layer)).toBe(true);
    expect(screen.getByTestId('text').compareDocumentPosition(layer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(layer.compareDocumentPosition(screen.getByLabelText('input line')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(content.contains(screen.getByLabelText('input line'))).toBe(false);
    const region = layer.querySelector('.ov-region') as HTMLElement;
    expect(region.dataset.region).toBe('content');
    expect(region.style.width).toBe('100%');
    expect(screen.getByRole('group', { name: 'HUD' })).toBeInTheDocument();
  });

  it('is click-through except on its buttons; a click is a slot activation for the target and keeps the focus', async () => {
    put(item({}), item({ id: 'panel', title: 'Panel', interactive: true }));
    textport();
    const items = [...document.querySelectorAll('.ov-item')] as HTMLElement[];
    expect(items.map((i) => i.classList.contains('ov-int'))).toEqual([false, true]);
    const user = userEvent.setup();
    const input = screen.getByLabelText('input line');
    input.focus();
    await user.click(screen.getAllByRole('button', { name: 'Go' })[0]);
    expect(engine.activations).toEqual([
      { session: 's1', a: { tree: SLOT_TREE, node: '', event: 'click', value: { package: 'room', slot: 'window:textport', entry: 'hud', item: 'go' } } },
    ]);
    expect(document.activeElement).toBe(input);
  });

  it('has a visible owner badge: hover or focus says From <package>', () => {
    put(item({ package: 'mu/typhon/quest' }));
    textport();
    const badge = screen.getByLabelText('From mu/typhon/quest');
    expect(badge).toHaveAttribute('title', 'From mu/typhon/quest');
    expect(within(badge).getByText('From mu/typhon/quest')).toBeInTheDocument();
    expect(badge.tabIndex).toBe(0);
  });

  it('inline and edge items take room instead of covering', () => {
    put(item({ id: 'a', mode: 'inline' }), item({ id: 'b', mode: 'edge', anchor: 's', title: 'B' }), item({ id: 'c', mode: 'edge', anchor: 'e', title: 'C' }));
    textport();
    expect(document.querySelector('.ov-layer')).toBeNull();
    expect(document.querySelector('.ov-edge-top .ov-strip')).not.toBeNull();
    expect(document.querySelector('.ov-edge-bottom .ov-strip')).not.toBeNull();
    expect(document.querySelector('.ov-edge-right .ov-strip')).not.toBeNull();
    expect(stripSide({ mode: 'inline', region: 'bottom' })).toBe('bottom');
    expect(stripSide({ mode: 'edge', anchor: 'w' })).toBe('left');
  });

  it('an item in a region is clipped to that band', () => {
    put(item({ region: 'bottom', target: 'window:textport#bottom' }));
    textport();
    const region = document.querySelector('.ov-region') as HTMLElement;
    expect(region.dataset.region).toBe('bottom');
    expect([region.style.top, region.style.height]).toEqual(['75%', '25%']);
    expect(regionBand('left').width).toBe(25);
  });

  it('caps size and opacity: 30 percent of the text, 50 of another window, 85 percent opacity unless dimming is allowed', () => {
    const big = item({ size: { w: { pct: 90 }, h: { px: 40 } }, opacity: 1 });
    expect(overStyle(big, false)).toMatchObject({ maxWidth: '30%', maxHeight: '30%', width: '30%', height: '40px', opacity: 0.85 });
    expect(overStyle({ ...big, window: 'pkg:a/b/c' }, false)).toMatchObject({ maxWidth: '50%', width: '50%' });
    expect(overOpacity({ opacity: 1 }, true)).toBe(1);
    expect(overOpacity({}, false)).toBe(0.85);
    expect(overStyle(item({ anchor: 'fill' }), false)).toMatchObject({ left: '50%', top: '50%', maxWidth: '30%' });
    put(big);
    textport();
    expect((document.querySelector('.ov-item') as HTMLElement).style.opacity).toBe('0.85');
    act(() => useOverlays.getState().setAllowDim(true));
    expect((document.querySelector('.ov-item') as HTMLElement).style.opacity).toBe('1');
  });

  it('Show overlays per world hides every item of the window and keeps the content', () => {
    put(item({}), item({ id: 'x', mode: 'edge', anchor: 's', title: 'X' }));
    textport();
    expect(document.querySelector('.ov-layer')).not.toBeNull();
    act(() => useOverlays.getState().setShown('s1', false));
    expect(document.querySelector('.ov-layer')).toBeNull();
    expect(document.querySelector('.ov-strip')).toBeNull();
    expect(screen.getByTestId('text')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('wpmu.overlays') ?? '{}').off).toEqual({ s1: true });
    act(() => useOverlays.getState().setShown('s1', true));
    expect(document.querySelector('.ov-layer')).not.toBeNull();
  });

  it('Esc Esc hides every overlay and shell item at once, says so, and again shows them', async () => {
    put(item({}), item({ id: 'bar', slot: 'input.above', target: 'shell:input.above', window: undefined, mode: undefined }));
    render(
      <>
        <SurfacesFeed />
        <SlotRow session="s1" slot="input.above" toolbar />
        <WindowItems session="s1" windowKey="textport">
          <div>text</div>
        </WindowItems>
      </>,
    );
    expect(document.querySelector('.ov-layer')).not.toBeNull();
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    const user = userEvent.setup();
    await user.keyboard('{Escape}');
    expect(document.querySelector('.ov-layer')).not.toBeNull();
    await user.keyboard('{Escape}');
    expect(document.querySelector('.ov-layer')).toBeNull();
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/Overlays hidden/);
    await user.keyboard('{Escape}{Escape}');
    expect(document.querySelector('.ov-layer')).not.toBeNull();
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
  });

  it("is fed by the engine's slots event like the shell slots", () => {
    render(
      <>
        <SlotsFeed />
        <WindowItems session="s1" windowKey="pkg:x/y/log">
          <p>log</p>
        </WindowItems>
      </>,
    );
    expect(document.querySelector('.ov-on')).toBeNull();
    act(() => engine.setSlots('s1', [item({ window: 'pkg:x/y/log', target: 'window:pkg:x/y/log', mode: 'edge', anchor: 's' })]));
    expect(document.querySelector('.ov-edge-bottom .ov-strip')).not.toBeNull();
  });

  it('a widget body stands for every window its package owns', () => {
    put(item({ window: 'pkg:c/waypointmu/chat/messages', target: 'window:pkg:c/waypointmu/chat/messages', mode: 'edge', anchor: 's' }));
    render(
      <>
        <WindowItems session="s1" windowKey="pkg:c/waypointmu/chat" ownerOnly>
          <p>chat</p>
        </WindowItems>
        <WindowItems session="s1" windowKey="pkg:other/pkg" ownerOnly>
          <p>other</p>
        </WindowItems>
      </>,
    );
    expect(document.querySelectorAll('.ov-strip')).toHaveLength(1);
  });
});

function fakeCtx(): { ctx: CanvasRenderingContext2D; calls: string[] } {
  const calls: string[] = [];
  const rec = (name: string) => (...a: unknown[]) => void calls.push(`${name}(${a.map((x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : String(x))).join(',')})`);
  const ctx = new Proxy({ getTransform: () => ({ a: 1 }), measureText: (s: string) => ({ width: s.length * 6 }) } as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : rec(k)),
    set: (_t, k: string, v) => {
      calls.push(`${k}=${String(v)}`);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe('the sketch renderer', () => {
  it('replays every command kind of a frame, scaled to the box', () => {
    const { ctx, calls } = fakeCtx();
    const cmds: GfxCommand[] = [
      { op: 'CLEAR', colour: 0x112233ff }, { op: 'FILL', colour: 0xff0000ff }, { op: 'STROKE', colour: 0x00ff00ff, nums: [2] },
      { op: 'FONT', str: 'serif' }, { op: 'ALPHA', nums: [0.5] }, { op: 'BLEND', str: 'multiply' }, { op: 'LINECAP', str: 'round' },
      { op: 'LINEDASH', nums: [4, 2] }, { op: 'SHADOW', colour: 0x000000ff, nums: [3, 1, 1] },
      { op: 'SAVE' }, { op: 'TRANSLATE', nums: [5, 5] }, { op: 'ROTATE', nums: [0.1] }, { op: 'SCALE', nums: [2, 2] }, { op: 'RESETTRANSFORM' }, { op: 'RESTORE' },
      { op: 'RECT', nums: [1, 2, 3, 4] }, { op: 'ROUNDRECT', nums: [1, 2, 3, 4, 1] }, { op: 'CIRCLE', nums: [5, 5, 3] }, { op: 'ELLIPSE', nums: [5, 5, 3, 2] },
      { op: 'LINE', nums: [0, 0, 9, 9] }, { op: 'POLYGON', nums: [0, 0, 5, 0, 5, 5] }, { op: 'ARC', nums: [5, 5, 3, 0, 3] }, { op: 'BEZIER', nums: [0, 0, 1, 1, 2, 2, 3, 3] },
      { op: 'PATH', subs: [{ op: 'moveTo', nums: [0, 0] }, { op: 'lineTo', nums: [4, 0] }, { op: 'arcTo', nums: [4, 4, 0, 4, 2] }, { op: 'bezierTo', nums: [1, 1, 2, 2, 3, 3] }, { op: 'closePath' }] },
      { op: 'TEXT', str: 'Hi', nums: [1, 9] }, { op: 'TEXTWRAPPED', str: 'one two three four', nums: [0, 10, 30, 12] },
      { op: 'CLIPRECT', nums: [0, 0, 10, 10] }, { op: 'CLIPCIRCLE', nums: [5, 5, 4] },
      { op: 'CLIPPATH', subs: [{ op: 'moveTo', nums: [0, 0] }, { op: 'lineTo', nums: [3, 3] }] }, { op: 'RESETCLIP' },
    ];
    drawFrame(ctx, cmds, 100, 50, 200, 200);
    const has = (s: string): boolean => calls.some((c) => c.startsWith(s));
    expect(calls).toContain('setTransform(2,0,0,2,0,50)');
    for (const f of ['fillRect(', 'rect(1,2,3,4)', 'roundRect(', 'ellipse(', 'bezierCurveTo(', 'arcTo(', 'closePath(', 'fillText(Hi', 'clip(', 'translate(5,5)', 'rotate(0.1)', 'scale(2,2)', 'setLineDash(4,2)', 'stroke(', 'fill(', 'save(', 'restore(']) {
      expect(has(f), f).toBe(true);
    }
    expect(calls).toContain('fillStyle=rgba(255, 0, 0, 1.000)');
    expect(calls).toContain('globalCompositeOperation=multiply');
    expect(calls).toContain('shadowBlur=3');
    expect(calls).toContain('font=14px serif');
    expect(calls.filter((c) => c.startsWith('fillText(')).length).toBeGreaterThan(2);
    expect(rgba(0x80402010)).toBe('rgba(128, 64, 32, 0.063)');
    expect(calls.filter((c) => c === 'save()').length).toBe(calls.filter((c) => c === 'restore()').length);
  });
});

describe('the canvas content form', () => {
  it('draws the frame the engine sent, exposes alt text, hit regions are buttons', async () => {
    const { ctx, calls } = fakeCtx();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    put(item({ id: 'map', title: 'Map', items: undefined, canvas: { surface: 3, w: 200, h: 100, alt: 'A small map of the room', hit: [{ id: 'door', x: 10, y: 10, w: 40, h: 20, label: 'Open the door' }] } }));
    render(
      <>
        <SurfacesFeed />
        <WindowItems session="s1" windowKey="textport">
          <p>text</p>
        </WindowItems>
      </>,
    );
    expect(screen.getByRole('img', { name: 'A small map of the room' }).tagName).toBe('CANVAS');
    expect(calls).toHaveLength(0);
    act(() => engine.setSurface({ session: 's1', package: 'room', surface: 3, commands: [{ op: 'CLEAR', colour: 0xffffffff }, { op: 'RECT', nums: [0, 0, 10, 10] }] }));
    expect(calls.some((c) => c.startsWith('rect(0,0,10,10)'))).toBe(true);
    calls.length = 0;
    act(() => engine.setSurface({ session: 's1', package: 'other', surface: 3, commands: [{ op: 'RECT', nums: [1, 1, 1, 1] }] }));
    expect(calls).toHaveLength(0);
    const hit = screen.getByRole('button', { name: 'Open the door' });
    expect(hit.style.left).toBe('5%');
    expect(hit.style.width).toBe('20%');
    await userEvent.setup().click(hit);
    expect(engine.activations.at(-1)?.a.value).toEqual({ package: 'room', slot: 'window:textport', entry: 'map', item: 'door' });
    act(() => engine.setSurface({ session: 's1', package: 'room', surface: 3, clear: true }));
    expect(Object.keys(useOverlays.getState().frames)).toEqual(['s1\u0000other\u00003'.replace(/\u0000/g, '\u0000')]);
  });
});

describe('third-party warning and label', () => {
  it('the permission prompt carries the warning, harder for the blank form; none without one', async () => {
    render(<PermissionPromptHost />);
    act(() => {
      engine.askPermission({ world: 'w', subject: 'mu/typhon/x', kind: 'package', signer: '', cap: 'ui:slot:status.right', why: 'a gauge', wording: 'put things in the status.right place on your screen', warning: 'This package is not from WaypointMU. It will be able to put things on your screen (status.right). Only allow it if you trust it.', warnLevel: 1 });
    });
    const w = await screen.findByTestId('perm-warning');
    expect(w).toHaveTextContent('This package is not from WaypointMU. It will be able to put things on your screen (status.right).');
    expect(w.className).toContain('perm-warning-1');
    cleanup();
    render(<PermissionPromptHost />);
    act(() => {
      engine.askPermission({ world: 'w', subject: 'mu/typhon/y', kind: 'package', signer: '', cap: 'ui:overlay.other', why: '', warning: 'This package is not from WaypointMU. It asks to draw over ANY window of ANY other package', warnLevel: 2 });
    });
    const hard = (await screen.findAllByTestId('perm-warning')).at(-1)!;
    expect(hard).toHaveTextContent(/broad permission/);
    expect(hard).toHaveTextContent('ANY window of ANY other package');
  });

  it('a permission with no warning shows none', async () => {
    render(<PermissionPromptHost />);
    act(() => {
      engine.askPermission({ world: 'w', subject: 'mu/typhon/x', kind: 'package', signer: '', cap: 'ui:overlay', why: '' });
    });
    await screen.findByText(/asks to/);
    expect(screen.queryByTestId('perm-warning')).toBeNull();
  });

  it('the Package Manager labels a third party that can draw on screen, and has the On-screen items switch', async () => {
    const base = await engine.library();
    const mk = (id: string, extra: Record<string, unknown>) =>
      ({ ...(base[0] ?? {}), id, title: id, kind: 'wpk', version: '1', scope: 'world', scopes: ['world'], trust: 'user', state: 'active', stateText: 'Running', where: 'w', activeIn: ['w'], worlds: [], versions: ['1'], canWorld: true, canGlobal: false, ...extra }) as never;
    vi.spyOn(engine, 'library').mockResolvedValue([
      mk('mu/typhon/quest', { screen: { level: 1, label: 'third party: can draw on screen', warning: 'This package is not from WaypointMU.', caps: ['ui:overlay.cover'] }, screenItems: true }),
      mk('mu/typhon/any', { screen: { level: 2, label: 'third party: can draw ANYWHERE on screen', warning: 'ANY part of your screen', caps: ['ui:slot'] }, screenItems: true }),
      mk('mu/typhon/own', { screenItems: true }),
    ]);
    render(<PackageManager />);
    expect(await screen.findByText('third party: can draw on screen')).toBeInTheDocument();
    expect(screen.getByText('third party: can draw ANYWHERE on screen').className).toContain('pkg-badge-screen-2');
    expect(screen.getAllByText(/third party: can draw/)).toHaveLength(2);
    cleanup();
    usePkgNav.setState({ world: '', selected: 'mu/typhon/quest' });
    render(<PackageManager />);
    const sw = await screen.findByRole('checkbox', { name: /Allow this package to put items on the screen/ });
    expect(sw).toBeChecked();
    await userEvent.setup().click(sw);
    expect(engine.activations.at(-1)?.a).toMatchObject({ tree: SCREEN_ITEMS_TREE, value: { package: 'mu/typhon/quest', on: false } });
    expect(sw).not.toBeChecked();
    usePkgNav.setState({ world: '', selected: '' });
  });
});
