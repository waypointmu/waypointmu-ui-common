/**
 * Waypoint Online, for a host that has a sign-in of its own (the desktop app sets
 * uiOverrides().online). Without one every place below draws what it always drew.
 */
import type { ComponentType } from 'react';
import { uiOverrides } from './ui';
import type { SquatterConfig } from '../api/types';

export interface OnlineInfo {
  signedIn: boolean;
  /** The browser is open and the app is waiting for it. */
  signingIn: boolean;
  /** Whether the public relay can be chosen. */
  relay: 'ready' | 'signin' | 'unavailable';
}

export interface OnlineHost {
  /** A hook. */
  useInfo(): OnlineInfo;
  signIn(): void;
  signOut(): void;
  openAccount(): void;
  /** The sign-in's entries for a menu that is not the launcher (the accessible shell's). */
  menu(): readonly { label: string; run(): void }[];
  /** The host's own dialogs (waiting for the browser, the account, the catalog), inside the app. */
  Dialogs: ComponentType;
  /** The relays the signed-in player's account lists, where the host can pair with them. */
  relays?: AccountRelays;
}

/** A relay as the account lists it. */
export interface AccountRelay {
  relay: string;
  name: string;
  /** '' for one that is checked by its name, like a web server. */
  fingerprint: string;
}

export interface AccountRelays {
  /** A hook: empty while signed out. */
  useList(): readonly AccountRelay[];
  /** Reads the list again. */
  refresh(): void;
  /** Asks the relay's passphrase and pairs; `replace` is a paired relay to pair again. */
  pair(relay: string, opts?: { replace?: string; done?(id: string): void }): void;
}

const print = (f: string | undefined): string => (f ?? '').toUpperCase();

/** The paired relay that is this listing, however it was paired. */
export const pairedAs = (l: AccountRelay, squatters: readonly SquatterConfig[]): SquatterConfig | undefined =>
  squatters.find((q) => q.paired && q.accountRelay === l.relay) ??
  squatters.find((q) => q.paired && !!l.fingerprint && print(q.fingerprint) === print(l.fingerprint));

/** The listing now names another certificate than the one this device pinned. */
export const certificateDiffers = (q: SquatterConfig, list: readonly AccountRelay[]): boolean =>
  list.some((l) => l.relay === q.accountRelay && !!l.fingerprint && !!q.fingerprint && print(l.fingerprint) !== print(q.fingerprint));

export const CERTIFICATE_DIFFERS = 'Certificate differs from your account’s list';

/** A world's `via` for the public relay (waypointmu app/relay Via). */
export const PUBLIC_VIA = 'relay';
export const PUBLIC_RELAY = 'Waypoint Public Relay';
export const DIRECT = 'Direct Connection';

/** How a route is named: the same words wherever one is chosen or shown. */
export function routeName(via: string | undefined, squatters: readonly SquatterConfig[]): string {
  if (!via || via === 'direct') return DIRECT;
  if (via === PUBLIC_VIA) return PUBLIC_RELAY;
  return squatters.find((q) => q.id === via)?.name ?? via;
}

/** The host, if any. It is installed before the app renders, so its hooks are stable. */
export const onlineHost = (): OnlineHost | undefined => uiOverrides().online;
