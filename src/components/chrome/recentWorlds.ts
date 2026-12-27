import { useEffect, useMemo, useState } from 'react';
import type { WorldConfig } from '../../api/types';
import { useSessions, useUi } from '../../state/stores';
import { isPinned } from '../../lib/pinned';

/*
 * The launcher's RECENT list. The data source is one function so it can move (to the Quick access
 * bar, say): setRecentWorldSource swaps it; the default is the open worlds first, then the saved
 * worlds the Quick palette used last (its recent list, kept in local storage).
 */

export interface RecentWorld {
  /** the saved world's id ('' for an open world with none) */
  worldId: string;
  name: string;
  /** the session when it is open */
  session?: string;
  unread: number;
  open: boolean;
}

export interface RecentInput {
  sessions: { id: string; worldId?: string; name: string; unread: number; state: string }[];
  saved: (Pick<WorldConfig, 'id' | 'name'> & Partial<Pick<WorldConfig, 'host' | 'port'>>)[];
  /** the Quick palette's recent item ids ("world:<id>") */
  recentIds: string[];
}

export type RecentSource = (input: RecentInput, limit: number) => RecentWorld[];

export const defaultRecentSource: RecentSource = (input, limit) => {
  const out: RecentWorld[] = [];
  const seen = new Set<string>();
  // the pinned world leads, open or not
  const pin = input.saved.find((w) => isPinned(w));
  if (pin) {
    const s = input.sessions.find((x) => x.worldId === pin.id && x.state !== 'ended');
    out.push({ worldId: pin.id, name: pin.name, session: s?.id, unread: s?.unread ?? 0, open: !!s });
    seen.add(pin.id);
  }
  for (const s of input.sessions) {
    if (s.state === 'ended' || (pin && s.worldId === pin.id)) continue;
    out.push({ worldId: s.worldId ?? '', name: s.name, session: s.id, unread: s.unread, open: true });
    if (s.worldId) seen.add(s.worldId);
  }
  for (const id of input.recentIds) {
    if (!id.startsWith('world:')) continue;
    const wid = id.slice(6);
    const w = input.saved.find((x) => x.id === wid);
    if (!w || seen.has(wid)) continue;
    seen.add(wid);
    out.push({ worldId: wid, name: w.name, unread: 0, open: false });
  }
  return out.slice(0, limit);
};

let source: RecentSource = defaultRecentSource;
/** Replace where the launcher's recent worlds come from (a different front end, or the Quick access bar). */
export function setRecentWorldSource(s: RecentSource | null): void {
  source = s ?? defaultRecentSource;
}

const RECENT_KEY = 'waypointmu.quick.recent';
function recentIds(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function useRecentWorlds(active: boolean, limit = 4): RecentWorld[] {
  const engine = useUi((s) => s.engine);
  const order = useSessions((s) => s.order);
  const sessions = useSessions((s) => s.sessions);
  const [saved, setSaved] = useState<WorldConfig[]>([]);
  useEffect(() => {
    if (!active || !engine) return;
    let live = true;
    void engine
      .listWorlds()
      .then((w) => live && setSaved(w))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [active, engine]);
  return useMemo(
    () =>
      source(
        {
          sessions: order.filter((id) => sessions[id]).map((id) => sessions[id]),
          saved,
          recentIds: recentIds(),
        },
        limit,
      ),
    [order, sessions, saved, limit],
  );
}
