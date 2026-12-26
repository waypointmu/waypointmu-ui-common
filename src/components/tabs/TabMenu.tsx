import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import type { SessionInfo } from '../../api/types';
import { useUi, useSessions } from '../../state/stores';
import { setWorldMuted, useSoundMute } from '../../state/soundMute';
import { useControllerRef } from '../../state/controller-context';
import { showConnected } from '../../state/controller';
import { acceptOffer, linkOf, offerFor, refreshLinks, useRelayLinks } from '../../state/relayLinks';
import { reconnectTarget, replaceEnded } from './reconnect';
import { setTabTheme, useTabThemes } from '../../themes/tabThemes';
import { worldOf } from '../../lib/worldof';
import { CONTROL_USAGE, controlActions, runControl, useControl } from '../../state/control';
import { displayWorldName } from '../../lib/worldName';

export interface TabMenuProps {
  session: SessionInfo;
  x: number;
  y: number;
  onClose(): void;
  onCloseSession(id: string): void;
}

interface Item {
  label: string;
  run(): void;
  title?: string;
}

/** The menu of a session tab (right-click, or Shift-F10 / the Menu key on the tab). */
export function TabMenu({ session: s, x, y, onClose, onCloseSession }: TabMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const ui = useUi.getState();
  const ended = s.state === 'ended';
  const controller = useControllerRef();
  const reconnect = (): void => {
    const engine = ui.engine;
    if (!engine) return;
    void replaceEnded(engine, controller, s, () => reconnectTarget(engine, s)).catch((e) =>
      ui.toast('error', String(e).replace(/^Error: /, '')),
    );
  };
  const links = useRelayLinks.getState();
  const world = worldOf(s);
  const offer = offerFor(links.offers, s.id);
  const engine = ui.engine;
  const relayItems: Item[] = [
    ...(offer && engine?.linkWorld
      ? [{ label: `Link ${offer.name} to this relay world`, run: () => void acceptOffer(engine, offer, ui.toast) }]
      : []),
    ...(world && linkOf(links.links, world) && engine?.unlinkWorld
      ? [
          {
            label: 'Unlink from relay world',
            run: () =>
              void engine
                .unlinkWorld?.(world)
                .then(() => refreshLinks(engine))
                .then(() => ui.toast('info', 'Unlinked. The world and its data are kept.'))
                .catch((e) => ui.toast('error', String(e).replace(/^Error: /, ''))),
          },
        ]
      : []),
    ...(world && s.holder && !ended && engine?.connectAnother
      ? [
          {
            label: 'Connect another',
            run: () =>
              void engine
                .connectAnother?.(world)
                .then((fresh) => showConnected(engine, fresh))
                .catch((e) => ui.toast('error', String(e).replace(/^Error: /, ''))),
          },
        ]
      : []),
  ];
  const act = controlActions(useControl.getState().views[s.id]);
  const controlItems: Item[] = [
    ...(act.take && engine?.controlAssume
      ? [{ label: 'Take control of this session', run: () => void runControl(engine, (e) => e.controlAssume?.(s.id), ui.toast), title: CONTROL_USAGE.assume }]
      : []),
    ...(act.release && engine?.controlRelease
      ? [{ label: 'Release control', run: () => void runControl(engine, (e) => e.controlRelease?.(s.id), ui.toast), title: CONTROL_USAGE.release }]
      : []),
  ];
  const items: (Item | 'sep')[] = [
    ...(ended ? [{ label: 'Reconnect', run: reconnect }, 'sep' as const] : []),
    { label: 'Connection settings...', run: () => ui.openSessionSettings(s.id) },
    {
      label: 'Rename...',
      run: () => ui.openRename(s.id),
    },
    ...(worldOf(s)
      ? [
          {
            label: 'Edit world...',
            run: () => {
              ui.setEditWorld(worldOf(s) || null);
              ui.openDialog('worlds');
            },
          },
        ]
      : [{ label: 'Save as world...', run: () => ui.openSessionSettings(s.id) }]),
    ...(useTabThemes.getState().by[s.id] ? [{ label: 'Use my own theme', run: () => setTabTheme(s.id, undefined) }] : []),
    ...relayItems,
    ...controlItems,
    {
      label: useSoundMute.getState().by[s.id] === 'world' ? 'Unmute sound for this world' : 'Mute sound for this world',
      run: () => void setWorldMuted(ui.engine, s.id, useSoundMute.getState().by[s.id] !== 'world', (m) => ui.toast('error', m)),
    },
    ...(engine?.clearRelayHistory && s.tabKey
      ? [
          {
            label: 'Clear saved history',
            run: () =>
              void engine
                .clearRelayHistory?.(s.tabKey ?? '')
                .then(() => ui.toast('info', 'The history kept on this computer for this world is cleared.'))
                .catch((e) => ui.toast('error', String(e).replace(/^Error: /, ''))),
          },
        ]
      : []),
    'sep',
    { label: ended ? 'Dismiss' : 'Disconnect', run: () => onCloseSession(s.id) },
    ...(Object.values(useSessions.getState().sessions).some((x) => x.state === 'ended')
      ? [{ label: 'Close all ended', run: () => void controller?.dismissEnded() }]
      : []),
  ];

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const away = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('mousedown', away);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('mousedown', away);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);

  const onKey = (e: KeyboardEvent): void => {
    const btns = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const d = e.key === 'ArrowDown' ? 1 : -1;
      btns[(i + d + btns.length) % btns.length]?.focus();
    }
  };

  return (
    <div
      ref={ref}
      className="tabmenu"
      role="menu"
      tabIndex={-1}
      aria-label={`${displayWorldName(s.name)} menu`}
      style={{ left: x, top: y }}
      onKeyDown={onKey}
    >
      {items.map((it, i) =>
        it === 'sep' ? (
          <hr key={`s${i}`} />
        ) : (
          <button
            key={it.label}
            type="button"
            role="menuitem"
            title={it.title}
            onClick={() => {
              onClose();
              it.run();
            }}
          >
            {it.label}
          </button>
        ),
      )}
    </div>
  );
}
