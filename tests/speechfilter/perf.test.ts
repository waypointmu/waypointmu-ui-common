import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { createSpeechFilter } from '../../src/a11y/speechfilter';
import type { SpeechFilterOptions } from '../../src/a11y/speechfilter';
import { FIXTURES, readLines } from './fixtures';

// A generous bound: the design asks for 5,000 lines a second; this asks for 10,000 (20,000 lines in two seconds).
const N = 20_000;

function corpus(): string[] {
  const all: string[] = [];
  for (const name of Object.keys(FIXTURES)) all.push(...readLines(name));
  const out: string[] = [];
  for (let i = 0; out.length < N; i++) out.push(all[(i * 7) % all.length]);
  return out;
}

function time(lines: string[], options: SpeechFilterOptions): { ms: number; outputs: number } {
  const f = createSpeechFilter(options);
  const t0 = performance.now();
  let outputs = 0;
  for (const l of lines) outputs += f.push(l).length;
  outputs += f.flush().length;
  return { ms: performance.now() - t0, outputs };
}

describe('throughput', () => {
  const lines = corpus();
  test.each([
    ['tier 0', {}],
    ['tier 0 + tier 1 + maps', { tier1: true as const, tier2: { map: true } }],
  ])('20,000 mixed corpus lines in under two seconds: %s', (name, options) => {
    time(lines.slice(0, 2000), options); // warm up
    const r = time(lines, options as SpeechFilterOptions);
    console.log(`speech filter ${name}: ${N} lines in ${r.ms.toFixed(0)} ms = ${Math.round((N / r.ms) * 1000)} lines/s`);
    expect(r.outputs).toBe(N);
    expect(r.ms).toBeLessThan(2000);
  });
  test('ordinary prose lines take the fast path', () => {
    const prose = Array.from({ length: N }, (_x, i) => `Aria says, "Line number ${i} of an ordinary conversation."`);
    const r = time(prose, { tier1: true });
    console.log(`speech filter prose: ${N} lines in ${r.ms.toFixed(0)} ms = ${Math.round((N / r.ms) * 1000)} lines/s`);
    expect(r.ms).toBeLessThan(2000);
  });
  test('worst cases do not blow up: long lines of decoration, spaces and bars', () => {
    const nasty = [
      '=-'.repeat(5000),
      ' '.repeat(20000) + 'x',
      'a' + ' '.repeat(20000) + 'b',
      '|'.repeat(5000),
      '| a '.repeat(3000),
      '[' + '#'.repeat(5000) + ']',
      '\u001b['.repeat(3000),
      '<' + 'B'.repeat(5000),
      'x ---- '.repeat(3000),
      '1, '.repeat(3000) + '...',
      '1. a',
    ];
    const t0 = performance.now();
    const f = createSpeechFilter({ tier1: true, tier2: { map: true } });
    for (let i = 0; i < 20; i++) for (const l of nasty) f.push(l);
    f.flush();
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});

test('the corpus files exist', () => {
  expect(readFileSync(join(__dirname, 'corpus', 'channels.in.txt'), 'utf8').length).toBeGreaterThan(10);
});
