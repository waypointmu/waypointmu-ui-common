// What packages put in the shell's slots (wpmu.ui.slot, wpmu.ui.bar), per world's window session,
// and whether the player turned the action bar off for a world. The engine sends every entry of a
// session in one "slots" event (state: a tab opened later is sent the newest).
import { useMemo } from 'react';
import { create } from 'zustand';
import type { SlotEntry } from '../api/types';

const KEY = 'wpmu.slots.hidden';

function load(): Record<string, boolean> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

interface Store {
  by: Record<string, SlotEntry[] | undefined>;
  /** worlds whose action bar the player turned off (default: shown) */
  hidden: Record<string, boolean>;
  apply(session: string, slots: SlotEntry[]): void;
  setShown(session: string, shown: boolean): void;
  reset(): void;
}

export const useSlots = create<Store>((set, get) => ({
  by: {},
  hidden: load(),
  apply: (session, slots) => set({ by: { ...get().by, [session]: slots.length > 0 ? slots : undefined } }),
  setShown: (session, shown) => {
    const hidden = { ...get().hidden };
    if (shown) delete hidden[session];
    else hidden[session] = true;
    try {
      localStorage.setItem(KEY, JSON.stringify(hidden));
    } catch {
      /* not kept */
    }
    set({ hidden });
  },
  reset: () => set({ by: {}, hidden: {} }),
}));

const NONE: SlotEntry[] = [];

/** The entries in one slot of a world, in the order the engine sorted them (order, package, id). */
export function useSlotEntries(session: string, slot: string): SlotEntry[] {
  return useSlots((s) => {
    const all = s.by[session];
    if (!all) return NONE;
    const mine = all.filter((e) => e.slot === slot);
    return mine.length ? mine : NONE;
  });
}

const NO_ITEMS: SlotEntry[] = [];

/** The owner of a window key: "pkg:c/waypointmu/chat" for "pkg:c/waypointmu/chat/messages" ("" for textport). */
export function windowOwner(key: string): string {
  const i = key.lastIndexOf('/');
  return i < 0 ? '' : key.slice(0, i);
}

/**
 * The items attached to a window of a world (wpmu.ui.target "window:<key>"), in the order the engine
 * sorted them. With `ownerOnly` the key is an owner ("pkg:c/waypointmu/chat") and every window that
 * owner has matches: a widget body stands for its package's windows.
 */
export function useWindowEntries(session: string, key: string, ownerOnly = false): SlotEntry[] {
  const all = useSlots((s) => s.by[session]);
  return useMemo(() => {
    if (!key) return NO_ITEMS;
    const mine = (all ?? NO_ITEMS).filter((e) => !!e.window && (ownerOnly ? windowOwner(e.window) === key : e.window === key));
    return mine.length ? mine : NO_ITEMS;
  }, [all, key, ownerOnly]);
}
