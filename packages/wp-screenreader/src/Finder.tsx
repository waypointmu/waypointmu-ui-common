/*
 * The two finders of the accessible shell, one component:
 *   "Switch world"  worlds only: the open worlds first (with their state, new lines and "important"), then the saved worlds
 *                   that can be connected. Enter switches or connects and says "Switched to <world>".
 *   "Quick Access"  every command that exists in Accessibility mode, and the worlds.
 * A labelled dialog with a search field and a plain list of native buttons (one tab stop: arrow keys move). Escape closes it and
 * the focus goes back to the toolbar button that opened it. No hover, no timers.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { WorldConfig } from '@common/api/types';
import { TOOLBAR_ITEMS } from './Toolbar';
import { useShell } from './shellStore';
import type { FinderKind } from './shellStore';
import { Dialog, announce, capabilities, handleMenuAction, runAccessibilityCommand, showConnected, useControllerRef, useSessions, useUi } from './deps';

interface Entry {
  id: string;
  /** the text of the button, and so its name */
  label: string;
  group: string;
  words: string;
  run: () => void;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** The commands that exist in Accessibility mode (and nothing else): the toolbar's, and what the application menu offers. */
export function useCommandEntries(): Entry[] {
  const controller = useControllerRef();
  const engine = useUi((s) => s.engine);
  const hasSession = useSessions((s) => s.order.length > 0);
  return useMemo(() => {
    const act = (a: string) => () => {
      if (controller) handleMenuAction(a, controller);
    };
    const out: Entry[] = [];
    for (const it of TOOLBAR_ITEMS)
      if (it.id !== 'quick')
        out.push({ id: `a11y:${it.id}`, label: it.label, group: 'Commands', words: `${it.what} ${it.keys ?? ''} /accessibility ${it.slash}`, run: () => runAccessibilityCommand(it.slash) });
    out.push(
      { id: 'a11y:rules', label: 'Announcement rules', group: 'Commands', words: 'say mute lines pages events alt shift u /accessibility rules', run: () => runAccessibilityCommand('rules') },
      { id: 'cmd:quick-connect', label: 'New connection', group: 'Commands', words: 'connect host port quick', run: act('quick-connect') },
      { id: 'cmd:worlds', label: 'Worlds', group: 'Commands', words: 'manage add edit delete saved list', run: act('worlds') },
      { id: 'cmd:settings', label: 'Preferences', group: 'Commands', words: 'settings options', run: act('settings') },
      { id: 'cmd:help', label: 'Help', group: 'Commands', words: 'manual guide f1', run: act('help') },
      { id: 'cmd:about', label: 'About WaypointMU', group: 'Commands', words: 'version', run: act('about') },
    );
    if (capabilities.checkForUpdates)
      out.push({ id: 'cmd:update', label: 'Check for updates', group: 'Commands', words: 'update upgrade', run: () => void engine?.checkForUpdate?.().then(() => useUi.getState().openPrefs('general')).catch(() => undefined) });
    if (capabilities.bugReport) out.push({ id: 'cmd:bugreport', label: 'Report a bug', group: 'Commands', words: 'problem feedback', run: act('bugreport') });
    if (hasSession)
      out.push(
        { id: 'cmd:session-settings', label: 'Connection settings', group: 'Commands', words: 'encoding charset tls this world', run: act('session-settings') },
        { id: 'cmd:close-world', label: 'Close this world', group: 'Commands', words: 'disconnect leave end', run: act('close-session') },
        { id: 'cmd:search', label: 'Search the output', group: 'Commands', words: 'find scrollback', run: () => useUi.getState().setSearch(true) },
      );
    return out;
  }, [controller, engine, hasSession]);
}

export function useWorldEntries(): Entry[] {
  const controller = useControllerRef();
  const engine = useUi((s) => s.engine);
  const order = useSessions((s) => s.order);
  const sessions = useSessions((s) => s.sessions);
  const fg = useSessions((s) => s.fg);
  const important = useShell((s) => s.important);
  const [saved, setSaved] = useState<WorldConfig[]>([]);
  useEffect(() => {
    let live = true;
    void engine
      ?.listWorlds()
      .then((w) => live && setSaved(w))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine]);
  return useMemo(() => {
    const out: Entry[] = [];
    const openWorldIds = new Set<string>();
    for (const id of order) {
      const s = sessions[id];
      if (!s) continue;
      if (s.worldId && s.state !== 'ended') openWorldIds.add(s.worldId);
      const state = s.state === 'connected' ? 'connected' : s.state === 'connecting' ? 'connecting' : 'disconnected';
      const bits = [state, id === fg ? 'current world' : '', s.unread > 0 && id !== fg ? plural(s.unread, 'new line') : '', important[id] ? 'important' : ''].filter(Boolean);
      out.push({
        id: `open:${id}`,
        label: `${s.name}, ${bits.join(', ')}`,
        group: 'Open worlds',
        words: s.name,
        run: () => {
          controller?.switchTo(id);
          announce(`Switched to ${s.name}.`);
        },
      });
    }
    for (const w of saved) {
      if (openWorldIds.has(w.id)) continue;
      out.push({
        id: `saved:${w.id}`,
        label: `${w.name}, not connected`,
        group: 'Saved worlds',
        words: `${w.name} ${w.host} connect`,
        run: () => {
          if (!engine) return;
          announce(`Connecting to ${w.name}.`);
          void engine
            .connect({ worldId: w.id })
            .then((info) => {
              showConnected(engine, info);
              announce(`Switched to ${w.name}.`);
            })
            .catch((e: unknown) => useUi.getState().toast('error', String(e instanceof Error ? e.message : e)));
        },
      });
    }
    return out;
  }, [controller, engine, order, sessions, fg, important, saved]);
}

function FinderDialog({ kind }: { kind: FinderKind }) {
  const [q, setQ] = useState('');
  const [cur, setCur] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const worlds = useWorldEntries();
  const commands = useCommandEntries();
  const title = kind === 'worlds' ? 'Switch world' : 'Quick Access';
  const all = useMemo(() => (kind === 'worlds' ? worlds : [...commands, ...worlds]), [kind, worlds, commands]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return all;
    const parts = t.split(/\s+/);
    return all.filter((e) => parts.every((p) => `${e.label} ${e.words}`.toLowerCase().includes(p)));
  }, [all, q]);
  const groups = useMemo(() => {
    const g: { name: string; items: { e: Entry; index: number }[] }[] = [];
    shown.forEach((e, index) => {
      let last = g[g.length - 1];
      if (!last || last.name !== e.group) g.push((last = { name: e.group, items: [] }));
      last.items.push({ e, index });
    });
    return g;
  }, [shown]);

  const buttons = (): HTMLButtonElement[] => Array.from(list.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
  const focusAt = (i: number): void => {
    const b = buttons();
    const n = Math.max(0, Math.min(b.length - 1, i));
    setCur(n);
    b[n]?.focus();
  };
  useEffect(() => input.current?.focus(), []);
  useEffect(() => setCur(0), [q]);

  const run = (e: Entry): void => {
    useShell.getState().closeFinder();
    // the focus goes back first, then the command runs (it may open a dialog of its own)
    setTimeout(() => e.run(), 0);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowDown' && document.activeElement === input.current) {
      e.preventDefault();
      focusAt(0);
    } else if (e.target !== input.current && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      focusAt(cur + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.target !== input.current && e.key === 'Home') {
      e.preventDefault();
      focusAt(0);
    } else if (e.target !== input.current && e.key === 'End') {
      e.preventDefault();
      focusAt(buttons().length - 1);
    } else if (e.target !== input.current && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      input.current?.focus(); // typing from the list goes to the search field
    } else if (e.target === input.current && e.key === 'Enter' && shown[0]) {
      e.preventDefault();
      run(shown[0]);
    }
  };

  return (
    <Dialog title={title} onClose={() => useShell.getState().closeFinder()} size="medium" className="a11y-finder" describedBy={`${id}-d`}>
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- arrow keys move between the buttons of the list; every button is also reachable with Tab */}
      <div onKeyDown={onKey}>
        <p id={`${id}-d`}>
          {kind === 'worlds' ? 'Choose a world. Open worlds come first, then saved worlds that can be connected.' : 'Every command, and every world. Type to narrow the list.'} Down arrow moves into the list, Escape closes.
        </p>
        <label htmlFor={`${id}-q`}>{kind === 'worlds' ? 'Search worlds' : 'Search commands'}</label>
        <input id={`${id}-q`} ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-describedby={`${id}-n`} />
        <p id={`${id}-n`} className="hint" role="status">
          {shown.length === 0 ? 'Nothing matches.' : `${plural(shown.length, 'result')}.`}
        </p>
        <div ref={list}>
          {groups.map((g) => (
            <section key={g.name} aria-label={g.name}>
              <h3>{g.name}</h3>
              <ul className="finder-list">
                {g.items.map(({ e, index }) => (
                  <li key={e.id}>
                    <button type="button" tabIndex={index === cur ? 0 : -1} onFocus={() => setCur(index)} onClick={() => run(e)}>
                      {e.label}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </Dialog>
  );
}

export function Finder() {
  const kind = useShell((s) => s.finder);
  return kind ? <FinderDialog key={kind} kind={kind} /> : null;
}
