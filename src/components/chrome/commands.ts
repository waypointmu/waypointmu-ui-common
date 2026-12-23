import { useMemo } from 'react';
import type { ChromeCommand, ChromeCommandSet } from '../../api/types';
import { useChromeCommandSets } from './useChromeCommands';

/*
 * The one command registry (docs/platform-chrome.md): the toolbar buttons, the menu entries and the
 * Quick palette's commands all come from the same list, so a command defined once can show in several
 * places. Built-ins are defined here; packages add to it (wpmu.ui.commands.set) and may hide built-ins
 * by id. Pure: mergeCommands has no DOM and no store.
 */

export type Where = 'toolbar' | 'menu' | 'palette';

export interface ChromeCmd {
  id: string;
  label: string;
  icon?: string;
  hint?: string;
  order: number;
  where: Where[];
  menu?: string;
  /** '' for a built-in, else the contributing package */
  source: string;
  /** the package set (for runChromeCommand) */
  set?: string;
  /** the menu action a built-in runs (state/controller.ts handleMenuAction) */
  action?: string;
}

/** The toolbar's built-in commands, in toolbar order (Worlds and Quick are drawn by the shell itself). */
export const BUILTIN_COMMANDS: readonly ChromeCmd[] = [
  { id: 'packages', label: 'Packages', icon: 'package', hint: 'Package Manager', order: 10, where: ['toolbar', 'palette'], source: '', action: 'packages' },
  { id: 'widgets', label: 'Widgets', icon: 'widgets', hint: 'Widget Manager', order: 20, where: ['toolbar', 'palette'], source: '', action: 'widget-manager' },
  { id: 'layouts', label: 'Layouts', icon: 'layout', hint: 'Widget layout', order: 30, where: ['toolbar', 'palette'], source: '', action: 'layout-menu' },
  { id: 'files', label: 'Files', icon: 'folder', hint: 'File Manager', order: 40, where: ['toolbar', 'palette'], source: '', action: 'files' },
  { id: 'settings', label: 'Settings', icon: 'gear', hint: 'Ctrl+,', order: 50, where: ['toolbar', 'palette'], source: '', action: 'settings' },
  { id: 'help', label: 'Help', icon: 'help', hint: 'F1', order: 60, where: ['toolbar', 'palette'], source: '', action: 'help' },
];

const fromPackage = (pkg: string, set: string, c: ChromeCommand): ChromeCmd => ({
  id: `${pkg}/${set}/${c.id}`,
  label: c.label,
  icon: c.icon,
  hint: c.hint,
  order: c.order,
  where: c.where,
  menu: c.menu,
  source: pkg,
  set: `${set}`,
  action: c.id,
});

export interface Merged {
  all: ChromeCmd[];
  toolbar: ChromeCmd[];
  menu: ChromeCmd[];
  palette: ChromeCmd[];
}

/** Built-ins (minus the ids a package hides, and Files unless it is on) plus the packages' commands, by order then label. */
export function mergeCommands(
  sets: readonly ChromeCommandSet[],
  opts: { filesOn: boolean; hasSession?: boolean } = { filesOn: false },
): Merged {
  const hidden = new Set(sets.flatMap((s) => [...s.hide, ...s.items.map((c) => c.replaces).filter((x): x is string => !!x)]));
  const builtin = BUILTIN_COMMANDS.filter((c) => !hidden.has(c.id) && (c.id !== 'files' || opts.filesOn));
  const added = sets.flatMap((s) => s.items.map((c) => fromPackage(s.package, s.id, c)));
  const all = [...builtin, ...added].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
  const of = (w: Where): ChromeCmd[] => all.filter((c) => c.where.includes(w));
  return { all, toolbar: of('toolbar'), menu: of('menu'), palette: of('palette') };
}

/** The merged registry, following the packages' "chrome-commands" events. */
export function useCommands(filesOn: boolean): Merged {
  const sets = useChromeCommandSets();
  return useMemo(() => mergeCommands(sets, { filesOn }), [sets, filesOn]);
}
