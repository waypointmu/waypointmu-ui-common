// A world's GMCP+ screens around the player's own output and input line. The text is one element
// that is never remounted, hidden or covered by a package: it is placed over the screen's textport,
// or where the player's settings put it. Only a widget the player floats may lie over it.
import { can } from '../lib/caps';
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointer, type ReactNode } from 'react';
import { GpScreenView, type GpModel, type GpWidget, type GpZone } from '../../packages/model-view/src/gplus';
import { useSessions, useSettings, useUi } from '../state/stores';
import { activate, arrange, isAlone, isHidden, placeKey, undoRemove, useGplus, type WorldScreens } from './store';
import { DockSlot } from './dockSlot';
import { BarSlot } from './barSlot';
import { createPortal } from 'react-dom';
import { dockSize, groups, inTextport, indexAt, playerPlaces, snap, textMinimum, textPlacement, tooSmall, zoneAt, type Box } from './geometry';
import { inputPixels } from '../lib/inputsize';
import { worldKey } from '../lib/worldkey';
import { WidgetBox } from './WidgetBox';
import { Viewscreen } from './Viewscreen';
import { useShape } from './shape';
import { parts } from '../parts';
import { LayoutButton, WidgetsChoice } from './LayoutPanel';
import { useWidgetSpace, useWidgetsOwned } from '../widgets/owned';
import { useContext } from 'react';
import '../../packages/model-view/src/model.css';
import '../../packages/model-view/src/gplus/gplus.css';
import './gplus.css';


function useSize(el: HTMLElement | null): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!el) return undefined;
    const measure = (): void => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, [el]);
  return size;
}

/** How high the input area of the text is now (it grows as the player types or drags it). */
function useInputHeight(text: HTMLElement | null): number {
  const [height, setHeight] = useState(0);
  const measure = useCallback(() => {
    const h = text?.querySelector<HTMLElement>('.inputdock')?.offsetHeight ?? 0;
    setHeight((x) => (x === h ? x : h));
  }, [text]);
  useLayoutEffect(measure);
  useEffect(() => {
    const dock = text?.querySelector<HTMLElement>('.inputdock');
    if (!dock || typeof ResizeObserver === 'undefined') return undefined;
    const o = new ResizeObserver(measure);
    o.observe(dock);
    return () => o.disconnect();
  });
  return height;
}

/** The element a shown screen keeps for the input line, if it has one that is laid out. */
function useInputLine(stage: HTMLElement | null, on: boolean): HTMLElement | null {
  const [line, setLine] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!stage || !on) {
      setLine(null);
      return undefined;
    }
    const find = (): void => setLine(stage.querySelector<HTMLElement>('[data-wpmu-inputline]'));
    find();
    const o = new MutationObserver(find);
    o.observe(stage, { childList: true, subtree: true });
    return () => o.disconnect();
  }, [stage, on]);
  return line;
}

/** Where the textport element lies within the frame. While one textport gives way to another the
 * last place is kept, so the text does not jump to full size and back; null with no screens. */
function useRect(frame: HTMLElement | null, port: HTMLElement | null, on: boolean): Box | null {
  const [rect, setRect] = useState<Box | null>(null);
  const measure = useCallback(() => {
    if (!on) {
      setRect((r) => (r ? null : r));
      return;
    }
    if (!frame || !port || !port.isConnected) return;
    const f = frame.getBoundingClientRect();
    const p = port.getBoundingClientRect();
    const next = { x: Math.round(p.left - f.left), y: Math.round(p.top - f.top), w: Math.round(p.width), h: Math.round(p.height) };
    if (next.w <= 0 || next.h <= 0) return;
    setRect((r) => (r && r.x === next.x && r.y === next.y && r.w === next.w && r.h === next.h ? r : next));
  }, [frame, port, on]);
  // after every render (a model may move it), and when it or the frame changes size
  useLayoutEffect(measure);
  useEffect(() => {
    if (!frame || !port || typeof ResizeObserver === 'undefined') return undefined;
    const o = new ResizeObserver(measure);
    o.observe(frame);
    o.observe(port);
    // fonts and pictures settle after the first layout
    const t = setTimeout(measure, 200);
    return () => {
      o.disconnect();
      clearTimeout(t);
    };
  }, [frame, port, measure]);
  return rect;
}

function useKeys(session: string, on: boolean, stage: HTMLElement | null): void {
  const hideKey = useSettings((s) => s.settings.gplusOffKey || 'F4');
  useEffect(() => {
    if (!on) return undefined;
    const keys = (e: KeyboardEvent): void => {
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
      const st = useGplus.getState();
      if (plain && e.key === hideKey) {
        if (st.by[session]?.model.presentation === 'text') return;
        st.toggleHidden(session);
      } else {
        if (isHidden(st, session)) return;
        // a control's letter: Alt+Shift+letter from anywhere, the letter alone while in the layout
        const letter = /^Key([A-Z])$/.exec(e.code)?.[1] ?? /^Digit(\d)$/.exec(e.code)?.[1];
        if (!letter) return;
        const t = e.target as HTMLElement;
        const inLayout = !!stage?.contains(t) && !t.closest('input,textarea,select,[role="application"],[role="menu"]');
        const chord = e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey;
        if (!(chord || (inLayout && plain))) return;
        void useUi.getState().engine?.gplusKey(session, letter.toLowerCase()).catch(() => undefined);
      }
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', keys, true);
    return () => window.removeEventListener('keydown', keys, true);
  }, [session, on, stage, hideKey]);
}

/** Tells the engine whether the player sees the screen or widgets (gnext.shown): a package must not act on
 * what a hidden screen was left showing. Only changes are sent, and "not seen" when this frame goes. */
function useShown(session: string, seen: boolean): void {
  const engine = useUi((s) => s.engine);
  useEffect(() => {
    void engine?.gplusShown?.(session, seen)?.catch(() => undefined);
  }, [engine, session, seen]);
  useEffect(
    () => () => {
      void useUi.getState().engine?.gplusShown?.(session, false)?.catch(() => undefined);
    },
    [session],
  );
}

function Offer({ session, model }: { session: string; model: GpModel }) {
  const off = useSettings((s) => s.settings.gplusNoOffers);
  const n = model.notices?.[0];
  if (off || !n) return null;
  return (
    <span className="gpf-offer" role="status">
      <span>New widget here: {n.name}</span>
      <button type="button" onClick={() => void arrange(session, { op: 'choose', id: n.id }).then(() => (model.presentation === 'widgets' ? undefined : arrange(session, { op: 'view', value: 'widgets' })))}>
        Add
      </button>
      <button type="button" onClick={() => void arrange(session, { op: 'dismiss', id: n.id })}>
        Not now
      </button>
      <button type="button" onClick={() => void arrange(session, { op: 'never', id: n.id, on: true })}>
        Never
      </button>
    </span>
  );
}

/** "Removed <name> — Undo", in the client's bar for a while; it stays while pointed at or focused. */
function UndoNotice({ session, model }: { session: string; model: GpModel }) {
  const r = useGplus((s) => s.removed[session]);
  const [held, setHeld] = useState(false);
  const here = !!r && r.place === placeKey(model);
  useEffect(() => {
    if (!r || held) return undefined;
    const t = setTimeout(() => useGplus.getState().setRemoved(session), UNDO_MS);
    return () => clearTimeout(t);
  }, [r, held, session]);
  useEffect(() => setHeld(false), [r]);
  if (!r || !here) return null;
  return (
    <span
      className="gpf-offer gpf-undo"
      role="status"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span>Removed {r.w.name} —</span>
      <button type="button" onClick={() => void undoRemove(session)}>
        Undo
      </button>
    </span>
  );
}

/** Whether the widget container (snap regions) holds the view. A phone's or tablet's sheet also owns
 * the model windows, but it draws no package widgets and pins no input line: those stay the screen's. */
function useContainerOwns(): boolean {
  const space = useWidgetSpace((s) => s.on);
  return useWidgetsOwned() && space;
}

const UNDO_MS = 12_000;

/** "Immersive View | Widgets | Text Only": what is seen now is pressed. Text Only is what the hide
 * key does (or the place's text view); in the widgets view, Widgets opens the list of them. */
function ViewSwitch({ session, model }: { session: string; model: GpModel }) {
  const hidden = useGplus((s) => isHidden(s, session));
  const hideKey = useSettings((s) => s.settings.gplusOffKey || 'F4');
  const textView = model.presentation === 'text';
  const textOnly = textView || hidden;
  const what = model.presentation === 'widgets' ? 'widgets' : 'screen';
  const offered = (v: 'immersive' | 'widgets'): boolean => model.presentation === v || !!model.available?.includes(v);
  const show = (v: 'immersive' | 'widgets'): void => {
    if (!offered(v)) return;
    // the store's own flag: a hide from before the text view must not survive it
    if (useGplus.getState().hidden[session]) useGplus.getState().toggleHidden(session);
    if (model.presentation !== v) void arrange(session, { op: 'view', value: v });
  };
  return (
    <span className="gpf-switch" role="group" aria-label="View">
      {/* aria-disabled, not disabled: the reason stays reachable by pointer and keyboard */}
      {can('immersiveScreens') && <button
        type="button"
        aria-pressed={!textOnly && model.presentation === 'immersive'}
        aria-disabled={offered('immersive') ? undefined : true}
        title={offered('immersive') ? 'Show the game’s immersive screen' : 'This game offers no immersive screen here'}
        onClick={() => show('immersive')}
      >
        Immersive View
      </button>}
      <WidgetsChoice session={session} model={model} active={!textOnly && model.presentation === 'widgets'} offered={offered('widgets')} select={() => show('widgets')} />
      <button
        type="button"
        aria-pressed={textOnly}
        title={textView ? 'Only the game text is shown here' : hidden ? `Only the game text is shown (${hideKey} brings the ${what} back)` : `Hide the ${what} (${hideKey})`}
        onClick={() => {
          if (!textOnly) useGplus.getState().toggleHidden(session);
        }}
      >
        Text Only
      </button>
    </span>
  );
}

function Bar({ session, model }: { session: string; model: GpModel }) {
  // in the desktop window the header's Layout button holds all of this
  const owned = useContainerOwns();
  const nav = model.nav ?? [];
  // the view buttons switch immersive screens: the widgets view has nothing for them to change
  const tabs = model.presentation === 'immersive' && nav.length > 1;
  return (
    <div className="gpf-bar" role="toolbar" aria-label="Layout controls">
      <span className="gpf-space" />
      {tabs && (
        <nav className="gpf-nav" aria-label="Views">
          {nav.map((v) => (
            <button
              key={`${v.package}/${v.name}`}
              type="button"
              aria-pressed={v.active}
              onClick={() => void arrange(session, { op: 'show', value: v.package, view: v.name })}
            >
              {v.title || v.name}
            </button>
          ))}
        </nav>
      )}
      <UndoNotice session={session} model={model} />
      <Offer session={session} model={model} />
      <ViewSwitch session={session} model={model} />
      {!owned && <LayoutButton session={session} model={model} />}
    </div>
  );
}

/** The panel list of the text view (SPEC.3 3.2.8): titles, and what the game serves for them. */
function Panels({ model }: { model: GpModel }) {
  const panels = model.panels ?? [];
  if (panels.length === 0) return null;
  const lines = (v: unknown, depth = 0): string[] => {
    if (v === null || typeof v !== 'object') return v === undefined ? [] : [String(v)];
    return Object.entries(v as Record<string, unknown>)
      .slice(0, 40)
      .flatMap(([k, x]) => (x !== null && typeof x === 'object' && depth < 2 ? [k, ...lines(x, depth + 1).map((l) => `  ${l}`)] : [`${k}: ${String(x)}`]));
  };
  return (
    <aside className="gpf-panels" aria-label="Panels">
      {panels.map((p) => (
        <details key={`${p.package}/${p.id}`}>
          <summary>{p.title || p.id}</summary>
          {p.unavailable ? <p className="gp-why">{p.unavailable}</p> : <pre>{lines(p.data).join('\n')}</pre>}
        </details>
      ))}
    </aside>
  );
}

interface Drag {
  w: GpWidget;
  zone: GpZone;
  x: number;
  y: number;
  /** The pointer, for the chip that follows it. */
  px: number;
  py: number;
}

function Stage({
  session,
  screens,
  size,
  port,
  setPort,
  setStage,
}: {
  session: string;
  screens: WorldScreens;
  size: { w: number; h: number };
  port: HTMLElement | null;
  setPort: (el: HTMLElement | null) => void;
  setStage: (el: HTMLElement | null) => void;
}) {
  const { model, frames } = screens;
  const settings = useSettings((s) => s.settings);
  const away = useGplus((s) => isHidden(s, session));
  const gameEvent = useGplus((s) => s.gameEvent[session]);
  const [dragging, setDragging] = useState<Drag | null>(null);
  const [small, setSmall] = useState('');
  const area = useRef<HTMLDivElement>(null);

  // a small or upright window (web only): no immersive screens and no docks. The engine shows such
  // a place's widgets without changing what the player chose.
  const shape = useShape(can('adaptiveLayout'));
  const compact = shape !== 'wide';
  const { CompactWidgets } = parts();
  const engine = useUi((s) => s.engine);
  useEffect(() => {
    // an app without immersive screens has the engine treat its window as a small one for this
    void engine?.gplusCompact?.(compact || !can('immersiveScreens'))?.catch(() => undefined);
  }, [engine, compact]);

  // what the player hid stays mounted, unseen, so that it comes back as it was
  // in the desktop window the widgets are the widget container's (src/widgets), in the player's snap regions
  const owned = useContainerOwns();
  const alone = useGplus((s) => isAlone(s, session));
  const widgets = owned || alone || model.presentation === 'text' ? [] : (model.widgets ?? []).filter((w) => !w.window);
  const dock = (z: GpZone): GpWidget[][] => (compact ? [] : groups(widgets, z));
  const [left, right, top, bottom] = [dock('left'), dock('right'), dock('top'), dock('bottom')];
  const floats = dock('float');

  // what the game text may not be made smaller than: no screen, dock or package takes from it
  const world = useSessions((s) => {
    const info = s.sessions[session];
    return info ? worldKey(info) : session;
  });
  const cell = settings.fontSize * 0.6;
  const lineHeight = Math.round(settings.fontSize * 1.4);
  const slot = useContext(BarSlot);
  const room = { w: size.w, h: Math.max(0, size.h - (slot === undefined ? BAR : 0)) };
  const bar = compact ? null : <Bar session={session} model={model} />;
  const chosen = textMinimum(settings, room, inputPixels(settings, world), lineHeight, cell);
  // a screen's script may raise the text: it gets most of the window, the screen stays in reach
  const raised = !!model.textport.expanded && !away;
  const least = compact
    ? { w: 0, h: 0 }
    : raised
    ? { w: Math.max(chosen.w, Math.round(room.w * 0.7)), h: Math.max(chosen.h, Math.round(room.h * 0.72)) }
    : chosen;
  const nTop = top.length ? 1 : 0;
  const nBottom = bottom.length ? 1 : 0;
  const spareH = (room.h - least.h) / Math.max(1, nTop + nBottom);
  const spareW = (room.w - least.w) / Math.max(1, (left.length ? 1 : 0) + (right.length ? 1 : 0));

  const screenList = model.presentation !== 'immersive' || compact ? [] : (model.screens ?? []);
  const screenKey = screenList.map((s) => `${s.package}/${s.view}`).join(',');
  // the text goes where the screen places its textport, unless the player says otherwise or the
  // textport is too small to hold it (SPEC.3 3.2.13 rule 3)
  const ownPort = screenList.length > 0 && !model.textport.supplied && !playerPlaces(settings) && small !== screenKey;
  useLayoutEffect(() => {
    if (!ownPort || away || !port?.hasAttribute('data-gp-textport') || size.w < 700 || size.h < 400) return;
    const r = port.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && tooSmall(r.width, r.height)) setSmall(screenKey);
  }, [ownPort, away, port, size.w, size.h, screenKey, screens]);
  useEffect(() => setSmall(''), [size.w, size.h]);

  const startDrag = (w: GpWidget, e: ReactPointer): void => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return;
    const box = area.current?.getBoundingClientRect();
    const own = (e.currentTarget.closest('[data-widget]') as HTMLElement | null)?.getBoundingClientRect();
    if (!box || !own) return;
    e.preventDefault();
    const grab = { x: e.clientX - own.left, y: e.clientY - own.top };
    const from = { x: e.clientX, y: e.clientY };
    let moved = false;
    let last: Drag | null = null;
    // Ctrl or Alt (Option) held: it floats where it is let go, whatever edge it is near
    const place = (m: { clientX: number; clientY: number; ctrlKey: boolean; altKey: boolean }): Drag => {
      const zone = m.ctrlKey || m.altKey ? 'float' : zoneAt({ x: box.left, y: box.top, w: box.width, h: box.height }, m.clientX, m.clientY);
      return {
        w,
        zone,
        x: zone === 'float' ? snap(m.clientX - box.left - grab.x) : m.clientX,
        y: zone === 'float' ? snap(m.clientY - box.top - grab.y) : m.clientY,
        px: m.clientX,
        py: m.clientY,
      };
    };
    const move = (m: PointerEvent): void => {
      moved ||= Math.abs(m.clientX - from.x) + Math.abs(m.clientY - from.y) > 4;
      if (!moved) return;
      last = place(m);
      setDragging(last);
    };
    const up = (u: PointerEvent): void => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      setDragging(null);
      if (!last) return;
      last = place(u); // the keys held as it is let go
      let index: number | undefined;
      if (last.zone !== 'float') {
        const vertical = last.zone === 'left' || last.zone === 'right';
        const middles = Array.from(area.current?.querySelectorAll<HTMLElement>(`[data-widget][data-zone="${last.zone}"]`) ?? [])
          .filter((el) => el.dataset.widget !== w.id)
          .map((el) => {
            const r = el.getBoundingClientRect();
            return vertical ? r.top + r.height / 2 : r.left + r.width / 2;
          });
        index = indexAt(middles, vertical ? last.y : last.x);
      }
      const tab = w.tab ? arrange(session, { op: 'options', id: w.id, tab: '' }) : Promise.resolve();
      const at = last;
      void tab.then(() =>
        arrange(session, { op: 'move', id: w.id, zone: at.zone, x: at.zone === 'float' ? at.x : 0, y: at.zone === 'float' ? at.y : 0, index }),
      );
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
  };

  const place = textPlacement(settings, size.w, cell, model.textport.side);
  const box = (g: GpWidget[], style?: CSSProperties, within?: number): ReactNode => (
    <WidgetBox key={g.map((w) => w.id).join('+')} session={session} group={g} others={widgets} drag={startDrag} style={style} room={within} />
  );
  const zone = (z: 'left' | 'right' | 'top' | 'bottom', list: ReturnType<typeof dock>): ReactNode => {
    if (list.length === 0) return null;
    const side = z === 'left' || z === 'right';
    const thick = dockSize(list, z, side ? size.w : size.h, side ? spareW : spareH);
    return (
      <div className={`gpf-zone gpf-${z}`} style={side ? { width: thick } : { height: thick }}>
        {list.map((g) => box(g))}
      </div>
    );
  };

  const screenViews = screenList.map((s) => (
    <GpScreenView
      key={`${s.region}:${s.package}/${s.view}`}
      screen={s}
      frames={frames}
      gameEvent={gameEvent}
      activate={(e) => activate(session, e)}
      textport={ownPort && !away ? setPort : noPort}
      surface={(p) => <Viewscreen session={session} {...p} />}
    />
  ));
  const textSlot = <div className="gpf-textslot" data-gp-textport="" ref={away ? noPort : setPort} />;

  let center: ReactNode;
  if (screenViews.length === 0) {
    center = (
      <>
        <div className="gpf-textrow">
          {textSlot}
          {model.presentation === 'text' && <Panels model={model} />}
        </div>
      </>
    );
  } else if (ownPort) {
    center = <div className="gpf-screens">{screenViews}</div>;
  } else {
    const beside = place.side !== 'stacked';
    const share = `${Math.round((raised ? 0.75 : place.share) * 100)}%`;
    const text = (
      <div
        className="gpf-share"
        style={
          beside
            ? { width: share, maxWidth: raised ? undefined : place.maxCols * cell + 32, minWidth: least.w }
            : { height: share, minHeight: least.h }
        }
      >
        {textSlot}
      </div>
    );
    const rest = <div className="gpf-screens">{screenViews}</div>;
    center = (
      <div className={`gpf-split ${beside ? 'gpf-beside' : 'gpf-stacked'}`}>
        {place.side === 'left' ? (
          <Fragment>
            {text}
            {rest}
          </Fragment>
        ) : (
          <Fragment>
            {rest}
            {text}
          </Fragment>
        )}
      </div>
    );
  }

  return (
    <div className="gpf-stage" ref={setStage}>
      {slot === undefined ? bar : slot && bar && createPortal(bar, slot)}
      <div className={`gpf-area${away ? ' gpf-away' : ''}`} ref={area}>
        {zone('top', top)}
        <div className="gpf-middle" style={{ minHeight: least.h }}>
          {zone('left', left)}
          <div className="gpf-center" style={{ minWidth: least.w }}>
            {center}
          </div>
          {zone('right', right)}
        </div>
        {zone('bottom', bottom)}
        {shape !== 'wide' && widgets.length > 0 && CompactWidgets && <CompactWidgets session={session} model={model} widgets={widgets} shape={shape} hidden={away} />}
        {floats.map((g) => {
          const w = g[0]!;
          // shown inside the area however small the window is; the choice is not rewritten
          const x = Math.min(w.x ?? 0, Math.max(0, size.w - 120));
          const y = Math.min(w.y ?? 0, Math.max(0, size.h - 80));
          return box(g, { left: x, top: y }, room.h);
        })}
        {away && <div className="gpf-awayslot" data-gp-textport="" ref={setPort} />}
        {dragging && (
          <div
            className={`gpf-drop gpf-drop-${dragging.zone}`}
            style={dragging.zone === 'float' ? { left: dragging.x, top: dragging.y, width: dragging.w.w || 264, height: dragging.w.h || 176 } : undefined}
            aria-hidden="true"
          />
        )}
        {dragging && (
          <div className="gpf-chip" style={{ left: dragging.px + 10, top: dragging.py + 10 }} aria-hidden="true">
            {dragging.w.name || dragging.w.id}
          </div>
        )}
      </div>
    </div>
  );
}

const noPort = (): void => undefined;

/** the control bar's height */
const BAR = 31;

export function GplusFrame({ session, children }: { session: string; children: ReactNode }) {
  const screens = useGplus((s) => s.by[session]);
  // the widget container pins the input bar itself; without one a screen's input goes under the screen
  const owned = useContainerOwns();
  const pinned = useContext(DockSlot);
  const away = useGplus((s) => isHidden(s, session));
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const [port, setPort] = useState<HTMLElement | null>(null);
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  const size = useSize(body);
  const found = useRect(body, port, !!screens);
  const settings = useSettings((s) => s.settings);
  const [textEl, setText] = useState<HTMLDivElement | null>(null);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const line = useInputLine(stage, !!screens && !away);
  const input = useInputHeight(textEl);
  useKeys(session, !!screens, stage);
  useShown(session, !!screens && !away && screens.model.presentation !== 'text');

  // the text moves smoothly between states, and only then. Decided while rendering, so
  // that its first new place is already animated.
  const raised = !!screens?.model.textport.expanded;
  const state = `${session}:${away}:${raised}`;
  // a screen may say how fast; the player's reduced-motion setting still wins (gplus.css)
  const motion = raised && !away ? screens?.model.textport.expand : screens?.model.textport.shrink;
  const ms = motion ? Math.max(0, Math.min(1000, motion.ms)) : 300;
  const [seen, setSeen] = useState(state);
  const [moving, setMoving] = useState(false);
  if (seen !== state) {
    setSeen(state);
    setMoving(seen.startsWith(`${session}:`));
  }
  useEffect(() => {
    if (!moving) return undefined;
    const t = setTimeout(() => setMoving(false), ms + 60);
    return () => clearTimeout(t);
  }, [moving, state, ms]);

  // the bar takes room from the frame only when the frame draws it itself
  const barHeight = useContext(BarSlot) === undefined ? BAR : 0;
  // in a screen's own textport the text is that rectangle, grown only as the player asks
  const rect =
    found && port?.classList.contains('gp-textport')
      ? inTextport(found, settings, size.h - barHeight, input, Math.round(settings.fontSize * 1.4), raised, barHeight, size.w)
      : found;
  const placed = !!screens && !!rect && rect.w > 0 && rect.h > 0;
  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- pointer or key handling delegated to a container whose focusable children carry the semantics; there is a keyboard route (Esc, arrows) for every action here
    <div
      className={`gpf${screens ? ' gpf-on' : ''}`}
      // a click anywhere in a screen or widget leaves the keyboard where the player types
      onMouseDown={(e) => {
        const t = e.target as Element;
        if (!screens || t.closest('.gpf-text,.gpf-dock')) return;
        if (t.closest('input:not([type="checkbox"]),select,textarea,[role="application"],[role="menu"],[role="dialog"]')) return;
        e.preventDefault();
      }}
      // a slider needs the focus while it is dragged; it goes back when it is let go
      onPointerUp={(e) => {
        if ((e.target as Element).closest('.gpf-stage input[type="range"]')) {
          document.querySelector<HTMLElement>('.inputline textarea, .editor-pane .cm-content')?.focus();
        }
      }}
    >
      {/* a screen's own key for leaving it does what the hide key does; the bar's button brings it back */}
      <div
        ref={setBody}
        className="gpf-body"
        onClick={(e) => {
          if ((e.target as Element).closest('[data-wpmu-action="hide-screen"]')) useGplus.getState().toggleHidden(session);
        }}
      >
        {screens && <Stage session={session} screens={screens} size={size} port={port} setPort={setPort} setStage={setStage} />}
        <div
          ref={setText}
          className={`gpf-text${placed ? ' gpf-placed' : ''}${moving ? ' gpf-moving' : ''}${placed && raised && !away ? ' gpf-raised' : ''}`}
          style={placed ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h, transitionDuration: moving ? `${ms}ms` : undefined } : undefined}
        >
          {/* a screen may mark where the input line goes (its page had a command line of its own): there is
              still only the one, moved as it is; with the screen hidden it goes back */}
          <DockSlot.Provider value={line ?? (owned ? pinned : screens ? dock : null)}>{children}</DockSlot.Provider>
        </div>
        {/* raised text lies over the screen and its controls: the way back is the client's, so no screen can strand it */}
        {placed && raised && !away && (
          <button
            type="button"
            className="gpf-shrink"
            style={{ left: rect.x + rect.w, top: rect.y }}
            onClick={() => void arrange(session, { op: 'shrink' })}
          >
            Shrink text
          </button>
        )}
      </div>
      {/* the input line while a package screen is shown: the window's full width, below the screen */}
      <div ref={setDock} className="gpf-dock" />
    </div>
  );
}
