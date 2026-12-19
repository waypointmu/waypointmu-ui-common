// A reusable context menu: opened by right-click, long-press, the Menu key or Shift+F10 (see useContextMenu).
// Keyboard: arrows, Home/End, Enter/Space, letters, Escape. It stays on screen and gives the focus back.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  /** shown on the right, as text: "Ctrl+N" */
  keys?: string;
  onSelect?(): void;
  disabled?: boolean;
  checked?: boolean;
  danger?: boolean;
  /** a divider is drawn before this item */
  separator?: boolean;
  /** a small heading for the group of items that starts here (a long menu is read in groups) */
  group?: string;
}

export interface OpenMenu {
  x: number;
  y: number;
  items: MenuItem[];
  /** what had the focus */
  from: HTMLElement | null;
  label?: string;
}

export function ContextMenu({ menu, onClose }: { menu: OpenMenu; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const enabled = menu.items.map((m, i) => (m.disabled ? -1 : i)).filter((i) => i >= 0);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    setPos({
      left: Math.max(4, Math.min(menu.x, window.innerWidth - w - 4)),
      top: Math.max(4, Math.min(menu.y, window.innerHeight - h - 4)),
    });
    el.querySelector<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"])')?.focus();
  }, [menu]);

  const close = useCallback(() => {
    onClose();
    menu.from?.focus?.();
  }, [onClose, menu.from]);

  useEffect(() => {
    // a click, a scroll or a resize elsewhere closes it
    const away = (e: Event): void => {
      if (!box.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('blur', onClose);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  const choose = (i: number): void => {
    const item = menu.items[i];
    if (item.disabled) return;
    onClose();
    menu.from?.focus?.();
    item.onSelect?.();
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const nodes = [...e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
    const at = nodes.findIndex((n) => n === document.activeElement);
    const go = (k: number): void => nodes[enabled[(Math.max(0, enabled.indexOf(at)) + k + enabled.length) % enabled.length]]?.focus();
    // the panel behind must not see these keys
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (at < 0) nodes[enabled[0]]?.focus();
      else go(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (at < 0) nodes[enabled[enabled.length - 1]]?.focus();
      else go(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      nodes[enabled[0]]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      nodes[enabled[enabled.length - 1]]?.focus();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      close();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLowerCase();
      const next = enabled.find((i) => i > at && menu.items[i].label.toLowerCase().startsWith(k)) ?? enabled.find((i) => menu.items[i].label.toLowerCase().startsWith(k));
      if (next !== undefined) nodes[next]?.focus();
    }
  };

  return createPortal(
    <div
      ref={box}
      className="wpf-menu"
      role="menu"
      tabIndex={-1}
      aria-label={menu.label ?? 'Actions'}
      style={{ left: pos?.left ?? menu.x, top: pos?.top ?? menu.y, visibility: pos ? 'visible' : 'hidden' }}
      onKeyDown={onKey}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.items.map((m, i) => (
        <div key={`${m.label}${i}`} role="none" className={m.separator && !m.group ? 'wpf-menu-sep' : undefined}>
          {m.group && (
            <div className={`wpf-menu-head${i === 0 ? ' first' : ''}`} role="presentation">
              {m.group}
            </div>
          )}
          <button
            type="button"
            role={m.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={m.checked}
            aria-disabled={m.disabled || undefined}
            className={`wpf-menu-item${m.danger ? ' danger' : ''}`}
            tabIndex={-1}
            onClick={() => choose(i)}
            onMouseMove={(e) => !m.disabled && e.currentTarget !== document.activeElement && e.currentTarget.focus()}
          >
            <span className="wpf-menu-icon">{m.checked ? <CheckMark /> : m.icon}</span>
            <span className="wpf-menu-label">{m.label}</span>
            {m.keys && <span className="wpf-menu-keys">{m.keys}</span>}
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}

function CheckMark() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

const LONG_PRESS = 550;

/**
 * Handlers for a menu target. `items` is asked when the menu opens (so it sees the newest state). The menu
 * opens at the pointer for right-click and long-press, and beside the element for the keyboard.
 */
export function useContextMenu() {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const press = useRef(0);
  const closeMenu = useCallback(() => setMenu(null), []);

  const openAt = useCallback((x: number, y: number, items: MenuItem[], label?: string) => {
    if (!items.length) return;
    setMenu({ x, y, items, from: document.activeElement as HTMLElement | null, label });
  }, []);

  /** Spread on the target element. */
  const target = useCallback(
    (items: () => MenuItem[], label?: string) => ({
      onContextMenu: (e: MouseEvent<HTMLElement>) => {
        // the menu of the innermost target wins; the browser's own never shows
        if (e.defaultPrevented) return;
        e.preventDefault();
        // from the keyboard (Menu key, Shift+F10) the event has no position
        const el = e.currentTarget.getBoundingClientRect();
        const keyboard = e.clientX === 0 && e.clientY === 0;
        openAt(keyboard ? el.left + 16 : e.clientX, keyboard ? el.top + Math.min(el.height, 24) : e.clientY, items(), label);
      },
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          if (e.defaultPrevented) return;
          e.preventDefault();
          const el = (e.target as HTMLElement).getBoundingClientRect();
          openAt(el.left + 16, el.bottom - 4, items(), label);
        }
      },
      onTouchStart: (e: TouchEvent<HTMLElement>) => {
        const t = e.touches[0];
        window.clearTimeout(press.current);
        press.current = window.setTimeout(() => openAt(t.clientX, t.clientY, items(), label), LONG_PRESS);
      },
      onTouchEnd: () => window.clearTimeout(press.current),
      onTouchMove: () => window.clearTimeout(press.current),
      onTouchCancel: () => window.clearTimeout(press.current),
    }),
    [openAt],
  );

  const element = menu ? <ContextMenu menu={menu} onClose={closeMenu} /> : null;
  return { menu, element, target, openAt, closeMenu };
}
