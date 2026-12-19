import { describe, expect, test } from 'vitest';
import { createSpeechFilter, filterLine } from '../../src/a11y/speechfilter';
import type { SpeechFilterOptions } from '../../src/a11y/speechfilter';
import { alnumMultiset } from '../../src/a11y/speechfilter/chars';
import { FIXTURES, readLines } from './fixtures';
import { DECOR, TEXTY, randomLine, randomUnicode, rng, runLines } from './helpers';

const EVERYTHING: SpeechFilterOptions = { tier1: true, tier2: { map: true, colourWords: { red: 'danger' }, timestamps: { utc: true } } };

describe('every corpus file, with everything switched on', () => {
  for (const name of Object.keys(FIXTURES)) {
    test(name, () => {
      const lines = readLines(name);
      const outs = runLines(lines.map((text, i) => ({ text, time: i * 1000, spans: [{ text, fg: 'red' }] })), EVERYTHING);
      expect(outs).toHaveLength(lines.length);
      expect(outs.map((o) => o.seq)).toEqual(lines.map((_l, i) => i));
      expect(outs.map((o) => o.raw)).toEqual(lines);
      for (const o of outs) {
        expect(o.speech === null || typeof o.speech === 'string').toBe(true);
        expect(typeof o.review).toBe('string');
        expect(o.confidence).toBeGreaterThanOrEqual(0);
        expect(o.confidence).toBeLessThanOrEqual(1);
        expect(o.errors).toBeUndefined();
      }
    });
  }
});

describe('tier 0 and the structure rules are idempotent on the corpus', () => {
  const opts: SpeechFilterOptions = { tier1: { bars: true, emoji: true, arrows: true, exits: true, rangeLists: true, rulers: true } };
  for (const name of Object.keys(FIXTURES)) {
    test(name, () => {
      for (const text of readLines(name)) {
        const a = filterLine(text, opts);
        if (a.speech === null) continue;
        const b = filterLine(a.speech, opts);
        expect(b.speech, `${JSON.stringify(text)} -> ${JSON.stringify(a.speech)}`).toBe(a.speech);
      }
    });
  }
});

describe('random input', () => {
  test('never throws, with every option and rules, on any Unicode', () => {
    const r = rng(99);
    const rules = [{ id: 'x', match: { regex: 'a|b' }, action: 'replace' as const, replace: '-' }];
    const f = createSpeechFilter({ ...EVERYTHING, rules });
    for (let i = 0; i < 4000; i++) {
      const out = f.push({ text: randomUnicode(r, 80), time: i });
      for (const o of out) expect(o.errors, JSON.stringify(o.raw)).toBeUndefined();
      if (i % 97 === 0) f.flush();
    }
    f.flush();
  });
  test('raw is exactly the input, even for lines with control characters', () => {
    const r = rng(5);
    for (let i = 0; i < 2000; i++) {
      const text = randomUnicode(r, 50);
      expect(filterLine(text, EVERYTHING).raw).toBe(text);
    }
  });
  test('tier 0 on text with tabs, runs of spaces and decoration: letters and digits survive', () => {
    const r = rng(31337);
    const alphabet = [...DECOR.filter((c) => c !== '<' && c !== '>'), ...TEXTY, '\t', '  ', '   ', '\u00a0', '\u200b', '\u3000', '\u2502', '\u2551'];
    for (let i = 0; i < 6000; i++) {
      const text = randomLine(r, alphabet, 80);
      if (/\[\d{1,3}(;\d{1,3}){0,6}m/.test(text)) continue;
      const o = filterLine(text);
      if (o.speech === null) expect(alnumMultiset(text), JSON.stringify(text)).toEqual([]);
      else expect(alnumMultiset(o.speech), JSON.stringify(text)).toEqual(alnumMultiset(text));
      if (o.speech !== null) expect(filterLine(o.speech).speech, JSON.stringify(text)).toBe(o.speech);
    }
  });
  test('decoration-free text is returned as it is', () => {
    const r = rng(2);
    const words = ['alpha', 'beta', 'gamma', '12', '3.5', 'x,', 'y;', 'é', '世界'];
    for (let i = 0; i < 2000; i++) {
      const n = 1 + Math.floor(r() * 12);
      const text = Array.from({ length: n }, () => words[Math.floor(r() * words.length)]).join(' ');
      const o = filterLine(text);
      expect(o.speech).toBe(text);
      expect(o.changes).toEqual([]);
    }
  });
});
