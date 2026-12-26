// A row of items with a look of its own: groups, dividers, spacers, roles, hues, an active item, an overflow menu,
// a caption. The shell draws it for any package that asks (see docs/guide/abi/ui-targets.md, "Button rows"); the colours
// are the theme's row tokens only (themes/rows.ts). The quick actions bar is one such package; nothing here knows it.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import type { SlotEntry, SlotItem } from '../api/types';
import { iconNode } from './icons';

/** An entry is drawn as a rich row when it asks for anything the plain row of buttons has no word for. */
export function isRich(e: SlotEntry): boolean {
  if (e.variant || e.caption || e.fill || e.wrap || e.density || e.height) return true;
  return (e.items ?? []).some((i) => i.kind === 'divider' || i.kind === 'spacer' || i.group || i.role || i.hue || i.active || i.menu || i.fold);
}

/** Below these widths (px of the row) labels fold to icons and `fold` items move to the overflow menu. */
export const COMPACT_AT = 640;

export const DENSITY_PX = { compact: 26, normal: 30, comfortable: 38, touch: 44 } as const;
/** The height of a button in px: `height` (22 to 60), else the density's, else normal. */
export function rowHeight(e: Pick<SlotEntry, 'density' | 'height'>): number {
  if (typeof e.height === 'number' && Number.isFinite(e.height)) return Math.max(22, Math.min(60, Math.round(e.height)));
  return DENSITY_PX[e.density ?? 'normal'] ?? DENSITY_PX.normal;
}
export const TIGHT_AT = 420;

export interface Split {
  bar: SlotItem[];
  menu: SlotItem[];
}

/** Roughly the width the buttons need with their labels written out (px at the row's font size). */
export function labelledWidth(items: SlotItem[]): number {
  return items.reduce((w, i) => w + (!i.kind || i.kind === 'button' ? (i.icon ? 20 : 0) + (i.label?.length ?? 0) * 8 + 26 : 14), 0);
}

/** Which items sit on the row and which in the overflow menu for a row of `width` px (0 = not measured: all on the row). */
export function splitItems(items: SlotItem[], width: number): Split {
  const tight = width > 0 && width < TIGHT_AT;
  const bar: SlotItem[] = [];
  const menu: SlotItem[] = [];
  for (const i of items) {
    const isButton = !i.kind || i.kind === 'button';
    if (isButton && (i.menu || (i.fold && tight))) menu.push(i);
    else bar.push(i);
  }
  // dividers and spacers that no longer separate anything go: none first or last, no two in a row
  const out: SlotItem[] = [];
  for (const i of bar) {
    const sep = i.kind === 'divider' || i.kind === 'spacer';
    if (sep && (out.length === 0 || out[out.length - 1]!.kind === 'divider' || out[out.length - 1]!.kind === 'spacer')) continue;
    out.push(i);
  }
  while (out.length && (out[out.length - 1]!.kind === 'divider' || out[out.length - 1]!.kind === 'spacer')) out.pop();
  return { bar: out, menu };
}

/** The items of the row as runs: consecutive buttons of one group are one run; a divider or spacer is a run of its own. */
export function runsOf(items: SlotItem[]): SlotItem[][] {
  const runs: SlotItem[][] = [];
  for (const i of items) {
    const last = runs[runs.length - 1];
    const sep = i.kind === 'divider' || i.kind === 'spacer';
    if (!sep && last && !(last[0]!.kind === 'divider' || last[0]!.kind === 'spacer') && (last[0]!.group ?? '') === (i.group ?? '')) last.push(i);
    else runs.push([i]);
  }
  return runs;
}

const keepFocus = (e: MouseEvent): void => e.preventDefault();

function Btn({ it, compact, onPick, inMenu }: { it: SlotItem; compact: boolean; onPick: (id: string) => void; inMenu?: boolean }): ReactNode {
  const role = it.role ?? (it.primary ? 'primary' : 'secondary');
  const hue = it.hue ?? (role === 'primary' || it.active ? 'accent' : '');
  const cls = `slot-rbtn r-${role}${hue ? ` h-${hue}` : ''}${it.active ? ' is-active' : ''}${compact && it.icon ? ' is-compact' : ''}`;
  return (
    <button
      type="button"
      className={cls}
      data-rbtn=""
      data-id={it.id}
      role={inMenu ? 'menuitem' : undefined}
      aria-pressed={inMenu || it.active === undefined ? undefined : it.active}
      aria-label={it.label}
      disabled={it.disabled}
      title={it.hint || it.label}
      tabIndex={inMenu ? -1 : undefined}
      onMouseDown={keepFocus}
      onClick={() => onPick(it.id)}
    >
      {it.icon && (
        <span className="slot-ricon" aria-hidden="true">
          {iconNode(it.icon)}
        </span>
      )}
      <span className="slot-rlabel">{it.label}</span>
    </button>
  );
}

/** Moves focus among the enabled buttons of `root` with the arrow keys, Home and End (a toolbar is one tab stop). */
export function arrowKeys(root: HTMLElement | null, e: KeyboardEvent): boolean {
  if (!root || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return false;
  const list = Array.from(root.querySelectorAll<HTMLElement>('[data-rbtn]:not(:disabled), [data-roverflow]'));
  if (!list.length) return false;
  const at = list.indexOf(document.activeElement as HTMLElement);
  let to = at;
  if (e.key === 'Home') to = 0;
  else if (e.key === 'End') to = list.length - 1;
  else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') to = at < 0 ? 0 : (at + 1) % list.length;
  else to = at < 0 ? list.length - 1 : (at - 1 + list.length) % list.length;
  list[to]!.focus();
  e.preventDefault();
  return true;
}

export function RichEntry({ e, click }: { e: SlotEntry; click: (e: SlotEntry, item: string) => void }) {
  const root = useRef<HTMLSpanElement | null>(null);
  const track = useRef<HTMLSpanElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState(false);
  const [fade, setFade] = useState({ l: false, r: false });

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const measure = (): void => setWidth(el.getBoundingClientRect().width || el.offsetWidth || 0);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const items = e.items ?? [];
  const { bar, menu } = useMemo(() => splitItems(items, width), [items, width]);
  const runs = useMemo(() => runsOf(bar), [bar]);
  // a narrow row folds to icons only when the labels do not fit it
  const compact = width > 0 && width < COMPACT_AT && labelledWidth(bar) + (menu.length ? 36 : 0) > width;
  const variant = e.variant ?? (typeof document !== 'undefined' && document.documentElement.dataset.rowVariant === 'pills' ? 'pills' : 'blocks');

  const edges = useCallback((): void => {
    const t = track.current;
    if (!t) return;
    setFade({ l: t.scrollLeft > 1, r: t.scrollLeft + t.clientWidth < t.scrollWidth - 1 });
  }, []);
  useEffect(edges, [edges, bar, width]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (ev: Event): void => {
      if (!menuRef.current?.contains(ev.target as Node) && !moreRef.current?.contains(ev.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    menuRef.current?.querySelector<HTMLElement>('[role=menuitem]:not(:disabled)')?.focus();
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const pick = (id: string): void => {
    setOpen(false);
    click(e, id);
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (open) {
      if (ev.key === 'Escape') {
        setOpen(false);
        moreRef.current?.focus();
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      if (menuRef.current?.contains(ev.target as Node)) {
        const list = Array.from(menuRef.current.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)'));
        const at = list.indexOf(document.activeElement as HTMLElement);
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          list[(at + (ev.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
          ev.preventDefault();
        }
        return;
      }
    }
    arrowKeys(root.current, ev);
  };

  // the buttons of a run share its width evenly; runs get width by how many buttons they hold
  const renderRun = (run: SlotItem[], n: number): ReactNode => {
    const first = run[0]!;
    if (first.kind === 'divider') return <span key={`${first.id}`} className="slot-rdiv" role="separator" aria-orientation="vertical" />;
    if (first.kind === 'spacer') return <span key={`${first.id}`} className="slot-rgap" aria-hidden="true" />;
    return (
      <span key={`g${n}:${first.id}`} className="slot-rgroup" data-group={first.group ?? ''} style={{ '--n': run.length } as CSSProperties}>
        {run.map((it) => (
          <Btn key={it.id} it={it} compact={compact} onPick={pick} />
        ))}
      </span>
    );
  };

  return (
    <span ref={root} style={{ '--row-h': `${rowHeight(e)}px` } as CSSProperties} data-density={e.height ? 'custom' : (e.density ?? 'normal')} className={`slot-rich slot-v-${variant}${e.fill ? ' is-fill' : ''}${e.wrap ? ' is-wrap' : ''}${compact ? ' is-compact' : ''}`} role="group" aria-label={e.title || undefined} onKeyDown={onKey}>
      <span className="slot-rline">
        <span ref={track} className={`slot-rtrack${fade.l ? ' fade-l' : ''}${fade.r ? ' fade-r' : ''}`} onScroll={edges}>
          {runs.map(renderRun)}
        </span>
        {menu.length > 0 && (
          <span className="slot-rmore">
            <button
              ref={moreRef}
              type="button"
              className="slot-rbtn r-ghost is-more"
              data-roverflow=""
              aria-haspopup="menu"
              aria-expanded={open}
              aria-label="More quick actions"
              title="More"
              onMouseDown={keepFocus}
              onClick={() => setOpen((v) => !v)}
            >
              <span className="slot-ricon" aria-hidden="true">
                …
              </span>
            </button>
            {open && (
              <div ref={menuRef} className="slot-rmenu" role="menu" aria-label="More quick actions">
                {menu.map((it) => (
                  <Btn key={it.id} it={it} compact={false} onPick={pick} inMenu />
                ))}
              </div>
            )}
          </span>
        )}
      </span>
      {e.caption && <span className="slot-rcap">{e.caption}</span>}
    </span>
  );
}
