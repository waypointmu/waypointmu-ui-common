import { create } from 'zustand';
import { useEffect, useState } from 'react';
import type { Platform } from '../../lib/platform';

/*
 * How the window chrome is laid out (docs/platform-chrome.md): the menu style the player chose
 * (Auto | Menu bar | Hamburger, kept in the webview's local storage like the other header
 * preferences), the width class, and the pure rule that turns them into the style in effect.
 */

export type MenuStylePref = 'auto' | 'menubar' | 'hamburger';
export type MenuStyle = 'native' | 'menubar' | 'hamburger';
export type WidthClass = 'narrow' | 'medium' | 'wide';
export type DesktopEnv = 'gnome' | 'kde' | 'other';

/** Below this width the menu bar folds into the hamburger (Auto). */
export const NARROW_PX = 720;
export const MEDIUM_PX = 1100;

const KEY = 'wpmu.chrome.menuStyle';

function read(): MenuStylePref {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === 'menubar' || v === 'hamburger' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

export const useMenuStylePref = create<{ pref: MenuStylePref; setPref(p: MenuStylePref): void }>((set) => ({
  pref: read(),
  setPref: (pref) => {
    try {
      window.localStorage.setItem(KEY, pref);
    } catch {
      /* storage refused: the choice lasts until the window closes */
    }
    set({ pref });
  },
}));

export function widthClassOf(px: number): WidthClass {
  return px < NARROW_PX ? 'narrow' : px < MEDIUM_PX ? 'medium' : 'wide';
}

/** The desktop environment from XDG_CURRENT_DESKTOP ("KDE", "GNOME", "ubuntu:GNOME"...); unknown is "other". */
export function desktopEnvOf(xdg: string | undefined): DesktopEnv {
  const s = (xdg ?? '').toLowerCase();
  if (s.includes('kde') || s.includes('plasma')) return 'kde';
  if (s.includes('gnome') || s.includes('unity') || s.includes('cosmic')) return 'gnome';
  return 'other';
}

/**
 * The menu style in effect. macOS: the native menu bar, always. The web: the hamburger. Windows and
 * KDE (and other Linux desktops): the menu bar, folding into the hamburger below 720 px; GNOME: the
 * hamburger. An explicit choice wins, except that a menu bar still folds when the window is narrower
 * than 480 px (nothing would fit).
 */
export function resolveMenuStyle(
  pref: MenuStylePref,
  platform: Platform | 'web',
  env: DesktopEnv,
  widthPx: number,
): MenuStyle {
  if (platform === 'mac') return 'native';
  if (platform === 'web') return 'hamburger';
  if (pref === 'hamburger') return 'hamburger';
  if (pref === 'menubar') return widthPx < 480 ? 'hamburger' : 'menubar';
  if (platform === 'linux' && env === 'gnome') return 'hamburger';
  return widthPx < NARROW_PX ? 'hamburger' : 'menubar';
}

/** The window's width in px, following resizes. */
export function useWindowWidth(): number {
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth || 1280));
  useEffect(() => {
    const on = (): void => setW(window.innerWidth || 1280);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}
