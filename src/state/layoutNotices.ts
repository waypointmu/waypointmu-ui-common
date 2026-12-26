// The engine says when a package's window layout was not applied because the player's own was kept.
import { create } from 'zustand';
import type { EngineAPI } from '../api/types';

export interface LayoutNotice {
  session: string;
  package: string;
}

export const useLayoutNotices = create<{ queue: LayoutNotice[] }>(() => ({ queue: [] }));

export const dropLayoutNotice = (n: LayoutNotice): void => useLayoutNotices.setState((s) => ({ queue: s.queue.filter((q) => q !== n) }));

export function followLayoutNotices(engine: EngineAPI): () => void {
  return engine.on('package-layout', (p) => {
    if (!p.notice) return;
    useLayoutNotices.setState((s) => ({ queue: [...s.queue.filter((q) => q.session !== p.session), { session: p.session, package: p.package }] }));
  });
}
