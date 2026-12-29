/** Playing a listed game, and keeping it as a saved world. */
import type { ConnectTarget, WorldConfig } from '../api/types';
import { connectionOf, endpointsOf, linkOf, type Entry } from './data';

/** Connecting without saving. `plain`: the game's plain port, for a player who refused its certificate. */
export function connectTarget(e: Entry, plain = false): ConnectTarget {
  return { ...connectionOf(e), ...(plain ? { port: e.port, tls: false } : {}), name: e.name };
}

/** A new saved world for an entry. With `follow`, the catalog's later changes are followed. */
export function worldOfEntry(e: Entry, name: string, follow?: { group: string }): WorldConfig {
  return {
    id: '',
    name,
    ...(follow ? { group: follow.group } : {}),
    ...connectionOf(e),
    ...(follow ? endpointsOf(e) : {}),
    tlsVerify: 'strict',
    via: 'direct',
    login: { template: 'connect {name} {password}', charName: '', hasPassword: false },
    catalog: { id: e.id, version: e.version, following: !!follow },
  } as WorldConfig;
}

/** The saved world that follows this entry. */
export const followedWorld = (worlds: readonly WorldConfig[], id: string): WorldConfig | undefined =>
  worlds.find((w) => linkOf(w)?.id === id && linkOf(w)?.following);
