// A package that is a widget can be running because its widget is on (a default-on widget, or one the player added),
// with no package activation recorded for the world. The Package Manager must not say "not active" for it: this folds
// the widgets that are on into the library rows. Pure.
import type { LibraryItem } from '../api/mudlet';
import { bare } from './pkgDeps';

/** package (bare id) -> the worlds where a widget of it is on */
export type WidgetsOn = Map<string, string[]>;

export function widgetsOnFrom(perWorld: { world: string; widgets: { package?: string; enabled: boolean }[] }[]): WidgetsOn {
  const out: WidgetsOn = new Map();
  for (const w of perWorld)
    for (const x of w.widgets) {
      if (!x.package || !x.enabled) continue;
      const k = bare(x.package);
      out.set(k, [...new Set([...(out.get(k) ?? []), w.world])]);
    }
  return out;
}

/** The row as the player sees it: Running (widget on in the worlds) instead of "not active" when a widget of it is on. */
export function foldWidgets(p: LibraryItem, on: WidgetsOn, label: (w: string) => string): LibraryItem {
  const where = on.get(bare(p.id));
  if (!where?.length || p.state === 'suspended' || p.state === 'broken' || p.restorable) return p;
  const names = where.map(label).join(', ');
  const idle = p.where === 'not active' || p.activeIn.length === 0;
  return {
    ...p,
    state: p.state === 'active' ? p.state : 'active',
    stateText: p.stateText === 'Installed, not active' || idle ? `Running: its widget is on in ${names}` : p.stateText,
    where: p.where === 'not active' ? `its widget is on in ${names}` : p.where,
    widgetOn: where,
  };
}

/** Whether the package counts as being in the world (the World filter): active there, or its widget is on there. */
export const widgetOnIn = (p: LibraryItem, on: WidgetsOn, world: string): boolean => !!on.get(bare(p.id))?.includes(world);
