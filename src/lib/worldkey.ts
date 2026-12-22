import type { SessionInfo } from '../api/types';
import { worldOf } from './worldof';

/** Same key the app uses for the history file: the world id when known, else host:port. */
export const worldKey = (s: Pick<SessionInfo, 'worldId' | 'localWorldId' | 'host' | 'port'>): string => {
  const w = worldOf(s);
  return w ? `w-${w}` : `h-${s.host.toLowerCase()}:${s.port}`;
};
