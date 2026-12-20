import { describe, expect, test } from 'vitest';
import { SUGGEST_LIMITS, analyse, fnv, shapeOf, shapeRegex, suggestionRule, symbolShare, tagOf } from '../src/a11y/filter/suggest';
import type { SuggestLine } from '../src/a11y/filter/suggest';
import { validateRule } from '../src/a11y/speechfilter';

const T0 = 1_000_000;
const at = (texts: string[], gapMs = 1000): SuggestLine[] => texts.map((text, i) => ({ text, ts: T0 + i * gapMs }));
const WORDS = ['river', 'lantern', 'copper', 'whisper', 'harbour', 'meadow', 'cipher', 'orchid', 'granite', 'saddle', 'thunder', 'velvet', 'marble', 'falcon', 'ember', 'quartz', 'willow', 'anchor', 'beacon', 'canyon'];
// every line a different shape: three words from the list, chosen by a fixed arithmetic
const calm = (n: number, from = 0): string[] => Array.from({ length: n }, (_, k) => { const i = k + from; return `The ${WORDS[i % 20]} and the ${WORDS[Math.floor(i / 20) % 20]} meet near ${WORDS[Math.floor(i / 400) % 20]} ${WORDS[(i * 7 + 3) % 20]}`; });
const o = { world: 'Trek' };

describe('shapeOf', () => {
  test('numbers, times, ids and uuids become #', () => {
    expect(shapeOf('Zia (#1234) idle 12:03:55 since 2026-12-19 id deadbeef01')).toBe('Zia (#) idle # since # id #');
    expect(shapeOf('x 3f2504e0-4f89-11d3-9a0c-0305e82c3301 y')).toBe('x # y');
    expect(shapeOf('  a   b ')).toBe('a b');
  });
  test('fnv is stable and 8 hex digits', () => {
    expect(fnv('abc')).toMatch(/^[0-9a-f]{8}$/);
    expect(fnv('abc')).toBe(fnv('abc'));
    expect(fnv('abc')).not.toBe(fnv('abd'));
  });
  test('symbolShare', () => {
    expect(symbolShare('+-----+')).toBe(1);
    expect(symbolShare('hello')).toBe(0);
    expect(symbolShare('+--hi--+')).toBeCloseTo(0.75, 2);
  });
  test('tagOf finds channel tags only', () => {
    expect(tagOf('<Public> Bob: hi')).toBe('<Public>');
    expect(tagOf('[OOC] hello')).toBe('[OOC]');
    expect(tagOf('Pub: hello')).toBe('Pub:');
    expect(tagOf('You hit the orc.')).toBeNull();
    expect(tagOf('<>x')).toBeNull();
  });
});

describe('(a) a shape repeated', () => {
  test('8 lines of one shape in 5 minutes is suggested, with numbers varying: mute', () => {
    const noisy = Array.from({ length: 8 }, (_, i) => `The sensor reads ${100 + i} at 12:0${i}:11`);
    const s = analyse(at([...calm(30), ...noisy]), o);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ kind: 'shape', action: 'mute', count: 8, world: 'Trek' });
    expect(s[0].often).toBe('8 times in 5 minutes');
    expect(s[0].test).toEqual({ matched: 8, of: 38 });
    expect(s[0].draft.world).toBe('Trek');
    expect(validateRule(suggestionRule(s[0], new Set()))).toEqual([]);
  });
  test('7 lines are not enough; 8 lines spread over more than 5 minutes are not enough', () => {
    expect(analyse(at([...calm(30), ...Array.from({ length: 7 }, (_, i) => `ping ${i}`)]), o)).toEqual([]);
    expect(analyse(at(Array.from({ length: 8 }, (_, i) => `ping ${i}`), 120_000), o)).toEqual([]);
  });
  test('identical lines are offered as "Same as before."', () => {
    const s = analyse(at([...calm(20), ...Array.from({ length: 9 }, () => 'The wind blows.')]), o);
    expect(s[0]).toMatchObject({ kind: 'shape', action: 'same' });
    expect(s[0].draft).toMatchObject({ action: 'replace', with: 'Same as before.' });
  });
  test('a shape with an important word is never suggested', () => {
    const lines = at([...calm(20), ...Array.from({ length: 9 }, (_, i) => `Trek pages: ${i}`)]);
    expect(analyse(lines, { ...o, important: (t) => /pages/.test(t) })).toEqual([]);
    expect(analyse(lines, o)).toHaveLength(1);
  });
  test('lines the filters already cover are left alone', () => {
    const lines = at([...calm(20), ...Array.from({ length: 9 }, (_, i) => `ping ${i}`)]);
    expect(analyse(lines, { ...o, covered: (t) => t.startsWith('ping') })).toEqual([]);
  });
  test('the generated regex matches its lines and nothing in the calm ones', () => {
    const re = new RegExp(shapeRegex(shapeOf('Zia (#12) idle 3 minutes')));
    expect(re.test('Zia (#99) idle 41 minutes')).toBe(true);
    expect(re.test('Zia (#99) busy 41 minutes')).toBe(false);
  });
});

describe('(b) a tag that dominates', () => {
  const chat = (n: number, tag = '<Public>'): string[] => Array.from({ length: n }, (_, i) => `${tag} Person${i % 7}: message ${i} about ${['cats', 'dogs', 'ships', 'tea', 'rain'][i % 5]}`);
  test('40% of the lines is suggested, replace by default (a tag read in every line)', () => {
    const s = analyse(at([...calm(30), ...chat(20)], 60_000), o);
    const p = s.find((x) => x.kind === 'prefix');
    expect(p).toBeTruthy();
    expect(p).toMatchObject({ action: 'replace', count: 20 });
    expect(p!.often).toBe('40% of 50 lines start with <Public>');
    expect(p!.draft).toMatchObject({ action: 'replace', with: '' });
  });
  test('a burst with nothing important is offered as mute', () => {
    const s = analyse(at([...calm(20), ...chat(30)], 1000), o);
    expect(s.find((x) => x.kind === 'prefix')).toMatchObject({ action: 'mute' });
  });
  test('under 40% is not suggested', () => {
    expect(analyse(at([...calm(40), ...chat(20)], 60_000), o).find((x) => x.kind === 'prefix')).toBeUndefined();
  });
});

describe('(c) symbol runs', () => {
  test('six symbol-heavy lines in a row not covered by a rule', () => {
    const run = ['+-----+', '|=====|', '+-----+', '*******', '#######', '=======', '-------'];
    const s = analyse(at([...calm(20), ...run, ...calm(5)]), o);
    const y = s.find((x) => x.kind === 'symbols');
    expect(y).toMatchObject({ action: 'mute', count: 7 });
    expect(y!.often).toBe('7 lines in a row');
  });
  test('five is not a run; covered lines do not count', () => {
    expect(analyse(at([...calm(20), '+-----+', '|=====|', '+-----+', '*******', '#######', ...calm(5)]), o).find((x) => x.kind === 'symbols')).toBeUndefined();
    const run = ['+-----+', '|=====|', '+-----+', '*******', '#######', '=======', '-------'];
    expect(analyse(at([...calm(20), ...run]), { ...o, covered: (t) => symbolShare(t) > 0.9 }).find((x) => x.kind === 'symbols')).toBeUndefined();
  });
});

describe('(d) identical blocks', () => {
  test('a block of 3 lines repeated 4 times', () => {
    const block = ['HP: 100 MP: 50', 'You are standing.', 'Exits: north'];
    const s = analyse(at([...calm(10), ...block, ...calm(3, 100), ...block, ...calm(3, 200), ...block, ...calm(3, 300), ...block, ...calm(4, 400)]), o);
    const b = s.find((x) => x.kind === 'block');
    expect(b).toMatchObject({ action: 'mute', count: 12 });
    expect(s.length).toBe(1);
    expect(b!.often).toBe('3 lines repeated 4 times');
    expect(s.filter((x) => x.kind === 'shape')).toEqual([]); // its lines are not offered a second time
  });
});

describe('dismissed, limits, privacy', () => {
  const noisy = at([...calm(20), ...Array.from({ length: 9 }, (_, i) => `ping ${i}`)]);
  test('a dismissed id is not offered again; the id is a hash of the shape and holds no text', () => {
    const [s] = analyse(noisy, o);
    expect(s.id).toMatch(/^s-[0-9a-f]{8}$/);
    expect(s.id).not.toContain('ping');
    expect(analyse(noisy, { ...o, dismissed: new Set([s.id]) })).toEqual([]);
  });
  test('the same noise in another world has the same id', () => {
    expect(analyse(noisy, { world: 'Other' })[0].id).toBe(analyse(noisy, o)[0].id);
  });
  test('only the last 2000 lines are looked at, and nothing is suggested from calm output', () => {
    const many = at([...Array.from({ length: 50 }, (_, i) => `old ping ${i}`), ...calm(SUGGEST_LIMITS.lines)]);
    expect(analyse(many, o)).toEqual([]);
    expect(analyse(at(calm(500)), o)).toEqual([]);
    expect(analyse([], o)).toEqual([]);
  });
  test('at most 10 suggestions per world, every one a valid rule', () => {
    const lines: string[] = [];
    for (let k = 0; k < 14; k++) for (let i = 0; i < 9; i++) lines.push(`kind${'abcdefghijklmn'[k]} event ${i}`);
    const s = analyse(at(lines, 100), o);
    expect(s.length).toBeLessThanOrEqual(10);
    for (const x of s) expect(validateRule(suggestionRule(x, new Set()))).toEqual([]);
  });
});
