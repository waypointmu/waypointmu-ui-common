/*
 * The two finders of the accessible shell, one component:
 *   "Switch world"  worlds only: the open worlds first, then the saved worlds that are not open. A world is named by its name
 *                   and only what is exceptional follows (current, N new, important, disconnected, saved). Enter in the search
 *                   field picks the first match; the digits 1 to 9 pick the Nth open world (in the list, or when the field is empty).
 *   "Quick Access"  every command that exists in Accessibility mode, and the worlds.
 * A labelled dialog with a search field and a plain list of native buttons (one tab stop: arrow keys move). The count of matches is
 * said politely once the typing has stopped, never when the dialog opens. Escape closes it and the focus goes back to the toolbar
 * button that opened it. No hover, no timers. The wording: strings.ts, docs/accessibility-brevity.md.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { WorldConfig } from '@common/api/types';
import { toolbarItems } from './Toolbar';
import { useShell } from './shellStore';
import type { FinderKind } from './shellStore';
import { Dialog, announce, capabilities, handleMenuAction, runAccessibilityCommand, showConnected, useControllerRef, useSessions, useUi } from './deps';
import { lines, say, useLevel } from './strings';
import { COUNT_DEBOUNCE_MS, useDebounced } from './util';

interface Entry {
  id: string;
  /** the text of the button, and so its name */
  label: string;
  group: string;
  words: string;
  run: () => void;
}

/** The commands that exist in Accessibility mode (and nothing else): the toolbar's, and what the application menu offers. */
export function useCommandEntries(): Entry[] {
  const controller = useControllerRef();
  const engine = useUi((s) => s.engine);
  const hasSession = useSessions((s) => s.order.length > 0);
  const endedFront = useSessions((s) => !!s.fg && s.sessions[s.fg]?.state === 'ended');
  return useMemo(() => {
    const act = (a: string) => () => {
      if (controller) handleMenuAction(a, controller);
    };
    const out: Entry[] = [];
    for (const it of toolbarItems(endedFront))
      if (it.id !== 'quick')
        out.push({ id: `a11y:${it.id}`, label: it.label, group: 'Commands', words: `${it.what} ${it.keys ?? ''} /accessibility ${it.slash}`, run: () => runAccessibilityCommand(it.slash) });
    out.push(
      { id: 'a11y:rules', label: 'Announcement rules', group: 'Commands', words: 'say mute lines pages events alt shift u /accessibility rules', run: () => runAccessibilityCommand('rules') },
      { id: 'a11y:link', label: 'Open last link', group: 'Commands', words: 'url web browser /accessibility link', run: () => runAccessibilityCommand('link') },
      { id: 'a11y:menu', label: 'Menu', group: 'Commands', words: 'application menu alt shift h /accessibility menu', run: () => runAccessibilityCommand('menu') },
      { id: 'cmd:quick-connect', label: 'New connection', group: 'Commands', words: 'connect host port quick', run: act('quick-connect') },
      { id: 'cmd:worlds', label: 'Saved worlds', group: 'Commands', words: 'manage add edit delete saved list', run: act('worlds') },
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
  }, [controller, engine, hasSession, endedFront]);
}

/** The name of a world in a list: the name first, then only what is exceptional. `current` is the wording of the word itself; `here` marks the current world where the list says it by aria-current instead. */
export function worldName(name: string, o: { state: 'connecting' | 'connected' | 'ended' | 'saved'; current?: boolean; here?: boolean; unread?: number; important?: boolean; dup?: number }): string {
  const bits = [
    o.state === 'saved' ? say('w.saved') : o.state === 'connected' ? say('w.connected') : o.state === 'connecting' ? say('w.connecting') : say('w.disconnected'),
    o.current ? say('w.current') : '',
    !o.current && !o.here && o.unread && o.unread > 0 ? say('w.unread', { n: o.unread, lines: lines(o.unread) }) : '',
    o.important ? say('w.important') : '',
  ].filter(Boolean);
  return `${name}${o.dup && o.dup > 1 ? ` ${o.dup}` : ''}${bits.length ? `, ${bits.join(', ')}` : ''}`;
}

export function useWorldEntries(): Entry[] {
  const controller = useControllerRef();
  const engine = useUi((s) => s.engine);
  const order = useSessions((s) => s.order);
  const sessions = useSessions((s) => s.sessions);
  const fg = useSessions((s) => s.fg);
  const important = useShell((s) => s.important);
  const level = useLevel();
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
    // a saved world that is open is listed once, under Open (by its id, and by its name when the session came from an unsaved connection)
    const openWorldIds = new Set<string>();
    const openNames = new Set<string>();
    for (const id of order) {
      const s = sessions[id];
      if (!s) continue;
      // a disconnected world is still in the Open list (it can be reconnected), so it is not listed again as saved
      if (s.worldId) openWorldIds.add(s.worldId);
      openNames.add(s.name.toLowerCase());
      out.push({
        id: `open:${id}`,
        label: worldName(s.name, { state: s.state, current: id === fg, unread: s.unread, important: !!important[id] }),
        group: say('grp.open'),
        words: s.name,
        run: () => {
          controller?.switchTo(id);
          const said = say('sh.switched', { name: s.name });
          if (said) announce(said);
        },
      });
    }
    for (const w of saved) {
      if (openWorldIds.has(w.id) || openNames.has(w.name.toLowerCase())) continue;
      out.push({
        id: `saved:${w.id}`,
        label: worldName(w.name, { state: 'saved' }),
        group: say('grp.saved'),
        words: `${w.name} ${w.host} connect`,
        run: () => {
          if (!engine) return;
          const said = say('sh.connecting', { name: w.name });
          if (said) announce(said);
          void engine
            .connect({ worldId: w.id })
            .then((info) => {
              showConnected(engine, info);
              const done = say('sh.switched', { name: w.name });
              if (done) announce(done);
            })
            .catch((e: unknown) => useUi.getState().toast('error', String(e instanceof Error ? e.message : e)));
        },
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the level is read through say()
  }, [controller, engine, order, sessions, fg, important, saved, level]);
}

function FinderDialog({ kind }: { kind: FinderKind }) {
  const [q, setQ] = useState('');
  const [cur, setCur] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  useLevel(); // the words follow the Verbosity setting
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
  // The count is said politely once the typing has stopped, and never when the dialog opens (the live region starts empty).
  const settled = useDebounced(q, COUNT_DEBOUNCE_MS);
  const [count, setCount] = useState('');
  useEffect(() => {
    if (settled.trim() === '') return void setCount('');
    setCount(shown.length === 0 ? say('fnd.none') : shown.length === 1 ? say('fnd.one') : say('fnd.count', { n: shown.length }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the typing settles, not when the list re-renders
  }, [settled]);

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
  const openWorlds = shown.filter((e) => e.id.startsWith('open:'));
  const onKey = (e: KeyboardEvent): void => {
    const inField = e.target === input.current;
    if (e.key === 'ArrowDown' && document.activeElement === input.current) {
      e.preventDefault();
      focusAt(0);
    } else if (!inField && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      focusAt(cur + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (!inField && e.key === 'Home') {
      e.preventDefault();
      focusAt(0);
    } else if (!inField && e.key === 'End') {
      e.preventDefault();
      focusAt(buttons().length - 1);
    } else if (kind === 'worlds' && /^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && (!inField || q === '')) {
      // 1 to 9: the Nth open world, from the list or from an empty field (a digit typed into a search is a search)
      const w = openWorlds[Number(e.key) - 1];
      if (w) {
        e.preventDefault();
        run(w);
      }
    } else if (!inField && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      input.current?.focus(); // typing from the list goes to the search field
    } else if (inField && e.key === 'Enter' && shown[0]) {
      e.preventDefault();
      run(shown[0]);
    }
  };
  const desc = say(kind === 'worlds' ? 'sw.desc' : 'qa.desc');

  return (
    <Dialog title={title} onClose={() => useShell.getState().closeFinder()} size="medium" className="a11y-finder" describedBy={desc ? `${id}-d` : undefined}>
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- arrow keys move between the buttons of the list; every button is also reachable with Tab */}
      <div onKeyDown={onKey}>
        {desc && (
          <p id={`${id}-d`} className="sr-only">
            {desc}
          </p>
        )}
        <label htmlFor={`${id}-q`}>{say(kind === 'worlds' ? 'sw.label' : 'qa.label')}</label>
        <input id={`${id}-q`} ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        <p className="hint" role="status" aria-live="polite">
          {count}
        </p>
        <div ref={list}>
          {groups.map((g) => (
            <section key={g.name}>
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
