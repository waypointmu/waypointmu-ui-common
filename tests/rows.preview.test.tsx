// Writes a page that shows the quick bar in every shipped theme, in both variants, when QUICKBAR_PREVIEW=<dir> is set
// (npx vitest run tests/rows.preview.test.tsx). Without it only checks that every theme renders.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { standardThemes } from '../src/api/mock-themes';
import type { SlotEntry } from '../src/api/types';
import { RichEntry } from '../src/slots/RichRow';
import { fallbackTheme, themeTokens } from '../src/themes';

const entry = (variant: 'blocks' | 'pills'): SlotEntry => ({
  package: 'qb',
  world: 'w',
  slot: 'input.above',
  id: 'bar',
  order: 0,
  title: 'Quick actions',
  variant,
  fill: true,
  caption: 'Cobranet: Admin\u2019s Nexus \u00b7 Cobranet \u00b7 Defunct DSS',
  items: [
    { id: 'look', label: 'Look', icon: '\u{1F441}', group: 'commands', hint: 'look' },
    { id: 'inv', label: 'Inventory', icon: '\u{1F392}', group: 'commands', hint: 'inventory' },
    { id: 'who', label: 'Who', icon: '\u{1F465}', group: 'commands', hint: 'WHO' },
    { id: 'd1', kind: 'divider' },
    { id: 'n', label: 'North', icon: '\u2191', group: 'compass', hue: 'tertiary', hint: 'n' },
    { id: 'e', label: 'East', icon: '\u2192', group: 'compass', hue: 'tertiary', active: true, hint: 'e (last used)' },
    { id: 'out', label: 'Out', icon: 'Out', group: 'compass', hue: 'tertiary' },
    { id: 'd2', kind: 'divider' },
    { id: 'x1', label: 'Admin\u2019s Nexus', group: 'exits', hue: 'accent' },
    { id: 'x2', label: 'Cobranet', group: 'exits', hue: 'accent' },
    { id: 'x3', label: 'Vault', group: 'exits', hue: 'warn', disabled: true, hint: 'locked' },
    { id: 'set', label: 'Settings', menu: true },
  ],
});

describe('the quick bar in every theme', () => {
  const themes = [...standardThemes(), fallbackTheme];
  it('renders in both variants', () => {
    for (const t of themes) for (const v of ['blocks', 'pills'] as const) expect(renderToStaticMarkup(<RichEntry e={entry(v)} click={() => undefined} />)).toContain('slot-rbtn');
  });
  it('writes the preview page when asked', () => {
    const dir = process.env.QUICKBAR_PREVIEW;
    if (!dir) return;
    const css = readFileSync(join(__dirname, '../src/slots/slots.css'), 'utf8');
    const blocks = themes
      .map((t) => {
        const vars = Object.entries(themeTokens(t))
          .map(([k, v]) => `${k}:${v}`)
          .join(';');
        const one = (v: 'blocks' | 'pills'): string => `<div class="slot-row slot-input-above has-rich">${renderToStaticMarkup(<RichEntry e={entry(v)} click={() => undefined} />)}</div>`;
        return `<section style="${vars};background:var(--bg);color:var(--ui-text);padding:12px;margin:12px 0;border-radius:8px;font:13px system-ui"><h3 style="margin:0 0 8px">${t.name} (${t.kind})</h3><div style="background:var(--bg);height:28px"></div>${one('blocks')}<div style="height:6px"></div>${one('pills')}<div style="margin-top:6px;border:1px solid var(--ui-border);background:var(--bg);padding:8px;border-radius:6px;color:var(--fg)">&gt; input line</div></section>`;
      })
      .join('\n');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'quickbar-themes.html'), `<!doctype html><meta charset="utf-8"><title>Quick actions bar in every theme</title><style>${css}\nbody{margin:16px;max-width:980px;background:#777}</style>${blocks}`);
    expect(true).toBe(true);
  });
});
