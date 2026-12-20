import { beforeAll, describe, expect, test } from 'vitest';
import { CATALOGUE, filterLine, loadArtFonts } from '../../src/a11y/speechfilter';
import { alnumMultiset } from '../../src/a11y/speechfilter/chars';
import { DECOR, TEXTY, randomLine, rng, runLines, speechOf } from './helpers';

const one = (t: string, o = {}): string | null => filterLine(t, o).speech;

describe('the rule catalogue examples (the documentation is tested)', () => {
  beforeAll(async () => {
    await loadArtFonts(); // T2-8 decodes lettering with the bundled fonts
  });
  for (const r of CATALOGUE) {
    if (r.example.before.length === 0) continue;
    test(`${r.id} ${r.title}`, () => {
      const opts = { tier1: r.tier >= 1, tier2: r.id === 'T2-2' ? { map: true } : r.id === 'T2-8' ? { map: true, artDecode: true } : undefined };
      expect(speechOf(r.example.before, opts)).toEqual(r.example.after);
    });
  }
});

describe('tier 0 examples from the design', () => {
  test('banners keep the title', () => {
    expect(one('=====< Deck 1 - Pathfinder >======')).toBe('Deck 1 - Pathfinder');
    expect(one('--- Unread Postings ---')).toBe('Unread Postings');
    expect(one('***** Welcome to Foo *****')).toBe('Welcome to Foo');
    expect(one('╔═══ Title ═══╗')).toBe('Title');
    expect(one('--More--')).toBe('--More--'); // two dashes are not a frame
  });
  test('dividers are silent, text is not', () => {
    for (const d of ['======', '------', '******', '~~~~~~~', '______', '++++', '.....', '─────', '█████', '+-----+-----+', '|---|---|', '#########']) expect(one(d)).toBeNull();
    expect(one('===')).toBeNull();
    expect(one('...')).toBeNull(); // a spinner frame
    for (const t of ['???', '!!!', ':)', 'a', '12', '$$$$']) expect(one(t)).not.toBeNull();
  });
  test('runs inside a line become a pause, at the edge nothing', () => {
    expect(one('Name ---- Level ---- Class')).toBe('Name, Level, Class');
    expect(one('Sword ........ 12g')).toBe('Sword, 12g');
    expect(one('Wait.....')).toBe('Wait');
    expect(one('a ---- ---- b')).toBe('a, b');
    expect(one('Hi, ---- there')).toBe('Hi, there');
  });
  test('borders of table and box rows', () => {
    expect(one('| Sword   | 12 |')).toBe('Sword, 12');
    expect(one('│ Name: guest │')).toBe('Name: guest');
    expect(one('*    Welcome to Foo    *')).toBe('Welcome to Foo');
    expect(one('a | b')).toBe('a | b'); // one lone pipe is text
  });
  test('alignment spaces never merge numbers or words', () => {
    expect(one('HP:   120/150     MP:  40/60')).toBe('HP: 120/150, MP: 40/60');
    expect(one('12   34')).toBe('12, 34');
    expect(one('1\t2\t3')).toBe('1, 2, 3');
    expect(one('Name:\tAria')).toBe('Name: Aria');
    expect(one('A sentence.  Another one.')).toBe('A sentence. Another one.');
    expect(one('Hello  there')).toBe('Hello there'); // a double space in prose is not a column
    expect(one('  indented')).toBe('indented');
  });
  test('control characters, invisible characters, ANSI leftovers, markup', () => {
    expect(one('\u001b[1;31mHit\u001b[0m\u0007')).toBe('Hit');
    expect(one('\u001b]0;title\u0007Text')).toBe('Text');
    expect(one('[0;32mgreen[0m')).toBe('green');
    expect(one('h\bhe\bel\bll\blo\bo')).toBe('hello');
    expect(one('a\u200bb\u00adc\ufeffd\u200ee')).toBe('abcde');
    expect(one('<B>bold</B> and <SAMP>mono</SAMP>')).toBe('bold and mono');
    expect(one('<A HREF="x">link</A>')).toBe('link');
    expect(one('a <3 b')).toBe('a <3 b');
    expect(one('if a < b and c > d')).toBe('if a < b and c > d');
  });
  test('non-Latin text and the joiners it needs are preserved', () => {
    for (const t of ['こんにちは世界', 'مرحبا بالعالم', 'café naïve façade', 'می\u200cخواهم', 'สวัสดีครับ', 'Привет мир', '안녕하세요']) expect(one(t)).toBe(t);
    expect(one('a\u200cb')).toBe('ab'); // not between letters of a joining script
    expect(one('👨\u200d👩\u200d👧')).toBe('👨\u200d👩\u200d👧'); // an emoji sequence stays whole
  });
  test('numbers with separators are untouched', () => {
    for (const t of ['1,234,567', '12.50', '3 000 000', '1/2', '-5', '+7', '100%', '1e-9']) expect(one(t)).toBe(t);
    expect(one('Gold: 1,234,567   Silver: 89')).toBe('Gold: 1,234,567, Silver: 89');
  });
  test('blank lines say nothing and review is empty', () => {
    const o = filterLine('   \t ');
    expect(o.speech).toBeNull();
    expect(o.review).toBe('');
    expect(filterLine('').speech).toBeNull();
  });
  test('divider lines say nothing and review marks them', () => {
    const o = filterLine('=========');
    expect(o.speech).toBeNull();
    expect(o.review).toBe('[divider]');
    expect(o.changes[0].rule).toBe('T0-1');
  });
  test('tier 0 off keeps decoration but still removes control characters', () => {
    expect(one('=====< Title >=====', { tier0: false })).toBe('=====< Title >=====');
    expect(one('\u001b[31mred\u001b[0m', { tier0: false })).toBe('red');
    expect(one('   ', { tier0: false })).toBeNull();
  });
  test('single rules can be switched off', () => {
    expect(one('=====< Title >=====', { enabled: { 'T0-4': false } })).not.toBe('Title');
    expect(one('a ---- b', { enabled: { 'T0-2': false } })).toBe('a ---- b');
  });
  test('a tier 1 rule can be switched on by id alone', () => {
    expect(one('Fire 🔥', { enabled: { 'T1-7': true } })).toBe('Fire fire');
    expect(one('Fire 🔥')).toBe('Fire 🔥');
  });
});

describe('properties of tier 0 (seeded random, so repeatable)', () => {
  const alphabet = [...DECOR.filter((c) => c !== '<' && c !== '>'), ...TEXTY];
  const lines: string[] = [];
  const r = rng(20261219);
  while (lines.length < 4000) {
    let l = randomLine(r, alphabet, 70);
    if (r() < 0.3) l = `${DECOR[Math.floor(r() * 5)].repeat(3 + Math.floor(r() * 5))} ${l} ${DECOR[Math.floor(r() * 5)].repeat(3 + Math.floor(r() * 5))}`;
    if (/\[\d{1,3}(;\d{1,3}){0,6}m/.test(l)) continue; // that is an ANSI leftover by definition
    lines.push(l);
  }
  const outs = runLines(lines, {});

  test('letters and digits are never dropped', () => {
    for (const o of outs) {
      const want = alnumMultiset(o.raw);
      const got = alnumMultiset(o.speech ?? '');
      if (o.speech === null) expect(want, JSON.stringify(o.raw)).toEqual([]);
      else expect(got, JSON.stringify(o.raw)).toEqual(want);
    }
  });
  test('the output is not longer than the input (a tab can add one character)', () => {
    for (const o of outs) expect((o.speech ?? '').length, JSON.stringify(o.raw)).toBeLessThanOrEqual(o.raw.length + (o.raw.match(/\t/g)?.length ?? 0));
  });
  test('raw is returned unchanged and every line gets one output', () => {
    expect(outs.map((o) => o.raw)).toEqual(lines);
    expect(outs.map((o) => o.seq)).toEqual(lines.map((_l, i) => i));
  });
  test('filtering the clean output again changes nothing (idempotence)', () => {
    for (const o of outs) {
      if (o.speech === null) continue;
      const again = filterLine(o.speech);
      expect(again.speech, `${JSON.stringify(o.raw)} -> ${JSON.stringify(o.speech)}`).toBe(o.speech);
      expect(again.review).toBe(o.speech);
    }
  });
  test('no run of four identical decoration characters is left', () => {
    for (const o of outs) expect(o.speech ?? '', JSON.stringify(o.raw)).not.toMatch(/([=\-*~#_+^/\\|])\1{3,}/);
  });
  test('deterministic', () => {
    expect(runLines(lines.slice(0, 500), {})).toEqual(runLines(lines.slice(0, 500), {}));
  });
  test('a line with mostly letters is never silenced by tier 0', () => {
    for (const o of outs) {
      if (o.speech !== null) continue;
      const nonBlank = o.raw.replace(/\s/g, '');
      const alnum = alnumMultiset(o.raw).length;
      expect(alnum, JSON.stringify(o.raw)).toBe(0);
      expect(nonBlank.length === 0 || alnum / nonBlank.length < 0.5).toBe(true);
    }
  });
});
