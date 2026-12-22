// The row of buttons (the quick bar above the input line) in every shipped theme: text 4.5:1 and a control's edge 3:1
// for each state a row draws: inactive (secondary, ghost, per hue), active/primary fill, disabled-free text, the divider.
import { describe, expect, it } from 'vitest';
import { standardThemes } from '../src/api/mock-themes';
import { fallbackTheme, themeTokens } from '../src/themes';
import { contrastRatio } from '../src/themes/contrast';
import { ROW_HUES } from '../src/themes/rows';

const themes = [...standardThemes(), fallbackTheme];

describe.each(themes.map((t) => [t.id, t] as const))('row tokens of %s', (_id, theme) => {
  const k = themeTokens(theme);
  const r = (a: string, b: string): number => contrastRatio(k[a]!, k[b]!);
  it('has every token as a plain colour', () => {
    for (const [n, v] of Object.entries(k)) if (n.startsWith('--ui-row-') && !n.endsWith('-glow')) expect(v, n).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('the surface is told apart from the text area and from the buttons on it', () => {
    expect(r('--ui-row-surface', '--ui-bg')).toBeGreaterThanOrEqual(1.05);
    expect(r('--ui-row-edge', '--ui-row-surface')).toBeGreaterThanOrEqual(1.4);
    expect(r('--ui-row-bg', '--ui-row-surface')).toBeGreaterThanOrEqual(1.05);
  });
  it('neutral buttons: text 4.5:1 (also dimmed and on hover), edge 3:1', () => {
    for (const bg of ['--ui-row-surface', '--ui-row-bg', '--ui-row-bg-hover']) {
      expect(r('--ui-row-text', bg), bg).toBeGreaterThanOrEqual(4.5);
    }
    for (const bg of ['--ui-row-surface', '--ui-row-bg']) {
      expect(r('--ui-row-dim', bg)).toBeGreaterThanOrEqual(4.5);
      expect(r('--ui-row-btn-edge', bg)).toBeGreaterThanOrEqual(3);
    }
  });
  it.each(ROW_HUES.map((h) => [h]))('hue %s: ink on surface and tint 4.5:1, edge 3:1, text on both ends of the fill 4.5:1', (h) => {
    for (const bg of ['--ui-row-surface', `--ui-row-${h}-tint`, `--ui-row-${h}-tint-hover`]) {
      expect(r(`--ui-row-${h}-ink`, bg), `ink on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(r(`--ui-row-${h}-edge`, '--ui-row-surface')).toBeGreaterThanOrEqual(3);
    expect(r(`--ui-row-${h}-edge`, `--ui-row-${h}-tint`)).toBeGreaterThanOrEqual(3);
    expect(r(`--ui-row-${h}-on`, `--ui-row-${h}-fill`)).toBeGreaterThanOrEqual(4.5);
    expect(r(`--ui-row-${h}-on`, `--ui-row-${h}-fill2`)).toBeGreaterThanOrEqual(4.5);
    // an active fill is told from the surface it sits on (not by colour alone: it also gains the glow and a check shape)
    expect(r(`--ui-row-${h}-fill`, '--ui-row-surface')).toBeGreaterThanOrEqual(1.5);
  });
  it('a theme may set the surface itself', () => {
    const t2 = { ...theme, chrome: { ...theme.chrome, rowSurface: theme.kind === 'light' ? '#e8e8e8' : '#202020' } };
    expect(themeTokens(t2)['--ui-row-surface']).toBe(t2.chrome.rowSurface);
  });
});
