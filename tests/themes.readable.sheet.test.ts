// Writes docs/images/readable-<theme>.svg and the tables of docs/accessibility-readable-colours.md. Only when asked:
//   WRITE_READABLE_SHEET=1 npx vitest run tests/themes.readable.sheet.test.ts
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../src/lib/palette';
import { readableOn } from '../src/themes/readable';
import { BUILTIN_THEMES } from './themes-fixture';

const NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white', 'bright black', 'bright red', 'bright green', 'bright yellow', 'bright blue', 'bright magenta', 'bright cyan', 'bright white'];
const r = (n: number): string => n.toFixed(1);

describe.runIf(process.env.WRITE_READABLE_SHEET === '1')('the before and after sheet', () => {
  it('is written', () => {
    let md = '';
    const summary: string[] = [];
    for (const t of BUILTIN_THEMES) {
      const rows = t.ansi.map((c, i) => ({ name: NAMES[i], before: c, after: readableOn(c, t.bg) }));
      const changed = rows.filter((x) => x.before !== x.after).length;
      summary.push(`| ${t.name ?? t.id} | \`${t.bg}\` | ${changed} of 16 |`);
      const h = 34 + rows.length * 26;
      const svg = [
        `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="${h}" role="img" aria-labelledby="t d">`,
        `<title id="t">Game colours on the ${t.name ?? t.id} theme, before and after</title>`,
        `<desc id="d">Sixteen ANSI colours as the game sends them and as made readable, with their contrast ratios.</desc>`,
        `<rect width="760" height="${h}" fill="${t.bg}"/>`,
        `<text x="12" y="22" font-family="monospace" font-size="14" fill="${t.fg}">${t.name ?? t.id}  -  before | after (contrast to 1)</text>`,
        ...rows.flatMap((x, i) => {
          const y = 48 + i * 26;
          const cb = contrastRatio(x.before, t.bg);
          const ca = contrastRatio(x.after, t.bg);
          return [
            `<text x="12" y="${y}" font-family="monospace" font-size="14" fill="${x.before}">${x.name.padEnd(14, '\u00a0')} The quick brown fox  ${r(cb)}</text>`,
            `<text x="390" y="${y}" font-family="monospace" font-size="14" fill="${x.after}">${x.name.padEnd(14, '\u00a0')} The quick brown fox  ${r(ca)}</text>`,
          ];
        }),
        '</svg>',
      ].join('\n');
      writeFileSync(`docs/images/readable-${t.id}.svg`, svg);
      md += `\n### ${t.name ?? t.id}\n\n![${t.name ?? t.id}: sixteen ANSI colours before and after](images/readable-${t.id}.svg)\n\nGround \`${t.bg}\`.\n\n| Colour | Before | Contrast | After | Contrast |\n|---|---|---|---|---|\n`;
      for (const x of rows) md += `| ${x.name} | \`${x.before}\` | ${r(contrastRatio(x.before, t.bg))} | ${x.before === x.after ? 'unchanged' : `\`${x.after}\``} | ${r(contrastRatio(x.after, t.bg))} |\n`;
    }
    writeFileSync('docs/images/readable-tables.md.part', `| Theme | Ground | ANSI colours changed |\n|---|---|---|\n${summary.join('\n')}\n${md}`);
    expect(summary).toHaveLength(7);
  });
});
