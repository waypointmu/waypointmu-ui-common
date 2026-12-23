import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { ChevronsIcon } from '../icons';
import { IconFor } from './IconFor';
import type { ChromeCmd } from './commands';
import './toolbar.css';
import './noscrollbar.css';

/**
 * How many of the items fit before the » button: the widths (px) of each, the room the items area
 * has, the gap between them and the width the » button itself needs (kept free only when something
 * folds). Pure, so the rule is testable without a layout engine.
 */
export function fitCount(widths: readonly number[], room: number, gap: number, moreWidth: number): number {
  const total = widths.reduce((a, w, i) => a + w + (i ? gap : 0), 0);
  if (total <= room) return widths.length;
  let used = moreWidth;
  let n = 0;
  for (const w of widths) {
    used += w + gap;
    if (used > room) break;
    n++;
  }
  return n;
}

/**
 * The toolbar row (Windows, Linux, web): `lead` (the brand button, Worlds, the Quick pill) then the
 * registry's labelled buttons, folding into » from the right as the window narrows, then `trail` (the
 * hamburger). Icons stay and labels go at the narrow width class.
 */
export function ChromeToolbar({
  lead,
  commands,
  onRun,
  trail,
  iconOnly,
}: {
  lead: ReactNode;
  commands: ChromeCmd[];
  onRun(c: ChromeCmd): void;
  trail?: ReactNode;
  iconOnly?: boolean;
}) {
  const area = useRef<HTMLDivElement>(null);
  const meas = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(commands.length);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);

  const total = commands.length;
  const measure = useCallback((): void => {
    const a = area.current;
    const m = meas.current;
    if (!a || !m) return;
    // fractional widths: rounded offsetWidths summed can exceed the room by a pixel and fold a button that fits
    const w = (e: Element): number => e.getBoundingClientRect().width;
    const widths = [...m.querySelectorAll<HTMLElement>('[data-m]')].map(w);
    const more = m.querySelector<HTMLElement>('[data-more]');
    const room = w(a);
    if (room === 0 && widths.every((x) => x === 0)) {
      setCount(total); // no layout (a test, a hidden window): show everything
      return;
    }
    setCount(fitCount(widths, room + 0.5, 2, more ? w(more) : 40));
  }, [total]);
  // measured before paint when the commands or the label style change, and again on every size change of
  // the items area (window resize, zoom, the width class) or of the hidden copy (a font arrived or changed)
  useLayoutEffect(measure, [measure, commands, iconOnly]);
  useEffect(() => {
    const a = area.current;
    const m = meas.current;
    let live = true;
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (a) ro?.observe(a);
    if (m) ro?.observe(m);
    window.addEventListener('resize', measure);
    void document.fonts?.ready.then(() => live && measure());
    return () => {
      live = false;
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e: MouseEvent): void => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: globalThis.KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setOpen(false);
        wrap.current?.querySelector<HTMLButtonElement>('.tb-more')?.focus();
      }
    };
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  const shown = commands.slice(0, count);
  const folded = commands.slice(count);
  const btn = (c: ChromeCmd, measuring = false) => (
    <button
      key={c.id}
      type="button"
      className="tb-btn"
      data-m={measuring ? '' : undefined}
      data-cmd={c.id}
      title={c.hint ? `${c.label} (${c.hint})` : c.label}
      aria-label={iconOnly ? c.label : undefined}
      onClick={measuring ? undefined : () => onRun(c)}
      tabIndex={measuring ? -1 : undefined}
    >
      <IconFor name={c.icon} />
      {!iconOnly && <span>{c.label}</span>}
    </button>
  );
  const onMenuKey = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const b = [...(wrap.current?.querySelectorAll<HTMLButtonElement>('.tb-menu button') ?? [])];
    const i = b.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length]?.focus();
  };

  return (
    <div className="tb-row" role="toolbar" aria-label="Tools" data-testid="toolbar">
      {lead}
      <span className="tb-sep" aria-hidden="true" />
      <div className="tb-items" ref={area}>
        {shown.map((c) => btn(c))}
        {folded.length > 0 && (
          <span className="tb-morewrap" ref={wrap}>
            <button
              type="button"
              className="tb-btn tb-more"
              aria-label="More tools"
              aria-haspopup="menu"
              aria-expanded={open}
              title="More tools"
              onClick={() => setOpen((v) => !v)}
            >
              <ChevronsIcon />
            </button>
            {open && (
              <div className="tb-menu wp-noscrollbar" role="menu" tabIndex={-1} onKeyDown={onMenuKey}>
                {folded.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      onRun(c);
                    }}
                  >
                    <IconFor name={c.icon} />
                    <span>{c.label}</span>
                    {c.hint && <span className="tb-key">{c.hint}</span>}
                  </button>
                ))}
              </div>
            )}
          </span>
        )}
      </div>
      {trail}
      <div className="tb-measure" ref={meas} aria-hidden="true">
        {commands.map((c) => btn(c, true))}
        <button type="button" className="tb-btn tb-more" data-more="" tabIndex={-1}>
          <ChevronsIcon />
        </button>
      </div>
    </div>
  );
}
