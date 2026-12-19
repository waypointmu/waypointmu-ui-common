/** State of the accessible shell that other parts reach: which finder is open (worlds or commands), the menu, and the worlds that have something important. */
import { create } from 'zustand';
import { onResetA11y } from './deps';

export type FinderKind = 'worlds' | 'commands';

interface ShellState {
  finder: FinderKind | null;
  /** where the focus goes back to when the finder closes */
  opener: HTMLElement | null;
  /** worlds (session ids) with a line that matched the important words or the player's name, until the player visits them */
  important: Record<string, true>;
  openFinder(kind: FinderKind): void;
  closeFinder(): void;
  markImportant(session: string): void;
  clearImportant(session: string): void;
}

export const useShell = create<ShellState>((set, get) => ({
  finder: null,
  opener: null,
  important: {},
  openFinder: (finder) => set({ finder, opener: document.activeElement instanceof HTMLElement ? document.activeElement : null }),
  closeFinder: () => {
    const o = get().opener;
    set({ finder: null, opener: null });
    // the way back: the control that opened it (the toolbar's), else the input line
    requestAnimationFrame(() => {
      if (o && o.isConnected) o.focus();
      else document.querySelector<HTMLElement>('.inputline textarea, .inputline input')?.focus();
    });
  },
  markImportant: (session) => set((s) => (s.important[session] ? s : { important: { ...s.important, [session]: true } })),
  clearImportant: (session) =>
    set((s) => {
      if (!s.important[session]) return s;
      const next = { ...s.important };
      delete next[session];
      return { important: next };
    }),
}));
onResetA11y.push(() => useShell.setState({ finder: null, opener: null, important: {} }));
