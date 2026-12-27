// The corner "Layout" button: the view of this place, the widgets offered here, pins and styles.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GpModel, GpPresentation } from '../../packages/model-view/src/gplus';
import type { GplusWidgetInfo } from '../api/gplus';
import { useUi } from '../state/stores';
import { arrange } from './store';
import { followUserWidgets, setImmersive, switchWidget, titleOf, useUserWidgets } from '../widgets/userWidgets';
import { useWidgetList } from '../widgets/widgetList';

const VIEWS: [GpPresentation, string][] = [
  ['immersive', 'Immersive screen'],
  ['widgets', 'Widgets'],
  ['text', 'Text only'],
];

/** The widgets offered at this place, read again when the model changes. */
function useCatalogue(session: string, rev: number): [GplusWidgetInfo[], () => void] {
  const engine = useUi((s) => s.engine);
  const [list, setList] = useState<GplusWidgetInfo[]>([]);
  const read = useCallback(() => {
    void engine
      ?.gplusCatalogue(session)
      .then(setList)
      .catch(() => setList([]));
  }, [engine, session]);
  useEffect(read, [read, rev]);
  return [list, read];
}

const toggleWidget = (w: GplusWidgetInfo, on: boolean) => ({ op: on ? ('choose' as const) : ('remove' as const), id: w.id });

/** `embedded`: a section of the header's Layout menu, which closes itself. */
export function Panel({ session, model, close, embedded }: { session: string; model: GpModel; close: () => void; embedded?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [kind, setKind] = useState(false);
  const [list, read] = useCatalogue(session, model.rev);
  useEffect(() => {
    if (embedded) return () => void arrange(session, { op: 'editKind', on: false });
    ref.current?.querySelector<HTMLElement>('input,button')?.focus();
    const away = (e: PointerEvent): void => {
      const t = e.target as Element;
      if (!ref.current?.contains(t) && !t.closest('.gpf-layout-button')) close();
    };
    document.addEventListener('pointerdown', away, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      void arrange(session, { op: 'editKind', on: false });
    };
  }, [close, session, embedded]);

  const groups = new Map<string, GplusWidgetInfo[]>();
  for (const w of list) groups.set(w.group ?? '', [...(groups.get(w.group ?? '') ?? []), w]);
  const op = (o: Parameters<typeof arrange>[1]): void => void arrange(session, o).then(read);
  const where = model.place.label || model.place.id || model.place.kind || 'here';

  return (
    <div
      className={embedded ? 'gpf-panel gpf-panel-embedded' : 'gpf-panel'}
      role={embedded ? 'group' : 'dialog'}
      aria-label={embedded ? 'Game widgets and views' : 'Layout'}
      ref={ref}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        e.preventDefault();
        close();
      }}
    >
      <fieldset>
        <legend>View of {where}</legend>
        {VIEWS.map(([v, label]) => (
          <label key={v}>
            <input
              type="radio"
              name={`gp-view-${session}`}
              checked={model.presentation === v}
              disabled={!model.available?.includes(v)}
              onChange={() => op({ op: 'view', value: v })}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {model.place.kind && model.place.id && (
        <label className="gpf-kind">
          <input
            type="checkbox"
            checked={kind}
            onChange={(e) => {
              setKind(e.target.checked);
              op({ op: 'editKind', on: e.target.checked });
            }}
          />
          Apply changes to every {model.place.kind}
        </label>
      )}
      <div className="gpf-widgets">
        {list.length === 0 && <p className="gp-why">No widgets are offered here.</p>}
        {[...groups].map(([group, ws]) => (
          <fieldset key={group}>
            <legend>{group || 'Widgets'}</legend>
            {ws.map((w) => (
              <div key={w.id} className="gpf-row">
                <label>
                  <input type="checkbox" checked={w.chosen} onChange={(e) => op(toggleWidget(w, e.target.checked))} />
                  {w.name}
                </label>
                {(w.styles?.length ?? 0) > 1 && (
                  <select aria-label={`Style of ${w.name}`} value={w.style} onChange={(e) => op({ op: 'style', id: w.id, value: e.target.value })}>
                    {w.styles!.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
                <button type="button" aria-pressed={!!w.pinned} aria-label={`Keep ${w.name} at every place`} onClick={() => op({ op: 'pin', id: w.id, on: !w.pinned })}>
                  Pin
                </button>
              </div>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="gpf-actions">
        <button type="button" onClick={() => op({ op: 'reset' })}>
          Reset this place
        </button>
        <button
          type="button"
          onClick={() => {
            close();
            useUi.getState().openDialog('gplus');
          }}
        >
          Layout Settings...
        </button>
      </div>
    </div>
  );
}

export function LayoutButton({ session, model }: { session: string; model: GpModel }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const offers = model.notices?.length ?? 0;
  return (
    <span className="gpf-layout">
      <button type="button" className="gpf-layout-button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Layout
        {offers > 0 && <span className="gpf-dot" role="img" aria-label={`${offers} new ${offers === 1 ? 'widget' : 'widgets'}`} />}
      </button>
      {open && <Panel session={session} model={model} close={close} />}
    </span>
  );
}

function PickerList({ session, model, close, at }: { session: string; model: GpModel; close: () => void; at: { top: number; right: number } }) {
  const [list, read] = useCatalogue(session, model.rev);
  const ref = useRef<HTMLDivElement>(null);
  // the player's own widgets (Chat, Room, Vitals, Map, whatever is installed) are switched here too:
  // the widgets view shows them beside the game's
  const mine = useUserWidgets((s) => s.by[session]?.widgets) ?? [];
  useEffect(() => followUserWidgets(session), [session]);
  const keeps = useUserWidgets((s) => !!s.by[session]?.keepsImmersive); // a host without the choice shows none
  useEffect(() => {
    const away = (e: PointerEvent): void => {
      const t = e.target as Element;
      if (!ref.current?.contains(t) && !t.closest('.gpf-picker-button')) close();
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [close]);
  // closed, the keyboard goes back to where it was (the input line)
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    const own = ref.current;
    return () => {
      if (own?.contains(document.activeElement) || document.activeElement === document.body) was?.focus();
    };
  }, []);
  // the keyboard goes to the first box once the list has arrived
  const immersive = model.presentation === 'immersive';
  const offered = immersive ? [] : list; // the game's own screen lays its widgets out itself
  const filled = offered.length > 0 || mine.length > 0;
  useEffect(() => {
    if (filled) ref.current?.querySelector('input')?.focus();
  }, [filled]);
  return (
    <div className="gpf-panel gpf-picker" role="dialog" aria-label="Widgets shown here" style={at} ref={ref}>
      {!filled && <p className="gp-why">No widgets are offered here.</p>}
      {offered.map((w) => (
        <label key={w.id}>
          <input type="checkbox" checked={w.chosen} onChange={(e) => void arrange(session, toggleWidget(w, e.target.checked)).then(read)} />
          {w.name}
        </label>
      ))}
      {offered.length > 0 && mine.length > 0 && <hr />}
      {mine.map((w) => (
        <div key={`own:${w.id}`} className="gpf-own">
          <label title={w.missing || undefined}>
            <input type="checkbox" checked={w.enabled} disabled={!!w.missing && !w.enabled} onChange={(e) => void switchWidget(session, w.id, e.target.checked, false)} />
            {titleOf(w)}
          </label>
          {keeps && <select
            aria-label={`Also show ${titleOf(w)} in Immersive View`}
            title="Also show in Immersive View"
            value={w.immersive ?? ''}
            disabled={!!w.missing && !w.enabled}
            onChange={(e) => void setImmersive(session, w.id, e.target.value as '' | 'dock' | 'float')}
          >
            <option value="">Immersive: off</option>
            <option value="dock">Immersive: docked</option>
            <option value="float">Immersive: floating</option>
          </select>}
        </div>
      ))}
      <button
        type="button"
        onClick={() => {
          close();
          useUi.getState().openDialog('widget-manager');
        }}
      >
        Widget Manager...
      </button>
    </div>
  );
}

/** The view switch's "Widgets": a plain button that goes to the widgets view and, in it, "Widgets ▾"
 * opening the list. One element in both, so the keyboard stays on it. */
export function WidgetsChoice({ session, model, active, offered, select }: { session: string; model: GpModel; active: boolean; offered: boolean; select: () => void }) {
  const [at, setAt] = useState<{ top: number; right: number }>();
  const close = useCallback(() => setAt(undefined), []);
  // the list is offered in the widgets view and beside the game's own screen
  const immersive = model.presentation === 'immersive';
  const listed = active || immersive;
  const button = useRef<HTMLButtonElement>(null);
  const openList = useCallback(() => {
    const r = button.current?.getBoundingClientRect();
    if (r) setAt({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) });
  }, []);
  useEffect(() => {
    if (!listed) close();
  }, [listed, close]);
  // the toolbar's Widgets button opens this list while there is a view switch to hang it on
  useEffect(() => (listed ? useWidgetList.getState().offer(openList) : undefined), [listed, openList]);
  return (
    <>
      <button
        ref={button}
        type="button"
        className="gpf-picker-button"
        aria-pressed={active}
        aria-disabled={offered ? undefined : true}
        aria-haspopup={active ? 'dialog' : undefined}
        aria-expanded={active ? !!at : undefined}
        title={active ? 'Choose the widgets shown' : offered ? 'Show widgets' : 'No widgets are offered here'}
        onClick={(e) => {
          if (!active) return select();
          const r = e.currentTarget.getBoundingClientRect();
          setAt(at ? undefined : { top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) });
        }}
      >
        Widgets
        {/* always takes its room: the switch must not move between views */}
        {!immersive && (
          <span aria-hidden="true" style={active ? undefined : { visibility: 'hidden' }}>
            {' ▾'}
          </span>
        )}
      </button>
      {immersive && (
        <button
          type="button"
          className="gpf-picker-button"
          aria-label="Widgets in Immersive View"
          aria-haspopup="dialog"
          aria-expanded={!!at}
          onClick={() => (at ? close() : openList())}
        >
          ▾
        </button>
      )}
      {/* out of the bar: the text region around it may be narrow and clips */}
      {listed && at && createPortal(<PickerList session={session} model={model} close={close} at={at} />, document.body)}
    </>
  );
}
