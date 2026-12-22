// The player's own widgets (waypointmu widgetset): each world's list as the engine reports it,
// for the header's + menu, the Widget Manager and the container (a widget's chosen region).
import { create } from 'zustand';
import type { UserWidget, UserWidgets, WidgetChoice, WidgetRule } from '../api/types';
import { useSessions, useUi } from '../state/stores';

interface State {
  by: Record<string, UserWidgets>;
  /** the header's + menu is open */
  menu: boolean;
  setMenu(open: boolean): void;
  load(world: string): Promise<void>;
}

const say = (e: unknown): void => useUi.getState().toast('error', String(e instanceof Error ? e.message : e));

export const useUserWidgets = create<State>((set) => ({
  by: {},
  menu: false,
  setMenu: (menu) => set({ menu }),
  load: async (world) => {
    const e = useUi.getState().engine;
    if (!e?.userWidgets) return;
    try {
      const l = await e.userWidgets(world);
      set((s) => ({ by: { ...s.by, [world]: l } }));
    } catch (err) {
      say(err);
    }
  },
}));

/** Keeps a world's list up to date while its container is shown. */
export function followUserWidgets(world: string): () => void {
  const e = useUi.getState().engine;
  const load = (): void => void useUserWidgets.getState().load(world);
  load();
  // a script's windows arrive a moment after it is switched on
  let later: ReturnType<typeof setTimeout> | undefined;
  const off = e?.on?.('widgets-changed', () => {
    load();
    clearTimeout(later);
    later = setTimeout(load, 700);
  });
  later = setTimeout(load, 700);
  return () => {
    off?.();
    clearTimeout(later);
  };
}

/** Switches a widget on or off in a world, or (all) in every world. */
export async function switchWidget(world: string, id: string, on: boolean, all: boolean): Promise<void> {
  const e = useUi.getState().engine;
  if (!e?.userWidgetSwitch) return;
  try {
    await e.userWidgetSwitch(world, id, on, all);
  } catch (err) {
    say(err);
  }
  await useUserWidgets.getState().load(world);
}

/** Installs the package of a widget that is not installed (the player is asked first, as for any install). */
export async function installWidget(world: string, id: string): Promise<void> {
  const e = useUi.getState().engine;
  if (!e?.userWidgetInstall) return;
  try {
    await e.userWidgetInstall(world, id);
  } catch (err) {
    say(err);
  }
  await useUserWidgets.getState().load(world);
}

/** Opens the + menu (Quick access). */
export function openAddMenu(): void {
  useUserWidgets.getState().setMenu(true);
}

/** The world the + menu and the manager's "this world" act on: the tab in front. */
export function frontWorld(): { id: string; name: string } {
  const s = useSessions.getState();
  const id = s.fg && s.sessions[s.fg] && !s.fg.startsWith('@') ? s.fg : '';
  return { id, name: id ? s.sessions[id]!.name || id : '' };
}

export const titleOf = (w: UserWidget): string => w.name || w.id;

/** One plain line for a rule, as the manager lists it. worlds names the saved worlds by id. */
export function ruleText(r: WidgetRule, worlds: Record<string, string> = {}, choices: WidgetChoice[] = []): string {
  switch (r.kind) {
    case 'oob':
      return `The game sends ${r.value}`;
    case 'game': {
      const c = choices.find((x) => x.value === r.value);
      return `The game is ${c ? c.label.replace(/ \(every game of the family\)/, ' (any game of that family)') : `of type ${r.value}`}`;
    }
    case 'world':
      return `The world ${worlds[r.value] ?? r.label ?? r.value}`;
    case 'text':
      return r.regex ? `The game's text matches the pattern ${r.value}` : `The game's text contains "${r.value}"`;
  }
}

/** One plain line saying why a widget is on, offered, held back or off in a world. */
export function widgetStatusText(w: UserWidget, worldName: string): string {
  if (w.enabled) return w.all ? 'On in all worlds' : `On in ${worldName}`;
  const base = w.online ? 'Available online, not installed' : w.missing;
  if (w.suggested) return `${base ?? 'Off'}. Suggested: ${w.why ?? `the game sends ${(w.suggest ?? []).join(', ')}`}`;
  if (base) return base;
  if (w.held) return `Off. Not suggested here: ${w.held}`;
  return 'Off';
}
