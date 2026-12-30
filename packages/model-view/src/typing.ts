// Autocorrect on a touch keyboard. Automatic: on for talk (say, pose, chat), off in the mode box's CMD, and
// the player's one-tap switch is remembered for the place they were typing in. Always on and always off
// override that. Commands, code and logins are never corrected: a rewritten password or softcode line is
// worse than a typo.
import { useSyncExternalStore } from 'react';

export type TypingPlace = 'cmd' | 'talk' | 'chat';
export type AutocorrectMode = 'auto' | 'on' | 'off';

export const PLACE_NAMES: Record<TypingPlace, string> = { cmd: 'CMD', talk: 'Say and pose', chat: 'Chat and panels' };

const MODE_KEY = 'wpmu.autocorrect';
const placeKey = (p: TypingPlace): string => `wpmu.autocorrect.${p}`;
const DEFAULTS: Record<TypingPlace, boolean> = { cmd: false, talk: true, chat: true };

// The phone app: the one-tap switch lasts only until the player types somewhere else, and only the setting
// (automatic, always on, always off) changes what happens by default. Nothing is remembered per place.
let temporaryOnly = false;
let tapped: boolean | null = null;
export function temporarySwitch(on = true): void {
  temporaryOnly = on;
  tapped = null;
}

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

let version = 0;
let here: TypingPlace = 'talk';
const listeners = new Set<() => void>();
const changed = (): void => {
  version++;
  for (const l of listeners) l();
};
const write = (k: string, v: string): void => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private browsing */
  }
  changed();
};

export function autocorrectMode(): AutocorrectMode {
  const v = read(MODE_KEY);
  return v === 'on' || v === 'off' ? v : 'auto';
}

export function setAutocorrectMode(m: AutocorrectMode): void {
  tapped = null;
  write(MODE_KEY, m);
}

export function autocorrectOn(place: TypingPlace): boolean {
  if (tapped !== null && place === here) return tapped;
  const mode = autocorrectMode();
  if (mode !== 'auto') return mode === 'on';
  const v = temporaryOnly ? null : read(placeKey(place));
  return v === null ? DEFAULTS[place] : v === '1';
}

/** The one-tap switch: this place when automatic, else the forced choice. */
export function flipAutocorrect(place: TypingPlace): void {
  const on = autocorrectOn(place);
  if (temporaryOnly) {
    tapped = !on;
    changed();
    return;
  }
  if (autocorrectMode() === 'auto') write(placeKey(place), on ? '0' : '1');
  else setAutocorrectMode(on ? 'off' : 'on');
}

/** Where the player last typed, which is what the switch in the menu header is about. */
export const typingPlace = (): TypingPlace => here;
export function typingAt(place: TypingPlace): void {
  if (here === place) return;
  here = place;
  tapped = null;
  changed();
}

export function useAutocorrect(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
    () => version,
  );
}

/** Only a touch keyboard corrects by itself, so only there is there anything to switch. */
export const touchTyping = (): boolean => !!window.matchMedia?.('(pointer: coarse)').matches;

const EXACT = /^\s*([@&\/+#]|(c|co|con|conn|connect|cd|cr|create)(\s|$))/i;

export function typingHelp(text: string, place: TypingPlace, secret = false) {
  const on = !secret && touchTyping() && autocorrectOn(place) && !EXACT.test(text);
  return {
    spellCheck: on,
    autoCapitalize: on ? 'sentences' : 'off',
    autoCorrect: on ? 'on' : 'off',
  } as const;
}
