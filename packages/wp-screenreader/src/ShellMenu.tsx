/*
 * The application menu of the accessible shell: only what someone who cannot see the screen needs. One button in the banner opens a
 * menu of native buttons (menu pattern: arrows, Home, End, Escape, typing a letter). The same words are on the toolbar, in
 * Quick Access and in the native menus of the desktop application.
 *   Worlds, Preferences, Accessibility manager, Help, About WaypointMU, Check for updates, Quit.
 * Not here, on purpose: Package Manager (a tool for scripts and add-ons; turn the mode off to use it), Developer Mode, the Widget
 * Manager, the File Manager, the Object Editor, layouts. docs/accessibility-shell.md has the reasons.
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { announce, capabilities, handleMenuAction, menuExtra, openManager, useControllerRef, useUi } from './deps';
import { say, useLevel } from './strings';

const ALL_ITEMS = ['Saved worlds', 'Preferences', 'Accessibility manager', 'Help', 'About WaypointMU', 'Check for updates', 'Quit'] as const;
type Item = (typeof ALL_ITEMS)[number];
/** The entries this host can do: an entry for something the host cannot do is not drawn. */
export const menuItems = (): Item[] => ALL_ITEMS.filter((m) => (m === 'Quit' ? capabilities.quit : m === 'Check for updates' ? capabilities.checkForUpdates : true));
export const MENU_ITEMS = ALL_ITEMS;

export function ShellMenu() {
  const [open, setOpen] = useState(false);
  const controller = useControllerRef();
  const engine = useUi((s) => s.engine);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  /** what had the focus when the menu opened (the Menu button, or the input line when a shortcut opened it) */
  const from = useRef<HTMLElement | null>(null);
  useLevel(); // the words follow the Verbosity setting

  const items = (): HTMLButtonElement[] => Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
  useEffect(() => {
    if (open) items()[0]?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e: MouseEvent): void => {
      if (!root.current?.contains(e.target as Node) && e.target !== btn.current) setOpen(false);
    };
    window.addEventListener('mousedown', away);
    return () => window.removeEventListener('mousedown', away);
  }, [open]);

  const openMenu = (): void => {
    const a = document.activeElement;
    from.current = a instanceof HTMLElement && a !== document.body ? a : btn.current;
    setOpen(true);
  };
  // Alt+Shift+H (and /accessibility menu) open the menu from anywhere
  useEffect(() => {
    const ask = (): void => {
      if (!useUi.getState().dialog) openMenu();
    };
    window.addEventListener('wpmu:a11y-menu', ask);
    return () => window.removeEventListener('wpmu:a11y-menu', ask);
  }, []);
  const back = (): HTMLElement | null => (from.current && from.current.isConnected ? from.current : btn.current);
  const close = (focus = true): void => {
    setOpen(false);
    if (focus) back()?.focus();
  };
  /** A choice that opens a dialog: the dialog gives the focus back to what opened the menu (the menu items are gone by then) */
  const leave = (): void => {
    const target = back();
    close(false);
    if (!target) return;
    target.setAttribute('data-focus-return', 'pending');
    setTimeout(() => target.getAttribute('data-focus-return') === 'pending' && target.removeAttribute('data-focus-return'), 1000);
  };
  const act = (a: string): void => {
    leave();
    if (controller) handleMenuAction(a, controller);
  };
  const run: Record<Item, () => void> = {
    'Saved worlds': () => act('worlds'),
    Preferences: () => act('settings'),
    'Accessibility manager': () => {
      leave();
      openManager();
    },
    Help: () => act('help'),
    'About WaypointMU': () => act('about'),
    'Check for updates': () => {
      leave();
      announce(say('sh.updating'));
      void engine
        ?.checkForUpdate?.()
        .then(() => useUi.getState().openPrefs('general'))
        .catch((e: unknown) => announce(say('sh.updatefail', { why: String(e instanceof Error ? e.message : e) })));
    },
    Quit: () => {
      leave();
      void engine?.quit().catch(() => undefined);
    },
  };

  const onKey = (e: KeyboardEvent): void => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      list[(i + 1) % list.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      list[(i - 1 + list.length) % list.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      list[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      list[list.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      close(false);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLowerCase();
      const n = list.findIndex((b, j) => j > i && (b.textContent ?? '').toLowerCase().startsWith(k));
      (n >= 0 ? list[n] : list.find((b) => (b.textContent ?? '').toLowerCase().startsWith(k)))?.focus();
    }
  };

  return (
    <div className="shell-menuwrap">
      <button ref={btn} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => (open ? close(false) : openMenu())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            openMenu();
          }
        }}
      >
        Menu
      </button>
      {open && (
        // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- focus is managed by the owner (the menu items take it); the container only implements the pattern keys
        <div id={id} ref={root} role="menu" aria-label={say('sh.menu')} onKeyDown={onKey}>
          {menuItems().flatMap((m) => [
            <button key={m} type="button" role="menuitem" onClick={run[m]}>
              {m}
            </button>,
            // the host's own entries follow the worlds
            ...(m === 'Saved worlds'
              ? menuExtra().map((x) => (
                  <button
                    key={x.label}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      leave();
                      x.run();
                    }}
                  >
                    {x.label}
                  </button>
                ))
              : []),
          ])}
        </div>
      )}
    </div>
  );
}
