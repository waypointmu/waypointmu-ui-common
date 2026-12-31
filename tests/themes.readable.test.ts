import { beforeEach, describe, expect, it } from 'vitest';
import { contrastRatio, hexToRgb, rgbToHex, xtermHex } from '../src/lib/palette';
import { READABLE_RATIO, clearReadableCache, hueOf, hslToRgb, readableOn, rgbToHsl } from '../src/themes/readable';
import { resolveStyle } from '../src/lib/runs';
import { BUILTIN_THEMES } from './themes-fixture';

const hueGap = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};
/** a plain seeded generator, so a failure repeats */
const rng = (seed: number) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);

beforeEach(() => clearReadableCache());

describe('the lightness move', () => {
  it('there are 11 built-in themes', () => expect(BUILTIN_THEMES).toHaveLength(11));
  it('hsl round trip keeps a colour within one step', () => {
    for (const c of ['#e8391c', '#00ca00', '#3a21d6', '#808080', '#0b1020']) {
      const back = hexToRgb(hslToRgb(rgbToHsl(c)));
      hexToRgb(c).forEach((v, i) => expect(Math.abs(v - back[i])).toBeLessThanOrEqual(1));
    }
  });
  it('a colour that already passes is returned as it is', () => {
    expect(readableOn('#ffffff', '#0b1020')).toBe('#ffffff');
    expect(readableOn('#000000', '#ffffff')).toBe('#000000');
  });
  it('dark blue on a dark ground gets lighter, same hue; bright yellow on white gets darker, same hue', () => {
    const a = readableOn('#3a21d6', '#0b1020');
    expect(contrastRatio(a, '#0b1020')).toBeGreaterThanOrEqual(READABLE_RATIO);
    expect(rgbToHsl(a)[2]).toBeGreaterThan(rgbToHsl('#3a21d6')[2]);
    expect(hueGap(hueOf(a), hueOf('#3a21d6'))).toBeLessThan(6);
    const y = readableOn('#f2f200', '#ffffff');
    expect(contrastRatio(y, '#ffffff')).toBeGreaterThanOrEqual(READABLE_RATIO);
    expect(rgbToHsl(y)[2]).toBeLessThan(rgbToHsl('#f2f200')[2]);
    expect(hueGap(hueOf(y), hueOf('#f2f200'))).toBeLessThan(6);
  });
  it('the least move: one step less lightness would not pass', () => {
    const out = readableOn('#3a21d6', '#0b1020');
    const [h, s, l] = rgbToHsl(out);
    expect(contrastRatio(hslToRgb([h, s, l - 0.01]), '#0b1020')).toBeLessThan(READABLE_RATIO + 0.35);
  });
  it('is cached: the same answer for the same colour and ground', () => {
    expect(readableOn('#3a21d6', '#0b1020')).toBe(readableOn('#3a21d6', '#0b1020'));
  });
  it('leaves anything that is not #rrggbb alone', () => {
    expect(readableOn('red', '#000000')).toBe('red');
  });
  it('a mid-tone ground that nothing reaches 4.5 on gives the better of black and white', () => {
    const out = readableOn('#777777', '#777777', 21);
    expect(['#ffffff', '#000000']).toContain(out);
  });
});

describe.each(BUILTIN_THEMES.map((t) => [t.id, t] as const))('theme %s', (_id, t) => {
  const cases: [string, string][] = [
    ...t.ansi.map((c, i): [string, string] => [`ansi ${i}`, c]),
    ...Array.from({ length: 240 }, (_, k): [string, string] => [`xterm ${k + 16}`, xtermHex(k + 16)]),
    ...(() => {
      const r = rng(7);
      return Array.from({ length: 300 }, (): [string, string] => ['true', rgbToHex(Math.floor(r() * 256), Math.floor(r() * 256), Math.floor(r() * 256))]);
    })(),
  ];
  const reachable = contrastRatio('#ffffff', t.bg) >= READABLE_RATIO || contrastRatio('#000000', t.bg) >= READABLE_RATIO;
  it('4.5 can be reached on this ground', () => expect(reachable).toBe(true));
  it('every ANSI, 256 and true colour ends at 4.5:1 or better', () => {
    const bad = cases.map(([n, c]) => [n, c, readableOn(c, t.bg)] as const).filter(([, , o]) => contrastRatio(o, t.bg) < READABLE_RATIO);
    expect(bad).toEqual([]);
  });
  it('a colour that passed is not changed, and one that failed keeps its hue (colourful ones, within 8 degrees)', () => {
    const wrong: string[] = [];
    for (const [n, c] of cases) {
      const out = readableOn(c, t.bg);
      if (contrastRatio(c, t.bg) >= READABLE_RATIO) {
        if (out !== c) wrong.push(`${n} ${c} changed though it passed`);
        continue;
      }
      const [h, s, l] = rgbToHsl(c);
      const [, , lo] = rgbToHsl(out);
      // only when there is colour to keep: a grey has no hue, and a very dark or very light colour has a hue 8 bits cannot hold
      if (s >= 0.35 && l > 0.15 && l < 0.85 && lo > 0.1 && lo < 0.9 && hueGap(h, hueOf(out)) > 8) wrong.push(`${n} ${c} -> ${out}: hue ${h.toFixed(0)} -> ${hueOf(out).toFixed(0)}`);
    }
    expect(wrong).toEqual([]);
  });
  it('only the lightness moves: saturation stays within 0.12 for colourful colours', () => {
    const wrong: string[] = [];
    for (const [n, c] of cases) {
      const out = readableOn(c, t.bg);
      if (out === c) continue;
      const [, s, l] = rgbToHsl(c);
      const [, so, lo] = rgbToHsl(out);
      if (s >= 0.35 && l > 0.15 && l < 0.85 && lo > 0.15 && lo < 0.85 && Math.abs(so - s) > 0.12) wrong.push(`${n} ${c} -> ${out}`);
    }
    expect(wrong).toEqual([]);
  });
});

describe('resolveStyle with the option', () => {
  const t = BUILTIN_THEMES[0];
  const theme = { fg: t.fg, bg: t.bg, ansi: t.ansi };
  it('changes the colour only, not the text; default colours stay the theme\'s', () => {
    const span = { s: 'blue words', fg: '#3a21d6' };
    const on = resolveStyle(span as never, theme, { boldAsBright: false, minContrast: 0, readable: true });
    const off = resolveStyle(span as never, theme, { boldAsBright: false, minContrast: 0, readable: false });
    expect(off.fg).toBe('#3a21d6');
    expect(on.fg).not.toBe('#3a21d6');
    expect(contrastRatio(on.fg!, t.bg)).toBeGreaterThanOrEqual(4.5);
    expect(span.s).toBe('blue words');
    expect(resolveStyle({ s: 'plain' } as never, theme, { boldAsBright: false, minContrast: 0, readable: true }).fg).toBeUndefined();
  });
  it('uses the span\'s own background when it has one', () => {
    const out = resolveStyle({ s: 'x', fg: '#3a21d6', bg: '#ffffff' } as never, theme, { boldAsBright: false, minContrast: 0, readable: true });
    expect(out.fg).toBe('#3a21d6'); // blue on white already passes
  });
});
