// The tokens of a row of buttons (the quick bar above the input line, any package's items): derived from the theme's
// own colours, so every theme (and the player's) gets a row that reads, and a theme may override the surface
// (chrome.rowSurface). Every pair a row draws is held to WCAG: text 4.5:1, a control edge 3:1 (tests/rows.contrast.test.ts).
import type { Theme } from './schema';
import { ensureContrast, mix, readableOn } from './contrast';

export const ROW_HUES = ['accent', 'tertiary', 'quaternary', 'ok', 'warn', 'danger'] as const;
export type RowHue = (typeof ROW_HUES)[number];

/** The colours the row's hues start from (already held readable against the panels by themeTokens). */
export type RowHues = Record<RowHue, string>;

export function rowTokens(theme: Theme, hues: RowHues): Record<string, string> {
  const c = theme.chrome;
  const light = theme.kind === 'light';
  const surface = c.rowSurface ?? mix(c.panelAlt, c.text, light ? 0.05 : 0.07);
  const edge = mix(surface, c.text, 0.24);
  const bg = mix(surface, c.text, light ? 0.07 : 0.1);
  const text = ensureContrast(c.text, [surface, bg], 4.5);
  const dim = ensureContrast(c.textDim, [surface, bg], 4.5, c.text);
  const out: Record<string, string> = {
    '--ui-row-surface': surface,
    '--ui-row-edge': edge,
    '--ui-row-bg': bg,
    '--ui-row-bg-hover': mix(bg, c.text, 0.1),
    '--ui-row-text': text,
    '--ui-row-dim': dim,
    '--ui-row-btn-edge': ensureContrast(c.border, [surface, bg], 3, c.text),
  };
  for (const h of ROW_HUES) {
    const col = hues[h];
    const tint = mix(surface, col, 0.16);
    const tintHover = mix(tint, col, 0.14);
    const ink = ensureContrast(col, [surface, tint, tintHover], 4.5, c.text);
    const fill = col;
    const on = readableOn(fill);
    const fill2 = mix(fill, on === '#000000' ? '#ffffff' : '#000000', 0.18);
    out[`--ui-row-${h}-ink`] = ink;
    out[`--ui-row-${h}-tint`] = tint;
    out[`--ui-row-${h}-tint-hover`] = tintHover;
    out[`--ui-row-${h}-edge`] = ensureContrast(col, [surface, tint], 3, c.text);
    out[`--ui-row-${h}-fill`] = fill;
    out[`--ui-row-${h}-fill2`] = fill2;
    out[`--ui-row-${h}-on`] = on;
    out[`--ui-row-${h}-glow`] = `color-mix(in srgb, ${fill} 55%, transparent)`;
  }
  return out;
}
