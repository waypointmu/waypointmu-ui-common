// A theme's glass look (schema.ts ThemeEffects) as CSS custom properties. The values are bounded numbers and parsed
// colours, never CSS from a theme. A see-through surface is only as clear as its text stays readable over what may be
// behind it; the player can turn all of it off (themes/effects.css draws it).
import type { Theme } from './schema';
import { contrastRatio, mix } from './contrast';

export interface EffectOptions {
  /** The player's switch, Accessibility mode and the system's reduced-transparency preference. */
  off?: boolean;
}

/** Blur this strong spreads the text behind a surface into mostly background. */
const SOFTENING_BLUR = 8;

/**
 * The least solid `surface` may be (from `wanted` up) with `text` still at 4.5:1 and `dim` at 3:1 over every colour
 * of `behind`. 1 when nothing less does.
 */
export function readableOpacity(wanted: number, surface: string, text: string, dim: string, behind: string[]): number {
  for (let a = Math.max(0.5, wanted); a < 0.999; a += 0.01) {
    const grounds = behind.map((b) => mix(b, surface, a));
    if (grounds.every((g) => contrastRatio(text, g) >= 4.5 && contrastRatio(dim, g) >= 3)) return Math.round(a * 100) / 100;
  }
  return 1;
}

export const EFFECT_TOKENS = ['--fx-surface', '--fx-header', '--fx-border', '--fx-shadow', '--fx-blur'] as const;

export interface ThemeEffectsApplied {
  tokens: Record<string, string>;
  glass: boolean;
  frosted: boolean;
}

/** `textDim` is the dim text colour as drawn (already held readable on the solid surfaces). */
export function effectTokens(theme: Theme, textDim: string, shadow: string, opts: EffectOptions = {}): ThemeEffectsApplied {
  const fx = theme.effects;
  if (!fx || opts.off) return { tokens: {}, glass: false, frosted: false };
  const c = theme.chrome;
  const blur = fx.blur ?? 16;
  // what may be behind: the background, and text of the game (softened by the blur)
  const behind = [theme.bg, mix(theme.bg, theme.fg, blur >= SOFTENING_BLUR ? 0.35 : 1)];
  const alpha = readableOpacity(fx.cardOpacity ?? 0.85, c.panel, c.text, textDim, behind);
  const headerAlpha = readableOpacity(fx.cardOpacity ?? 0.85, c.panelAlt, c.text, textDim, behind);
  const through = (col: string, a: number): string => `color-mix(in srgb, ${col} ${Math.round(a * 100)}%, transparent)`;
  const strength = fx.shadowIntensity ?? 0.4;
  const shadows = [`0 8px ${Math.round(12 + 28 * strength)}px ${through(shadow, 0.7 * strength)}`];
  if (fx.glowColor) shadows.push(`0 0 18px ${through(fx.glowColor, 0.45)}`);
  return {
    tokens: {
      '--fx-surface': through(c.panel, alpha),
      '--fx-header': through(c.panelAlt, headerAlpha),
      '--fx-border': through(c.border, fx.borderOpacity ?? 1),
      '--fx-shadow': shadows.join(', '),
      '--fx-blur': `${blur}px`,
    },
    glass: true,
    frosted: !!fx.frostedHeader,
  };
}

/** The system asks for solid surfaces (not every web view reports it). */
export const reducedTransparency = (): MediaQueryList | null =>
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-transparency: reduce)') : null;
