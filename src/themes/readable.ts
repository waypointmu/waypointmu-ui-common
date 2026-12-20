/*
 * Readable game colours. A game picks its colours for a dark terminal; on another theme (or with dim ones) text can fall under 4.5:1
 * (WCAG 1.4.3). This changes ONLY the lightness of such a colour, in HSL, and keeps its hue (and saturation), as little as it takes to
 * pass. It is a view of a colour: the text, the raw buffer and the logs are never touched. The result for one colour on one ground is
 * worked out once and cached.
 *
 * Not the same as "Minimum contrast of game colours" (palette.ts ensureContrast, which blends toward white or black and loses the hue):
 * that setting stays as it is; this one runs first, so by the time it has run a colour already has its contrast.
 */
import { contrastRatio, hexToRgb, rgbToHex } from '../lib/palette';

export const READABLE_RATIO = 4.5;

export type Hsl = [h: number, s: number, l: number];

export function rgbToHsl(hex: string): Hsl {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function hslToRgb([h, s, l]: Hsl): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return rgbToHex(Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255));
}

/** The hue of a colour in degrees (0 to 360), for comparing. */
export const hueOf = (hex: string): number => rgbToHsl(hex)[0];

const cache = new Map<string, string>();

/**
 * `fg` as it is when it already has `need`:1 against `bg`; else the same hue and saturation with the lightness moved, the least that
 * passes, toward lighter when the ground is dark and toward darker when it is light (the other way only when that cannot reach it).
 * When neither can (a mid-tone ground) the better of black and white is as near as it gets.
 */
export function readableOn(fg: string, bg: string, need: number = READABLE_RATIO): string {
  const key = `${fg}|${bg}|${need}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const out = compute(fg, bg, need);
  if (cache.size > 4096) cache.clear();
  cache.set(key, out);
  return out;
}

function compute(fg: string, bg: string, need: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(fg) || !/^#[0-9a-f]{6}$/i.test(bg)) return fg;
  if (contrastRatio(fg, bg) >= need) return fg;
  const [h, s, l0] = rgbToHsl(fg);
  const at = (l: number): string => hslToRgb([h, s, l]);
  const lighter = contrastRatio('#ffffff', bg) >= contrastRatio('#000000', bg);
  const tryDir = (up: boolean): string | null => {
    const end = up ? 1 : 0;
    if (contrastRatio(at(end), bg) < need) return null;
    // the contrast grows monotonically toward the end: the smallest move that passes, by bisection (8 bit steps are fine enough)
    let lo = l0;
    let hi = end;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (contrastRatio(at(mid), bg) >= need) hi = mid;
      else lo = mid;
    }
    return at(hi);
  };
  const first = tryDir(lighter);
  if (first) return first;
  const second = tryDir(!lighter);
  if (second) return second;
  return contrastRatio('#ffffff', bg) >= contrastRatio('#000000', bg) ? '#ffffff' : '#000000';
}

/** Test support. */
export const clearReadableCache = (): void => cache.clear();
