import { beforeEach, describe, expect, it } from 'vitest';
import { contrastRatio, xtermHex } from '../src/lib/palette';
import { clearReadableCache, hueOf } from '../src/themes/readable';
import {
  FIX_UNREADABLE_RATIO, OUTPUT_COLOURS_MODES, STANDARD_ANSI, asOutputColours, effectiveOutputColours, fixesUnreadable, outputAnsi,
} from '../src/themes/outputColours';
import type { OutputColours } from '../src/themes/outputColours';
import { clientTheme } from '../src/themes';
import { resolveStyle } from '../src/lib/runs';
import type { RenderTheme } from '../src/lib/runs';
import { BUILTIN_THEMES, dark, light, waypointmu } from './themes-fixture';

beforeEach(() => clearReadableCache());

const paint = (theme: typeof dark, mode: OutputColours, span: Parameters<typeof resolveStyle>[0], boldAsBright = false) => {
  const rt: RenderTheme = { fg: theme.fg, bg: theme.bg, ansi: outputAnsi(theme, mode) };
  return resolveStyle(span, rt, { boldAsBright, minContrast: 0, fixUnreadable: fixesUnreadable(mode) });
};

describe('the standard palette', () => {
  it('is the 16 conventional xterm colours', () => {
    expect(STANDARD_ANSI).toEqual([
      '#000000', '#cd0000', '#00cd00', '#cdcd00', '#0000ee', '#cd00cd', '#00cdcd', '#e5e5e5',
      '#7f7f7f', '#ff0000', '#00ff00', '#ffff00', '#5c5cff', '#ff00ff', '#00ffff', '#ffffff',
    ]);
  });
  it('is not what any shipped theme defines, so a theme used to remap every colour', () => {
    for (const t of BUILTIN_THEMES) expect(t.ansi).not.toEqual([...STANDARD_ANSI]);
  });
});

describe('the default, game colours, ignores the theme', () => {
  it('paints 0-15 with the standard palette on every shipped theme', () => {
    for (const t of BUILTIN_THEMES)
      for (let i = 0; i < 16; i++) expect(paint(t, 'game', { s: 'x', fg: i }).fg).toBe(STANDARD_ANSI[i]);
  });
  it('a dark and a light theme paint the same game red', () => {
    expect(paint(dark, 'game', { s: 'x', fg: 1 }).fg).toBe(paint(light, 'game', { s: 'x', fg: 1 }).fg);
  });
  it('still takes the background and default foreground from the theme (undefined means inherit)', () => {
    const r = paint(light, 'game', { s: 'x' });
    expect(r.fg).toBeUndefined();
    const inv = paint(light, 'game', { s: 'x', fg: 1, rev: true });
    expect(inv.bg).toBe(STANDARD_ANSI[1]);
    expect(inv.fg).toBe(light.bg);
  });
  it('bold as bright maps 0-7 to 8-15 of the standard palette', () => {
    for (let i = 0; i < 8; i++) expect(paint(dark, 'game', { s: 'x', fg: i, b: true }, true)).toMatchObject({ fg: STANDARD_ANSI[i + 8] });
    expect(paint(dark, 'game', { s: 'x', fg: 1, b: true }, true).b).toBeUndefined();
    expect(paint(dark, 'game', { s: 'x', fg: 1, b: true }, false)).toMatchObject({ fg: STANDARD_ANSI[1], b: true });
  });
  it('the xterm 256 cube and truecolor are exactly as sent in every mode and theme', () => {
    for (const mode of ['game', 'theme', 'game-readable'] as OutputColours[])
      for (const t of [dark, light]) {
        // choose colours that already pass 3:1 on the theme so "fix unreadable" has nothing to do
        const bg = t.bg;
        expect(paint(t, mode, { s: 'x', fg: 196, bg: 232 })).toMatchObject({ fg: xtermHex(196), bg: xtermHex(232) });
        expect(paint(t, mode, { s: 'x', fg: '#123456', bg: '#FEDCBA' }).bg).toBe('#fedcba');
        expect(bg).toBeTruthy();
      }
  });
});

describe('theme palette mode', () => {
  it('uses the theme own 16 colours', () => {
    for (const t of [dark, light, waypointmu]) expect(outputAnsi(t, 'theme')).toEqual(t.ansi);
    expect(paint(light, 'theme', { s: 'x', fg: 1 }).fg).toBe(light.ansi[1]);
    expect(paint(light, 'theme', { s: 'x', fg: 9 }).fg).toBe(light.ansi[9]);
  });
  it('bold as bright follows the theme palette in this mode', () => {
    expect(paint(dark, 'theme', { s: 'x', fg: 2, b: true }, true).fg).toBe(dark.ansi[10]);
  });
});

describe('game colours, fix unreadable', () => {
  it('moves only a failing pair, by lightness, hue kept', () => {
    // standard blue (#0000ee) on the dark theme background is under 3:1
    expect(contrastRatio(STANDARD_ANSI[4]!, dark.bg)).toBeLessThan(FIX_UNREADABLE_RATIO);
    const out = paint(dark, 'game-readable', { s: 'x', fg: 4 }).fg!;
    expect(out).not.toBe(STANDARD_ANSI[4]);
    expect(contrastRatio(out, dark.bg)).toBeGreaterThanOrEqual(FIX_UNREADABLE_RATIO);
    expect(Math.abs(hueOf(out) - hueOf(STANDARD_ANSI[4]!))).toBeLessThan(2);
  });
  it('white on a light theme is nudged darker; a passing colour is untouched', () => {
    const w = paint(light, 'game-readable', { s: 'x', fg: 15 }).fg!;
    expect(contrastRatio(w, light.bg)).toBeGreaterThanOrEqual(FIX_UNREADABLE_RATIO);
    expect(paint(light, 'game-readable', { s: 'x', fg: 0 }).fg).toBe(STANDARD_ANSI[0]);
    expect(paint(dark, 'game-readable', { s: 'x', fg: 15 }).fg).toBe(STANDARD_ANSI[15]);
  });
  it('changes exactly the failing indices and no others', () => {
    for (const t of [dark, light]) {
      for (let i = 0; i < 16; i++) {
        const base = STANDARD_ANSI[i]!;
        const got = paint(t, 'game-readable', { s: 'x', fg: i }).fg;
        if (contrastRatio(base, t.bg) >= FIX_UNREADABLE_RATIO) expect(got).toBe(base);
        else expect(got).not.toBe(base);
      }
    }
  });
  it('uses the span background as the ground when there is one', () => {
    const out = paint(dark, 'game-readable', { s: 'x', fg: '#202020', bg: '#101010' }).fg!;
    expect(contrastRatio(out, '#101010')).toBeGreaterThanOrEqual(FIX_UNREADABLE_RATIO);
    expect(paint(dark, 'game-readable', { s: 'x', fg: '#ffffff', bg: '#101010' }).fg).toBe('#ffffff');
  });
});

describe('the setting', () => {
  it('lists the three modes, the default first', () => {
    expect(OUTPUT_COLOURS_MODES.map((m) => m.id)).toEqual(['game', 'theme', 'game-readable']);
    expect(asOutputColours(undefined)).toBe('game');
    expect(asOutputColours('nonsense')).toBe('game');
  });
  it('a world overrides the client; an empty world value follows it', () => {
    expect(effectiveOutputColours('game', 'theme')).toBe('theme');
    expect(effectiveOutputColours('theme', '')).toBe('theme');
    expect(effectiveOutputColours('theme', undefined)).toBe('theme');
    expect(effectiveOutputColours(undefined, '')).toBe('game');
    expect(effectiveOutputColours('theme', 'game-readable')).toBe('game-readable');
  });
  it('packages are told the palette the text uses, the theme own one and the mode', () => {
    const d = clientTheme(dark);
    expect(d.ansi).toEqual([...STANDARD_ANSI]);
    expect(d.themeAnsi).toEqual(dark.ansi);
    expect(d.outputColours).toBe('game');
    const t = clientTheme(dark, 'theme');
    expect(t.ansi).toEqual(dark.ansi);
    expect(t.outputColours).toBe('theme');
  });
});
