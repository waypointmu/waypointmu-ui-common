/** Small state of the review pane that other parts reach: raw or clean view per world, the line the cursor is on, and a filter being made from a line. */
import { create } from 'zustand';
import { onResetA11y } from '../store';
import type { FilterDraft } from './draft';

interface ViewState {
  /** show the raw lines in the review pane (per world; false: the clean text) */
  raw: Record<string, boolean>;
  /** the review pane's cursor: world and line number (null when the pane is closed) */
  cursor: { session: string; seq: number } | null;
  /** a filter the player is making from a line of the review pane; the manager opens on it */
  draft: FilterDraft | null;
  setRaw(session: string, raw: boolean): void;
  setCursor(c: { session: string; seq: number } | null): void;
  setDraft(d: FilterDraft | null): void;
}

export const useReviewView = create<ViewState>((set) => ({
  raw: {},
  cursor: null,
  draft: null,
  setRaw: (session, raw) => set((s) => ({ raw: { ...s.raw, [session]: raw } })),
  setCursor: (cursor) => set({ cursor }),
  setDraft: (draft) => set({ draft }),
}));
onResetA11y.push(() => useReviewView.setState({ raw: {}, cursor: null, draft: null }));
