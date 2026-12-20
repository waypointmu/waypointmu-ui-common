/* The speech filter's decisions, for the accessibility log (debuglog.ts): a line the filter changed or silenced, raw against spoken. */
import { isLogOn, logFilter } from './debuglog';
import type { Ready } from './filter/pipeline';
import { explain, ruleIds } from './speechfilter';

/** Record what became of one ready line: only lines a rule changed, an annotation or category silenced, or that came out empty are worth a row. */
export function logFilterOutput(r: Ready, spoken: readonly string[]): void {
  if (!isLogOn()) return;
  const silenced = spoken.length === 0;
  if (r.out.raw.trim() === '') return; // a blank line says nothing and needs no row
  if (!silenced && r.out.changes.length === 0 && !r.line.a11y) return;
  logFilter({
    world: r.out.world,
    raw: r.out.raw,
    spoken: spoken.join('\n'),
    rules: ruleIds(r.out),
    explain: explain(r.out) + (r.line.a11y ? '\nA TinyFugue /a11y annotation applies to this line.' : ''),
    silenced,
    category: r.line.a11y?.category ?? r.out.category,
  });
}
