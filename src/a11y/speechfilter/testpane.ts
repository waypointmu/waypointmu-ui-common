/** The rules test pane: run sample text through the filter with a set of rules and show what each line would do. No UI here. */
import { createSpeechFilter } from './stream';
import { validateRule } from './userrules';
import type { SpeechFilterOptions, UserRule } from './types';

export interface TestLine {
  input: string;
  speech: string | null;
  review: string;
  sound?: string;
  category?: string;
  /** ids of the rules that changed the line, in order */
  trace: string[];
  /** ids of your own rules that matched */
  matched: string[];
}

export interface TestResult {
  lines: TestLine[];
  /** rules that were not used because they are invalid, with the reasons */
  invalid: { id: string; errors: string[] }[];
}

/** Run `sampleText` (one line per line) through the filter with `rules`. Invalid rules are reported and skipped. */
export function testRules(sampleText: string, rules: readonly UserRule[], options: SpeechFilterOptions = {}): TestResult {
  const invalid: TestResult['invalid'] = [];
  const good: UserRule[] = [];
  for (const r of rules) {
    const errors = validateRule(r);
    if (errors.length > 0) invalid.push({ id: String((r as { id?: unknown })?.id ?? '?'), errors });
    else good.push(r);
  }
  const lines = sampleText.split(/\r?\n/).slice(0, 500);
  const f = createSpeechFilter({ ...options, rules: good, clock: () => 0 });
  const outs = [...lines.flatMap((l) => f.push(l)), ...f.flush()].sort((a, b) => a.seq - b.seq);
  return {
    invalid,
    lines: outs.map((o) => ({
      input: o.raw,
      speech: o.speech,
      review: o.review,
      ...(o.sound ? { sound: o.sound } : {}),
      ...(o.category ? { category: o.category } : {}),
      trace: o.changes.map((c) => c.rule),
      matched: o.changes.filter((c) => c.rule.startsWith('user:')).map((c) => c.rule.slice(5)),
    })),
  };
}
