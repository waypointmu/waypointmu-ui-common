// What a package puts into the app's own chrome (the launcher, the toolbar, the menus and the Quick palette), and what
// the chrome permission tier lets it do. Pure: the Package Manager's detail pane reads the engine's menu sections and
// command sets (each records the package that owns it) and asks here which are one package's.
import type { ChromeCommandSet, MenuSection } from '../api/types';
import { sameId } from './pkgDeps';

export interface Contrib {
  /** launcher sections the package fills, each with the labels of its items */
  launcher: { title: string; items: string[]; entries: { key: string; label: string }[] }[];
  /** commands it registered, and the places they show */
  commands: { label: string; where: string }[];
  /** built-in command ids it hides or takes the place of */
  hides: string[];
}

const WHERE: Record<string, string> = { toolbar: 'toolbar', menu: 'menus', palette: 'Quick palette' };

export function contribOf(id: string, sections: readonly MenuSection[], sets: readonly ChromeCommandSet[]): Contrib {
  const out: Contrib = { launcher: [], commands: [], hides: [] };
  for (const s of sections) {
    if (!sameId(s.package, id)) continue;
    const all = [...s.items, ...s.footer];
    out.launcher.push({ title: s.heading || s.title || s.id, items: all.map((i) => i.label), entries: all.map((i) => ({ key: `${s.package}/${s.id}/${i.id}`, label: i.label })) });
  }
  for (const set of sets) {
    if (!sameId(set.package, id)) continue;
    for (const c of set.items) out.commands.push({ label: c.label, where: c.where.map((w) => WHERE[w] ?? w).join(', ') });
    out.hides.push(...set.hide, ...set.items.map((c) => c.replaces).filter((x): x is string => !!x));
  }
  return out;
}

export const hasContrib = (c: Contrib): boolean => c.launcher.length > 0 || c.commands.length > 0 || c.hides.length > 0;

/** The chrome permission tier of a package: first-party (a waypointmu/ package the app trusts) may arrange and hide built-ins. */
export function chromeTier(id: string, trust: string | undefined, permissions: readonly { name: string }[] | undefined): { firstParty: boolean; arrange: boolean; text: string } {
  const firstParty = id.toLowerCase().startsWith('c/waypointmu/') || trust === 'official';
  const arrange = !!permissions?.some((p) => /ui:chrome\.arrange$/.test(p.name));
  const text = firstParty
    ? arrange
      ? 'First-party: may add items and, with ui:chrome.arrange, reorder or hide the built-in ones.'
      : 'First-party: may add items; reordering or hiding built-in ones needs ui:chrome.arrange.'
    : 'May add its own items; it cannot reorder or hide the built-in ones (that is for first-party packages with ui:chrome.arrange).';
  return { firstParty, arrange, text };
}
