import type { SessionInfo } from '../api/types';
import { displayWorldName } from '../lib/worldName';

const STATE: Record<SessionInfo['state'], string> = { connecting: 'connecting', connected: 'connected', ended: 'disconnected' };

/**
 * The window title: the world in front and its state ("Cairn (connected) - WaypointMU"), with the unread count of
 * the other worlds first. A screen reader says it when the player switches to the window. Always on: it helps
 * everyone who finds the window in a task switcher.
 */
export function windowTitle(front: Pick<SessionInfo, 'name' | 'state'> | undefined, unreadElsewhere: number): string {
  const count = unreadElsewhere > 0 ? `(${unreadElsewhere}) ` : '';
  return front ? `${count}${displayWorldName(front.name)} (${STATE[front.state]}) - WaypointMU` : `${count}WaypointMU`;
}
