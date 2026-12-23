import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { handleMenuAction, showConnected } from '../../state/controller';
import { useControllerRef } from '../../state/controller-context';
import { useSessions, useUi } from '../../state/stores';
import type { MenuSection, MenuSectionItem } from '../../api/types';
import { useMenuSections } from '../menu/menuSections';
import { useChromeCommandSets } from './useChromeCommands';
import { LogoIcon } from '../icons';
import { IconFor } from './IconFor';
import { displayWorldName } from '../../lib/worldName';
import { useRecentWorlds } from './recentWorlds';
import type { RecentWorld } from './recentWorlds';
import { runLauncherCommand } from './runCommand';
import { usePkgNav } from '../dialogs/PackageDialogs';
import './launcher.css';
import './noscrollbar.css';

/** The built-in blocks' places in the same order scale packages use (lower first): RECENT 10, the update strip 15. A package may use any order to sit between them. */
export const LAUNCHER_ORDER = { recent: 10, update: 15 } as const;

/**
 * The package blocks the launcher draws: sections by order (empty ones left out); sections of one `group` share a
 * block, every ungrouped section is its own. A block has a heading only when a section sets `heading`. Each block's order is its first section's, so it sorts with the
 * built-in blocks.
 */
export function launcherGroups(sections: readonly MenuSection[]): { group: string; heading: string; order: number; sections: MenuSection[] }[] {
  const live = sections
    .filter((s) => s.items.length + s.footer.length > 0)
    .map((s, i) => ({ s, i }))
    .sort((a, b) => (a.s.order ?? 100) - (b.s.order ?? 100) || a.i - b.i)
    .map((x) => x.s);
  const out: { group: string; heading: string; order: number; sections: MenuSection[] }[] = [];
  for (const s of live) {
    const g = s.group ?? '';
    const hit = g ? out.find((x) => x.group === g) : undefined;
    if (hit) {
      hit.sections.push(s);
      hit.heading ||= s.heading ?? '';
    } else out.push({ group: g, heading: s.heading ?? '', order: s.order ?? 100, sections: [s] });
  }
  return out;
}

const HIDDEN_KEY = 'wpmu.launcher.hidden';
const itemKey = (s: MenuSection, it: MenuSectionItem): string => `${s.package}/${s.id}/${it.id}`;
function loadHidden(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** How many packages have a newer release (the update strip). 0 when the host cannot say. */
function usePackageUpdates(active: boolean): number {
  const engine = useUi((s) => s.engine);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!active || !engine) return;
    const reg = (engine as unknown as { registryPackages?: () => Promise<{ items: { update?: boolean }[] }> }).registryPackages;
    if (!reg) return;
    let live = true;
    void reg
      .call(engine)
      .then((r) => live && setN(r.items.filter((i) => i.update).length))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [active, engine]);
  return n;
}

function useAppLine(): string {
  const engine = useUi((s) => s.engine);
  const relay = useSessions((s) => (s.fg ? s.sessions[s.fg]?.viaName : undefined));
  const [version, setVersion] = useState('');
  useEffect(() => {
    let live = true;
    void engine
      ?.appVersion()
      .then((v) => live && setVersion(v))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine]);
  return [version, relay ? `relay ${relay}` : ''].filter(Boolean).join(' · ');
}

/**
 * The brand launcher: the one panel the WaypointMU button opens on every platform (the desktop's
 * header, macOS included, and the browser). From the top: the app name, version and relay; THIS
 * WORLD; Connect and Worlds; RECENT worlds; the package-update strip; what packages contribute
 * (wpmu.ui.menu.section and the manifest's launcher items); Settings, Help and About.
 * `extra` is for a host's own entries (the web build's account items), drawn above the footer.
 */
export function Launcher({ onClose, extra }: { onClose(): void; extra?: ReactNode }) {
  const controller = useControllerRef();
  const engine = useUi((s) => s.engine);
  const fg = useSessions((s) => (s.fg && s.sessions[s.fg] ? s.sessions[s.fg] : null));
  const sections = useMenuSections();
  const recent = useRecentWorlds(true);
  const updates = usePackageUpdates(true);
  const line = useAppLine();
  const root = useRef<HTMLDivElement>(null);
  const hiddenBy = useChromeCommandSets().flatMap((x) => x.hide); // blocks a privileged package hides ("recent", "update")
  const [hidden, setHidden] = useState<string[]>(loadHidden);
  const [ctx, setCtx] = useState<{ key: string; pkg: string; x: number; y: number } | null>(null);
  const groups = useMemo(
    () =>
      launcherGroups(
        sections.map((s) => ({
          ...s,
          items: s.items.filter((it) => !hidden.includes(itemKey(s, it))),
          footer: s.footer.filter((it) => !hidden.includes(itemKey(s, it))),
        })),
      ),
    [sections, hidden],
  );

  // the sections are read when the launcher opens (useMenuSections fetches at mount): a package switched on or off since shows right
  useEffect(() => root.current?.querySelector<HTMLButtonElement>('button')?.focus(), []);

  const act = (a: string): void => {
    onClose();
    if (controller) handleMenuAction(a, controller);
  };
  const openRecent = (w: RecentWorld): void => {
    onClose();
    if (w.session) {
      controller?.switchTo(w.session);
      return;
    }
    if (!engine) return;
    void engine
      .connect({ worldId: w.worldId })
      .then((info) => showConnected(engine, info))
      .catch((e: unknown) => useUi.getState().toast('error', String(e instanceof Error ? e.message : e)));
  };
  const runItem = (s: MenuSection, it: MenuSectionItem): void => {
    onClose();
    if (it.command) {
      runLauncherCommand(it.command, controller);
      return;
    }
    void engine?.runMenuSection(s.package, s.id, it.id).catch((e: unknown) => useUi.getState().toast('error', String(e instanceof Error ? e.message : e)));
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const b = [...(root.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    const i = b.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length]?.focus();
  };

  const row = (s: MenuSection, it: MenuSectionItem) => (
    <button
      key={`${s.package}/${s.id}/${it.id}`}
      type="button"
      className="lp-row"
      title={`${it.label} (${s.package})`}
      onClick={() => runItem(s, it)}
      onContextMenu={(e) => {
        e.preventDefault();
        const r = root.current?.getBoundingClientRect();
        setCtx({ key: itemKey(s, it), pkg: s.package, x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) });
      }}
    >
      <span className="lp-ico">{it.checked ? '✓' : <IconFor name={it.icon ?? s.icon} width={16} height={16} />}</span>
      <span className="lp-name">{it.label}</span>
      {it.hint && <span className="lp-meta">{it.hint}</span>}
    </button>
  );

  const builtin: { key: string; order: number; node: ReactNode }[] = [];
  if (recent.length > 0 && !hiddenBy.includes('recent'))
    builtin.push({
      key: 'recent',
      order: LAUNCHER_ORDER.recent,
      node: (
        <section aria-label="Recent worlds">
          <span className="lp-lab">RECENT</span>
          {recent.map((w) => (
            <button key={w.session ?? w.worldId} type="button" className="lp-row" onClick={() => openRecent(w)}>
              <i className={`lp-dot${w.open ? ' open' : ' idle'}`} aria-hidden="true" />
              <span className="lp-name">{displayWorldName(w.name)}</span>
              <span className="lp-meta">{w.unread > 0 ? `${w.unread} new` : ''}</span>
            </button>
          ))}
        </section>
      ),
    });
  if (updates > 0 && !hiddenBy.includes('update'))
    builtin.push({
      key: 'update',
      order: LAUNCHER_ORDER.update,
      node: (
        <button
          type="button"
          className="lp-update"
          onClick={() => {
            usePkgNav.getState().set({ tab: 'updates' });
            act('packages');
          }}
        >
          <span>{updates === 1 ? '1 package update ready' : `${updates} package updates ready`}</span>
          <b>Review</b>
        </button>
      ),
    });
  const fromPackages = groups.map((g) => ({
    key: `pkg:${g.group || g.sections[0]?.package}/${g.sections[0]?.id}`,
    order: g.order,
    node: (
      <section aria-label={g.heading || g.sections[0]?.title || 'Packages'}>
        {g.heading && <span className="lp-lab">{g.heading.toUpperCase()}</span>}
        {g.sections.map((s) => (
          <div key={`${s.package}/${s.id}`} role="group" aria-label={s.title}>
            {s.items.map((it) => row(s, it))}
            {s.items.length > 0 && s.footer.length > 0 && <hr />}
            {s.footer.map((it) => row(s, it))}
          </div>
        ))}
      </section>
    ),
  }));
  // built-in and package blocks sort together by order
  const blocks = [...builtin, ...fromPackages].sort((a, b) => a.order - b.order);

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- arrow keys move between the panel's own buttons
    <div ref={root} className="lp wp-noscrollbar" role="dialog" aria-label="WaypointMU" data-testid="launcher" onKeyDown={onKey}>
      <div className="lp-head">
        <LogoIcon className="lp-logo" width={28} height={28} />
        <div>
          <b>WaypointMU</b>
          {line && <small>{line}</small>}
        </div>
      </div>

      <div className="lp-world" aria-label="This world">
        <small>THIS WORLD</small>
        {fg ? (
          <div className="lp-worldrow">
            <i className={`lp-dot ${fg.state}`} aria-hidden="true" />
            <b>{displayWorldName(fg.name)}</b>
            <span>{fg.state === 'connected' ? 'connected' : fg.state}</span>
          </div>
        ) : (
          <div className="lp-worldrow lp-none">No world open</div>
        )}
      </div>

      <div className="lp-cta">
        <button type="button" className="lp-primary" onClick={() => act('quick-connect')}>
          Connect…
        </button>
        <button type="button" onClick={() => act('worlds')}>
          Worlds…
        </button>
      </div>

      {blocks.map((blk, i) => (
        <div key={blk.key} className="lp-block" data-testid={blk.key.startsWith('pkg:') ? 'launcher-packages' : undefined}>
          {i > 0 && blk.key.startsWith('pkg:') && <hr />}
          {blk.node}
        </div>
      ))}

      {ctx && (
        <div className="lp-ctx" role="menu" style={{ left: ctx.x, top: ctx.y }}>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const next = [...hidden, ctx.key];
              setHidden(next);
              try {
                localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
              } catch {
                /* storage refused: hidden until the window closes */
              }
              setCtx(null);
            }}
          >
            Hide this item
          </button>
          <button type="button" role="menuitem" onClick={() => act('packages')}>
            Manage package
          </button>
          <span className="lp-ctx-src">{ctx.pkg}</span>
        </div>
      )}
      {extra}

      <div className="lp-foot">
        <button type="button" onClick={() => act('settings')}>
          Settings
        </button>
        <button type="button" onClick={() => act('help')}>
          Help
        </button>
        <button type="button" onClick={() => act('about')}>
          About
        </button>
      </div>
    </div>
  );
}
