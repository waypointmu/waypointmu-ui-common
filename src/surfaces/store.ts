// What the player decides about on-screen items (docs/design 38): "Show overlays" per world
// (default on), "Allow overlays to dim the text" (default off), Esc Esc (hide all at once), and the
// latest frame of every surface a canvas item shows. These are client settings, not arrangement:
// loading a layout never turns hidden overlays back on.
import { create } from 'zustand';
import type { GfxCommand, SurfaceFrame } from '../api/types';

const KEY = 'wpmu.overlays';

interface Saved {
  off: Record<string, boolean>;
  allowDim: boolean;
}

function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    return { off: v.off && typeof v.off === 'object' ? v.off : {}, allowDim: v.allowDim === true };
  } catch {
    return { off: {}, allowDim: false };
  }
}

interface Store extends Saved {
  /** Esc Esc: every overlay and shell item of scripts hidden until shown again (not kept) */
  hiddenAll: boolean;
  /** the live notice for a screen reader and the status line ("Overlays hidden ...") */
  notice: string;
  frames: Record<string, GfxCommand[] | undefined>;
  setShown(session: string, shown: boolean): void;
  setAllowDim(on: boolean): void;
  hideAll(): void;
  showAll(): void;
  frame(f: SurfaceFrame): void;
  reset(): void;
}

const save = (s: Saved): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ off: s.off, allowDim: s.allowDim }));
  } catch {
    /* not kept */
  }
};

export const frameKey = (session: string, pkg: string, surface: number): string => `${session}\u0000${pkg}\u0000${surface}`;

export const useOverlays = create<Store>((set, get) => ({
  ...load(),
  hiddenAll: false,
  notice: '',
  frames: {},
  setShown: (session, shown) => {
    const off = { ...get().off };
    if (shown) delete off[session];
    else off[session] = true;
    save({ off, allowDim: get().allowDim });
    set({ off, hiddenAll: shown ? false : get().hiddenAll, notice: '' });
  },
  setAllowDim: (allowDim) => {
    save({ off: get().off, allowDim });
    set({ allowDim });
  },
  hideAll: () => set({ hiddenAll: true, notice: 'Overlays hidden. Press Esc twice again, or use Layout, Show overlays, to show them.' }),
  showAll: () => set({ hiddenAll: false, notice: 'Overlays shown.' }),
  frame: (f) => {
    const k = frameKey(f.session, f.package, f.surface);
    const frames = { ...get().frames };
    if (f.clear) delete frames[k];
    else frames[k] = f.commands ?? [];
    set({ frames });
  },
  reset: () => set({ ...load(), off: {}, allowDim: false, hiddenAll: false, notice: '', frames: {} }),
}));

/** Are a world's items shown: the world's "Show overlays" is on and Esc Esc has not hidden them. */
export function useItemsShown(session: string): boolean {
  return useOverlays((s) => !s.hiddenAll && !s.off[session]);
}
