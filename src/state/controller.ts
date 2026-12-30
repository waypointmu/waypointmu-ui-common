import { can } from '../lib/caps';
import { toggleDevTools, winnav } from '../devtools/winnav';
import { purgeDraftOfClosed } from '../lib/draftPurge';
import { actionUnavailable, UNAVAILABLE_TEXT, unavailableName } from '../a11y/gate';
import { announce } from '../a11y/announce';
import { onA11yEvent, onLiveLine } from '../a11y/annotation';
import { useRules } from '../a11y/rules/store';
import {
  installDiagHooks,
  logEnvironment,
  logPageSnapshot,
  registerDiagProvider,
  setDiagEngine,
} from '../lib/diaglog';
import { handleSpeechEvent, loadSpeechInfo, resetSpeech } from './speech';
import { muteOf } from './soundMute';
import type { EngineAPI, Line, SessionInfo } from '../api/types';
import { CONSOLE_ID, getBuffer, dropBuffer, renameBuffer, setBufferCap, useSessions, useSettings, useUi } from './stores';
import { recordProblem } from '../lib/problems';
import { toggleObjectEditor } from '../screens/objectEditor';
import { useScreens } from '../screens/store';
import { runUndoRedo } from '../lib/editcommands';
import { setThemes } from '../themes';
import { lineText } from '../lib/runs';
import { showMudlet } from '../lib/features';
import { parts } from '../parts';
import { applyLocalWorld, refreshLinks, useRelayLinks } from './relayLinks';
import { applyLostEvent, useLost } from './lost';
import { applyControl, applyControlRequest, refreshControl, useControl } from './control';
import { placeEarlier } from './earlier';
import { displayWorldName } from '../lib/worldName';
import { runLauncherCommand } from '../components/chrome/runCommand';

/** A world the engine brought to the front before the window knew of it, and when. */
let pendingFg: { id: string; at: number } | null = null;
/** How long such a world waits for its "session" event before the request is forgotten. */
const PENDING_FG_MS = 5_000;

/** A world came to the front in the engine (one you connected to, or the first): show its tab. */
function showForeground(id: string): void {
  const s = useSessions.getState();
  if (s.fg !== id) s.setFg(id);
  useUi.getState().showConsole(false);
}

/**
 * Shows a world the user just connected to (Quick connect, Worlds > Connect, Reconnect): its tab
 * becomes the active one and the engine brings it to the front. A world through a squatter is
 * focused there too. Only for connections the user asked for: background ones (the worlds
 * connected at start) never take the front.
 */
export function showConnected(engine: EngineAPI, info: SessionInfo): void {
  const s = useSessions.getState();
  if (!s.sessions[info.id]) s.upsert(info);
  pendingFg = null;
  showForeground(info.id);
  void engine.foreground(info.id).catch(() => undefined);
}

/** Sessions that need attention when the UI attaches: unread output or ended. */
/** One native notification per world per this long for ordinary text (a bell has its own, shorter limit). */
const NOTIFY_QUIET_MS = 60_000;
const lastNotified = new Map<string, number>();

/** Show a native notification for a world, unless the setting is off or one was shown for it very recently. */
function notifyDesktop(engine: EngineAPI, session: string, body: string, quietMs: number): void {
  if (!useSettings.getState().settings.notifications) return;
  const now = Date.now();
  if (now - (lastNotified.get(session) ?? 0) < quietMs) return;
  lastNotified.set(session, now);
  const name = displayWorldName(useSessions.getState().sessions[session]?.name) || 'WaypointMU';
  void engine
    .notify(name, body.length > 160 ? `${body.slice(0, 157)}...` : body, session)
    .catch(() => undefined);
}

/** New text in a world that is not in front (another tab, or the window is in the background). */
function notifyLine(engine: EngineAPI, l: Line): void {
  const s = useSessions.getState();
  if (l.session === s.fg && typeof document !== 'undefined' && document.hasFocus()) return;
  const text = lineText(l.spans).trim();
  if (text) notifyDesktop(engine, l.session, text, NOTIFY_QUIET_MS);
}

/** The taskbar button (Dock icon) is lit while the window is in the background and new text has arrived; coming back clears it. */
let flashing = false;
/** When the last "see the Script log" note was shown. */
let lastScriptNote = 0;
function flashTaskbar(engine: EngineAPI, kind: string): void {
  if (flashing || kind === 'echo' || !useSettings.getState().settings.taskbarFlash) return;
  if (typeof document === 'undefined' || document.hasFocus()) return;
  flashing = true;
  void engine.requestAttention(true).catch(() => undefined);
}
/** The window came back to the front: clear the light. */
export function clearTaskbarFlash(engine: EngineAPI): void {
  if (!flashing) return;
  flashing = false;
  void engine.requestAttention(false).catch(() => undefined);
}

export function awaySessions(list: readonly SessionInfo[]): SessionInfo[] {
  return list.filter((s) => s.unread > 0 || s.state === 'ended');
}

export interface Controller {
  dispose(): void;
  /** Flush batched lines now (tests). */
  flush(): void;
  switchTo(id: string): void;
  dismiss(id: string): Promise<void>;
  /** Closes this world's tab only if it is (still) ended: never disconnects or hides a live one. */
  closeEnded(id: string): Promise<void>;
  /** Closes every ended world's tab for good; live ones are left alone. */
  dismissEnded(): Promise<void>;
  loadOlder(id: string, limit?: number): Promise<number>;
}

const INITIAL_LOAD = 2000;

/** Whether the game's prompt belongs in the input line (setting promptInInput, on unless turned off). */
const promptInInput = (): boolean => useSettings.getState().settings.promptInInput !== false;
const isPromptLine = (l: Line): boolean => l.prompt === true && l.kind === 'game';

/**
 * A page of lines with the game's prompts taken out (they are the input line's, not output); the
 * newest one of them is the session's prompt when none is known yet (a window that loads late, a
 * relay-attached world whose prompt came before this window did).
 */
function withoutPrompts(session: string, page: Line[], first = false): Line[] {
  if (!promptInInput() || !page.some(isPromptLine)) return page;
  if (first && !useSessions.getState().prompts[session]) {
    // a prompt the player (or another device) already answered, an echoed line after it, is not pending
    const lastEcho = page.map((l) => l.kind).lastIndexOf('echo');
    const last = [...page].reverse().find(isPromptLine);
    if (last && page.lastIndexOf(last) > lastEcho) useSessions.getState().setPrompt(session, last.spans.map((x) => x.s).join(''), last.spans);
  }
  return page.filter((l) => !isPromptLine(l));
}

/**
 * Wires an EngineAPI to the stores: loads settings/worlds/sessions, subscribes to engine events,
 * batches `line` events per animation frame, and acks what the user is looking at.
 */
export async function startController(
  engine: EngineAPI,
  opts: { raf?: (cb: () => void) => void } = {},
): Promise<Controller> {
  // The next frame, or a short while later when no frame comes: a web view stops giving animation
  // frames to a window that is completely covered (WKWebView does), and the game's lines must not
  // wait for it to be uncovered.
  const raf =
    opts.raf ??
    ((cb: () => void): void => {
      let done = false;
      const run = (): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        cb();
      };
      const timer = setTimeout(run, 100);
      requestAnimationFrame(run);
    });
  pendingFg = null;
  const ui = useUi.getState();
  ui.setEngine(engine);

  let disposed = false;
  let pending = new Map<string, Line[]>();
  let scheduled = false;
  const ackTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const ackLater = (id: string): void => {
    if (ackTimers.has(id)) return;
    ackTimers.set(
      id,
      setTimeout(() => {
        ackTimers.delete(id);
        const p = useSessions.getState().paused[id];
        if (disposed || p?.paused || useSessions.getState().fg !== id) return;
        const seq = Math.floor(getBuffer(id).last);
        if (seq > 0) void engine.ack(id, seq).catch(() => undefined);
      }, 250),
    );
  };

  const flush = (): void => {
    scheduled = false;
    if (pending.size === 0) return;
    const batch = pending;
    pending = new Map();
    const changed: string[] = [];
    for (const [id, lines] of batch) {
      if (getBuffer(id).merge(lines) > 0) changed.push(id);
    }
    if (changed.length) {
      useSessions.getState().bump(changed);
      const fg = useSessions.getState().fg;
      if (fg && changed.includes(fg)) ackLater(fg);
    }
  };

  const schedule = (): void => {
    if (scheduled) return;
    scheduled = true;
    raf(flush);
  };

  const reloadSession = async (id: string): Promise<void> => {
    // lines received but not merged yet were committed before this reset, so the engine's answer
    // covers every one that is still wanted: merging them afterwards would bring back what a page
    // clear (Pueblo's <xch_page clear=text>) just removed
    pending.delete(id);
    dropBuffer(id);
    const raw = await engine.scrollback(id, { limit: INITIAL_LOAD }).catch(() => [] as Line[]);
    const page = withoutPrompts(id, raw, true);
    const b = getBuffer(id);
    const { lines, earlier } = placeEarlier(page, b.lowest);
    b.merge(lines);
    if (earlier || lines.length + (raw.length - page.length) < INITIAL_LOAD) b.exhausted = true;
    useSessions.getState().bump([id]);
  };

  // A session this window first hears of after it started (a relay's, which attaches when its link
  // is up, not before the window): its scrollback is read now. Everything the engine keeps for it
  // that was not sent as live lines is there: the lines this computer kept of the tab from earlier
  // runs (a new relay session starts empty), the session's own lines the spool held. Without it the
  // tab showed only what arrived live afterwards, an empty text area when nothing had yet. The page
  // merges by line number, so a live line that arrived first is not shown twice.
  const loadFirstPage = async (id: string): Promise<void> => {
    const raw = await engine.scrollback(id, { limit: INITIAL_LOAD }).catch(() => [] as Line[]);
    if (disposed || !useSessions.getState().sessions[id]) return;
    const page = withoutPrompts(id, raw, true);
    const b = getBuffer(id);
    const { lines, earlier } = placeEarlier(page, b.lowest);
    b.merge(lines);
    if (earlier || lines.length + (raw.length - page.length) < INITIAL_LOAD) b.exhausted = true;
    useSessions.getState().bump([id]);
  };

  const offs: (() => void)[] = [];
  // the diagnostics log: the page's errors, its environment and its part of every snapshot (docs/DIAGNOSTICS.md)
  try {
    const info = await engine.diagInfo();
    setDiagEngine(engine, info.available); // the Go side keeps what the level asks for
    useUi.setState({ diagAvailable: info.available });
    if (info.available) {
      offs.push(installDiagHooks());
      offs.push(
        registerDiagProvider('tabs', () => {
          const s = useSessions.getState();
          return [
            `fg=${s.fg ?? '(none)'} tabs=[${s.order.map((id) => `${id}:${JSON.stringify(s.sessions[id]?.name ?? '')}:${s.sessions[id]?.state ?? '?'}:mute=${muteOf(id) || 'audible'}`).join(', ')}] globalMute=${useSettings.getState().settings.soundMuted} dialog=${useUi.getState().dialog ?? 'none'}`,
          ];
        }),
      );
      offs.push(engine.on('diag-snapshot', ({ why }) => logPageSnapshot(why)));
      logEnvironment();
    }
  } catch {
    setDiagEngine(null, false);
  }
  offs.push(
    engine.on('line', (l) => {
      // a prompt of a relay-attached world arrives as a line flagged prompt: it is the input line's, and
      // replaces the one before (the engine's own sessions send a "prompt" event instead)
      if (isPromptLine(l) && promptInInput()) {
        useSessions.getState().setPrompt(l.session, l.spans.map((x) => x.s).join(''), l.spans);
        return;
      }
      // a line sent to the game (from this window or another device) answers the prompt
      if (l.kind === 'echo' && promptInInput() && useSessions.getState().prompts[l.session]) useSessions.getState().setPrompt(l.session, '');
      // a replayed line is shown like any other; nobody is told of it
      if (!l.replay) {
        if (l.a11y) onLiveLine(l, l.session === useSessions.getState().fg ? undefined : sessionName(l.session));
        flashTaskbar(engine, l.kind);
        if (l.kind === 'game') notifyLine(engine, l);
      }
      const arr = pending.get(l.session);
      if (arr) arr.push(l);
      else pending.set(l.session, [l]);
      schedule();
    }),
    // the client's own screen: its lines are kept under CONSOLE_ID and flow through the same batching as a session's
    engine.on('console', (l) => {
      const line = { ...l, session: CONSOLE_ID };
      const arr = pending.get(CONSOLE_ID);
      if (arr) arr.push(line);
      else pending.set(CONSOLE_ID, [line]);
      schedule();
    }),
    engine.on('session', (info) => {
      const known = !!useSessions.getState().sessions[info.id];
      useSessions.getState().upsert(info);
      if (!known) void loadFirstPage(info.id);
      // the engine brought this session forward before the window had heard of it
      if (pendingFg && pendingFg.id === info.id) {
        const fresh = Date.now() - pendingFg.at < PENDING_FG_MS;
        pendingFg = null;
        if (fresh) showForeground(info.id);
      }
    }),
    engine.on('status', (p) => useSessions.getState().setStatus(p.session, p.fields)),
    engine.on('prompt', (p) => {
      useSessions.getState().setPrompt(p.session, p.text, p.spans);
      // setting off: the prompt is a line of output, as it was before the input line took it
      if (!promptInInput() && p.text) {
        const line: Line = { session: p.session, seq: 0, ts: Date.now(), kind: 'game', prompt: true, spans: p.spans?.length ? p.spans : [{ s: p.text }] };
        const arr = pending.get(p.session);
        if (arr) arr.push(line);
        else pending.set(p.session, [line]);
        schedule();
      }
    }),
    // a script error sent only to the Script log: one note at a time while the log window is closed
    engine.on('script-log', (e) => {
      const u = useUi.getState();
      if (u.dialog === 'scriptlog' || useSettings.getState().settings.scriptErrors !== 'log') return;
      const now = Date.now();
      if (now - lastScriptNote < 10_000) return;
      lastScriptNote = now;
      const what = `${e.lang === 'js' ? 'JavaScript' : 'Lua'} ${e.level === 'warn' ? 'warning' : 'error'}`;
      u.toast(
        e.level === 'warn' ? 'warn' : 'error',
        `${what} in ${e.world || 'the console'}: see View > Script Log.`,
      );
    }),
    engine.on('notice', (n) => {
      const target = n.session ?? useSessions.getState().fg;
      if (target && useSessions.getState().sessions[target]) {
        const b = getBuffer(target);
        b.addLocal(target, n.text);
        useSessions.getState().bump([target]);
      }
      if (n.level !== 'info') recordProblem('engine', n.text);
      if (n.level !== 'info' || !target) useUi.getState().toast(n.level, n.text);
    }),
    engine.on('session-renamed', ({ from, to }) => {
      // lines waiting for the batch keep their tab
      const waiting = pending.get(from);
      if (waiting) {
        pending.delete(from);
        const arr = pending.get(to);
        pending.set(to, arr ? [...waiting, ...arr] : waiting);
      }
      renameBuffer(from, to);
      useSessions.getState().rename(from, to);
    }),
    // a relay tab's world changed (linked, unlinked): its local world id and tab key follow; the link list is read again
    engine.on('session-local-world', (e) => {
      applyLocalWorld(e);
      void refreshLinks(engine);
    }),
    // a world on a relay may be linked to the saved world it was opened from: ask in the tab, never link unasked
    engine.on('relay-link-offer', (o) => {
      if (!useRelayLinks.getState().offer(o)) return;
      useUi.getState().toast('info', `${displayWorldName(o.name)} can be linked to its relay world: see the strip above the output, or the tab's menu.`);
    }),
    // the relay's record came back after the relay was paired again: a notice, the tab follows by itself
    engine.on('relay-relinked', ({ id, name }) => {
      const text = `${name} is connected to its relay again.`;
      if (useSessions.getState().sessions[id]) {
        getBuffer(id).addLocal(id, text);
        useSessions.getState().bump([id]);
      }
      useUi.getState().toast('info', text);
      void refreshLinks(engine);
    }),
    // who controls a relay session (docs/design/38): the status segment, the tab badge and the request prompt follow
    engine.on('control', (v) => applyControl(v)),
    engine.on('control.request', (r) => applyControlRequest(r)),
    engine.on('control.request.closed', ({ session }) => useControl.getState().closeRequests(session)),
    engine.on('lost', (e) => applyLostEvent(e)),
    engine.on('session-removed', ({ id }) => {
      useControl.getState().remove(id);
      useLost.getState().dismiss(id);
      useRelayLinks.getState().dropSession(id);
      dropBuffer(id);
      const gone = useSessions.getState().sessions[id];
      useSessions.getState().remove(id);
      purgeDraftOfClosed(gone, Object.values(useSessions.getState().sessions));
    }),
    engine.on('squatter', (q) => {
      useUi.getState().patchSquatter({
        id: q.id,
        state: q.state,
        problem: q.problem,
        message: q.message,
        sessions: q.sessions,
      });
      if (q.suspended !== undefined) useUi.getState().setSuspended(q.suspended);
    }),
    // a relay's worlds, live (its group in the World manager); a rename there renames local shortcuts too,
    // which the engine tells with the worlds event, and the tab follows its session's new name
    engine.on('relay-worlds', (b) => useUi.getState().setRelayBook(b)),
    engine.on('worlds', () => {
      void refreshLinks(engine);
      // the world list changed behind the UI's back (TinyFugue renamed a world): reload it
      void engine.listWorlds().then((w) => useUi.getState().setWorlds(w));
    }),
    engine.on('control-pending', (p) => {
      const name = displayWorldName(useSessions.getState().sessions[p.session]?.name) || 'TfScript';
      useUi
        .getState()
        .toast('info', `Waiting for TinyFugue's user to allow ${p.axis} = ${p.mode} on ${name}…`);
    }),
    engine.on('suspend', ({ suspended }) => useUi.getState().setSuspended(suspended)),
    engine.on('away', ({ sessions }) => {
      const ids = sessions.map((a) => a.session).filter((id) => !!useSessions.getState().sessions[id]);
      if (ids.length === 0) return;
      useUi.getState().setAway(ids);
      useUi.getState().openDialog('away');
    }),
    // the data layer's lines for a relay tab arrived after the tab was shown: take them in
    engine.on('history', ({ session }) => {
      if (useSessions.getState().sessions[session]) void reloadSession(session);
    }),
    engine.on('foreground', ({ session }) => {
      pendingFg = null;
      if (useSessions.getState().sessions[session]) showForeground(session);
      // the engine's events can overtake each other (a session's state is coalesced to its newest
      // value): a world brought forward before its "session" event is shown when that arrives
      else if (session) pendingFg = { id: session, at: Date.now() };
    }),
    engine.on('reset', ({ session }) => {
      void reloadSession(session);
    }),
    engine.on('expire', ({ session, name, all }) => {
      const b = getBuffer(session);
      if (all ? b.expireAll() : b.expire(name)) useSessions.getState().bump([session]);
    }),
    engine.on('menu', ({ action }) => handleMenuAction(action, controller)),
    // a package's manifest launcher item chosen in a native menu: run what it names, as the launcher does
    engine.on('launcher-command', ({ command }) => runLauncherCommand(command, controller)),
    // start-up's restore step (waypointmu docs/design/08): the worlds marked "connect at start"
    engine.on('boot-restore', () => void autoConnect(engine)),
    engine.on('emojitype', ({ on }) => {
      useSettings.setState((st) => ({ settings: { ...st.settings, emojiType: on } }));
    }),
    // a hook's or a typed /a11y say and /a11y sound (outside any line)
    engine.on('a11y', (p) => onA11yEvent(p, !p.session || p.session === useSessions.getState().fg ? undefined : sessionName(p.session))),
    // the engine's announcement rules (/a11y list -j): the rule builder's list
    engine.on('a11y-rules', (p) => useRules.getState().setRules(p.rules)),
    engine.on('bell', (b) => {
      const s = useSessions.getState();
      if (b.session === s.fg && document.hasFocus()) return;
      notifyDesktop(engine, b.session, 'Bell', 5000);
    }),
    // clicking a native notification brings that world forward
    engine.on('notify-click', ({ session }) => {
      if (session && useSessions.getState().sessions[session]) controller.switchTo(session);
    }),
  );

  // speech to text (docs/design/18 B7): what the engine can do, then its events
  resetSpeech();
  offs.push(engine.on('speech', (e) => handleSpeechEvent(engine, e)));
  void loadSpeechInfo(engine);

  // the themes (standard and the themes folder): loaded now and whenever the folder changes
  let themeProblems = '';
  const loadThemes = (): void => {
    void engine
      .listThemes()
      .then((set) => {
        const problems = setThemes(set);
        const now = JSON.stringify(problems);
        if (now !== themeProblems) for (const p of problems) ui.toast('warn', `${p.file}: ${p.error}`);
        themeProblems = now;
      })
      .catch(() => undefined);
  };
  offs.push(engine.on('themes-changed', loadThemes));
  loadThemes();

  const [settings, worlds, squatters, sessions] = await Promise.all([
    engine.getSettings(),
    engine.listWorlds(),
    engine.listSquatters(),
    engine.listSessions(),
  ]);
  useSettings.getState().set(settings);
  setBufferCap(settings.scrollbackLines);
  ui.setWorlds(worlds);
  ui.setSquatters(squatters);
  // a window that reloads while its squatter sessions are suspended keeps showing Resume
  if (squatters.some((q) => q.suspended)) ui.setSuspended(true);
  useSessions.getState().setAll(sessions);
  void refreshLinks(engine);
  void refreshControl(engine);

  const away = awaySessions(sessions);
  const connected = sessions.find((s) => s.state === 'connected') ?? sessions[0];
  const fg = connected?.id ?? null;
  useSessions.getState().setFg(fg);
  if (fg) void engine.foreground(fg).catch(() => undefined);
  ui.showConsole(!fg); // with a world to show it opens in front; the console is one tab away. With none, the console is the screen
  // the console's lines so far (the start-up output happened before this page was listening); later lines arrive as events
  const consoleSoFar = await engine.consoleLines(0).catch(() => [] as Line[]);
  if (consoleSoFar.length) {
    getBuffer(CONSOLE_ID).merge(consoleSoFar.map((l) => ({ ...l, session: CONSOLE_ID })));
    useSessions.getState().bump([CONSOLE_ID]);
  }

  await Promise.all(
    sessions.map(async (s) => {
      const raw = await engine.scrollback(s.id, {
        limit: Math.min(INITIAL_LOAD, settings.scrollbackLines),
      });
      const page = withoutPrompts(s.id, raw, true);
      const b = getBuffer(s.id);
      const { lines, earlier } = placeEarlier(page, b.lowest);
      b.merge(lines);
      if (earlier || lines.length + (raw.length - page.length) < Math.min(INITIAL_LOAD, settings.scrollbackLines))
        b.exhausted = true;
    }),
  );
  useSessions.getState().bump(sessions.map((s) => s.id));
  if (away.length) {
    useUi.getState().setAway(away.map((s) => s.id));
    useUi.getState().openDialog('away');
  }
  if (fg) ackLater(fg);

  // After sleep or a network change the link to a squatter is usually dead: retry at once when the
  // window is shown again or the network returns, instead of waiting out the backoff.
  let lastNudge = 0;
  const nudge = (): void => {
    const now = Date.now();
    if (disposed || now - lastNudge < 2000) return;
    lastNudge = now;
    void engine.nudgeSquatters().catch(() => undefined);
  };
  const onVisible = (): void => {
    if (document.visibilityState === 'visible') nudge();
  };
  window.addEventListener('online', nudge);
  window.addEventListener('focus', nudge);
  const unflash = (): void => clearTaskbarFlash(engine);
  window.addEventListener('focus', unflash);
  const unflashVisible = (): void => {
    if (document.visibilityState === 'visible') unflash();
  };
  document.addEventListener('visibilitychange', unflashVisible);
  document.addEventListener('visibilitychange', onVisible);
  offs.push(() => {
    window.removeEventListener('online', nudge);
    window.removeEventListener('focus', nudge);
    window.removeEventListener('focus', unflash);
    document.removeEventListener('visibilitychange', unflashVisible);
    document.removeEventListener('visibilitychange', onVisible);
  });

  const controller: Controller = {
    dispose() {
      disposed = true;
      lastNotified.clear();
      offs.forEach((o) => o());
      ackTimers.forEach((t) => clearTimeout(t));
    },
    flush,
    switchTo(id) {
      const s = useSessions.getState();
      if (!s.sessions[id]) return;
      pendingFg = null; // the user's own choice wins over a world the engine brought forward earlier
      useUi.getState().showConsole(false);
      s.setFg(id);
      void engine.foreground(id).catch(() => undefined);
      if (!s.paused[id]?.paused) ackLater(id);
    },
    async dismiss(id) {
      const wasFg = useSessions.getState().fg === id;
      const gone = useSessions.getState().sessions[id];
      await engine.dismiss(id);
      dropBuffer(id);
      useSessions.getState().remove(id);
      // closing a world purges what was typed in it and never sent, as it purges its history
      purgeDraftOfClosed(gone, Object.values(useSessions.getState().sessions));
      // closing a tab you were not on never changes which world is in front (and never tells the engine a stale one)
      const fgNow = useSessions.getState().fg;
      if (wasFg && fgNow) void engine.foreground(fgNow).catch(() => undefined);
    },
    async closeEnded(id) {
      if (useSessions.getState().sessions[id]?.state === 'ended') await controller.dismiss(id);
    },
    async dismissEnded() {
      const { order, sessions } = useSessions.getState();
      for (const id of order.filter((i) => sessions[i]?.state === 'ended')) {
        await controller.closeEnded(id).catch((e: unknown) => useUi.getState().toast('error', String(e)));
      }
    },
    async loadOlder(id, limit = 1000) {
      const b = getBuffer(id);
      if (b.exhausted || b.first <= 1) {
        b.exhausted = true;
        return 0;
      }
      const raw = await engine.scrollback(id, { beforeSeq: Math.ceil(b.first), limit });
      const page = withoutPrompts(id, raw);
      const { lines, earlier } = placeEarlier(page, b.lowest);
      const added = b.merge(lines);
      // the earlier-history block is the start of the history: nothing older can be asked for
      if (earlier || lines.length + (raw.length - page.length) < limit) b.exhausted = true;
      if (added) useSessions.getState().bump([id]);
      return added;
    },
  };
  return controller;
}

/**
 * A menu item was chosen. The native menu (macOS) sends it as a `menu` event; the in-window menu bar
 * (Windows and Linux) calls this directly.
 */
/** Connects the worlds marked "connect at start", once per start (the engine hands out one claim). */
export async function autoConnect(engine: EngineAPI): Promise<void> {
  try {
    if (!(await engine.claimAutoConnect())) return;
    for (const w of await engine.listWorlds()) {
      // in the background: a world connecting at start never takes the tab you are on
      if (w.autoConnect && w.id) await engine.connect({ worldId: w.id, background: true }).catch(() => undefined);
    }
  } catch {
    /* the engine is not ready: nothing to connect */
  }
}

export function handleMenuAction(action: string, controller: Controller): void {
  const u = useUi.getState();
  // Accessibility mode has no File Manager, Object Editor, developer tools, widget layout or Package Manager: one plain line
  if (actionUnavailable(action)) {
    announce(UNAVAILABLE_TEXT(unavailableName(action)));
    return;
  }
  // the native menu of the accessible shell (Accessibility menu): a11y-<command> is /accessibility <command>
  if (action.startsWith('a11y-')) {
    void import('../a11y/commands').then((m) => m.runAccessibilityCommand(action.slice(5) as never));
    return;
  }
  const s = useSessions.getState();
  const engine = u.engine;
  switch (action) {
    case 'quick-connect':
      u.openDialog('quick');
      break;
    case 'worlds':
      u.openDialog('worlds');
      break;
    case 'settings':
      u.openDialog('settings');
      break;
    case 'check-updates': {
      // the application menu's Check for Updates...: look, then show Settings at Updates with what was found
      const show = () => u.openPrefs('updates');
      if (engine?.checkForUpdate) {
        u.toast('info', 'Checking for updates...');
        void engine.checkForUpdate().then(show, show);
      } else show();
      break;
    }
    case 'session-settings':
      if (s.fg && s.sessions[s.fg]) u.openSessionSettings(s.fg);
      else u.toast('info', 'No connection is open: there are no connection settings to show.');
      break;
    case 'help':
      u.openDialog('help');
      break;
    case 'devtools':
      toggleDevTools();
      break;
    case 'winnav-next':
    case 'winnav-prev':
    case 'winnav-world':
    case 'winnav-close':
    case 'winnav-hints':
      winnav(action.slice('winnav-'.length));
      break;
    case 'winnav-mode':
      winnav('mode');
      break;
    case 'winnav-focus':
      winnav('focus', 'toggle');
      break;
    case 'about':
      u.openDialog('about');
      break;
    case 'diagnostics':
      u.openDialog('diagnostics');
      break;
    case 'bugreport': // Tools > Report a Bug
      u.openDialog('bugreport');
      break;
    case 'diaglog':
      u.openDialog('diaglog');
      break;
    case 'relay-history':
      u.openDialog('relayhistory');
      break;
    case 'libraries':
      u.openDialog('libraries');
      break;
    case 'layout-settings': // Preferences > Display > GMCP+, /widget settings
      u.openDialog('gplus');
      break;
    case 'safe-restart': // no libraries, startup files or extensions: for repairs
      void u.engine?.restartSafe();
      break;
    case 'scriptlog':
      u.openDialog('scriptlog');
      break;
    case 'packages':
      u.openDialog('packages');
      break;
    case 'widget-manager':
      u.openDialog('widget-manager');
      break;
    case 'files': // the File Manager: only where a shell registered it and turned it on
      if (can('fileBrowser') && parts().filesEnabled?.()) u.openDialog('files');
      break;
    case 'mudletrepo':
      if (showMudlet()) u.openDialog('mudletrepo');
      break;

      break;
    case 'search':
      u.setSearch(true);
      break;
    case 'editor':
      toggleObjectEditor();
      break;
    case 'undo':
    case 'redo':
      // a screen's frame is out of this window's reach: it is asked to do it
      if (u.view === 'screen') useScreens.getState().command(action);
      else runUndoRedo(action);
      break;
    case 'suspend':
      if (u.squatters.length === 0) {
        u.toast(
          'info',
          'Nothing to suspend: this window is not attached to a wpmu (pair one in the World manager: New group..., Relay).',
        );
        break;
      }
      void engine
        ?.suspend()
        .then((n) =>
          u.toast(
            'info',
            n > 0
              ? `Detached ${n} session${n === 1 ? '' : 's'}: ${n === 1 ? 'it keeps' : 'they keep'} running in wpmu. Resume to catch up.`
              : 'Suspended: no session was attached.',
          ),
        )
        .catch((e: unknown) => u.toast('error', String(e instanceof Error ? e.message : e)));
      break;
    case 'squatters':
    case 'relays':
      u.openRelays(); // relays are groups in the World manager (waypointmu docs/design/27)
      break;
    case 'resume':
      void engine
        ?.resume()
        .catch((e: unknown) => u.toast('error', String(e instanceof Error ? e.message : e)));
      break;
    case 'quit':
      void engine?.quit().catch(() => undefined);
      break;
    case 'close-session': {
      // in the editor view Cmd-W closes the active object tab, never the connection
      if (u.view === 'screen') {
        useScreens.getState().command('close-tab');
        break;
      }
      const cur = s.fg ? s.sessions[s.fg] : undefined;
      if (!cur) break;
      if (cur.state === 'ended') void controller.dismiss(cur.id);
      else void engine?.disconnect(cur.id).catch(() => undefined);
      break;
    }
    default:
      break;
  }
}

/** A world's name for what is spoken about it. */
function sessionName(id: string): string {
  return useSessions.getState().sessions[id]?.name ?? id;
}
