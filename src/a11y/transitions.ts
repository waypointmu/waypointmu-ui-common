/*
 * What is announced when something changes (audit P1.1, P1.6): only transitions, never a ticking value.
 * Pure: compares two snapshots and says what to announce.
 */
export interface SessionSnap {
  name: string;
  state: 'connecting' | 'connected' | 'ended';
  link?: 'attached' | 'detached' | 'unreachable';
  unread: number;
}
export interface Snap {
  fg: string | null;
  sessions: Record<string, SessionSnap>;
  paused: { paused: boolean; more?: boolean; unread: number } | undefined;
}
export interface TransitionPrefs {
  announceConnection: boolean;
  announcePause: boolean;
  speakOtherWorlds: boolean;
}
export interface Memory {
  /** when a world's activity (or the pause count) was last announced */
  at: Record<string, number>;
}

/** How long before more new text in a world already announced is announced again. */
export const ACTIVITY_GAP_MS = 30_000;
/** How long before the count of lines waiting while paused is announced again. */
export const UNREAD_GAP_MS = 10_000;

const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;

export function transitions(prev: Snap, next: Snap, p: TransitionPrefs, mem: Memory, now: number): string[] {
  const out: string[] = [];
  if (p.announceConnection) {
    for (const [id, s] of Object.entries(next.sessions)) {
      const was = prev.sessions[id];
      if (!was) {
        if (s.state === 'connecting') out.push(`Connecting to ${s.name}.`);
        else if (s.state === 'connected') out.push(`${s.name} connected.`);
        continue;
      }
      if (was.state !== s.state) {
        if (s.state === 'connected') out.push(`${s.name} connected.`);
        else if (s.state === 'ended') out.push(`${s.name} disconnected.`);
      }
      if (was.link !== s.link && s.link) {
        if (s.link === 'attached' && was.link) out.push(`${s.name}: link restored.`);
        else if (s.link !== 'attached') out.push(`${s.name}: link lost.`);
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
      out.push(next.paused?.more ? `Output held, ${plural(n, 'line')} waiting.` : `Output paused, ${plural(n, 'new line')}.`);
    } else if (a && !b) out.push('Output resumed.');
    else if (a && b && n > (prev.paused?.unread ?? 0) && now - (mem.at.pause ?? 0) >= UNREAD_GAP_MS) {
      mem.at.pause = now;
      out.push(`${plural(n, 'new line')} waiting.`);
    }
  }
  if (p.speakOtherWorlds) {
    for (const [id, s] of Object.entries(next.sessions)) {
      if (id === next.fg) continue;
      const before = prev.sessions[id]?.unread ?? 0;
      if (s.unread <= before) continue;
      const last = mem.at[`act:${id}`];
      if (before === 0 || last === undefined || now - last >= ACTIVITY_GAP_MS) {
        mem.at[`act:${id}`] = now;
        out.push(`New text in ${s.name}.`);
      }
    }
  }
  return out;
}
