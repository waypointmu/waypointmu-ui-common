// A package's theme is someone else's data: its text is held readable, and its background stays clearly dark or light
// (the game's own colours are never recoloured for it, so they need the ground its kind promises).
import type { Theme } from './schema';
import { contrastRatio, ensureContrast, luminance, mix } from './contrast';

export const isPackageThemeId = (id: string): boolean => id.startsWith('pkg-');

/** The ids one package's themes share ("pkg-aardwolf-1a2b3c-"), '' for any other theme. */
export const packageThemeOwner = (id: string): string => /^pkg-.*?-[0-9a-f]{6}-/.exec(id)?.[0] ?? '';

export function packageReadable(t: Theme): Theme {
  const dark = t.kind === 'dark';
  let bg = t.bg;
  for (let i = 1; i <= 50 && (dark ? luminance(bg) > 0.06 : luminance(bg) < 0.65); i++)
    bg = mix(t.bg, dark ? '#000000' : '#ffffff', i / 50);
  const c = { ...t.chrome };
  const end = dark ? '#ffffff' : '#000000';
  // surfaces that one text colour cannot serve are brought together
  if (Math.min(contrastRatio(end, c.panel), contrastRatio(end, c.panelAlt)) < 4.5) c.panel = c.panelAlt = bg;
  c.text = ensureContrast(c.text, [c.panel, c.panelAlt, bg], 4.5, end);
  const fg = ensureContrast(t.fg, [bg], 4.5, end);
  return {
    ...t,
    bg,
    fg,
    chrome: c,
    link: ensureContrast(t.link, [bg], 4.5, end),
    cursor: ensureContrast(t.cursor, [bg], 3, end),
    selection: contrastRatio(fg, t.selection) >= 3 ? t.selection : mix(bg, fg, 0.2),
  };
}
