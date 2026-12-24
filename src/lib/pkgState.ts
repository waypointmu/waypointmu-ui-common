// How the Package Manager judges a package's state. Only an actual error is a problem: the package is broken
// (its files changed), or it failed / was switched off after limit breaches in a world that is OPEN. A world
// that is saved but not connected is neutral information ("GMCPTest (not open)"), and "waiting / not loaded
// yet" is a package that has not started yet, never a failure.
import type { LibWorld, LibraryItem } from '../api/mudlet';

/** A world the engine says is not open (a saved world with no session). An engine that does not say is taken as open. */
export const worldClosed = (w: LibWorld): boolean => w.open === false;

/** A real error in this world: failed to load or run, or switched off after script-limit breaches, in an open session. */
export const worldError = (w: LibWorld): boolean => !worldClosed(w) && (w.state === 'failed' || w.state === 'breached');

/** A package that is broken or has a real error in an open world. */
export const pkgProblem = (p: LibraryItem): boolean => p.state === 'broken' || p.worlds.some(worldError);

/** Worlds that are open and still starting (waiting): neutral, transient. */
export const worldStarting = (w: LibWorld): boolean => !worldClosed(w) && w.state === 'waiting';

/** One line for a world in "Where it runs": the name's state, with a world that is not open said so, in grey. */
export function worldLine(w: LibWorld): { state: string; tone: 'neutral' | 'bad' | 'ok' } {
  if (worldClosed(w)) return { state: 'not open', tone: 'neutral' };
  if (worldError(w)) return { state: w.state, tone: 'bad' };
  if (w.state === 'waiting') return { state: 'starting', tone: 'neutral' };
  if (w.state === 'running') return { state: 'running', tone: 'ok' };
  return { state: w.state, tone: 'neutral' };
}

/** A package's name from its id: what a row says when its manifest has no title ("waypointmu/waypoint-contrib" is "waypoint-contrib"). */
export const shortName = (id: string): string => id.slice(id.lastIndexOf('/') + 1) || id;

/** The hover text of the Managed badge. */
export const MANAGED_HINT = 'Part of the app. Updated when the app is updated.';

/** A package the app itself carries: it has no Update, Uninstall, Pin or version controls and is not in the Updates tab. */
export const isManaged = (p: { managed?: boolean } | null | undefined): boolean => !!p?.managed;
