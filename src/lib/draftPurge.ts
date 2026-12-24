import type { SessionInfo } from '../api/types';
import { purgeDraft } from './drafts';
import { worldKey } from './worldkey';

/**
 * A tab was closed for good (its X, or another client dismissing it): its world's unsent input goes with it, the way its history does.
 * `others` are the tabs still open; a world that still has another tab keeps its draft.
 */
export function purgeDraftOfClosed(closed: SessionInfo | undefined, others: Iterable<SessionInfo>): void {
  if (!closed) return;
  const key = worldKey(closed);
  for (const o of others) if (o.id !== closed.id && worldKey(o) === key) return;
  purgeDraft(key);
}
