// The places the shell lays out for scripts (wpmu.ui.slot, wpmu.ui.bar): a row of buttons above or
// below the input line, small items in the status bar and the top bar. A slot with nothing in it
// draws nothing and takes no room. A click goes to the engine as the player's own act and never
// takes the keyboard focus from the input line.
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { SLOT_TREE, type SlotEntry, type SlotNode } from '../api/types';
import { useUi } from '../state/stores';
import { useSlotEntries, useSlots } from './store';
import { useOverlays } from '../surfaces/store';
import { CanvasItem } from '../surfaces/CanvasItem';
import { RichEntry, isRich } from './RichRow';
import { iconNode } from './icons';
import './slots.css';

type Bindings = Record<string, string | number | boolean> | undefined;

/** {name} in text is replaced by the binding of that name ("" when there is none). */
export function bound(text: string | undefined, b: Bindings): string {
  if (!text) return '';
  return text.replace(/\{([A-Za-z0-9][A-Za-z0-9._-]*)\}/g, (_m, k: string) => (b && k in b ? String(b[k]) : ''));
}

const TONES = new Set(['good', 'warn', 'bad']);
const toneClass = (a: Record<string, string>, b: Bindings): string => {
  const t = bound(a.tone, b);
  return TONES.has(t) ? ` slot-${t}` : '';
};
const num = (v: string | undefined, b: Bindings, d: number): number => {
  const n = Number(bound(v, b));
  return Number.isFinite(n) ? n : d;
};
const px = (v: number): string => `${Math.max(0, Math.min(512, v))}px`;

/** Sends a click on a button of an entry to the engine. */
export function useSlotClick(session: string): (e: SlotEntry, item: string) => void {
  const engine = useUi((s) => s.engine);
  return (e, item) => {
    void engine
      ?.activate(session, { tree: SLOT_TREE, node: '', event: 'click', value: { package: e.package, slot: e.slot || e.target || '', entry: e.id, item } })
      .catch(() => undefined);
  };
}

/** Keeps the focus where it is on a mouse press (the input line), as a toolbar button does. */
const keepFocus = (e: MouseEvent): void => e.preventDefault();

function Node({ n, entry, click }: { n: SlotNode; entry: SlotEntry; click: (e: SlotEntry, item: string) => void }): ReactNode {
  const a = n.a ?? {};
  const b = entry.bindings;
  const kids = (n.c ?? []).map((c, i) => <Node key={i} n={c} entry={entry} click={click} />);
  switch (n.t) {
    case 'hbox':
    case 'vbox':
      return (
        <span className={`slot-${n.t}`} style={{ gap: px(num(a.gap, b, 4)), alignItems: a.align === 'center' ? 'center' : a.align === 'end' ? 'flex-end' : undefined } as CSSProperties}>
          {kids}
        </span>
      );
    case 'label':
      return (
        <span className={`slot-label${toneClass(a, b)}`} title={bound(a.hint, b) || undefined}>
          {bound(a.text ?? n.text, b)}
        </span>
      );
    case 'button': {
      const disabled = bound(a.disabled, b) === 'true';
      const text = bound(a.text ?? n.text, b);
      return (
        <button
          type="button"
          className={`slot-btn${bound(a.primary, b) === 'true' ? ' primary' : ''}${toneClass(a, b)}`}
          disabled={disabled}
          title={bound(a.hint, b) || text}
          onMouseDown={keepFocus}
          onClick={() => click(entry, a.id)}
        >
          {text}
        </button>
      );
    }
    case 'gauge':
    case 'bar': {
      const min = num(a.min, b, 0);
      const max = num(a.max, b, 100);
      const v = Math.max(min, Math.min(max, num(a.value, b, min)));
      const pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
      const text = bound(a.text, b);
      return (
        <span
          className={`slot-gauge${toneClass(a, b)}`}
          role="meter"
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={v}
          aria-label={text || undefined}
          title={bound(a.hint, b) || text || undefined}
          style={a.width ? { width: px(num(a.width, b, 80)) } : undefined}
        >
          <i style={{ width: `${pct}%` }} />
          {text && <em>{text}</em>}
        </span>
      );
    }
    case 'image':
      return <img className="slot-image" src={a.src} alt={bound(a.alt, b)} style={{ width: a.width ? px(num(a.width, b, 16)) : undefined, height: a.height ? px(num(a.height, b, 16)) : undefined }} />;
    case 'spacer':
      return <span className="slot-spacer" style={{ width: a.width ? px(num(a.width, b, 8)) : undefined }} aria-hidden="true" />;
    default:
      return null;
  }
}

/** One entry as it is drawn anywhere: buttons, a layout fragment or a canvas. */
export function Entry({ e, click, session = e.world }: { e: SlotEntry; click: (e: SlotEntry, item: string) => void; session?: string }) {
  if (e.items && isRich(e)) return <RichEntry e={e} click={click} />;
  return (
    <span className="slot-entry" role="group" aria-label={e.title || undefined}>
      {e.title && <span className="slot-title">{e.title}</span>}
      {(e.items ?? []).map((it) => (
        <button
          key={it.id}
          type="button"
          className={`slot-btn${it.primary ? ' primary' : ''}`}
          disabled={it.disabled}
          title={it.hint || it.label}
          onMouseDown={keepFocus}
          onClick={() => click(e, it.id)}
        >
          {it.icon && (
            <span className="slot-icon" aria-hidden="true">
              {iconNode(it.icon)}
            </span>
          )}
          {it.label}
        </button>
      ))}
      {e.layout && <Node n={e.layout} entry={e} click={click} />}
      {e.canvas && <CanvasItem session={session} e={e} click={click} />}
    </span>
  );
}

/**
 * The entries of one slot of a world. `toolbar`: a row of buttons with an accessible name (the
 * action bar); otherwise inline items. Nothing is drawn when the slot is empty (or, for the action
 * bar, when the player turned it off for the world).
 */
export function SlotRow({ session, slot, toolbar = false, label, className = '' }: { session: string; slot: string; toolbar?: boolean; label?: string; className?: string }) {
  const entries = useSlotEntries(session, slot);
  const shown = useSlots((s) => !s.hidden[session]);
  const click = useSlotClick(session);
  const hiddenAll = useOverlays((s) => s.hiddenAll);
  if (!session || entries.length === 0 || (toolbar && !shown) || hiddenAll) return null;
  return (
    <div className={`slot-row slot-${slot.replace('.', '-')}${entries.some(isRich) ? ' has-rich' : ''} ${className}`.trim()} role={toolbar ? 'toolbar' : 'group'} aria-label={label ?? (toolbar ? (slot === 'input.below' ? 'Quick actions below the input line' : 'Quick actions') : slot)}>
      {entries.map((e) => (
        <Entry key={`${e.package}/${e.id}`} e={e} click={click} session={session} />
      ))}
    </div>
  );
}
