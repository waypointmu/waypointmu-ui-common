/** The tables a world has sent in this session (declared tables, T1-12), newest last: what the Table dialog lists. In memory only. */
import { create } from 'zustand';
import { onResetA11y } from '../store';
import { sameTable } from '../speechfilter/table';
import type { DeclaredTable } from '../speechfilter/table';

export interface TableEntry {
  /** a number that only grows */
  id: number;
  session: string;
  world: string;
  /** the line the table started at (a table is recorded once) */
  seq: number;
  at: number;
  data: DeclaredTable;
}

/** The most tables kept (the oldest go first). */
export const MAX_TABLES = 30;

interface TablesState {
  entries: TableEntry[];
  /** Record a table; false when it was already there (same line, or the same as the one before it in that world). */
  add(session: string, world: string, seq: number, at: number, data: DeclaredTable): boolean;
  clear(): void;
}

let nextId = 0;

export const useTables = create<TablesState>((set, get) => ({
  entries: [],
  add: (session, world, seq, at, data) => {
    const mine = get().entries.filter((e) => e.session === session);
    if (mine.some((e) => e.seq === seq)) return false;
    const last = mine[mine.length - 1];
    if (last && sameTable(last.data, data)) return false;
    set((s) => ({ entries: [...s.entries, { id: ++nextId, session, world, seq, at, data }].slice(-MAX_TABLES) }));
    return true;
  },
  clear: () => set({ entries: [] }),
}));
onResetA11y.push(() => useTables.getState().clear());

/** The tables of one world (session), oldest first. */
export const tablesOf = (session: string | null | undefined): TableEntry[] => (session ? useTables.getState().entries.filter((e) => e.session === session) : []);
