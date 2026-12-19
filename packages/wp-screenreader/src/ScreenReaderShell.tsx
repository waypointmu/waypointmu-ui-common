/*
 * The accessible shell: the whole window while Accessibility mode is on. Built for someone who cannot see the screen, and for
 * screen readers, braille displays and voice control: it is not the standard window with parts removed. docs/accessibility-shell.md.
 *
 *   header (banner)        the application name, the Menu button, the world's name as the one h1, its state (text, not live)
 *   nav "Commands"         the accessible toolbar (one tab stop, arrows)
 *   nav "Worlds"           the open worlds as a list of buttons: name, state, new lines
 *   main                   the game output (and the review pane over it)
 *   form "Command input"   the input line
 *   footer "Status"        one line of text
 *
 * Tab order is the order above. Skip links go to the input, the output and the worlds. No hover-only control, no timer, no icon-only
 * control, no widget that is not a native button, link, field or list.
 */
import { useEffect } from 'react';
import type { SessionInfo } from '@common/api/types';
import { A11yToolbar } from './Toolbar';
import { Finder } from './Finder';
import { DisconnectNotice } from './DisconnectNotice';
import { ShellMenu } from './ShellMenu';
import { useShell } from './shellStore';
import './shell.css';
import { say, useLevel } from './strings';
import { worldName } from './Finder';
import { ConsoleView, InputLine, SessionOutput, StatusBar, announce, bindController, canType, WindowChrome, focusInput, focusOutput, quickAccessModifier, useControllerRef, useSessions, useUi } from './deps';

const STATE_TEXT = { connecting: 'connecting', connected: 'connected', ended: 'disconnected' } as const;

/**
 * "Cairn" · "Trek, 12 new" · "Moon Base, important" · "Old Keep, disconnected": the name first (so that it can be said to a voice
 * control) and only what is exceptional after it. The current world is marked by aria-current, which a screen reader says itself, so
 * the name does not repeat it (Detailed keeps the older "Cairn, connected, current world"). `dup` tells two worlds of one name apart.
 */
export function worldLabel(s: SessionInfo, current: boolean, important: boolean, dup: number): string {
  const detailed = say('w.connected') !== '';
  return worldName(s.name, { state: s.state, current: detailed && current, here: current, unread: s.unread, important, dup });
}

function Worlds() {
  useLevel(); // the words follow the Verbosity setting
  const order = useSessions((s) => s.order);
  const sessions = useSessions((s) => s.sessions);
  const fg = useSessions((s) => s.fg);
  const consoleOpen = useUi((s) => s.consoleOpen);
  const important = useShell((s) => s.important);
  const controller = useControllerRef();
  const seen: Record<string, number> = {};
  const names = order.filter((id) => sessions[id]).map((id) => sessions[id].name);
  return (
    <nav aria-label="Worlds" id="shell-worlds" tabIndex={-1}>
      <h2>{say('sh.worlds')}</h2>
      {order.filter((id) => sessions[id]).length === 0 ? (
        <p>{say('sh.noworlds')}</p>
      ) : (
        <ul>
          {order
            .filter((id) => sessions[id])
            .map((id) => {
              const s = sessions[id];
              seen[s.name] = (seen[s.name] ?? 0) + 1;
              const dup = names.filter((n) => n === s.name).length > 1 ? seen[s.name] : 1;
              const cur = id === fg && !consoleOpen;
              return (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={cur ? 'true' : undefined}
                    onClick={() => {
                      controller?.switchTo(id);
                      {
                        const said = say('sh.switched', { name: s.name });
                        if (said) announce(said);
                      }
                    }}
                  >
                    {worldLabel(s, cur, !!important[id], dup)}
                  </button>
                </li>
              );
            })}
        </ul>
      )}
    </nav>
  );
}

export function ScreenReaderShell() {
  useLevel(); // the words follow the Verbosity setting
  const fg = useSessions((s) => s.fg);
  const session = useSessions((s) => (s.fg ? s.sessions[s.fg] : undefined));
  const consoleOpen = useUi((s) => s.consoleOpen);
  const mac = quickAccessModifier === 'meta';
  const world = !consoleOpen && fg && session ? session : undefined;
  const controller = useControllerRef();
  // the reconnect (by hand or by itself) closes the ended session that a new one replaces: it needs the window's controller
  useEffect(() => {
    bindController(controller);
    return () => bindController(null);
  }, [controller]);

  // the mode was just turned on: the focus lands in the input line, where the player types next
  useEffect(() => {
    const t = setTimeout(() => {
      if (!useUi.getState().dialog && !document.querySelector('[role="dialog"]')) focusInput(); // not over a dialog that opened meanwhile
    }, 0);
    return () => clearTimeout(t);
  }, []);

  // Control+K (Command+K on a Mac) opens Quick Access, as in the standard window
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key.toLowerCase() !== 'k' || e.shiftKey || e.altKey) return;
      if (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return;
      if (!mac && (e.target as HTMLElement | null)?.closest?.('.inputline')) return;
      if (useUi.getState().dialog || useShell.getState().finder) return;
      e.preventDefault();
      useShell.getState().openFinder('commands');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mac]);
  // Quick Access and Switch world are asked for by name (the commands of the app dispatch an event: they do not know this package)
  useEffect(() => {
    const open = (e: Event): void => useShell.getState().openFinder((e as CustomEvent<{ kind: 'worlds' | 'commands' }>).detail.kind);
    const important = (e: Event): void => {
      const id = (e as CustomEvent<{ session: string }>).detail.session;
      if (id !== useSessions.getState().fg) useShell.getState().markImportant(id);
    };
    window.addEventListener('wpmu:a11y-finder', open);
    window.addEventListener('wpmu:a11y-important', important);
    return () => {
      window.removeEventListener('wpmu:a11y-finder', open);
      window.removeEventListener('wpmu:a11y-important', important);
    };
  }, []);
  // visiting a world clears its "important"
  useEffect(() => {
    if (fg) useShell.getState().clearImportant(fg);
  }, [fg]);

  const skip = (what: 'input' | 'output' | 'worlds') => (e: React.MouseEvent): void => {
    e.preventDefault();
    if (what === 'input') {
      if (!focusInput()) announce(say('sh.noinput'));
    } else if (what === 'output') {
      if (!focusOutput()) announce(say('sh.nooutput'));
    }
    else document.getElementById('shell-worlds')?.querySelector<HTMLElement>('button')?.focus();
  };
  return (
    <div className="shell">
      <div className="titlestrip" aria-hidden="true" />
      <div className="shell-skips">
        <a className="skip" href="#shell-input" onClick={skip('input')}>
          Skip to input
        </a>
        <a className="skip" href="#shell-output" onClick={skip('output')}>
          Skip to output
        </a>
        <a className="skip" href="#shell-worlds" onClick={skip('worlds')}>
          Skip to worlds
        </a>
      </div>
      <header className="shell-banner">
        <p className="shell-brand">WaypointMU</p>
        <ShellMenu />
        <h1>{world ? world.name : say('sh.none')}</h1>
        {/* the state is said when it is not the normal one (connected); Detailed always says it */}
        {(world ? (world.state !== 'connected' || say('w.connected') !== '' ? STATE_TEXT[world.state] : '') : say('sh.state.none')) !== '' && (
          <p className="shell-state">{world ? STATE_TEXT[world.state] : say('sh.state.none')}</p>
        )}
        {WindowChrome && <WindowChrome />}
      </header>
      <nav aria-label="Commands" className="shell-commands">
        <A11yToolbar />
      </nav>
      <Worlds />
      <DisconnectNotice />
      {world ? (
        <>
          <main id="shell-output" aria-label={`${world.name} output`} className="shell-main">
            <SessionOutput session={world} />
          </main>
          <form
            id="shell-input"
            aria-label={say('sh.form')}
            className="shell-input"
            onSubmit={(e) => e.preventDefault()}
          >
            <h2>{say('sh.input')}</h2>
            <InputLine
              sessionId={world.id}
              remoteEcho={world.remoteEcho}
              disabled={!canType(world)}
              disabledReason={canType(world) ? undefined : say('sh.tf')}
            />
          </form>
        </>
      ) : (
        <div id="shell-output" className="shell-main">
          <ConsoleView />
        </div>
      )}
      <StatusBar />
      <Finder />
    </div>
  );
}
