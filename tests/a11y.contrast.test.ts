// Computed WCAG contrast over the theme palettes (jsdom has no layout, so axe cannot judge colour: this replaces it).
// Text 4.5:1 (1.4.3), a control's edge and the focus ring 3:1 (1.4.11). Game colours (the 16 ANSI colours) are the
// game's own and are lifted by the "minimum contrast" preference at draw time, so they are not asserted here.
import { describe, expect, it } from 'vitest';
import { standardThemes } from '../src/api/mock-themes';
import { fallbackTheme, themeTokens, type Theme } from '../src/themes';
import { contrastRatio, ensureContrast } from '../src/themes/contrast';

const themes: Theme[] = [...standardThemes(), fallbackTheme];

describe('the ratio', () => {
  it('matches the WCAG examples', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 1);
    expect(contrastRatio('#fff', '#fff')).toBeCloseTo(1, 5);
  });
  it('ensureContrast leaves a passing colour alone and nudges a failing one toward the end colour', () => {
    expect(ensureContrast('#ffffff', ['#000000'], 4.5)).toBe('#ffffff');
    const c = ensureContrast('#777777', ['#ffffff'], 4.5);
    expect(contrastRatio(c, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(c).not.toBe('#777777');
  });
});

describe.each(themes.map((t) => [t.id, t] as const))('theme %s', (_id, theme) => {
  const k = themeTokens(theme);
  const panel = k['--ui-panel']!;
  const alt = k['--ui-panel-alt']!;
  const bg = theme.bg;
  const ratio = (a: string, b: string): number => contrastRatio(a, b);
  it('text on the output and the chrome surfaces is 4.5:1', () => {
    expect(ratio(theme.fg, bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(theme.link, bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(theme.fg, theme.selection)).toBeGreaterThanOrEqual(4.5);
    for (const s of [panel, alt, bg]) {
      expect(ratio(k['--ui-text']!, s)).toBeGreaterThanOrEqual(4.5);
      for (const name of ['--ui-text-dim', '--ui-accent', '--ui-danger', '--ui-warn', '--ui-ok']) {
        expect(ratio(k[name]!, s), `${name} on ${s}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('text on filled controls is 4.5:1', () => {
    expect(ratio(k['--ui-accent-text']!, k['--ui-accent']!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(k['--ui-danger-text']!, k['--ui-danger']!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(k['--ui-warn-text']!, k['--ui-warn']!)).toBeGreaterThanOrEqual(4.5);
  });
  it('a control edge, the focus ring and the cursor are 3:1', () => {
    for (const s of [panel, alt, bg]) {
      expect(ratio(k['--ui-control-border']!, s), `control border on ${s}`).toBeGreaterThanOrEqual(3);
      expect(ratio(k['--focus']!, s), `focus ring on ${s}`).toBeGreaterThanOrEqual(3);
    }
    expect(ratio(theme.cursor, bg)).toBeGreaterThanOrEqual(3);
  });
});

describe('a player theme that fails', () => {
  it('gets readable chrome tokens', () => {
    const t: Theme = {
      ...fallbackTheme,
      id: 'mud',
      chrome: { ...fallbackTheme.chrome, panel: '#555555', panelAlt: '#5c5c5c', border: '#7a7a7a', text: '#ffffff', textDim: '#8a8a8a', accent: '#999999', danger: '#888888', warn: '#909090', ok: '#858585' },
    };
    const k = themeTokens(t);
    for (const name of ['--ui-text-dim', '--ui-accent', '--ui-danger', '--ui-warn', '--ui-ok']) {
      expect(contrastRatio(k[name]!, '#555555'), name).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(k[name]!, '#5c5c5c'), name).toBeGreaterThanOrEqual(4.5);
    }
  });
});
