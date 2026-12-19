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
import { ShellMenu } from './ShellMenu';
import { useShell } from './shellStore';
import './shell.css';
import { ConsoleView, InputLine, SessionOutput, StatusBar, announce, canType, WindowChrome, focusInput, focusOutput, quickAccessModifier, useControllerRef, useSessions, useUi } from './deps';

const STATE_TEXT = { connecting: 'connecting', connected: 'connected', ended: 'disconnected' } as const;

/** "Cairn, connected, 3 new lines" (the world list; the name comes first so that it can be said to a voice control). */
export function worldLabel(s: SessionInfo, current: boolean, important: boolean, dup: number): string {
  const bits = [STATE_TEXT[s.state], current ? 'current world' : '', !current && s.unread > 0 ? `${s.unread} new ${s.unread === 1 ? 'line' : 'lines'}` : '', important ? 'important' : ''].filter(Boolean);
  return `${s.name}${dup > 1 ? ` ${dup}` : ''}, ${bits.join(', ')}`;
}

function Worlds() {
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
      <h2>Open worlds</h2>
      {order.filter((id) => sessions[id]).length === 0 ? (
        <p>No world is open.</p>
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
                      announce(`Switched to ${s.name}.`);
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
  const fg = useSessions((s) => s.fg);
  const session = useSessions((s) => (s.fg ? s.sessions[s.fg] : undefined));
  const consoleOpen = useUi((s) => s.consoleOpen);
  const mac = quickAccessModifier === 'meta';
  const world = !consoleOpen && fg && session ? session : undefined;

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
      if (!focusInput()) announce('The input line is not available.');
    } else if (what === 'output') {
      if (!focusOutput()) announce('The game output is not available.');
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
        <h1>{world ? world.name : 'No world open'}</h1>
        <p className="shell-state">{world ? STATE_TEXT[world.state] : 'Use Switch world to open one'}</p>
        {WindowChrome && <WindowChrome />}
      </header>
      <nav aria-label="Commands" className="shell-commands">
        <A11yToolbar />
      </nav>
      <Worlds />
      {world ? (
        <>
          <main id="shell-output" aria-label={`${world.name} output`} className="shell-main">
            <SessionOutput session={world} />
          </main>
          <form
            id="shell-input"
            aria-label="Send a command"
            className="shell-input"
            onSubmit={(e) => e.preventDefault()}
          >
            <h2>Command input</h2>
            <InputLine
              sessionId={world.id}
              remoteEcho={world.remoteEcho}
              disabled={!canType(world)}
              disabledReason={canType(world) ? undefined : 'TinyFugue has the keyboard. Use the control in the status bar to type from here.'}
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
