/*
 * Reconnecting a world that has disconnected, for the accessible shell: by hand (the toolbar button, the notice, Alt+Shift+K,
 * /accessibility reconnect, Quick Access) and by itself (Preferences, Connection, "Reconnect automatically": Off, Ask, On).
 * The engine only reconnects when asked (`engine.reconnect`, or a connect of the saved world: components/tabs/reconnect.ts); the
 * "On" mode is the retry loop here, a few tries with growing waits, and nothing was added to the engine for it.
 * Everything is said once: the disconnect by transitions.ts, the result here. docs/accessibility-brevity.md.
 */
import { create } from 'zustand';
import type { SessionInfo } from '../api/types';
import type { Controller } from '../state/controller';
import { useSessions, useUi } from '../state/stores';
import { reconnectTarget, replaceEnded } from '../components/tabs/reconnect';
import { announce } from './announce';
import { A11Y_KEYS } from './keys';
import { sayAt } from './strings';
import { levelOf } from './verbosity';
import { useA11y } from './store';
import { AUTO_TRIES } from './transitions';
import type { Snap } from './transitions';
import { displayWorldName } from '../lib/worldName';

interface RState {
  /** sessions being reconnected now */
  busy: Record<string, true>;
  /** why the last try failed, in short words */
  why: Record<string, string>;
  /** the notice was dismissed for this ended session */
  dismissed: Record<string, true>;
}
export const useReconnectState = create<RState>(() => ({ busy: {}, why: {}, dismissed: {} }));
/** Names of the worlds being reconnected: their connecting/connected notices are left to the reconnect, which says one thing. */
export const reconnecting = new Set<string>();

let controller: Controller | null = null;
/** The shell gives the window's controller (it closes the ended session that a new one replaces). */
export const bindController = (c: Controller | null): void => void (controller = c);

const KEY = A11Y_KEYS.KeyK.label;
const SHORT: Record<string, string> = {
  remote_closed: 'server closed it',
  reset: 'connection reset',
  timeout: 'timed out',
  tls_error: 'security error',
  connect_failed: 'could not connect',
  client_quit: 'you disconnected',
  squatter_stopped: 'relay stopped',
};
/** The reason in short words ("timed out", not "The connection timed out"). */
export const reasonShort = (reason: string | undefined): string => (reason ? SHORT[reason] ?? reason.replace(/_/g, ' ') : 'connection ended');
const errText = (e: unknown): string => String(e instanceof Error ? e.message : e).replace(/^Error: /, '').replace(/\.$/, '');
const set = (f: (s: RState) => Partial<RState>): void => useReconnectState.setState(f);
const lvl = () => levelOf(useA11y.getState());
const say = (id: Parameters<typeof sayAt>[1], vars: Record<string, string | number>): string => sayAt(lvl(), id, { key: KEY, n: AUTO_TRIES, ...vars }) ?? '';

/** Reconnect one ended world. Says the result once. `quietFail`: a retry loop that says only its last failure. */
export async function reconnectWorld(session: SessionInfo, quietFail = false): Promise<boolean> {
  const engine = useUi.getState().engine;
  if (!engine || useReconnectState.getState().busy[session.id]) return false;
  set((s) => ({ busy: { ...s.busy, [session.id]: true }, why: { ...s.why, [session.id]: '' } }));
  reconnecting.add(session.name);
  try {
    await replaceEnded(engine, controller, session, () => reconnectTarget(engine, session));
    const t = say('rc.ok', { w: displayWorldName(session.name) });
    if (t) announce(t);
    return true;
  } catch (e) {
    const why = errText(e);
    set((s) => ({ why: { ...s.why, [session.id]: why } }));
    if (!quietFail) announce(say('rc.fail', { why }));
    return false;
  } finally {
    set((s) => {
      const busy = { ...s.busy };
      delete busy[session.id];
      return { busy };
    });
    setTimeout(() => reconnecting.delete(session.name), 600);
  }
}

/** The front world, when it has disconnected. */
export function endedFront(): SessionInfo | null {
  const s = useSessions.getState();
  const cur = s.fg ? s.sessions[s.fg] : undefined;
  return cur && cur.state === 'ended' && !useUi.getState().consoleOpen ? cur : null;
}

/** Alt+Shift+K, /accessibility reconnect, the toolbar and Quick Access: reconnect the front world. */
export function reconnectFront(): Promise<boolean> {
  const s = useSessions.getState();
  if (!s.fg || useUi.getState().consoleOpen) {
    announce(say('rc.none', {}));
    return Promise.resolve(false);
  }
  const cur = endedFront();
  if (!cur) {
    announce(say('rc.notended', {}));
    return Promise.resolve(false);
  }
  return reconnectWorld(cur);
}

const WAITS_MS = [3000, 15000, 45000];

/** "Reconnect automatically: On": after an unexpected disconnect, try again a few times, and say the last failure once. */
export class AutoReconnector {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  see(prev: Snap, next: Snap, mode: 'off' | 'ask' | 'on'): void {
    for (const [id, s] of Object.entries(next.sessions)) {
      const was = prev.sessions[id];
      if (mode === 'on' && was && was.state !== 'ended' && s.state === 'ended' && s.endReason !== 'client_quit') this.run(id, 0);
    }
    for (const id of [...this.timers.keys()]) if (!next.sessions[id] || next.sessions[id].state !== 'ended') this.cancel(id);
  }
  private cancel(id: string): void {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
  }
  private run(id: string, i: number): void {
    this.cancel(id);
    this.timers.set(
      id,
      setTimeout(() => {
        const cur = useSessions.getState().sessions[id];
        if (!cur || cur.state !== 'ended') return;
        const t = say('rc.try', { w: displayWorldName(cur.name), i: i + 1, n: AUTO_TRIES });
        if (t) announce(t);
        void reconnectWorld(cur, true).then((ok) => {
          if (ok) return;
          if (i + 1 < AUTO_TRIES) return this.run(id, i + 1);
          announce(say('rc.gaveup', { w: displayWorldName(cur.name), why: useReconnectState.getState().why[id] || reasonShort(cur.endReason) }));
        });
      }, WAITS_MS[i] ?? WAITS_MS[WAITS_MS.length - 1]),
    );
  }
  dispose(): void {
    for (const id of [...this.timers.keys()]) this.cancel(id);
  }
}
