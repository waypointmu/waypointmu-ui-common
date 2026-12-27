// Widgets on a screen that is the whole console: the screen's marked blocks (-wpmu-region) are the
// places to dock, kept per screen and apart from the world's usual arrangement. Nothing here ever
// puts a window on the game text by itself.
import type { Arrangement, Box, ScreenArrangement } from './tree';

export interface ScreenBlock {
  name: string;
  /** window names the block is kept for; "*" takes what has no place of its own */
  takes: string[];
}

export interface ScreenWidget {
  id: string;
  pkg?: string;
  float?: Box;
  floatOnly?: boolean;
}

export const FLOAT_ONLY_BOX: Box = { x: 0.28, y: 0.14, w: 0.44, h: 0.62 };

const empty = (): ScreenArrangement => ({ docks: {}, front: {}, floats: {}, closed: [] });

export const screenOf = (a: Arrangement, key: string): ScreenArrangement => a.screens?.[key] ?? empty();

/** The block's mark: its name, then what it is kept for. */
export function parseBlock(mark: string): ScreenBlock {
  const [name = '', ...takes] = mark.trim().split(/\s+/);
  return { name, takes };
}

const kept = (b: ScreenBlock, id: string): boolean => b.takes.some((t) => t !== '*' && id.includes(t));

/**
 * Where each widget is on the screen: the player's own choice first, then a popup it was opened as,
 * then a block kept for it, then the block for leftovers. A screen places by itself only its own
 * package's windows and the client's; another package's stay away until the player brings them.
 */
export function screenPlace(
  s: ScreenArrangement,
  offered: readonly ScreenWidget[],
  blocks: readonly ScreenBlock[],
  screenPackage: string,
): { docked: Record<string, string[]>; front: Record<string, string>; floats: Record<string, Box> } {
  const docked: Record<string, string[]> = {};
  const front: Record<string, string> = {};
  const floats: Record<string, Box> = {};
  const add = (block: string, id: string): void => void (docked[block] ??= []).push(id);
  for (const w of offered) {
    if (s.closed.includes(w.id)) continue;
    const chosen = s.docks[w.id];
    const own = !w.pkg || w.pkg === screenPackage || w.pkg.startsWith('waypointmu/');
    if (chosen && !w.floatOnly && blocks.some((b) => b.name === chosen)) add(chosen, w.id);
    else if (s.floats[w.id]) floats[w.id] = s.floats[w.id]!;
    else if (w.float || (w.floatOnly && own)) floats[w.id] = w.float ?? FLOAT_ONLY_BOX;
    else if (own) {
      const reserved = blocks.find((b) => kept(b, w.id));
      const block = reserved ?? blocks.find((b) => b.takes.includes('*')) ?? blocks[0];
      if (!block) continue;
      add(block.name, w.id);
      if (reserved) front[block.name] ??= w.id;
    }
  }
  // the player's pick of tab wins; "" is the block's own face
  for (const [block, id] of Object.entries(s.front)) if (!id || docked[block]?.includes(id)) front[block] = id;
  return { docked, front, floats };
}

/** The player let a widget go: on a block (a tab there) or anywhere else (floating). */
export function screenDrop(s: ScreenArrangement, id: string, to: { block: string } | { float: Box }): ScreenArrangement {
  const { [id]: _d, ...docks } = s.docks;
  const { [id]: _f, ...floats } = s.floats;
  const closed = s.closed.filter((x) => x !== id);
  return 'block' in to ? { docks: { ...docks, [id]: to.block }, front: { ...s.front, [to.block]: id }, floats, closed } : { docks, front: s.front, floats: { ...floats, [id]: to.float }, closed };
}

/** The arrangement as the container draws it while the screen is up: the text alone, and the screen's floats. */
export function screenView(a: Arrangement, key: string, floats: Record<string, Box>): Arrangement {
  return { ...a, root: { kind: 'text' }, floats, closed: screenOf(a, key).closed, fill: undefined, kept: undefined };
}

/** What a change made on that view leaves: the usual arrangement's regions and floats are not touched. */
export function fromScreenView(base: Arrangement, view: Arrangement, key: string): Arrangement {
  const s = screenOf(view, key);
  return {
    ...base,
    input: view.input,
    inputBox: view.inputBox,
    look: view.look,
    collapsed: view.collapsed,
    screens: { ...base.screens, [key]: { ...s, floats: view.floats, closed: view.closed } },
  };
}
