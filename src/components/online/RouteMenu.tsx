/**
 * The connection route list, the same wherever a route is chosen: Direct Connection, the public
 * relay, each paired relay by its own name, then Manage Relays.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useUi } from '../../state/stores';
import { CERTIFICATE_DIFFERS, certificateDiffers, DIRECT, pairedAs, PUBLIC_RELAY, PUBLIC_VIA, routeName, type AccountRelay, type OnlineHost } from '../../lib/online';
import './online.css';

interface Item {
  id: string;
  label: string;
  note?: string;
  /** Shown greyed; choosing it does this instead. */
  instead?: () => void;
  off?: boolean;
  /** Choosing it does this, and picks nothing yet. */
  run?: () => void;
}

const NONE: readonly AccountRelay[] = [];
const noRelays = (): readonly AccountRelay[] => NONE;

/**
 * Whether there is anything to choose. Signed out, with no relay of one's own and nothing else set,
 * there is only Direct, and no place shows a list or an arrow.
 */
export function useRouteChoice(host: OnlineHost | undefined, value: string): boolean {
  const signedIn = host?.useInfo().signedIn ?? false;
  const paired = useUi((s) => s.squatters.some((q) => q.paired));
  return !!host && (signedIn || paired || value !== 'direct');
}

export function RouteMenu({
  host,
  value,
  onPick,
  onManage,
  label,
  arrow,
  disabled,
}: {
  host: OnlineHost;
  value: string;
  onPick(via: string): void;
  onManage(): void;
  /** The control's accessible name. */
  label: string;
  /** Only the arrow of a split button; otherwise a field that shows the value. */
  arrow?: boolean;
  disabled?: boolean;
}) {
  const squatters = useUi((s) => s.squatters);
  const info = host.useInfo();
  // a host's hooks do not change once the app renders
  const useListed = host.relays?.useList ?? noRelays;
  const listed = useListed();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<CSSProperties>({ visibility: 'hidden' });
  const root = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  const items: Item[] = [
    { id: 'direct', label: DIRECT },
    // signed out the public relay is not offered, unless it is what is set now
    ...(info.relay === 'ready'
      ? [{ id: PUBLIC_VIA, label: PUBLIC_RELAY }]
      : info.signedIn
        ? [{ id: PUBLIC_VIA, label: PUBLIC_RELAY, note: 'Not available to this account', off: true }]
        : value === PUBLIC_VIA
          ? [{ id: PUBLIC_VIA, label: PUBLIC_RELAY, note: 'Sign in to use', off: true, instead: () => host.signIn() }]
          : []),
    ...squatters.filter((q) => q.paired).map((q) => ({ id: q.id, label: q.name, note: certificateDiffers(q, listed) ? CERTIFICATE_DIFFERS : undefined })),
    // relays of the account this device has not paired with yet
    ...listed
      .filter((l) => !pairedAs(l, squatters))
      .map((l) => ({
        id: `account:${l.relay}`,
        label: l.name,
        note: 'In your account: asks its passphrase the first time',
        run: () => host.relays?.pair(l.relay, { done: onPick }),
      })),
  ];
  useEffect(() => {
    if (open) host.relays?.refresh();
  }, [open, host]);

  const close = (focus = true): void => {
    setOpen(false);
    if (focus) button.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event): void => {
      if (!root.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node)) setOpen(false);
    };
    const away = (): void => setOpen(false);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('wheel', outside, true);
    window.addEventListener('resize', away);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('wheel', outside, true);
      window.removeEventListener('resize', away);
    };
  }, [open]);
  // The list is drawn outside whatever scrolls or clips the button, and kept inside the window.
  const into = open ? (root.current?.closest('.backdrop') ?? root.current?.closest('.app') ?? document.body) : null;
  useLayoutEffect(() => {
    if (!open) {
      setAt({ visibility: 'hidden' });
      return;
    }
    if (!menu.current || !button.current) return;
    const b = button.current.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = menu.current;
    const gap = 4;
    const below = window.innerHeight - b.bottom - gap * 2;
    const above = b.top - gap * 2;
    const up = h > below && above > below;
    const room = up ? above : below;
    const left = arrow ? b.right - w : b.left;
    setAt({
      left: Math.max(gap, Math.min(left, window.innerWidth - w - gap)),
      top: up ? b.top - gap - Math.min(h, room) : b.bottom + gap,
      maxHeight: room > 0 ? room : undefined,
    });
  }, [open, arrow]);
  const shown = open && at.visibility !== 'hidden';
  useEffect(() => {
    if (!shown) return;
    (menu.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? menu.current?.querySelector('button'))?.focus();
  }, [shown]);

  const keys = (e: KeyboardEvent): void => {
    if (!open) return;
    if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation(); // the dialog stays
      }
      close(e.key === 'Escape');
      return;
    }
    const all = [...(menu.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    all[(to + all.length) % all.length]?.focus();
  };

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- arrow keys move between the menu's own buttons
    <span className={`route${arrow ? ' route-arrow' : ''}`} ref={root} onKeyDown={keys}>
      <button
        ref={button}
        type="button"
        className={arrow ? 'route-caret' : 'route-field'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={arrow ? label : `${label}: ${routeName(value, squatters)}`}
        title={arrow ? label : undefined}
        disabled={disabled}
        onClick={(e) => {
          e.preventDefault(); // inside a form or a label, this only opens the list
          setOpen((o) => !o);
        }}
      >
        {!arrow && <span className="route-value">{routeName(value, squatters)}</span>}
        <span aria-hidden="true">▾</span>
      </button>
      {into && createPortal(
        <div ref={menu} id={id} className="route-menu" style={at} role="menu" aria-label={label}>
          {items.map((it) => (
            <button
              key={it.id}
              type="button"
              role="menuitemradio"
              aria-checked={it.id === value}
              aria-disabled={(it.off && !it.instead) || undefined}
              className={it.off ? 'off' : undefined}
              onClick={(e) => {
                e.preventDefault();
                if (it.off) {
                  if (!it.instead) return;
                  close();
                  it.instead();
                  return;
                }
                close();
                if (it.run) it.run();
                else onPick(it.id);
              }}
            >
              <span className="route-tick" aria-hidden="true">
                {it.id === value ? '✓' : ''}
              </span>
              <span className="route-name">{it.label}</span>
              {it.note && <span className="route-note">{it.note}</span>}
            </button>
          ))}
          <hr />
          <button
            type="button"
            role="menuitem"
            onClick={(e) => {
              e.preventDefault();
              close();
              onManage();
            }}
          >
            <span className="route-tick" aria-hidden="true" />
            <span className="route-name">Manage Relays…</span>
          </button>
        </div>,
        into,
      )}
    </span>
  );
}
