/*
 * What is announced when something changes (audit P1.1, P1.6): only transitions, never a ticking value.
 * Activity in other worlds is in activity.ts. Pure: compares two snapshots and says what to announce.
 */
import { lines, sayAt } from './strings';
import { A11Y_KEYS } from './keys';

/** How many times a world is reconnected by itself (Reconnect automatically: On). */
export const AUTO_TRIES = 3;
import type { Level } from './verbosity';
import { displayWorldName } from '../lib/worldName';

export interface SessionSnap {
  name: string;
  state: 'connecting' | 'connected' | 'ended';
  link?: 'attached' | 'detached' | 'unreachable';
  unread: number;
  /** why it ended (client_quit: you did it) */
  endReason?: string;
}
export interface Snap {
  fg: string | null;
  sessions: Record<string, SessionSnap>;
  paused: { paused: boolean; more?: boolean; unread: number } | undefined;
}
export interface TransitionPrefs {
  announceConnection: boolean;
  announcePause: boolean;
  /** the wording level (the Verbosity setting); Normal when not given */
  level?: Level;
  /** after a disconnect: reconnect by itself (on), offer it (ask), or say nothing about it (off) */
  autoReconnect?: 'off' | 'ask' | 'on';
  /** worlds being reconnected right now: their connecting and connected notices are left to the reconnect, which says them once */
  quiet?: ReadonlySet<string>;
}
export interface Memory {
  /** when a world's activity (or the pause count) was last announced */
  at: Record<string, number>;
}

/** How long before the count of lines waiting while paused is announced again. */
export const UNREAD_GAP_MS = 10_000;


export function transitions(prev: Snap, next: Snap, p: TransitionPrefs, mem: Memory, now: number): string[] {
  const out: string[] = [];
  const lv = p.level ?? 'normal';
  if (p.announceConnection) {
    for (const [id, s] of Object.entries(next.sessions)) {
      const was = prev.sessions[id];
      const quiet = p.quiet?.has(s.name) ?? false;
      const say = (key: Parameters<typeof sayAt>[1], vars: Record<string, string | number> = {}): void => {
        const t = sayAt(lv, key, { w: displayWorldName(s.name), key: A11Y_KEYS.KeyK.label, n: AUTO_TRIES, ...vars });
        if (t) out.push(t);
      };
      if (!was) {
        if (!quiet && s.state === 'connecting') say('tr.connecting');
        else if (!quiet && s.state === 'connected') say('tr.conn');
        continue;
      }
      if (was.state !== s.state) {
        if (s.state === 'connected') {
          if (!quiet) say('tr.conn');
        } else if (s.state === 'ended') {
          // said once, promptly: what happened, and the one key that undoes it (or that it is already being undone)
          say(p.autoReconnect === 'on' && s.endReason !== 'client_quit' ? 'tr.disc.auto' : 'tr.disc');
        }
      }
      if (was.link !== s.link && s.link) {
        if (s.link === 'attached' && was.link) say('tr.linkok');
        else if (s.link !== 'attached') say('tr.linklost');
      }
    }
  }
  if (next.fg && prev.fg && next.fg !== prev.fg && next.sessions[next.fg]) {
    out.push(`${next.sessions[next.fg].name}.`);
  }
  if (p.announcePause && next.fg && next.fg === prev.fg) {
    const a = prev.paused?.paused ?? false;
    const b = next.paused?.paused ?? false;
    const n = next.paused?.unread ?? 0;
    if (!a && b) {
      mem.at.pause = now;
      out.push(sayAt(lv, next.paused?.more ? 'tr.held' : 'tr.paused', { n, lines: lines(n) }) ?? '');
    } else if (a && !b) out.push(sayAt(lv, 'tr.resumed') ?? '');
    else if (a && b && n > (prev.paused?.unread ?? 0) && now - (mem.at.pause ?? 0) >= UNREAD_GAP_MS) {
      mem.at.pause = now;
      out.push(sayAt(lv, 'tr.waiting', { n, lines: lines(n) }) ?? '');
    }
  }
  return out;
}
