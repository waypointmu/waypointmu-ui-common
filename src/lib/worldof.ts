import type { SessionInfo } from '../api/types';

type WorldFields = Pick<SessionInfo, 'worldId' | 'localWorldId'>;

/**
 * The local world a tab belongs to: `worldId` for a tab of this computer, `localWorldId` for a relay tab
 * (whose `worldId` stays empty on purpose), '' for a tab with no saved world. Every reader of a tab's
 * world goes through this one function, so the rule lives in one place.
 */
export const worldOf = (s: WorldFields | null | undefined): string => s?.worldId || s?.localWorldId || '';

/** What a tab's persistent state (layouts, tab order) hangs on: its tab key, the session id when it has none (and for a reconnect-proof key, the old id is an alias). */
export const tabKeyOf = (s: Pick<SessionInfo, 'id' | 'tabKey'>): string => s.tabKey || s.id;

/** Does this id or tab key name the tab? True for its key, its id or one of the ids the key replaced. */
export const isTab = (s: Pick<SessionInfo, 'id' | 'tabKey' | 'tabAliases'>, key: string): boolean =>
  !!key && (s.id === key || s.tabKey === key || !!s.tabAliases?.includes(key));
