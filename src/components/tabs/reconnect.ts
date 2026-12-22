// Reconnecting an ended session, for the ended strip and the tab's menu alike.
import type { EngineAPI, SessionInfo } from '../../api/types';
import { showConnected, type Controller } from '../../state/controller';
import { useUi } from '../../state/stores';
import { worldOf } from '../../lib/worldof';

/** Show the session `connect` opened in place of the ended one (the same tab when the world name is the same). */
export async function replaceEnded(
  engine: EngineAPI,
  controller: Controller | null,
  ended: SessionInfo,
  connect: () => Promise<SessionInfo>,
): Promise<void> {
  const fresh = await connect();
  showConnected(engine, fresh);
  if (fresh.id !== ended.id) await controller?.closeEnded(ended.id);
}

/**
 * A saved world connects as saved now (edits and the keychain password apply); anything else
 * (a quick connect, a /addworld world) reconnects as the world it was, so it logs in again.
 */
export function reconnectTarget(engine: EngineAPI, session: SessionInfo): Promise<SessionInfo> {
  // a relay tab with a linked world reconnects through the world (its link finds the record), not the raw session id
  const id = worldOf(session);
  const world = id ? useUi.getState().worlds.find((w) => w.id === id) : undefined;
  return world
    ? engine.connect({ worldId: world.id, via: session.via || 'direct' })
    : engine.reconnect(session.id);
}
