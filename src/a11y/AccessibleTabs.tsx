import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { CONSOLE_ID, useSessions, useUi } from '../state/stores';
import { useControllerRef } from '../state/controller-context';
import { TabMenu } from '../components/tabs/TabMenu';
import type { ControlView, SessionInfo } from '../api/types';
import { controlSegment, useControl } from '../state/control';
import { openHelp } from '../help/command';
import { displayWorldName } from '../lib/worldName';

export const TABPANEL_ID = 'wpmu-tabpanel';
export const tabId = (id: string): string => `wpmu-tab-${id}`;

const STATE: Record<SessionInfo['state'], string> = { connecting: 'connecting', connected: 'connected', ended: 'disconnected' };

/** The spoken name of a world's tab: the world, its state, and what is unread ("Cairn, connected, 3 unread"). */
export const tabName = (s: SessionInfo, active: boolean, control?: ControlView): string =>
  [
    displayWorldName(s.name),
    STATE[s.state],
    !active && s.unread > 0 ? `${s.unread} unread` : '',
    s.link && s.link !== 'attached' ? `link ${s.link}` : '',
    controlSegment(control).toLowerCase(),
  ]
    .filter(Boolean)
    .join(', ');

/**
 * The world tabs in Accessibility mode, as the ARIA tabs pattern has them: a tablist holding only tabs, one tab stop
 * (roving tabindex), Left and Right (and Home and End) move the focus along the tabs and Enter or Space opens the one the
 * focus is on, and the tab panel is the world's area.
 * A tab's menu (Shift+F10, the Menu key) has Close and the rest; there is no close button inside the list.
 */
export function AccessibleTabs({ variant }: { variant?: 'header' }) {
  const order = useSessions((s) => s.order);
  const sessions = useSessions((s) => s.sessions);
  const controls = useControl((s) => s.views);
  const fg = useSessions((s) => s.fg);
  const consoleOpen = useUi((s) => s.consoleOpen);
  const engine = useUi((s) => s.engine);
  const controller = useControllerRef();
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  // the tab that is the one tab stop: the front world's, until an arrow key moves it (manual activation: Enter or Space
  // opens the tab the focus is on, so a screen reader user can hear the tabs without leaving the world they are in)
  const [roving, setRoving] = useState<string | null>(null);
  const showingConsole = consoleOpen || order.length === 0 || !fg;
  const ids = [CONSOLE_ID, ...order.filter((id) => sessions[id])];
  const active = showingConsole ? CONSOLE_ID : (fg as string);

  const select = (id: string): void => {
    if (id === CONSOLE_ID) useUi.getState().showConsole(true);
    else controller?.switchTo(id);
  };
  const close = (id: string): void => {
    const s = sessions[id];
    if (!s) return;
    if (s.state === 'ended') void controller?.dismiss(id);
    else void engine?.disconnect(id);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>, id: string): void => {
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      if (id === CONSOLE_ID) return;
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      setMenu({ id, x: r.left, y: r.bottom });
      return;
    }
    const i = ids.indexOf(id);
    const to =
      e.key === 'ArrowRight' ? ids[(i + 1) % ids.length] : e.key === 'ArrowLeft' ? ids[(i - 1 + ids.length) % ids.length] : e.key === 'Home' ? ids[0] : e.key === 'End' ? ids[ids.length - 1] : undefined;
    if (!to) return;
    e.preventDefault();
    setRoving(to);
    document.getElementById(tabId(to))?.focus();
  };

  return (
    <div className="tabbar a11y-tabs">
      <div role="tablist" aria-label="Worlds" className="a11y-tablist">
        {ids.map((id) => {
          const s = id === CONSOLE_ID ? undefined : sessions[id];
          const on = id === active;
          return (
            <button
              key={id}
              id={tabId(id)}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={TABPANEL_ID}
              aria-label={s ? tabName(s, on, controls[s.id]) : 'Home'}
              tabIndex={id === (ids.includes(roving ?? '') ? roving : active) ? 0 : -1}
              className={`tab tabmain${on ? ' active' : ''}${s ? ` ${s.state}` : ' home'}`}
              data-testid={id === CONSOLE_ID ? 'console-tab' : undefined}
              onClick={() => {
                setRoving(null);
                select(id);
              }}
              onKeyDown={(e) => onKeyDown(e, id)}
              onContextMenu={(e) => {
                if (!s) return;
                e.preventDefault();
                setMenu({ id, x: e.clientX, y: e.clientY });
              }}
            >
              <span className="tabname" aria-hidden="true">
                {s ? displayWorldName(s.name) : 'Home'}
              </span>
              {s && !on && s.unread > 0 && (
                <span className="badge unread" aria-hidden="true">
                  {s.unread > 999 ? '999+' : s.unread}
                </span>
              )}
              {s?.state === 'ended' && (
                <span className="badge ended" aria-hidden="true">
                  ended
                </span>
              )}
            </button>
          );
        })}
      </div>
      <button type="button" className="tabadd" aria-label="New connection" onClick={() => useUi.getState().openDialog('worlds')}>
        +
      </button>
      {variant !== 'header' && (
        <>
          <span className="grow" />
          <button type="button" className="tabadd" aria-label="Quick connect" onClick={() => useUi.getState().openDialog('quick')}>
            Quick connect
          </button>
          <button type="button" className="tabadd" aria-label="Search" onClick={() => useUi.getState().setSearch(true)}>
            Search
          </button>
          <button type="button" className="tabadd" aria-label="Settings" onClick={() => useUi.getState().openDialog('settings')}>
            Settings
          </button>
          <button type="button" className="tabadd" aria-label="Help" onClick={() => openHelp()}>
            Help
          </button>
        </>
      )}
      {menu && sessions[menu.id] && (
        <TabMenu session={sessions[menu.id]} x={menu.x} y={menu.y} onClose={() => setMenu(null)} onCloseSession={close} />
      )}
    </div>
  );
}
