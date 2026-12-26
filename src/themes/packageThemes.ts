// wpmu.theme in the window: a package's themes are kept with the player's own. Allowing a world package ui:theme is the
// yes to its theme: it is used for that world (Preferences > This world, the same setting the player uses and can reset)
// and said with an Undo. Over a theme the player picked, and for a client-wide package (the All worlds theme), the
// player is asked first.
import { create } from 'zustand';
import type { EngineAPI, EngineEvents } from '../api/types';
import { useSessions, useSettings, useUi } from '../state/stores';
import { worldOf } from '../lib/worldof';
import { allThemes, setThemes } from './index';
import { packageThemeOwner } from './packageReadable';
import { setTabTheme, useTabThemes } from './tabThemes';

export type ThemeOfferEvent = EngineEvents['theme-offer'];

export interface PendingOffer extends ThemeOfferEvent {
  /** '' for the All worlds theme, and for a tab with no saved world */
  worldId: string;
  /** the tab has no saved world: the theme is that tab's while it lasts */
  unsaved?: boolean;
}

export const useThemeOffers = create<{ queue: PendingOffer[] }>(() => ({ queue: [] }));

/** A theme put to use without asking: what Undo goes back to. */
export interface AppliedTheme extends PendingOffer {
  previous?: string;
}

export const useAppliedTheme = create<{ applied?: AppliedTheme }>(() => ({}));

/** What the player answered, so a package asks once: "<world or *>|<theme id>". */
const KEY = 'wpmu.themeOffers';
type Answers = Record<string, 'used' | 'declined'>;
const answers = (): Answers => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Answers;
  } catch {
    return {};
  }
};
const remember = (key: string, a: 'used' | 'declined'): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...answers(), [key]: a }));
  } catch {
    /* storage is full or off: it is asked again */
  }
};
const keyOf = (o: PendingOffer): string => `${o.unsaved ? `tab:${o.session}` : o.worldId || '*'}|${o.themeId}`;

/** An offer not put to the player is never silent: why, once a run for each. */
const said = new Set<string>();
function notAsked(engine: EngineAPI, e: ThemeOfferEvent, key: string, why: string): void {
  reply(engine, e.offer, false);
  if (said.has(key)) return;
  said.add(key);
  useUi.getState().toast('info', `The package ${e.owner.replace(/^pkg:/, '')} suggested a theme that was not put to you: ${why}`);
}

const reply = (engine: EngineAPI, offer: number, used: boolean): void => {
  void engine.activate('', { tree: 'wpmu-theme', node: '', event: 'activate', value: { event: 'answer', offer, used } }).catch(() => undefined);
};

async function keep(engine: EngineAPI, theme: EngineEvents['package-theme']['theme']): Promise<void> {
  await engine.saveTheme(theme.id, JSON.stringify(theme));
  setThemes(await engine.listThemes());
}

function offered(engine: EngineAPI, e: ThemeOfferEvent): void | Promise<void> {
  const session = useSessions.getState().sessions[e.session];
  const world = e.client ? undefined : useUi.getState().worlds.find((w) => w.id === worldOf(session));
  const unsaved = !e.client && !world;
  if (unsaved && !e.session) return notAsked(engine, e, `tab|${e.themeId}`, 'there is no tab to show it in.');
  if (!allThemes().some((t) => t.id === e.themeId)) return notAsked(engine, e, `missing|${e.themeId}`, 'the theme could not be loaded.');
  const o: PendingOffer = { ...e, worldId: world?.id ?? '', ...(unsaved ? { unsaved } : {}) };
  const current = e.client ? useSettings.getState().settings.theme : unsaved ? useTabThemes.getState().by[e.session] : world!.theme;
  if (current === e.themeId) return reply(engine, e.offer, true);
  const prior = answers()[keyOf(o)];
  // a refusal stands; a theme taken before is offered again only while the player is on another of the same package
  const mine = packageThemeOwner(e.themeId);
  const where = e.client ? 'Preferences, Appearance' : 'Preferences, This world';
  if (prior === 'declined') return notAsked(engine, e, keyOf(o), `you chose to keep yours before. It is in ${where} if you want it.`);
  if (prior === 'used' && !(mine && current?.startsWith(mine)))
    return notAsked(engine, e, keyOf(o), `you changed back from it before. It is in ${where} if you want it.`);
  // nothing of the player's own to replace: the world's theme is unset, or one of this package's
  if (!e.client && (!current || (mine && current.startsWith(mine))))
    return answerThemeOffer(engine, o, true).then(() => useAppliedTheme.setState({ applied: { ...o, previous: current } }));
  useThemeOffers.setState((s) => ({ queue: [...s.queue.filter((q) => q.offer !== o.offer), o] }));
}

/** Put back what was there, and do not apply that theme again. */
export async function undoPackageTheme(engine: EngineAPI, a: AppliedTheme): Promise<void> {
  useAppliedTheme.setState({ applied: undefined });
  if (a.unsaved && useTabThemes.getState().by[a.session] !== undefined) setTabTheme(a.session, a.previous);
  else {
    // the tab may have been saved as a world since
    const id = a.worldId || worldOf(useSessions.getState().sessions[a.session]);
    const w = useUi.getState().worlds.find((x) => x.id === id);
    if (w) {
      const saved = await engine.saveWorld({ ...w, theme: a.previous });
      const ui = useUi.getState();
      ui.setWorlds(ui.worlds.map((x) => (x.id === saved.id ? saved : x)));
    }
  }
  remember(keyOf(a), 'declined');
}

/** The player's answer. */
export async function answerThemeOffer(engine: EngineAPI, o: PendingOffer, use: boolean): Promise<void> {
  useThemeOffers.setState((s) => ({ queue: s.queue.filter((q) => q.offer !== o.offer) }));
  let used = false;
  try {
    if (use && o.unsaved) {
      setTabTheme(o.session, o.themeId);
      used = true;
    } else if (use && !o.worldId) {
      const next = { ...useSettings.getState().settings, theme: o.themeId };
      useSettings.getState().set(next);
      await engine.saveSettings(next);
      used = true;
    } else if (use) {
      const w = useUi.getState().worlds.find((x) => x.id === o.worldId);
      if (w) {
        const saved = await engine.saveWorld({ ...w, theme: o.themeId });
        const ui = useUi.getState();
        ui.setWorlds(ui.worlds.map((x) => (x.id === saved.id ? saved : x)));
        used = true;
      }
    }
    if ((used && !o.unsaved) || !use) remember(keyOf(o), used ? 'used' : 'declined');
  } finally {
    reply(engine, o.offer, used);
  }
}

async function keepSaved(engine: EngineAPI): Promise<void> {
  for (const [session, theme] of Object.entries(useTabThemes.getState().by)) {
    const tab = useSessions.getState().sessions[session];
    const w = useUi.getState().worlds.find((x) => x.id === worldOf(tab));
    // the tab is gone: so is its theme
    if (!tab) setTabTheme(session, undefined);
    if (!w || !theme) continue;
    setTabTheme(session, undefined);
    if (w.theme) continue;
    const saved = await engine.saveWorld({ ...w, theme });
    const ui = useUi.getState();
    ui.setWorlds(ui.worlds.map((x) => (x.id === saved.id ? saved : x)));
  }
}

/** Listen for package themes and offers; returns the unsubscribe. */
export function followPackageThemes(engine: EngineAPI): () => void {
  // one at a time, in the order they came: an offer often follows its theme's registration at once
  let chain: Promise<unknown> = Promise.resolve();
  const next = (job: () => unknown): void => {
    chain = chain.then(job).catch(() => undefined);
  };
  const offTheme = engine.on('package-theme', (p) => next(() => keep(engine, p.theme)));
  const offOffer = engine.on('theme-offer', (p) => next(() => offered(engine, p)));
  // what was said before this window was listening is said again
  void engine.activate('', { tree: 'wpmu-theme', node: '', event: 'activate', value: { event: 'sync' } }).catch(() => undefined);
  // a world saved from a tab keeps the theme the tab has; picking a theme for all worlds ends the tabs' own
  const offSessions = useSessions.subscribe(() => next(() => keepSaved(engine)));
  const offWorlds = useUi.subscribe((s, was) => {
    if (s.worlds !== was.worlds) next(() => keepSaved(engine));
  });
  const offSettings = useSettings.subscribe((s, was) => {
    if (s.settings.theme !== was.settings.theme) useTabThemes.setState({ by: {} });
  });
  return () => {
    offTheme();
    offOffer();
    offSessions();
    offWorlds();
    offSettings();
  };
}
