// The FIGlet decoder: renderer parity with figlet.js, decoding in every bundled font, robustness, and refusing what it cannot read.
import { describe, expect, test } from 'vitest';
import { decodeBlock, renderFiglet } from '../../../src/a11y/speechfilter/figlet';
import { rng } from '../helpers';
import { banner } from './figgen';
import { BUNDLED_FONTS, font } from './fontdata';
import * as S from './samples';

const WORDS = ['DEMO', 'HELLO MUD', 'ARENA 7'];
const norm = (l: readonly string[]): string => l.map((x) => x.trimEnd()).join('\n').trim();

/** The decoding explains the block: the same text, or another text that draws exactly the same picture in the decoded font. */
function explains(lines: string[], got: { text: string; font: string } | null, truth: string): boolean {
  if (!got) return false;
  if (got.text === truth) return true;
  return norm(renderFiglet(got.text, font(got.font))) === norm(lines) || got.text.toLowerCase() === truth.toLowerCase();
}

describe('the renderer is the FIGlet layout', () => {
  test.each(BUNDLED_FONTS.map((f) => f.id))('%s renders like figlet.js', (id) => {
    for (const w of [...WORDS, 'The Keep', 'xyz abc']) expect(norm(renderFiglet(w, font(id)))).toBe(norm(banner(w, id)));
  });
});

describe('decoding in every bundled font', () => {
  test.each(BUNDLED_FONTS.map((f) => f.id))('%s', (id) => {
    for (const w of WORDS) {
      const lines = banner(w, id);
      const got = decodeBlock(lines, BUNDLED_FONTS);
      expect(explains(lines, got, w), `${id}: ${w} -> ${JSON.stringify(got)}`).toBe(true);
      expect(got!.confidence).toBeGreaterThanOrEqual(0.9);
    }
  });
  test('the usual answer is the exact text', () => {
    for (const id of ['Standard', 'Big', 'Slant', 'Small', 'Block', 'Doom', 'Script']) {
      for (const w of ['DEMO', 'Hello MUD', 'Arena 7']) expect(decodeBlock(banner(w, id), BUNDLED_FONTS)?.text, `${id} ${w}`).toBe(w);
    }
  });
});

describe('decoding is robust', () => {
  const ids = ['Standard', 'Big', 'Slant', 'Doom', 'Small', 'Block', 'Script', 'Shadow', 'Speed'];
  const variants: [string, (l: string[]) => string[]][] = [
    ['trailing spaces', (l) => l.map((x) => x + '    ')],
    ['colour codes', (l) => l.map((x) => `\u001b[1;33m${x}\u001b[0m`)],
    ['colour changing in the middle', (l) => l.map((x) => `\u001b[31m${x.slice(0, 10)}\u001b[32m${x.slice(10)}\u001b[0m`)],
    ['blank lines above and below', (l) => ['', '   ', ...l, '', '']],
    ['left margin', (l) => l.map((x) => '      ' + x)],
    ['tabs for the margin', (l) => l.map((x) => '\t' + x)],
  ];
  for (const [name, fn] of variants) {
    test(name, () => {
      for (const id of ids) {
        const lines = banner('HELLO MUD', id);
        const got = decodeBlock(fn(lines), BUNDLED_FONTS);
        expect(explains(lines, got, 'HELLO MUD'), `${id}: ${JSON.stringify(got)}`).toBe(true);
      }
    });
  }
  test('a blank row at the top or bottom of the lettering has been trimmed by the display', () => {
    for (const id of ['Standard', 'Big', 'Slant', 'Doom', 'Block']) {
      const lines = banner('DEMO', id);
      for (const cut of [lines.slice(1), lines.slice(0, -1), lines.slice(1, -1)]) {
        const got = decodeBlock(cut.filter((l, i) => i > 0 || l.trim() !== ''), BUNDLED_FONTS);
        if (got) expect(explains(banner('DEMO', id), got, 'DEMO'), `${id}`).toBe(true);
      }
    }
  });
  test('one stray character is tolerated on a block with enough ink, and never produces a wrong answer', () => {
    const r = rng(77);
    let right = 0;
    let total = 0;
    for (const id of ids) {
      for (const w of ['HELLO MUD', 'ARENA 7', 'Dark Tower']) {
        const lines = banner(w, id);
        for (let k = 0; k < 4; k++) {
          const row = Math.floor(r() * lines.length);
          const col = Math.floor(r() * lines[row].length);
          const bad = lines.map((l, i) => (i === row ? l.slice(0, col) + (l[col] === ' ' ? '.' : 'x') + l.slice(col + 1) : l));
          const got = decodeBlock(bad, BUNDLED_FONTS);
          total++;
          if (got) {
            expect(explains(lines, got, w), `${id} ${w}: ${JSON.stringify(got)}`).toBe(true);
            right++;
          }
        }
      }
    }
    expect(right / total).toBeGreaterThan(0.8);
  });
  test('a damaged block (a tenth of the cells) is refused, not guessed', () => {
    const r = rng(5);
    for (const id of ids) {
      const lines = banner('HELLO MUD', id).map((l) => [...l].map((c) => (r() < 0.12 ? (c === ' ' ? '#' : ' ') : c)).join(''));
      expect(decodeBlock(lines, BUNDLED_FONTS), id).toBeNull();
    }
  });
});

describe('what is not lettering in a bundled font is refused', () => {
  test('fonts that are not bundled', () => {
    for (const id of ['Isometric1', 'Isometric3', 'Colossal', '3-D', 'Graffiti', 'Larry 3D', 'Star Wars', 'Banner3', 'Banner', 'Univers', 'Ghost', 'Fuzzy']) {
      for (const w of WORDS) {
        const lines = banner(w, id);
        const got = decodeBlock(lines, BUNDLED_FONTS);
        // a font that draws exactly the picture of a bundled one is read correctly; anything else is refused
        if (got) expect(explains(lines, got, w), `${id} ${w}: ${JSON.stringify(got)}`).toBe(true);
      }
    }
  });
  test('hand drawn pictures, maps, boxes, tables and prose', () => {
    for (const lines of [S.LOGO, S.LOGO_STARS, S.BOX, S.ROOM_MAP, S.ROOM_MAP_SMALL, S.TABLE_NUMBERS, S.TABLE_BORDERS, S.WHO, S.DIVIDERS, S.PROSE, S.KEYVALUE, S.BULLETS]) {
      expect(decodeBlock(lines, BUNDLED_FONTS)).toBeNull();
    }
  });
  test('one character, too little ink, empty input', () => {
    expect(decodeBlock([], BUNDLED_FONTS)).toBeNull();
    expect(decodeBlock(['', '  '], BUNDLED_FONTS)).toBeNull();
    expect(decodeBlock(['_', '|'], BUNDLED_FONTS)).toBeNull();
    expect(decodeBlock(banner('I', 'Standard'), BUNDLED_FONTS)).toBeNull();
  });
  test('random symbol rows never decode', () => {
    const r = rng(9);
    const sym = ' _|/\\()<>-=#*.\'`,';
    for (let n = 0; n < 40; n++) {
      const h = 3 + Math.floor(r() * 7);
      const w = 12 + Math.floor(r() * 50);
      const lines = Array.from({ length: h }, () => Array.from({ length: w }, () => sym[Math.floor(r() * sym.length)]).join(''));
      expect(decodeBlock(lines, BUNDLED_FONTS)).toBeNull();
    }
  });
});

describe('the bundled data', () => {
  test('every font header names its author and every font has all glyphs', () => {
    expect(BUNDLED_FONTS.length).toBeGreaterThanOrEqual(19);
    for (const f of BUNDLED_FONTS) {
      expect(f.by.length, f.id).toBeGreaterThan(0);
      expect(f.glyphs.size, f.id).toBe(71);
      for (const g of f.glyphs.values()) expect(g.length, f.id).toBe(f.height);
    }
  });
});
