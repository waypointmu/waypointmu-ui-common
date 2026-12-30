// Translate is a per-world choice of this device (lib/worldkey.ts), off until the player turns it on.
// Kept in the window's storage: which engines and models exist differs from device to device.
import { create } from 'zustand';
import { disposeChannel, pairKey, startChannel, useChannels } from './service';
import type { LangPair } from './types';

export interface WorldTranslate extends LangPair {
  on: boolean;
  /** the from-language is detected: `source` is empty until it has been (the phone app) */
  auto?: boolean;
  /** what the player types is translated into the world's language too (the phone app) */
  typed?: boolean;
  /** the translation takes the original's place, not a line under it; a tap on the line shows both */
  only?: boolean;
  /** the player said no when asked (the phone app) */
  declined?: boolean;
}

const STORE = 'waypointmu.translate';

/** The languages offered; whether a pair works is for the engine to say. */
export const LANGUAGES = 'ar bg bn cs da de el en es fi fr he hi hr hu id it ja kn ko lt mr nl no pl pt ro ru sk sl sv ta te th tr uk vi zh zh-Hant'.split(' ');

export function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The player's own language, as far as the browser says. */
export function ownLanguage(tag = typeof navigator === 'undefined' ? 'en' : navigator.language): string {
  if (/^zh-(hant|tw|hk|mo)/i.test(tag)) return 'zh-Hant';
  const base = tag.split('-')[0].toLowerCase();
  return LANGUAGES.includes(base) ? base : 'en';
}

function load(): Record<string, WorldTranslate> {
  try {
    const v = JSON.parse(window.localStorage.getItem(STORE) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, WorldTranslate>) : {};
  } catch {
    return {};
  }
}

export const useTranslateSettings = create<{ worlds: Record<string, WorldTranslate> }>(() => ({ worlds: load() }));

/** Is there something to translate with this choice? */
export const active = (v: WorldTranslate | undefined): v is WorldTranslate => !!v?.on && !!v.source && !!v.target && v.source !== v.target;

/**
 * Change a world's choice. Call straight from the click: it may start a model download. `start` false
 * (nobody clicked) leaves the engine to the pane, which asks before downloading.
 */
export function setWorldTranslate(key: string, value: WorldTranslate, start = true): void {
  const worlds = { ...useTranslateSettings.getState().worlds, [key]: value };
  useTranslateSettings.setState({ worlds });
  try {
    window.localStorage.setItem(STORE, JSON.stringify(worlds));
  } catch {
    // private window or blocked storage: the choice lasts until the page closes
  }
  const wanted = new Set(Object.values(worlds).filter(active).map(pairKey));
  for (const k of Object.keys(useChannels.getState().by)) if (!wanted.has(k)) disposeChannel(k);
  if (start && active(value)) void startChannel(value, true);
}
