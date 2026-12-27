// The "Widgets ▾" list belongs to the view switch; other buttons open it through this.
import { create } from 'zustand';

interface State {
  open?: () => void;
  /** Says how to open the list while it can be; returns the take-back. */
  offer(open: () => void): () => void;
  /** Opens it; false when there is no list now. */
  show(): boolean;
}

export const useWidgetList = create<State>((set, get) => ({
  offer: (open) => {
    set({ open });
    return () => {
      if (get().open === open) set({ open: undefined });
    };
  },
  show: () => {
    const open = get().open;
    open?.();
    return !!open;
  },
}));
