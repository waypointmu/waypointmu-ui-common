import { useMemo } from 'react';
import { create } from 'zustand';
import { can } from './caps';
import { keymapFor, resolveStyle } from './keymap';
import type { Keymap, KeyboardStyle, ResolvedStyle } from './keymap';
import { detectPlatform } from './platform';
import type { Platform } from './platform';

/**
 * The keyboard style (lib/keymap.ts): Auto | PC | Mac | Classic TF. Where it is chosen: Preferences > Keyboard, or `/set keyboard_style=pc` in a
 * startup file (the engine reports the variable, lib/tfvars.ts). A style picked in Preferences wins over the variable; Auto follows it.
 * Kept on this computer; a browser is always `web` and ignores all of it.
 */
const KEY = 'squat.keyboard.style';
export const KEYBOARD_STYLES: readonly KeyboardStyle[] = ['auto', 'pc', 'mac', 'tf'];

export const asStyle = (v: unknown): KeyboardStyle | null => {
  const t = typeof v === 'string' ? v.trim().toLowerCase() : '';
  const t2 = t === 'classic' ? 'tf' : t;
  return KEYBOARD_STYLES.includes(t2 as KeyboardStyle) ? (t2 as KeyboardStyle) : null;
};

function stored(): KeyboardStyle {
  try {
    return asStyle(window.localStorage.getItem(KEY)) ?? 'auto';
  } catch {
    return 'auto';
  }
}

interface KeyboardState {
  /** What Preferences holds. */
  pref: KeyboardStyle;
  /** What a startup file set (%keyboard_style), '' when nothing did. */
  tf: KeyboardStyle | '';
  /** The cairn-gtf keyboard profile is loaded: it took the colliding keys off TinyFugue's bindings, so what TinyFugue still binds is the player's. */
  profile: boolean;
}

export const useKeyboard = create<KeyboardState>(() => ({ pref: stored(), tf: '', profile: false }));

export function setKeyboardPref(style: KeyboardStyle): void {
  useKeyboard.setState({ pref: style });
  try {
    window.localStorage.setItem(KEY, style);
  } catch {
    /* no storage: it lasts until the window closes */
  }
}

/** A variable the engine reported (lib/tfvars.ts). */
export function applyKeyboardVar(name: string, value: string): void {
  if (name === 'keyboard_style') useKeyboard.setState({ tf: asStyle(value) ?? '' });
  else if (name === 'keyboard_profile') useKeyboard.setState({ profile: value.trim() !== '' });
}

export function styleOf(
  s: Pick<KeyboardState, 'pref' | 'tf'>,
  platform: Platform = detectPlatform(),
  browser: boolean = !can('nativeWindow'),
): ResolvedStyle {
  const chosen = s.pref !== 'auto' ? s.pref : s.tf || 'auto';
  return resolveStyle(chosen, platform, browser);
}

/** The input line's keymap for the style in force. */
export function useStyleKeymap(base?: Keymap): Keymap {
  const pref = useKeyboard((s) => s.pref);
  const tf = useKeyboard((s) => s.tf);
  const style = styleOf({ pref, tf });
  return useMemo(() => keymapFor(style, base), [style, base]);
}

export function useResolvedStyle(): ResolvedStyle {
  const pref = useKeyboard((s) => s.pref);
  const tf = useKeyboard((s) => s.tf);
  return styleOf({ pref, tf });
}
