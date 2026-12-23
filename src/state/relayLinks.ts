// The desktop client's links between local worlds and relay records: the offer prompt's state, and the
// link list the World manager shows. Nothing here links anything by itself: only an accepted offer or the
// Link button calls the engine, and a broken link is shown, never deleted.
import { create } from 'zustand';
import type { EngineAPI, EngineEvents, RelayLink, RelayLinkOffer } from '../api/types';
import { useSessions } from './stores';
import { displayWorldName } from '../lib/worldName';

/** An offer's identity: the same world, relay and record is one offer however often the relay says it. */
export const offerKey = (o: Pick<RelayLinkOffer, 'localWorldId' | 'holder' | 'recordId'>): string =>
  `${o.localWorldId}|${o.holder}|${o.recordId}`;

export interface RelayLinksState {
  /** Offers waiting for an answer, oldest first. */
  offers: RelayLinkOffer[];
  /** Offers the player ignored: not offered again for as long as the app runs. */
  ignored: string[];
  links: RelayLink[];
  /** A new offer: queued unless ignored, already queued, or its world is already linked to a working link. Returns whether it was queued. */
  offer(o: RelayLinkOffer): boolean;
  /** Ignore the first offer for a session (or the one with this key): it and its repeats are dropped and never asked again. */
  ignore(key: string): void;
  /** The offer was taken (or its session ended): drop it without remembering anything. */
  drop(key: string): void;
  dropSession(session: string): void;
  setLinks(l: RelayLink[]): void;
}

export const useRelayLinks = create<RelayLinksState>((set, get) => ({
  offers: [],
  ignored: [],
  links: [],
  offer: (o) => {
    const k = offerKey(o);
    const s = get();
    if (s.ignored.includes(k) || s.offers.some((x) => offerKey(x) === k)) return false;
    if (s.links.some((l) => l.localWorldId === o.localWorldId && l.state !== 'broken')) return false;
    set({ offers: [...s.offers, o] });
    return true;
  },
  ignore: (key) =>
    set((s) => ({
      offers: s.offers.filter((o) => offerKey(o) !== key),
      ignored: s.ignored.includes(key) ? s.ignored : [...s.ignored, key],
    })),
  drop: (key) => set((s) => ({ offers: s.offers.filter((o) => offerKey(o) !== key) })),
  dropSession: (session) => set((s) => ({ offers: s.offers.filter((o) => o.session !== session) })),
  setLinks: (links) => set({ links }),
}));

export const resetRelayLinks = (): void => useRelayLinks.setState({ offers: [], ignored: [], links: [] });

/** The offer waiting for a tab, if any. */
export const offerFor = (offers: readonly RelayLinkOffer[], session: string): RelayLinkOffer | undefined =>
  offers.find((o) => o.session === session);

/** The link of a local world, if it has one. */
export const linkOf = (links: readonly RelayLink[], localWorldId: string): RelayLink | undefined =>
  links.find((l) => l.localWorldId === localWorldId);

/** Take an offer: link the world, then drop the offer. A refusal (the record is linked to another world) keeps it and says why. */
export async function acceptOffer(
  engine: EngineAPI,
  o: RelayLinkOffer,
  say: (level: 'info' | 'error', text: string) => void,
): Promise<boolean> {
  if (!engine.linkWorld) return false;
  try {
    await engine.linkWorld(o.localWorldId, o.holder, o.recordId);
  } catch (e) {
    say('error', `Could not link ${displayWorldName(o.name)}: ${String(e).replace(/^Error: /, '')}`);
    return false;
  }
  useRelayLinks.getState().drop(offerKey(o));
  say('info', `${displayWorldName(o.name)} is linked to its relay record.`);
  await refreshLinks(engine);
  return true;
}

export async function refreshLinks(engine: EngineAPI): Promise<void> {
  if (!engine.relayLinks) return;
  try {
    useRelayLinks.getState().setLinks(await engine.relayLinks());
  } catch {
    /* the list stays as it was */
  }
}

/** What the World manager says of a link: a short label, what it means, and whether it needs the player's eye. */
export function describeLink(l: RelayLink): { label: string; detail: string; problem: boolean } {
  const relay = l.relayName || 'its relay';
  switch (l.state) {
    case 'linked':
      return { label: 'linked', detail: `Linked to a world on ${relay}.`, problem: false };
    case 'broken-offline':
      return {
        label: 'relay offline',
        detail: `Linked to a world on ${relay}, which cannot be reached now. Nothing is wrong with the link.`,
        problem: false,
      };
    default:
      return {
        label: 'link broken',
        detail: `The link to ${relay} is broken${l.reason ? `: ${l.reason}` : ''}. The world and its data are kept; unlink it, or pair the relay again.`,
        problem: true,
      };
  }
}

/** The `session-local-world` event: a relay tab's local world, holder, record and tab key follow; an empty world id unlinks the tab. */
export function applyLocalWorld(e: EngineEvents['session-local-world']): void {
  const cur = useSessions.getState().sessions[e.session];
  if (!cur) return;
  useSessions.getState().upsert({
    ...cur,
    localWorldId: e.localWorldId || undefined,
    ...(e.holder ? { holder: e.holder } : {}),
    ...(e.recordId ? { relayWorldId: e.recordId } : {}),
    ...(e.tabKey ? { tabKey: e.tabKey } : {}),
  });
}
