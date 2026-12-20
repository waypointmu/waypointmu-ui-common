/*
 * Suggested filters, the app side: look at what each open world has said lately (its review buffer), keep the suggestions in memory
 * and nothing else. Accept makes an ordinary user filter; Dismiss remembers the hash of the shape (never the text). Nothing is sent
 * anywhere, nothing is applied by itself. The analysis is src/a11y/filter/suggest.ts (pure).
 */
import { create } from 'zustand';
import { getBuffer, useSessions } from '../../state/stores';
import { lineText } from '../../lib/runs';
import { importantReason, wordList } from '../activity';
import { useA11y, onResetA11y } from '../store';
import { MAX_DISMISSED, useFilters } from './settings';
import { worldFilter } from './pipeline';
import { analyse, suggestionRule } from './suggest';
import type { Suggestion } from './suggest';

interface SuggestState {
  /** by session id */
  bySession: Record<string, Suggestion[]>;
  /** ids already told about this session (a count is said when one that is not here appears) */
  told: string[];
  refresh(): void;
  accept(s: Suggestion): string[];
  dismiss(s: Suggestion): void;
}

/** Everything a world has said lately, as the analysis wants it. */
function compute(): Record<string, Suggestion[]> {
  const f = useFilters.getState();
  if (!f.suggest.on || !useA11y.getState().enabled) return {};
  const words = wordList(useA11y.getState().importantWords);
  const dismissed = new Set(f.suggest.dismissed);
  const out: Record<string, Suggestion[]> = {};
  for (const [id, sess] of Object.entries(useSessions.getState().sessions)) {
    const lines = getBuffer(id).lines.slice(-2000);
    if (lines.length === 0) continue;
    const wf = worldFilter(id, sess.name);
    wf.fill(lines);
    const texts = lines.map((l) => lineText(l.spans));
    const quiet = new Set<string>();
    lines.forEach((l, i) => {
      const o = wf.index.get(l.seq);
      if (o && (o.speech === null || o.changes.length > 0)) quiet.add(texts[i]);
    });
    const found = analyse(
      lines.map((l, i) => ({ text: texts[i], ts: l.ts })),
      {
        world: sess.name,
        dismissed,
        important: (t) => importantReason(t, { words }) !== null,
        covered: (t) => quiet.has(t),
      },
    );
    if (found.length > 0) out[id] = found;
  }
  return out;
}

export const useSuggestions = create<SuggestState>((set, get) => ({
  bySession: {},
  told: [],
  refresh: () => set({ bySession: compute() }),
  accept: (s) => {
    const st = useFilters.getState();
    const bad = st.addUserRule(suggestionRule(s, new Set(st.userRules.map((r) => r.id))));
    if (bad.length === 0) get().refresh();
    return bad;
  },
  dismiss: (s) => {
    const st = useFilters.getState();
    st.patch({ suggest: { ...st.suggest, dismissed: [...st.suggest.dismissed.filter((x) => x !== s.id), s.id].slice(-MAX_DISMISSED) } });
    get().refresh();
  },
}));
onResetA11y.push(() => useSuggestions.setState({ bySession: {}, told: [] }));

/** All current suggestions, the world in front first. */
export function allSuggestions(by: Record<string, Suggestion[]>): Suggestion[] {
  const fg = useSessions.getState().fg;
  return Object.entries(by)
    .sort(([a], [b]) => (a === fg ? -1 : b === fg ? 1 : 0))
    .flatMap(([, v]) => v);
}

/**
 * Refresh, and report what the player has not been told about: the number of suggestions now, and the ids that are new. Call `markTold`
 * with the ids once they were said, so a count is not said again for the same ones.
 */
export function lookForNew(): { n: number; fresh: string[] } {
  useSuggestions.getState().refresh();
  const s = useSuggestions.getState();
  const all = allSuggestions(s.bySession);
  return { n: all.length, fresh: all.filter((x) => !s.told.includes(x.id)).map((x) => x.id) };
}
export const markTold = (ids: readonly string[]): void => useSuggestions.setState((s) => ({ told: [...new Set([...s.told, ...ids])] }));
