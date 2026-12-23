// The Package Manager's one list row (Installed, Browse registry, Updates, Problems all use it) and the
// small parts that go with it: chips coloured by meaning (always with a word, never colour alone), the
// row's "More" menu, a loading skeleton and the tab strip. Colours come from the theme tokens in
// packages.css; nothing here names a colour.
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

/** What a chip means: update = a newer version is offered, ok = fine / installed / signed, warn = needs a look, bad = failed. */
export type Tone = 'neutral' | 'update' | 'ok' | 'warn' | 'bad';

export interface ChipSpec {
  text: string;
  tone?: Tone;
  title?: string;
  /** an extra class (the screen-permission chip keeps its own) */
  className?: string;
}

export function Chip({ text, tone = 'neutral', title, className }: ChipSpec) {
  return (
    <span className={`pkg-chip pkg-chip-${tone}${className ? ` ${className}` : ''}`} title={title}>
      {text}
    </span>
  );
}

export interface MenuItem {
  label: string;
  onClick(): void;
  disabled?: boolean;
  title?: string;
}

/** A row's secondary actions: a button that opens a short menu (Up/Down move, Escape closes and gives the focus back). */
export function RowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const away = (e: MouseEvent): void => {
      if (!box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  const key = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      btn.current?.focus();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const all = [...(box.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to =
      e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
    all[to]?.focus();
  };
  return (
    <div className="pkg-menu">
      <button
        ref={btn}
        type="button"
        className="ghost pkg-more"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">…</span>
      </button>
      {open && (
        // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- the menu items inside hold the focus; their keys bubble here
        <div ref={box} id={id} role="menu" aria-label={label} className="pkg-menu-list" onKeyDown={key}>
          {items.map((m) => (
            <button
              key={m.label}
              type="button"
              role="menuitem"
              disabled={m.disabled}
              title={m.title}
              onClick={() => {
                setOpen(false);
                m.onClick();
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export interface RowProps {
  testId?: string;
  /** the one letter (or glyph) on the tile */
  icon: string;
  /** a library's tile is tinted differently */
  lib?: boolean;
  title: string;
  /** the package id, dim, after the title */
  id?: string;
  chips?: ChipSpec[];
  /** the one line under the title */
  line?: string;
  /** the version column (a node: "0.2.2 to 0.2.12" is written for a screen reader too) */
  version?: ReactNode;
  /** the row's one primary action (a button, or plain text for a state) */
  action?: ReactNode;
  menu?: ReactNode;
  /** the title is the row's select button (the whole row is its click target) */
  onSelect?(): void;
}

/** One 56px row: tile, title with id and chips, one line, version, one action, a More menu. */
export function PkgRow(p: RowProps) {
  return (
    <li className="pkg-row" data-testid={p.testId}>
      <span className={`pkg-tile${p.lib ? ' pkg-tile-lib' : ''}`} aria-hidden="true">
        {p.icon}
      </span>
      <div className="pkg-row-mid">
        <div className="pkg-row-title">
          {p.onSelect ? (
            <button type="button" className="pkg-row-name" onClick={p.onSelect}>
              {p.title}
            </button>
          ) : (
            <span className="pkg-row-name">{p.title}</span>
          )}
          {p.id && p.id !== p.title && <span className="pkg-row-id">{p.id}</span>}
          {p.chips?.map((c) => <Chip key={c.text} {...c} />)}
        </div>
        {p.line && (
          <div className="pkg-row-line" title={p.line}>
            {p.line}
          </div>
        )}
      </div>
      <div className="pkg-row-ver">{p.version}</div>
      <div className="pkg-row-act">{p.action}</div>
      <div className="pkg-row-more">{p.menu}</div>
    </li>
  );
}

/** Three quiet placeholder rows while a list is read (no animation: it holds still for everyone). */
export function SkeletonRows({ label }: { label: string }) {
  return (
    <ul className="pkg-list pkg-skel" aria-busy="true" aria-label={label}>
      {[0, 1, 2].map((i) => (
        <li key={i} className="pkg-row" aria-hidden="true">
          <span className="pkg-tile" />
          <div className="pkg-row-mid">
            <div className="pkg-skel-bar" />
            <div className="pkg-skel-bar pkg-skel-short" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export interface TabSpec {
  key: string;
  label: string;
  /** a count shown after the label, with its tone */
  count?: number;
  tone?: Tone;
}

/** The tab strip (ARIA tabs: one tab stop, arrows, Home and End move; the panel is named by its tab). */
export function Tabs({
  tabs,
  active,
  onPick,
  label,
  idBase,
}: {
  tabs: TabSpec[];
  active: string;
  onPick(key: string): void;
  label: string;
  /** the id prefix the panel's id and aria-labelledby are made from (panelIds) */
  idBase: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const base = idBase;
  const key = (e: KeyboardEvent<HTMLDivElement>): void => {
    const i = tabs.findIndex((t) => t.key === active);
    const to =
      e.key === 'ArrowRight'
        ? (i + 1) % tabs.length
        : e.key === 'ArrowLeft'
          ? (i - 1 + tabs.length) % tabs.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? tabs.length - 1
              : -1;
    if (to < 0) return;
    e.preventDefault();
    onPick(tabs[to].key);
    requestAnimationFrame(() => ref.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[to]?.focus());
  };
  return (
    // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- the tabs inside hold the focus
    <div ref={ref} role="tablist" aria-label={label} className="pkg-tabs" onKeyDown={key}>
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          id={`${base}-${t.key}`}
          aria-selected={t.key === active}
          aria-controls={`${base}-panel`}
          tabIndex={t.key === active ? 0 : -1}
          className={`pkg-tab${t.key === active ? ' on' : ''}`}
          onClick={() => onPick(t.key)}
        >
          {t.label}
          {t.count !== undefined && <span className={`pkg-count pkg-count-${t.tone ?? 'neutral'}`}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** The id pair that ties a tab panel to its tab strip (call with the same base the strip got). */
export function panelIds(base: string, key: string): { id: string; 'aria-labelledby': string } {
  return { id: `${base}-panel`, 'aria-labelledby': `${base}-${key}` };
}
