import { GlobalMuteButton } from '../SoundButtons';
import { openHelp } from '../../help/command';
import { toggleObjectEditor, useEditorOffered } from '../../screens/objectEditor';
import { useState } from 'react';
import { CONSOLE_ID, useSessions, useUi } from '../../state/stores';
import { TabMenu } from './TabMenu';
import type { SessionInfo, SquatterConfig } from '../../api/types';
import { OBJECT_EDITOR, fgHasModule } from '../../lib/modules';
import { useControllerRef } from '../../state/controller-context';
import { clientActive, describeControl, inputShort } from '../../lib/tfcontrol';
import { BeaconLoader } from '../brand/Brand';
import { MicMark } from '../input/icons';
import { listeningAnywhere, useSpeech } from '../../state/speech';
import { hostSupport } from '../../lib/host';
import { CloseIcon, HomeMark, PlusIcon } from '../icons';
import { useA11yOn } from '../../a11y/store';
import { controlBadge, shownControl, useControl } from '../../state/control';
import { AccessibleTabs, TABPANEL_ID, tabId, tabName } from '../../a11y/AccessibleTabs';
import { displayWorldName } from '../../lib/worldName';
import { onlineHost, PUBLIC_RELAY, PUBLIC_VIA } from '../../lib/online';

/** The hover text of a tab: the world, its address and where it lives (this computer, or the relay that holds it). */
export function tabTitle(s: SessionInfo, i: number, squatters: SquatterConfig[]): string {
  if (s.via && s.via !== 'direct') {
    const q = squatters.find((x) => x.id === s.via);
    const relay = onlineHost() && s.via === PUBLIC_VIA ? PUBLIC_RELAY : (q?.name ?? s.viaName ?? s.via);
    const where = q ? ` (${q.host}:${q.port})` : '';
    return `${displayWorldName(s.name)} \u2022 runs on the relay ${relay}${where}, connected from there to ${s.host}:${s.port} - Alt-${i + 1}`;
  }
  return `${displayWorldName(s.name)} (${s.host}:${s.port}) \u2022 on this computer - Alt-${i + 1}`;
}

/** variant 'header': only the tabs and the + (the desktop header, components/chrome, carries the tools). */
export function TabBar({ variant }: { variant?: 'header' } = {}) {
  // Accessibility mode draws the tabs as the ARIA tabs pattern has them (a11y/AccessibleTabs.tsx)
  return useA11yOn() ? <AccessibleTabs variant={variant} /> : <WorldTabs variant={variant} />;
}

function WorldTabs({ variant }: { variant?: 'header' } = {}) {
  const order = useSessions((s) => s.order);
  const sessions = useSessions((s) => s.sessions);
  const controls = useControl((s) => s.views);
  const fg = useSessions((s) => s.fg);
  const editorOffered = useEditorOffered();
  const engine = useUi((s) => s.engine);
  const canEdit = useSessions(fgHasModule(OBJECT_EDITOR)) && editorOffered;
  const view = useUi((s) => s.view);
  const controller = useControllerRef();
  const squatters = useUi((s) => s.squatters);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const consoleOpen = useUi((s) => s.consoleOpen);
  const showingConsole = consoleOpen || order.length === 0 || !fg;
  const micOwner = useSpeech((s) => (listeningAnywhere(s) ? s.owner : ''));
  // the tabs pattern: one tab stop (the front world's tab, until an arrow key moves it), Left and Right (Home and End) move
  // the focus, Enter or Space opens the tab the focus is on, the world's area is the tab panel
  const [roving, setRoving] = useState<string | null>(null);
  const ids = [CONSOLE_ID, ...order.filter((id) => sessions[id])];
  const active = showingConsole ? CONSOLE_ID : (fg as string);
  const stop = (id: string): 0 | -1 => (id === (ids.includes(roving ?? '') ? roving : active) ? 0 : -1);
  const arrows = (e: React.KeyboardEvent, id: string): void => {
    const i = ids.indexOf(id);
    const to =
      e.key === 'ArrowRight' ? ids[(i + 1) % ids.length] : e.key === 'ArrowLeft' ? ids[(i - 1 + ids.length) % ids.length] : e.key === 'Home' ? ids[0] : e.key === 'End' ? ids[ids.length - 1] : undefined;
    if (!to) return;
    e.preventDefault();
    setRoving(to);
    document.getElementById(tabId(to))?.focus();
  };

  const close = (id: string): void => {
    const s = sessions[id];
    if (!s) return;
    if (s.state === 'ended') void controller?.dismiss(id);
    else void engine?.disconnect(id);
  };

  return (
    <div className="tabbar" role="tablist" aria-label="Sessions">
      <div className={`tab home${showingConsole ? ' active' : ''}`}>
        <button
          type="button"
          role="tab"
          id={tabId(CONSOLE_ID)}
          aria-selected={showingConsole}
          aria-controls={TABPANEL_ID}
          tabIndex={stop(CONSOLE_ID)}
          className="tabmain"
          title="Home: the client's own screen (start-up output, commands with no world)"
          data-testid="console-tab"
          onClick={() => {
            setRoving(null);
            useUi.getState().showConsole(true);
          }}
          onKeyDown={(e) => arrows(e, CONSOLE_ID)}
        >
          {variant === 'header' && <HomeMark className="dh-homemark" />}
          <span className="tabname">Home</span>
          {micOwner === CONSOLE_ID && <MicMark />}
        </button>
      </div>
      {order.map((id, i) => {
        const s = sessions[id];
        if (!s) return null;
        const active = id === fg && !showingConsole;
        const unread = active ? 0 : s.unread;
        return (
          <div
            key={id}
            className={`tab ${s.state}${active ? ' active' : ''}`}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu({ id, x: e.clientX, y: e.clientY });
            }}
          >
            <button
              type="button"
              role="tab"
              id={tabId(id)}
              aria-selected={active}
              aria-controls={TABPANEL_ID}
              aria-label={tabName(s, active, controls[id]) + (s.tf ? ', through TfScript' : '')}
              tabIndex={stop(id)}
              className="tabmain"
              title={tabTitle(s, i, squatters)}
              onClick={() => {
                setRoving(null);
                controller?.switchTo(id);
              }}
              onKeyDown={(e) => {
                arrows(e, id);
                if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  setMenu({ id, x: r.left, y: r.bottom });
                }
              }}
            >
              {variant === 'header' && <i className="dh-dot" aria-hidden="true" />}
              {s.state === 'connecting' && <BeaconLoader size={12} label="connecting" className="tabload" />}
              <span className="tabname">{displayWorldName(s.name)}</span>
              {micOwner === id && <MicMark />}
              {s.tf && (
                <span role="img" className="tfmark" aria-label="through TfScript">
                  (tf)
                </span>
              )}
              {unread > 0 && (
                <span role="img" className="badge unread" aria-label={`${unread} unread`}>
                  {unread > 999 ? '999+' : unread}
                </span>
              )}
              {s.tf && s.state !== 'ended' && (
                <span
                  className={`badge tf ${clientActive(s.tf) ? 'mine' : 'theirs'}`}
                  title={describeControl(s.tf)}
                  aria-label={`TfScript connection. ${describeControl(s.tf)}`}
                  data-testid={`tfbadge-${id}`}
                >
                  {inputShort(s.tf)}
                  {s.tf.automation === 'client' ? ' ⚙' : ''}
                </span>
              )}
              <ControlBadge session={id} />
              {s.state === 'ended' && <span className="badge ended">ended</span>}
              {s.state !== 'ended' && s.link && s.link !== 'attached' && (
                <span className={`badge link ${s.link}`} title={`Relay link: ${s.link}`}>
                  {s.link}
                </span>
              )}
            </button>
            <button
              type="button"
              className="tabclose"
              aria-label={s.state === 'ended' ? `Dismiss ${displayWorldName(s.name)}` : `Disconnect ${displayWorldName(s.name)}`}
              // a pointer shortcut kept out of the tab list: the tab's menu (Menu key or Shift+F10) has Close
              aria-hidden="true"
              tabIndex={-1}
              onClick={() => close(id)}
            >
              {variant === 'header' ? <CloseIcon /> : <>&times;</>}
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="tabadd"
        aria-label="New connection"
        title="Worlds (Ctrl-O)"
        onClick={() => useUi.getState().openDialog('worlds')}
      >
        {variant === 'header' ? <PlusIcon /> : '+'}
      </button>
      {menu && sessions[menu.id] && (
        <TabMenu
          session={sessions[menu.id]}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          onCloseSession={close}
        />
      )}
      {variant === 'header' ? null : (
        <>
      <span className="grow" />
      <GlobalMuteButton />
      <button
        type="button"
        className="tabadd"
        title="Quick connect"
        aria-label="Quick connect"
        onClick={() => useUi.getState().openDialog('quick')}
      >
        &#9889;
      </button>
      {hostSupport('relay-config') && (
        <button
          type="button"
          className="tabadd"
          title="Relays (World manager)"
          aria-label="Relays"
          onClick={() => useUi.getState().openRelays()}
        >
          &#9729;
        </button>
      )}
      <button
        type="button"
        className="tabadd"
        title="Search (Cmd-F)"
        aria-label="Search"
        onClick={() => useUi.getState().setSearch(true)}
      >
        &#9906;
      </button>
      {(canEdit || view === 'screen') && (
        <button
          type="button"
          className="tabadd"
          title="Object Editor (Cmd+E)"
          aria-label="Object Editor"
          onClick={() => toggleObjectEditor()}
        >
          Object Editor
        </button>
      )}
      <button
        type="button"
        className="tabadd"
        title="Settings (Ctrl-,)"
        aria-label="Settings"
        onClick={() => useUi.getState().openDialog('settings')}
      >
        &#9881;
      </button>
      <button type="button" className="tabadd" title="Help (F1)" aria-label="Help" onClick={() => openHelp()}>
        ?
      </button>
        </>
      )}
    </div>
  );
}

/** A relay tab's small control indicator: only while the relay does not control the session. Its name is text, never colour alone. */
function ControlBadge({ session }: { session: string }) {
  const v = useControl((s) => shownControl(s.views[session]));
  if (!v) return null;
  return (
    <span role="img" className={`badge control ${v.who}`} title={v.say} aria-label={`Control: ${controlBadge(v)}`} data-testid={`controlbadge-${session}`}>
      {controlBadge(v)}
    </span>
  );
}
