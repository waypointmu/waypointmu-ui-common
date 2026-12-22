// WCAG 2.x contrast for theme colours (1.4.3 text 4.5:1, 1.4.11 controls and focus rings 3:1).
// A theme file is data (the built-in ones and the player's own); the chrome tokens that would fail are nudged
// toward more contrast by themeTokens, so no theme can produce unreadable chrome (docs/accessibility-conformance.md).

const hex6 = (c: string): string => (c.length === 4 ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}` : c);

const rgb = (c: string): [number, number, number] => {
  const h = hex6(c);
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
};

const toHex = (v: [number, number, number]): string =>
  `#${v.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`;

/** Relative luminance (WCAG). */
export function luminance(c: string): number {
  const ch = rgb(c).map((n) => {
    const v = n / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

/** The contrast ratio of two "#rgb" or "#rrggbb" colours, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export const mix = (a: string, b: string, t: number): string => {
  const x = rgb(a);
  const y = rgb(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
};

/** Black or white, whichever reads better on `c`. */
export const readableOn = (c: string): string => (contrastRatio('#000000', c) >= contrastRatio('#ffffff', c) ? '#000000' : '#ffffff');

/**
 * `fg` itself when it already has `need`:1 against every colour of `against`; else the nearest colour toward `toward`
 * (default white or black, whichever reads on the hardest background) that has. Steps of 2% keep the hue as long as it can.
 */
export function ensureContrast(fg: string, against: string[], need: number, toward?: string): string {
  const worst = (c: string): number => Math.min(...against.map((b) => contrastRatio(c, b)));
  if (worst(fg) >= need) return fg;
  const end = toward ?? readableOn(against.reduce((a, b) => (Math.abs(luminance(a) - 0.5) > Math.abs(luminance(b) - 0.5) ? a : b)));
  for (let t = 0.02; t <= 1.0001; t += 0.02) {
    const c = mix(fg, end, t);
    if (worst(c) >= need) return c;
  }
  return end;
}
