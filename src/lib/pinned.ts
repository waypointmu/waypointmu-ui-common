// The host's pinned world (the website's own game): listed first in every world list and picker. A shell
// with no pinned world (the desktop) keeps its order.
import { host } from './host';

export interface Address {
  host?: string;
  port?: number;
}

export function isPinned(w: Address | undefined): boolean {
  const p = host()?.pinnedWorld;
  return !!p && !!w && String(w.host).toLowerCase() === p.host.toLowerCase() && Number(w.port) === p.port;
}

/** The list with the pinned world first and everything else as it was. */
export function pinnedFirst<T>(list: readonly T[], at: (item: T) => Address | undefined = (item) => item as Address): T[] {
  return [...list].sort((a, b) => Number(isPinned(at(b))) - Number(isPinned(at(a))));
}
