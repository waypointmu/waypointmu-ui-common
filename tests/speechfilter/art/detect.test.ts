// The art detector (T2-2) against FIGlet banners in many fonts, hand made pictures, and ordinary text that must never be called art.
import { describe, expect, test } from 'vitest';
import { runLines } from '../helpers';
import { banner, DETECT_FONTS } from './figgen';
import * as S from './samples';

const OPTS = { tier2: { map: true } } as const;
const SUMMARY = /^(art|map), (\d+) lines, review to read$/;

/** The lines of the output that belong to one detected block (by block kind), and the announcement. */
const trimBlank = (l: readonly string[]): string[] => {
  const a = [...l];
  while (a.length > 0 && a[0].trim() === '') a.shift();
  while (a.length > 0 && a[a.length - 1].trim() === '') a.pop();
  return a;
};

function flagged(lines: readonly string[], opts: Parameters<typeof runLines>[1] = OPTS): { n: number; said: string[]; outs: ReturnType<typeof runLines> } {
  const outs = runLines(lines, opts);
  return { n: outs.filter((o) => o.block?.kind === 'map').length, said: outs.map((o) => o.speech).filter((s): s is string => s !== null && SUMMARY.test(s)), outs };
}

const WORDS = ['DEMO', 'HELLO MUD', 'ARENA'];
const colour = (l: string): string => `\u001b[1;36m${l}\u001b[0m`;

describe('FIGlet banners are art', () => {
  for (const font of DETECT_FONTS) {
    for (const word of WORDS) {
      test(`${font}: ${word}`, () => {
        const lines = banner(word, font);
        const body = trimBlank(lines); // a blank first or last row of the lettering is just a blank line
        expect(body.length).toBeGreaterThanOrEqual(3);
        const r = flagged(lines);
        expect(r.n).toBe(body.length);
        expect(r.said).toHaveLength(1);
      });
    }
    test(`${font}: trailing spaces, colour codes, a blank row inside, blank lines around, neighbours`, () => {
      const base = trimBlank(banner('HELLO MUD', font));
      const padded = base.map((l) => l + '   ');
      expect(flagged(padded).n).toBe(base.length);
      expect(flagged(base.map(colour)).n).toBe(base.length);
      // a blank separator line in the middle of the lettering
      const mid = Math.floor(base.length / 2);
      const withGap = [...base.slice(0, mid), '', ...base.slice(mid)];
      const g = flagged(withGap);
      expect(g.n).toBe(withGap.length);
      expect(g.said).toHaveLength(1);
      // the lines around it are not part of it
      const around = ['Welcome to... Invented Place', '', ...base, '', 'Running DemoServer 1.0', 'Contact: nobody@example.invalid', '-------------------------', '-------------------------'];
      const a = flagged(around);
      expect(a.n).toBe(base.length);
      expect(a.outs[0].speech).toBe('Welcome to... Invented Place');
      expect(a.outs.find((o) => o.raw === 'Running DemoServer 1.0')?.speech).toBe('Running DemoServer 1.0');
    });
  }
});

describe('hand drawn pictures are announced', () => {
  const cases: [string, string[], string][] = [
    ['logo', S.LOGO, 'art'],
    ['star logo', S.LOGO_STARS, 'art'],
    ['box', S.BOX, 'map'],
    ['room map', S.ROOM_MAP, 'map'],
  ];
  for (const [name, lines, label] of cases) {
    test(name, () => {
      const r = flagged(lines);
      expect(r.n).toBe(lines.length);
      expect(r.said).toEqual([`${label}, ${lines.length} lines, review to read`]);
      // the review view keeps every line as it was
      expect(r.outs.map((o) => o.review)).toEqual(lines.map((l) => l.trimEnd()));
    });
  }
});

describe('ordinary text is never art', () => {
  const cases: [string, string[]][] = [
    ['prose', S.PROSE],
    ['table of numbers', S.TABLE_NUMBERS],
    ['bordered table', S.TABLE_BORDERS],
    ['who list', S.WHO],
    ['dividers', S.DIVIDERS],
    ['key and value lines', S.KEYVALUE],
    ['bullets', S.BULLETS],
    ['box holding a word', S.BOX_WORDS],
    ['box holding a sentence', S.BOX_SENTENCE],
  ];
  for (const [name, lines] of cases) {
    test(name, () => {
      const r = flagged(lines);
      expect(r.n).toBe(0);
      expect(r.said).toEqual([]);
    });
  }
  test('a divider between two paragraphs', () => {
    expect(flagged([...S.PROSE, '==========', ...S.PROSE]).n).toBe(0);
  });
});
