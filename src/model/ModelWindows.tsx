// A world's windows (waypointmu docs/design/19): every window its window manager arranges for this
// head, except the console (the output pane already is that), as a panel docked around the output or
// floating over it (DockFrame). What is inside a panel is drawn by the shared renderer
// (packages/model-view); this file is the app's frame around it.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { poppedKey, useModel, treeById } from './store';
import './model.css';
import type { Layout, Placement, Rect } from './types';
import { CONSOLE_WINDOW } from './types';
import type { PanelView } from '../api/types';
import { parts } from '../parts';
import { focusRing, useDevTools } from '../devtools/store';
import { focusPlace, placePanel, popOutPanel } from '../devtools/winnav';
import { useHints } from '../devtools/hints';
import { ownTitle, PackageMark, packageOf } from '../widgets/attribution';
import { useUi } from '../state/stores';
import { PanelMenu } from './PanelMenu';
import { useWidgetsOwned } from '../widgets/owned';
import { containable } from '../widgets/sources';
import { NodeView, themeProps, type Activate } from '../../packages/model-view/src';
import { AppHost } from './appHost';
import { WindowItems } from '../surfaces/WindowItems';
import {
  EDGES,
  HANDLES,
  dragBox,
  dropAt,
  edgeFrac,
  edgeOf,
  floatFrac,
  fracArg,
  grid,
  pxToCells,
  sizeLabel,
  type Drop,
  type DropRect,
  type Edge,
  type Handle,
} from './dock';
import '../devtools/hints.css';

export { NodeView, type Activate };

/** The windows of a layout that this renderer draws: visible, not the console, not popped out into a window of their own, in drawing order. */
export function modelWindows(l: Layout | undefined, unplaced = false): Placement[] {
  return placed(l, unplaced).filter((p) => !isLayer(p));
}

/** Why the window manager hid a window when it was only out of room in the text area it was told of. */
const NO_ROOM = new Set(['small', 'below-min', 'drawer']);

/** A see-through layer over the main area (an owner's wpmu.ui.el elements there), never a panel:
 * only what is drawn on it covers the game text. */
function isLayer(p: Placement): boolean {
  return p.role === 'layer' || p.window.startsWith('elmain:');
}

/** The room layers keep round the game text (wpmu.ui.el.reserve): the largest of each side, and
 * never more than 30% of the main area, so most of the text always shows. Undefined: none. */
function reserved(insets: unknown[]): React.CSSProperties | undefined {
  const sides = ['top', 'right', 'bottom', 'left'] as const;
  const px = sides.map((side) =>
    Math.max(0, ...insets.map((i) => Number((i as Record<string, unknown> | undefined)?.[side]) || 0)),
  );
  if (!px.some((v) => v > 0)) return undefined;
  return Object.fromEntries(sides.map((side, i) => [side, `min(${px[i]}px, 30%)`]));
}

function placed(l: Layout | undefined, unplaced = false): Placement[] {
  if (!l) return [];
  const popped = useModel.getState().popped;
  return (l.arrange?.windows ?? [])
    .filter(
      (p) =>
        (!p.hidden || (unplaced && NO_ROOM.has(p.reason ?? ''))) &&
        !popped.includes(poppedKey(l.session, p.window)) &&
        p.window !== CONSOLE_WINDOW &&
        !!l.trees?.[p.window] &&
        !parts().isMudletWindow?.(p.window), // Mudlet's layer, user windows and toolbars: mudlet/MudletLayer.tsx
    )
    .sort(drawOrder);
}

/** Docked windows keep the places the window manager gave them: focusing one raises its z and must not move it.
 * Above the docks (floats, overlays) z is the stacking order. */
export function drawOrder(a: Placement, b: Placement): number {
  if (a.layer !== b.layer) return a.layer - b.layer;
  if (a.layer > 0) return a.z - b.z;
  return a.box.X - b.box.X || a.box.Y - b.box.Y || (a.window < b.window ? -1 : a.window > b.window ? 1 : 0);
}

/** The world's attention flag and state for a window (model.panels). */
export function panelView(session: string, window: string): PanelView | undefined {
  return useModel.getState().panels[session]?.find((p) => p.window === window);
}

/** The mark after a title: • new content, ◆ a request (or a pending panel), urgent in the alert role. */
export function attentionMark(v: PanelView | undefined): { mark: string; cls: string; label: string } | null {
  if (!v) return null;
  if (v.attention === 'urgent') return { mark: '◆', cls: 'mw-attn-urgent', label: v.attentionText || 'urgent' };
  if (v.attention === 'request' || v.state === 'pending')
    return { mark: '◆', cls: 'mw-attn-request', label: v.attentionText || 'wants to show' };
  if (v.attention === 'activity') return { mark: '•', cls: 'mw-attn-activity', label: 'new content' };
  return null;
}

type Drag =
  | { kind: 'title'; window: string; float: boolean; x0: number; y0: number; x: number; y: number; moved: boolean; from: Rect; free?: boolean }
  | { kind: 'edge'; edge: Edge; window: string; px0: number; x0: number; y0: number; px: number }
  | { kind: 'resize'; window: string; handle: Handle; x0: number; y0: number; x: number; y: number; from: Rect };

const reduced = (): boolean =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const TITLED = 'waypointmu.popups.titled';

function readTitled(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(TITLED) ?? '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
}

function writeTitled(v: Record<string, boolean>): void {
  try {
    localStorage.setItem(TITLED, JSON.stringify(v));
  } catch {
    // a full or closed store only forgets the choice
  }
}

/**
 * A world's panels around its output (19 §1): side docks the full height, top and bottom docks
 * between them, floats as free boxes over everything. A slot holding several windows shows a tab
 * strip; every window has a title bar (drag it to a drop target to re-dock, float or join tabs;
 * drag a float's to move it) whose buttons are the mouse form of window mode. Dividers and a
 * float's edges and corners resize (double-click a divider for the default 25%; Esc cancels any
 * drag). The focused panel has the accent outline, window mode's target a dashed one; attention
 * shows as • or ◆ after the title. Pending panels (ui_place ask) are listed above with Show,
 * Always for this package and Not now.
 */
export function DockFrame({
  session,
  activate,
  main,
  floatsOnly = false,
}: {
  session: string;
  activate: Activate;
  main: ReactNode;
  /** a screen that is the whole console: nothing docks beside it, only what floats lies over it */
  floatsOnly?: boolean;
}) {
  const layout = useModel((s) => s.layouts[session]);
  const trees = useModel((s) => s.trees);
  const panels = useModel((s) => s.panels[session]);
  useModel((s) => s.popped);
  const { focus, hints, arrangeWin, pending, menu } = useDevTools();
  const frame = useRef<HTMLDivElement>(null);
  // worlds whose package overlays the player has put away to have the whole text back
  const [putAway, setPutAway] = useState<Record<string, boolean>>({});
  const [drag, setDrag] = useState<Drag | null>(null);
  const touch = ['phone', 'tablet'].includes(document.documentElement.dataset.wpmuForm ?? '');
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  // docked widgets are the widget container's where there is one (src/widgets)
  const owned = useWidgetsOwned();
  const wins = modelWindows(layout).filter((p) => !owned || !containable(p, panels));

  // a drag the engine's window manager can do is done by its gesture model (wm.BeginDrag, 16 4.9:
  // minimum sizes, the column floor, what a locked window allows); otherwise the window places it
  const viaWM = (window: string, zone: string, dx: number, dy: number, fallback: () => void): void => {
    const engine = useUi.getState().engine;
    if (!engine) return fallback();
    void engine.panelDrag(session, window, zone, dx, dy).catch(fallback);
  };

  // the drag follows the pointer anywhere in the window; Esc puts everything back
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent): void => {
      const d = dragRef.current;
      if (!d || !layout) return;
      if (d.kind === 'edge') {
        const side = d.edge === 'left' || d.edge === 'right';
        const delta = side ? e.clientX - d.x0 : e.clientY - d.y0;
        const sign = d.edge === 'left' || d.edge === 'top' ? 1 : -1;
        const fr = frame.current?.getBoundingClientRect();
        const whole = fr ? (side ? fr.width : fr.height) : 1;
        const px = Math.max(40, Math.min(whole * 0.9, d.px0 + sign * delta));
        const g = grid(layout);
        const cells = pxToCells(px, whole, side ? g.w : g.h);
        useHints.getState().setDrag(sizeLabel(d.edge, cells, px / whole));
        setDrag({ ...d, px });
      } else {
        const moved = d.kind === 'resize' || d.moved || Math.abs(e.clientX - d.x0) + Math.abs(e.clientY - d.y0) > 4;
        setDrag({ ...d, x: e.clientX, y: e.clientY, ...(d.kind === 'title' ? { moved, free: e.ctrlKey || e.altKey } : {}) } as Drag);
      }
    };
    const up = (e: PointerEvent): void => {
      const d = dragRef.current;
      setDrag(null);
      useHints.getState().setDrag('');
      if (!d || !layout) return;
      const fr = frame.current?.getBoundingClientRect();
      if (!fr) return;
      const g = grid(layout);
      if (d.kind !== 'title' && e.clientX === d.x0 && e.clientY === d.y0) return; // a click, not a drag
      if (d.kind === 'edge') {
        const side = d.edge === 'left' || d.edge === 'right';
        const cells = pxToCells(d.px, side ? fr.width : fr.height, side ? g.w : g.h);
        const ddx = ((e.clientX - d.x0) / fr.width) * g.w;
        const ddy = ((e.clientY - d.y0) / fr.height) * g.h;
        viaWM(d.window, 'divider', ddx, ddy, () => placePanel(d.window, 'depth', String(cells)));
        return;
      }
      const dx = (e.clientX - d.x0) / fr.width;
      const dy = (e.clientY - d.y0) / fr.height;
      if (d.kind === 'resize') {
        const box = fracArg(dragBox(d.from, dx, dy, d.handle));
        viaWM(d.window, d.handle, dx * g.w, dy * g.h, () => placePanel(d.window, 'float', box));
        return;
      }
      if (!d.moved) return;
      // Ctrl or Alt (Option) held as it is let go: nothing docks and no tabs join, it floats where it is dropped
      const free = e.ctrlKey || e.altKey;
      const drop = free ? null : dropAt(fr, e.clientX, e.clientY, titleRects(frame.current, d.window));
      if (drop?.op === 'dock') placePanel(d.window, 'dock', drop.edge);
      else if (drop?.op === 'tab') placePanel(d.window, 'tab', drop.window);
      else if (d.float) {
        const box = fracArg(dragBox(d.from, dx, dy));
        viaWM(d.window, 'title', dx * g.w, dy * g.h, () => placePanel(d.window, 'float', box));
      }
      else if (drop?.op === 'float' || free) {
        const w = 0.4;
        const h = 0.4;
        const x = (e.clientX - fr.left) / fr.width - w / 2;
        const y = (e.clientY - fr.top) / fr.height - h / 2;
        placePanel(d.window, 'float', fracArg({ X: x, Y: y, W: w, H: h }));
      } // a docked panel released elsewhere stays where it was
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setDrag(null);
      useHints.getState().setDrag('');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', key, true);
    };
  }, [drag !== null, layout]); // eslint-disable-line react-hooks/exhaustive-deps

  // bare popups the player gave their title bar back, and the menu that does it
  const [titledBare, setTitledBare] = useState<Record<string, boolean>>(readTitled);
  const [bareMenu, setBareMenu] = useState<{ window: string; key: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!bareMenu) return;
    const away = (e: Event): void => {
      if (e.type === 'keydown' ? (e as KeyboardEvent).key !== 'Escape' : (e.target as Element).closest('.mw-bare-menu')) return;
      e.preventDefault();
      e.stopPropagation();
      setBareMenu(null);
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', away, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', away, true);
    };
  }, [bareMenu]);

  // A bare popup (a package window with no chrome) stays inside the frame and above the input line.
  useLayoutEffect(() => {
    const fr = frame.current;
    if (!fr) return;
    const area = fr.getBoundingClientRect();
    const input = fr.querySelector('.inputdock, .inputline')?.getBoundingClientRect();
    const bottom = input && input.height > 0 ? Math.min(area.bottom, input.top) : area.bottom;
    fr.querySelectorAll<HTMLElement>('[data-bare]').forEach((el) => {
      // nothing to see would be a window nobody can find: it keeps a frame
      const root = el.querySelector('.mw-root');
      el.classList.toggle('mw-bare-empty', !!root && !root.textContent?.trim() && !root.querySelector('canvas, img, svg, button, input, select, textarea, [style*="background"], [style*="border"]'));
      el.style.translate = '';
      el.style.maxWidth = `${area.width}px`;
      el.style.maxHeight = `${bottom - area.top}px`;
      const r = el.getBoundingClientRect();
      const dx = Math.max(area.left - r.left, Math.min(0, area.right - r.right));
      const dy = Math.max(area.top - r.top, Math.min(0, bottom - r.bottom));
      if (dx || dy) el.style.translate = `${dx}px ${dy}px`;
    });
  });

  // Esc closes the bare popup on top, whatever it draws.
  useEffect(() => {
    const esc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented || dragRef.current) return;
      const open = [...(frame.current?.querySelectorAll<HTMLElement>('[data-bare]') ?? [])];
      const top = open.sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex))[0];
      if (!top?.dataset.window) return;
      e.preventDefault();
      placePanel(top.dataset.window, 'hide', '');
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  if (!layout) return <>{main}</>;
  const ring = focusRing();
  const g = grid(layout);
  const onEdge = (e: Edge | 'float'): Placement[] =>
    floatsOnly && e !== 'float' ? [] : wins.filter((p) => edgeOf(p) === e);
  const titleOf = (w: string): string => {
    const t = treeById(trees, layout.trees?.[w] ?? '');
    // whose window it is goes beside the title, not written into it
    return ownTitle(layout.titles?.[w] || t?.surface.title || w, ownerOf(w));
  };
  const ownerOf = (w: string): string | null => packageOf(panels?.find((v) => v.window === w)?.owner);
  const showOf = (w: string): boolean | undefined => panels?.find((v) => v.window === w)?.showPackage;

  const startTitle = (e: React.PointerEvent, p: Placement): void => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    const fl = edgeOf(p) === 'float';
    setDrag({ kind: 'title', window: p.window, float: fl, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false, from: floatFrac(layout, p) });
  };

  const section = (p: Placement, style?: React.CSSProperties): ReactNode => {
    const tid = layout.trees?.[p.window] ?? '';
    const t = treeById(trees, tid);
    if (!t?.root) return null;
    const title = titleOf(p.window);
    const themed = themeProps(layout.theme, layout.state);
    const place = `win:${p.window}` as const;
    const n = ring.indexOf(place);
    const fl = edgeOf(p) === 'float';
    const pv = panels?.find((v) => v.window === p.window);
    const mark = attentionMark(pv);
    // the window's chrome (WindowSpec.Chrome) and lock (Movable, Resizable): an adjustable's lock styles
    const wantsBare = fl && pv?.chrome === 'none';
    const chrome = wantsBare && titledBare[pv.key] ? '' : (pv?.chrome ?? '');
    const titled = chrome === '' || chrome === 'title';
    const edged = (chrome === '' || chrome === 'border') && !pv?.noResize;
    const movable = !pv?.fixed;
    // titleless and floating: only what the package draws, dragged by what it marks
    const bare = fl && chrome === 'none';
    const dragging = drag?.kind !== 'edge' && drag?.window === p.window;
    let box = style;
    if (fl && drag && drag.kind !== 'edge' && drag.window === p.window && (drag.kind === 'resize' || drag.moved)) {
      const fr = frame.current?.getBoundingClientRect();
      if (fr) {
        const r = dragBox(drag.from, (drag.x - drag.x0) / fr.width, (drag.y - drag.y0) / fr.height, drag.kind === 'resize' ? drag.handle : undefined);
        box = { ...style, left: `${r.X * 100}%`, top: `${r.Y * 100}%`, width: `${r.W * 100}%`, height: `${r.H * 100}%` };
      }
    }
    const cls = [
      'model-window',
      `mw-surface-${p.surface}`,
      focus === place ? 'mw-focused' : '',
      arrangeWin === p.window ? 'mw-arrange' : '',
      dragging ? 'mw-dragging' : '',
      mark?.cls === 'mw-attn-urgent' ? 'mw-urgent' : '',
      chrome ? `mw-chrome-${chrome}` : '',
    ].join(' ');
    const btn = (label: string, aria: string, run: () => void): ReactNode => (
      <button type="button" aria-label={aria} title={aria} onClick={run}>
        {label}
      </button>
    );
    const place1 = (op: string, arg = '') => () => placePanel(p.window, op, arg);
    return (
      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-redundant-roles -- key handling for a composite widget (dialog, region, toolbar, splitter); focus stays on its children and this only implements the pattern keys
      <section
        key={p.window}
        className={cls}
        aria-label={title}
        role="region"
        data-window={p.window}
        data-bare={bare ? '' : undefined}
        tabIndex={-1}
        style={box}
        // the top of a bare popup, or its grip, gives the title bar back (and takes it away again)
        onContextMenu={(e) => {
          if (!wantsBare) return;
          const top = e.clientY - e.currentTarget.getBoundingClientRect().top < 28;
          if (!top && !(e.target as Element).closest('.wm-drag, .mw-window-title')) return;
          e.preventDefault();
          e.stopPropagation();
          setBareMenu({ window: p.window, key: pv.key, x: e.clientX, y: e.clientY });
        }}
        onPointerDown={(e) => {
          if (bare && movable && (e.target as Element).closest('.wm-drag')) startTitle(e, p);
        }}
        // a click on a control in the panel leaves the keyboard on the control
        onMouseDown={(e) =>
          focusPlace(place, !!(e.target as Element).closest('.mw-body :is(input, textarea, select, button, a, [tabindex])'))
        }
      >
        {p.tabs && p.tabs.length > 1 && (
          <div className="mw-tabs" role="tablist">
            {p.tabs.map((w) => {
              const tm = attentionMark(panels?.find((v) => v.window === w));
              return (
                <button
                  type="button"
                  role="tab"
                  key={w}
                  aria-selected={w === p.window}
                  onClick={() => w !== p.window && placePanel(w, 'tab', p.window)}
                >
                  {titleOf(w)}
                  {tm && w !== p.window && (
                    <span role="img" className={`mw-attn ${tm.cls}`} title={tm.label} aria-label={tm.label}>
                      {tm.mark}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {titled && (
          <header className="mw-window-title" onPointerDown={(e) => movable && startTitle(e, p)}>
            {hints && n > 0 && (
              <span className="mw-badge" aria-hidden="true">
                {n + 1}
              </span>
            )}
            <span className="mw-title-text">{title}</span>
            <PackageMark pkg={ownerOf(p.window)} show={showOf(p.window)} />
            {mark && (
              <span role="img" className={`mw-attn ${mark.cls}`} title={mark.label} aria-label={mark.label}>
                {mark.mark}
              </span>
            )}
            {arrangeWin === p.window && pending && (
              <span className="mw-pending">
                → {pending.op} {pending.arg}
              </span>
            )}
            {movable && (
              <>
                {btn('◧', 'Dock left', place1('dock', 'left'))}
                {btn('⬒', 'Dock top', place1('dock', 'top'))}
                {btn('⬓', 'Dock bottom', place1('dock', 'bottom'))}
                {btn('◨', 'Dock right', place1('dock', 'right'))}
                {btn('⧉', 'Float', place1('float'))}
              </>
            )}
            {/* a phone or tablet app has one window: there is nothing to pop out into */}
            {!touch && btn('⇱', 'Pop out', () => popOutPanel(session, p.window, title))}
            {btn('×', 'Hide', place1('hide'))}
          </header>
        )}
        {menu && focus === place && <PanelMenu session={session} window={p.window} title={title} />}
        {bare && (
          // whose it is, and a way to close it when the package draws none
          <div className="mw-bare-tools">
            <PackageMark pkg={ownerOf(p.window)} show={showOf(p.window)} />
            <button type="button" className="mw-bare-close" aria-label="Close" title="Close (Esc)" onClick={place1('hide')}>
              ×
            </button>
          </div>
        )}
        <div className="mw-body">
          <div {...themed} className="mw-root">
            {/* items scripts attach to this window (wpmu.ui.target): inside the body, never over the title strip or its buttons */}
            <WindowItems session={session} windowKey={pv?.key ?? ''}>
              <AppHost>
                <NodeView node={t.root} tree={tid} window={p.window} session={session} activate={activate} />
              </AppHost>
            </WindowItems>
          </div>
        </div>
        {fl &&
          (edged || (bare && !pv?.noResize)) &&
          (bare ? HANDLES.filter((h) => h === 'se') : HANDLES).map((h) => (
            <span
              key={h}
              className={`mw-handle mw-handle-${h}`}
              aria-hidden="true"
              onPointerDown={(e) => {
                e.stopPropagation();
                setDrag({ kind: 'resize', window: p.window, handle: h, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, from: floatFrac(layout, p) });
              }}
            />
          ))}
      </section>
    );
  };

  const overlay = (p: Placement): ReactNode => {
    const tid = layout.trees?.[p.window] ?? '';
    const t = treeById(trees, tid);
    if (!t?.root) return null;
    const themed = themeProps(layout.theme, layout.state);
    return (
      <div key={p.window} className="mw-layer-overlay" data-window={p.window}>
        <div {...themed} className="mw-root">
          <AppHost>
            <NodeView node={t.root} tree={tid} window={p.window} session={session} activate={activate} />
          </AppHost>
        </div>
      </div>
    );
  };

  const dock = (e: Edge): ReactNode => {
    const ws = onEdge(e);
    if (ws.length === 0) return null;
    const side = e === 'left' || e === 'right';
    const frac = edgeFrac(layout, wins, e);
    const size = drag?.kind === 'edge' && drag.edge === e ? `${drag.px}px` : `${frac * 100}%`;
    const startEdge = (ev: React.PointerEvent): void => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      const fr = frame.current?.getBoundingClientRect();
      const whole = fr ? (side ? fr.width : fr.height) : 0;
      setDrag({ kind: 'edge', edge: e, window: ws[0].window, px0: frac * whole, px: frac * whole, x0: ev.clientX, y0: ev.clientY });
    };
    const divider = (
      <div
        key={`${e}-div`}
        className={`mw-divider mw-divider-${side ? 'v' : 'h'}`}
        role="separator"
        aria-orientation={side ? 'vertical' : 'horizontal'}
        aria-label={`Resize the ${e} dock`}
        onPointerDown={startEdge}
        onDoubleClick={() => placePanel(ws[0].window, 'depth', String(Math.round((side ? g.w : g.h) * 0.25)))}
      />
    );
    const col = (
      <div
        key={e}
        className={`mw-dock mw-edge-${e}`}
        style={side ? { width: size } : { height: size }}
      >
        {ws.map((p) => section(p, { flex: `${Math.max(1, side ? p.box.H : p.box.W)} 1 0` }))}
      </div>
    );
    return e === 'left' || e === 'top' ? [col, divider] : [divider, col];
  };

  const floats = onEdge('float').map((p) => {
    const r = floatFrac(layout, p);
    return section(p, { position: 'absolute', left: `${r.X * 100}%`, top: `${r.Y * 100}%`, width: `${r.W * 100}%`, height: `${r.H * 100}%`, zIndex: 20 + p.z });
  });

  const layers = placed(layout).filter((p) => isLayer(p) && !p.hidden && !!treeById(trees, layout.trees?.[p.window] ?? '')?.root);
  const away = !!putAway[session];
  const kept = away ? undefined : reserved(layers.map((p) => treeById(trees, layout.trees?.[p.window] ?? '')?.root?.props?.inset));

  const titleDrag = drag?.kind === 'title' && drag.moved ? drag : null;
  let target: Drop = null;
  if (titleDrag && frame.current && !titleDrag.free) target = dropAt(frame.current.getBoundingClientRect(), titleDrag.x, titleDrag.y, titleRects(frame.current, titleDrag.window));

  return (
    <div className={`dock-frame${reduced() ? ' mw-instant' : ''}${drag ? ' mw-busy' : ''}`} ref={frame}>
      <PendingPanels session={session} />
      <div className="dock-row">
        {dock('left')}
        <div className="dock-centre">
          {dock('top')}
          <div className="dock-main">
            {/* always wrapped, so reserving room never remounts the output */}
            <div className={kept ? 'mw-main-kept' : 'mw-main-whole'} style={kept}>
              {main}
            </div>
            {!away && layers.map(overlay)}
            {layers.length > 0 && (
              <button type="button" className="mw-layer-toggle" aria-pressed={away} onClick={() => setPutAway((s) => ({ ...s, [session]: !away }))}>
                {away ? 'Show package overlays' : 'Hide package overlays'}
              </button>
            )}
          </div>
          {dock('bottom')}
        </div>
        {dock('right')}
      </div>
      {floats}
      {bareMenu && (
        <div className="mw-bare-menu" role="menu" style={{ position: 'fixed', left: bareMenu.x, top: bareMenu.y }}>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const next = { ...titledBare, [bareMenu.key]: !titledBare[bareMenu.key] };
              writeTitled(next);
              setTitledBare(next);
              setBareMenu(null);
            }}
          >
            {titledBare[bareMenu.key] ? 'Hide title bar' : 'Show title bar'}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              placePanel(bareMenu.window, 'hide', '');
              setBareMenu(null);
            }}
          >
            Close
          </button>
          {ownerOf(bareMenu.window) && <span className="mw-bare-from">From package {ownerOf(bareMenu.window)}</span>}
        </div>
      )}
      {titleDrag && (
        <div className="mw-drop-layer" aria-hidden="true">
          {EDGES.map((e) => (
            <div key={e} className={`mw-drop mw-drop-${e}${target?.op === 'dock' && target.edge === e ? ' on' : ''}`}>
              {e}
            </div>
          ))}
          <div className={`mw-drop mw-drop-float${target?.op === 'float' || titleDrag.free ? ' on' : ''}`}>{titleDrag.float ? 'move' : 'float'}</div>
        </div>
      )}
    </div>
  );
}

/** Whether a world has anything for the dock frame: a panel to draw or one pending. */
export function hasPanels(session: string): boolean {
  const st = useModel.getState();
  return placed(st.layouts[session]).length > 0 || (st.panels[session] ?? []).some((p) => p.state === 'pending');
}

/** The world's panels without its output (nothing when it has none). */
export function ModelWindows({ session, activate }: { session: string; activate: Activate }) {
  const has = useModel(() => hasPanels(session));
  if (!has) return null;
  return <DockFrame session={session} activate={activate} main={null} />;
}

/** The title bars of the other panels in the frame (tab drop targets). */
function titleRects(frame: HTMLElement | null, except: string): { window: string; rect: DropRect }[] {
  if (!frame) return [];
  return [...frame.querySelectorAll<HTMLElement>('.model-window')]
    .filter((s) => s.dataset.window && s.dataset.window !== except && !s.classList.contains('mw-surface-float'))
    .map((s) => {
      const r = (s.querySelector('.mw-window-title') ?? s).getBoundingClientRect();
      return { window: s.dataset.window as string, rect: { left: r.left, top: r.top, width: r.width, height: r.height } };
    });
}

/** Pending panels (ui_place ask, 19 §5.3): created, not shown, until the player says so. "Not now"
 * hides the notice for this run; the panel stays pending (Window > Pending Panels, ^X a). */
const notNow = new Set<string>();

export function PendingPanels({ session }: { session: string }) {
  const panels = useModel((s) => s.panels[session]);
  const [, bump] = useState(0);
  const pend = (panels ?? []).filter((p) => p.state === 'pending' && !notNow.has(`${session}\u0000${p.window}`));
  if (pend.length === 0) return null;
  const engine = useUi.getState().engine;
  const accept = (owner: string, always: boolean): void => {
    void engine
      ?.acceptPanels(session, owner, always)
      .then(async () => {
        if (always) useUi.getState().setWorlds(await engine.listWorlds());
      })
      .catch((e: unknown) => useUi.getState().toast('error', String(e)));
  };
  return (
    <div className="mw-pending-bar" role="status" aria-label="Pending panels">
      {pend.map((p) => (
        <div key={p.window} className="mw-pending-row">
          <span className="mw-attn mw-attn-request">◆</span>
          <span>
            {p.owner.replace(/^pkg:/, '')}: {p.title || p.window} wants to show
          </span>
          <button type="button" onClick={() => placePanel(p.window, 'show')}>
            Show
          </button>
          <button type="button" onClick={() => accept(p.owner, true)}>
            Always for this package
          </button>
          <button
            type="button"
            onClick={() => {
              notNow.add(`${session}\u0000${p.window}`);
              bump((n) => n + 1);
            }}
          >
            Not now
          </button>
        </div>
      ))}
    </div>
  );
}
