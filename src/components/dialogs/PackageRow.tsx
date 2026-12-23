// The Package Manager's one list row (Installed, Browse registry, Updates, Problems all use it) and the
// small parts that go with it: chips coloured by meaning (always with a word, never colour alone), the
// row's "More" menu, a loading skeleton and the tab strip. Colours come from the theme tokens in
// packages.css; nothing here names a colour.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';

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
  /** a destructive item: last, set apart, in the danger colour */
  danger?: boolean;
  /** a line above it */
  separator?: boolean;
  /** a line of plain words (no action): why something is not offered */
  note?: boolean;
}

/** Where a menu opens (viewport px). */
export interface At {
  x: number;
  y: number;
}

/**
 * The one menu of a row (ARIA menu pattern): Up/Down/Home/End move, Escape closes and gives the focus back, Tab and a click
 * elsewhere close it. It opens at the pointer, or under the More button, and is kept inside the window.
 */
export function MenuList({ label, items, at, onClose, host }: { label: string; items: MenuItem[]; at: At; onClose(restoreFocus: boolean): void; host?: Element | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<At>(at);
  useEffect(() => {
    const el = box.current;
    if (el) {
      const r = el.getBoundingClientRect();
      setPos({ x: Math.max(4, Math.min(at.x, window.innerWidth - r.width - 4)), y: Math.max(4, Math.min(at.y, window.innerHeight - r.height - 4)) });
    }
    el?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const away = (e: MouseEvent): void => {
      if (!box.current?.contains(e.target as Node)) onClose(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [at, onClose]);
  const key = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      onClose(true);
      return;
    }
    if (e.key === 'Tab') {
      onClose(false);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const all = [...(box.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
    all[to]?.focus();
  };
  // in the dialog (inside its focus trap), not in the row: the list scrolls and clips what is in it
  return createPortal(
    // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- the menu items inside hold the focus; their keys bubble here
    <div ref={box} role="menu" aria-label={label} className="pkg-menu-list" style={{ left: pos.x, top: pos.y }} onKeyDown={key}>
      {items.map((m) => (
        <div key={m.label} role="none" className={m.separator ? 'pkg-menu-sep' : undefined}>
          <button
            type="button"
            role="menuitem"
            className={`${m.danger ? 'danger' : ''}${m.note ? ' pkg-menu-note' : ''}`}
            disabled={m.disabled || m.note}
            aria-disabled={m.disabled || m.note ? true : undefined}
            title={m.title}
            onClick={() => {
              onClose(false);
              m.onClick();
            }}
          >
            {m.label}
          </button>
        </div>
      ))}
    </div>,
    host ?? document.body,
  );
}

/** The "More" button and its menu (a row that has no context menu of its own uses this alone). */
export function RowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [at, setAt] = useState<At | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = useCallback((back: boolean) => {
    setAt(null);
    if (back) btn.current?.focus();
  }, []);
  return (
    <div className="pkg-menu">
      <button
        ref={btn}
        type="button"
        className="pkg-more"
        aria-label={label}
        title="More actions"
        aria-haspopup="menu"
        aria-expanded={!!at}
        aria-controls={at ? id : undefined}
        onClick={() => {
          const r = btn.current?.getBoundingClientRect();
          setAt(at ? null : { x: r ? r.right - 190 : 0, y: r ? r.bottom + 2 : 0 });
        }}
      >
        <span aria-hidden="true">More ▾</span>
      </button>
      {at && <MenuList label={label} items={items} at={at} onClose={close} host={btn.current?.closest('.dialog')} />}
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
  /** the row's actions: the More button and the right-click (or ContextMenu key, or Shift+F10) menu show these */
  menuItems?: MenuItem[];
  /** the title is the row's select button (the whole row is its click target) */
  onSelect?(): void;
  /** this row's package is the one the detail pane shows */
  selected?: boolean;
}

/** One 56px row: tile, title with id and chips, one line, version, one action, a More menu (also on right-click). */
export function PkgRow(p: RowProps) {
  const [at, setAt] = useState<At | null>(null);
  const li = useRef<HTMLLIElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const label = `Actions for ${p.title}`;
  const items = p.menuItems;
  const close = useCallback((back: boolean) => {
    setAt(null);
    if (back) (li.current?.querySelector<HTMLButtonElement>('button.pkg-row-name') ?? more.current)?.focus();
  }, []);
  const open = (e: { preventDefault(): void }, x: number, y: number): void => {
    if (!items?.length) return;
    e.preventDefault();
    setAt({ x, y });
  };
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the row's own buttons hold the focus; the menu keys and the right-click bubble up to the row
    <li
      ref={li}
      className={`pkg-row${p.selected ? ' sel' : ''}`}
      data-testid={p.testId}
      onContextMenu={(e) => open(e, e.clientX, e.clientY)}
      onKeyDown={(e) => {
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          const r = (e.target as HTMLElement).getBoundingClientRect();
          open(e, r.left + 8, r.bottom);
        }
      }}
    >
      <span className={`pkg-tile${p.lib ? ' pkg-tile-lib' : ''}`} aria-hidden="true">
        {p.icon}
      </span>
      <div className="pkg-row-mid">
        <div className="pkg-row-title">
          {p.onSelect ? (
            <button type="button" className="pkg-row-name" aria-current={p.selected ? 'true' : undefined} onClick={p.onSelect}>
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
      <div className="pkg-row-more">
        {items?.length ? (
          <div className="pkg-menu">
            <button
              ref={more}
              type="button"
              className="pkg-more"
              aria-label={`More actions for ${p.title}`}
              title="More actions (or right-click the row)"
              aria-haspopup="menu"
              aria-expanded={!!at}
              onClick={() => {
                const r = more.current?.getBoundingClientRect();
                setAt(at ? null : { x: r ? r.right - 200 : 0, y: r ? r.bottom + 2 : 0 });
              }}
            >
              <span aria-hidden="true">More ▾</span>
            </button>
          </div>
        ) : (
          p.menu
        )}
        {at && items && <MenuList label={label} items={items} at={at} onClose={close} host={li.current?.closest('.dialog')} />}
      </div>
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
