import { describe, expect, test } from 'vitest';
import { createSpeechFilter, explain, filterLine } from '../../src/a11y/speechfilter';
import type { FilterOutput, LineHook } from '../../src/a11y/speechfilter';
import { controlsOnly } from '../../src/a11y/speechfilter';
import { fakeClock, randomUnicode, rng, runLines } from './helpers';

const ALL = { tier1: true as const, tier2: { map: true } };
const MAP = ['#########', '#..@....#', '#.......#', '#...o...#', '#########'];

describe('streaming: hold-back, flush, clock', () => {
  test('plain lines come out at once, one output per line', () => {
    const f = createSpeechFilter();
    const a = f.push('Hello there.');
    expect(a).toHaveLength(1);
    expect(a[0].speech).toBe('Hello there.');
    expect(f.held).toBe(0);
  });

  test('lines that may belong to a map are held until the block ends', () => {
    const f = createSpeechFilter({ tier2: { map: true } });
    for (const l of MAP) expect(f.push(l)).toEqual([]);
    expect(f.held).toBe(5);
    const out = f.push('You see a wall.');
    expect(out.map((o) => o.speech)).toEqual(['map, 5 lines, review to read', null, null, null, null, 'You see a wall.']);
    expect(out.slice(0, 5).map((o) => o.review)).toEqual(MAP);
    expect(out.slice(0, 5).every((o) => o.block?.kind === 'map' && o.block.size === 5)).toBe(true);
    expect(f.held).toBe(0);
  });

  test('flush releases what is held (a prompt arrives)', () => {
    const f = createSpeechFilter({ tier2: { map: true } });
    for (const l of MAP) f.push(l);
    const out = f.flush();
    expect(out).toHaveLength(5);
    expect(out[0].speech).toBe('map, 5 lines, review to read');
    expect(f.flush()).toEqual([]);
  });

  test('a held line is released after maxHoldMs by tick() (injected clock)', () => {
    const clock = fakeClock();
    const f = createSpeechFilter({ tier2: { map: true }, clock: clock.now, maxHoldMs: 150 });
    f.push('#########');
    f.push('#..@....#');
    expect(f.tick()).toEqual([]);
    clock.advance(149);
    expect(f.tick()).toEqual([]);
    clock.advance(1);
    const out = f.tick();
    expect(out).toHaveLength(2); // only two lines: not a map, spoken as ordinary lines
    expect(out.map((o) => o.seq)).toEqual([0, 1]);
    expect(f.held).toBe(0);
  });

  test('time also releases on the next push', () => {
    const clock = fakeClock();
    const f = createSpeechFilter({ tier2: { map: true }, clock: clock.now });
    f.push('#########');
    clock.advance(500);
    const out = f.push('Hello');
    expect(out.map((o) => o.seq)).toEqual([0, 1]);
  });

  test('no more than maxHold lines are held', () => {
    const f = createSpeechFilter({ tier2: { map: true }, maxHold: 6 });
    const lines = Array.from({ length: 14 }, (_x, i) => (i % 2 ? '#.@..o.#' : '#.#..~.#'));
    const out: FilterOutput[] = [];
    for (const l of lines) {
      out.push(...f.push(l));
      expect(f.held).toBeLessThanOrEqual(6);
    }
    out.push(...f.flush());
    expect(out.map((o) => o.seq)).toEqual(lines.map((_l, i) => i));
    expect(out.filter((o) => o.speech?.startsWith('map')).length).toBe(2); // 6 + 6, and 2 left over are too few
  });

  test('outputs are always in input order and complete', () => {
    const lines = ['a', ...MAP, 'Item  Qty', '----  ---', 'Rope  4', '1. x', '2. y', 'z'];
    const outs = runLines(lines, ALL);
    expect(outs.map((o) => o.seq)).toEqual(lines.map((_l, i) => i));
    const f = createSpeechFilter(ALL);
    const seen: number[] = [];
    for (const l of lines) for (const o of f.push(l)) seen.push(o.seq);
    for (const o of f.flush()) seen.push(o.seq);
    expect(seen).toEqual(lines.map((_l, i) => i));
  });

  test('reset forgets everything', () => {
    const f = createSpeechFilter({ tier2: { map: true } });
    f.push('#########');
    f.reset();
    expect(f.held).toBe(0);
    expect(f.push('x')[0].seq).toBe(0);
  });

  test('lines of a block handed over as one big burst give the same result as one at a time', () => {
    const a = runLines(MAP, { tier2: { map: true } }).map((o) => o.speech);
    const f = createSpeechFilter({ tier2: { map: true } });
    const b = [...MAP.flatMap((l) => f.push(l)), ...f.flush()].map((o) => o.speech);
    expect(b).toEqual(a);
  });
});

describe('repeats', () => {
  test('the run is summarised when a different line comes', () => {
    const outs = runLines(['hit', 'hit', 'hit', 'miss'], { tier1: true });
    expect(outs.map((o) => o.speech)).toEqual(['hit', null, 'previous line, 2 more times', 'miss']);
    expect(outs[2].block).toEqual({ kind: 'repeat', index: 1, size: 2 });
    expect(outs[2].changes.map((c) => c.rule)).toContain('T1-4');
  });
  test('one repeat reads as "1 more time"', () => {
    expect(runLines(['x', 'x', 'y'], { tier1: true }).map((o) => o.speech)).toEqual(['x', 'previous line, 1 more time', 'y']);
  });
  test('the run is closed by a gap with tick()', () => {
    const clock = fakeClock();
    const f = createSpeechFilter({ tier1: true, clock: clock.now, repeatGapMs: 1000 });
    expect(f.push('hit').map((o) => o.speech)).toEqual(['hit']);
    expect(f.push('hit')).toEqual([]);
    clock.advance(500);
    expect(f.tick()).toEqual([]);
    clock.advance(600);
    expect(f.tick().map((o) => o.speech)).toEqual(['previous line, 1 more time']);
    expect(f.push('hit').map((o) => o.speech)).toEqual(['hit']); // a new run speaks again
  });
  test('a very long run is summarised in pieces, never held without bound', () => {
    const f = createSpeechFilter({ tier1: true, maxHold: 10 });
    const out: FilterOutput[] = [];
    for (let i = 0; i < 35; i++) {
      out.push(...f.push('boom'));
      expect(f.held).toBeLessThanOrEqual(10);
    }
    out.push(...f.flush());
    expect(out.map((o) => o.seq)).toEqual(Array.from({ length: 35 }, (_x, i) => i));
    expect(out.filter((o) => o.speech === 'boom')).toHaveLength(1);
    const summed = out.map((o) => /^previous line, (\d+) more time/.exec(o.speech ?? '')).reduce((n, m) => n + (m ? Number(m[1]) : 0), 0);
    expect(summed).toBe(34);
  });
  test('different lines are never merged, and lines with a sound are not collapsed', () => {
    expect(runLines(['a', 'b', 'a', 'b'], { tier1: true }).map((o) => o.speech)).toEqual(['a', 'b', 'a', 'b']);
    const rules = [{ id: 's', match: { regex: '^ding' }, action: 'sound' as const, sound: 'bell' }];
    expect(runLines(['ding', 'ding'], { tier1: true, rules }).map((o) => o.speech)).toEqual(['ding', 'ding']);
  });
  test('blank lines between repeats keep their place', () => {
    const outs = runLines(['hit', '', 'hit', 'end'], { tier1: true });
    expect(outs.map((o) => o.seq)).toEqual([0, 1, 2, 3]);
    expect(outs.map((o) => o.speech)).toEqual(['hit', null, 'previous line, 1 more time', 'end']);
  });
});

describe('tables, numbered lists, maps in a stream', () => {
  test('header detected by the separator line', () => {
    const outs = runLines(['Item   Qty   Price', '----   ---   -----', 'Sword  12    5g', 'Shield  7    9g', 'ok'], { tier1: true });
    expect(outs.map((o) => o.speech)).toEqual(['Columns: Item, Qty, Price', null, 'Item Sword, Qty 12, Price 5g', 'Item Shield, Qty 7, Price 9g', 'ok']);
    expect(outs[2].review).toBe('Sword, 12, 5g');
    expect(outs[2].raw).toBe('Sword  12    5g');
  });
  test('rows without a header read as cells', () => {
    const outs = runLines(['Sword    12    5g', 'Shield   7     9g', 'Rope     40    1g', 'end'], { tier1: true });
    expect(outs.map((o) => o.speech)).toEqual(['Sword, 12, 5g', 'Shield, 7, 9g', 'Rope, 40, 1g', 'end']);
  });
  test('header by heuristic: words above rows with numbers', () => {
    const outs = runLines(['Name     Level', 'Aria     12', 'Bram     7', 'end'], { tier1: true });
    expect(outs.map((o) => o.speech)).toEqual(['Columns: Name, Level', 'Name Aria, Level 12', 'Name Bram, Level 7', 'end']);
  });
  test('a lone double-spaced line is not a table', () => {
    expect(runLines(['Hello.  How are you', 'fine'], { tier1: true }).map((o) => o.speech)).toEqual(['Hello. How are you', 'fine']);
  });
  test('unaligned rows with two lines are not trusted (below the confidence threshold)', () => {
    const outs = runLines(['Sword  12', 'Shield of the ancients  7', 'end'], { tier1: true });
    expect(outs.map((o) => o.changes.some((c) => c.rule === 'T1-1' || c.rule === 'T1-2'))).toEqual([false, false, false]);
  });
  test('a lower threshold trusts them', () => {
    const outs = runLines(['Sword  12', 'Shield of the ancients  7', 'end'], { tier1: { tables: true, minTableConfidence: 0.7 } });
    expect(outs[0].changes.some((c) => c.rule === 'T1-1')).toBe(true);
  });
  test('seven numbered lines are left, eight are summarised', () => {
    const mk = (n: number): string[] => [...Array.from({ length: n }, (_x, i) => `${i + 1}. item ${i + 1}`), 'done'];
    expect(runLines(mk(7), { tier1: true }).map((o) => o.speech)).toEqual([...Array.from({ length: 7 }, (_x, i) => `${i + 1}. item ${i + 1}`), 'done']);
    const eight = runLines(mk(8), { tier1: true });
    expect(eight[0].speech).toBe('8 items, 1 to 8. First: item 1. Second: item 2. Third: item 3. Review to read all.');
    expect(eight.slice(1, 8).every((o) => o.speech === null && o.review.length > 0)).toBe(true);
  });
  test('numbers that do not count up are not a list', () => {
    const lines = [1, 2, 3, 4, 9, 10, 11, 12, 13].map((n) => `${n}. x`);
    expect(runLines(lines, { tier1: true }).every((o) => o.speech !== null)).toBe(true);
  });
  test('a map needs at least minLines, different characters and a similar shape', () => {
    expect(runLines(['#.@.#', '#...#'], { tier2: { map: true } }).map((o) => o.speech)).toEqual(['#.@.#', null]); // two lines are not a map
    expect(runLines(['=====', '-----', '====='], { tier2: { map: true } }).every((o) => o.speech === null)).toBe(true); // dividers, silent as dividers
    const opts = { tier2: { map: { minLines: 4, label: 'picture' } } };
    expect(runLines(['#o#', '#@#', '#o#', 'x'], opts).map((o) => o.speech)).toEqual(['#o#', '#@#', '#o#', 'x']);
    expect(runLines(['#.#o', '#@#o', '#.#o', '#.#o', 'x'], opts)[0].speech).toBe('picture, 4 lines, review to read');
  });
  test('prose is never a map', () => {
    const lines = ['You walk north.', 'A bird sings in the trees.', 'The path is wet.'];
    expect(runLines(lines, { tier2: { map: true } }).map((o) => o.speech)).toEqual(lines);
  });
  test('boxes with text are not maps', () => {
    const box = ['╔═══════════╗', '║ Welcome   ║', '║ to Foo    ║', '╚═══════════╝'];
    expect(runLines(box, { tier2: { map: true } }).map((o) => o.speech)).toEqual([null, 'Welcome', 'to Foo', null]);
  });
  test('one-line API with context reads rows of a table above it', () => {
    const o = filterLine('Shield  7    9g', { tier1: true }, { previous: ['Item   Qty   Price', '----   ---   -----', 'Sword  12    5g'] });
    expect(o.speech).toBe('Item Shield, Qty 7, Price 9g');
    expect(filterLine('Shield  7    9g', { tier1: true }).speech).toBe('Shield, 7, 9g');
  });
});

describe('safety: errors fall back to the unfiltered line', () => {
  const boom: LineHook = (l) => {
    if (l.text.includes('BOOM')) throw new Error('exploded');
  };
  test('a throwing rule gives the line without control characters, and the stream goes on', () => {
    const f = createSpeechFilter({ hooks: [boom] });
    const bad = f.push('\u001b[1m=== BOOM ===\u001b[0m')[0];
    expect(bad.speech).toBe(controlsOnly('\u001b[1m=== BOOM ===\u001b[0m'));
    expect(bad.speech).toBe('=== BOOM ===');
    expect(bad.errors).toEqual(['exploded']);
    expect(bad.confidence).toBe(0);
    expect(bad.changes[0].rule).toBe('R-fallback');
    expect(bad.raw).toBe('\u001b[1m=== BOOM ===\u001b[0m');
    const ok = f.push('=== fine ===')[0];
    expect(ok.speech).toBe('fine');
    expect(ok.errors).toBeUndefined();
  });
  test('a line of only controls and an error is silent, not an exception', () => {
    const f = createSpeechFilter({ hooks: [() => { throw new Error('x'); }] });
    expect(f.push('\u0007')[0].speech).toBeNull();
  });
  test('the guard: a line with letters is never left with nothing to say', () => {
    const f = createSpeechFilter({ hooks: [() => ({ speech: '' })] });
    const o = f.push('Hello  there')[0];
    expect(o.speech).toBe('Hello there');
    expect(o.changes.at(-1)?.rule).toBe('R-fallback');
  });
  test('but a user rule may silence a line', () => {
    const o = runLines(['Hello there'], { rules: [{ id: 'm', match: { regex: 'Hello' }, action: 'ignore' }] })[0];
    expect(o.speech).toBeNull();
    expect(o.review).toBe('Hello there');
  });
  test('random Unicode, lone surrogates and control characters never throw', () => {
    const r = rng(7);
    const f = createSpeechFilter({ ...ALL, tier2: { map: true, colourWords: { red: 'danger' }, timestamps: true } });
    expect(() => {
      for (let i = 0; i < 3000; i++) {
        f.push({ text: randomUnicode(r), spans: [{ text: 'x', fg: 'red' }], time: i * 1000 });
        if (i % 50 === 0) f.flush();
      }
      f.flush();
    }).not.toThrow();
  });
  test('very long lines are handled', () => {
    const long = 'ab '.repeat(50000);
    const o = filterLine(long, { tier1: true });
    expect(o.speech).toBe(long.trim());
    const bars = '='.repeat(100000);
    expect(filterLine(bars).speech).toBeNull();
    expect(filterLine('x' + '-'.repeat(100000) + 'y').speech).toBe('x, y');
    expect(filterLine(' '.repeat(100000) + 'a' + ' '.repeat(100000)).speech).toBe('a');
  });
});

describe('tier 2 hooks: colour words and timestamps', () => {
  test('a colour word is spoken first', () => {
    const f = createSpeechFilter({ tier2: { colourWords: { red: 'danger', '#00ff00': 'good' } } });
    const o = f.push({ text: 'You are hit for 12.', spans: [{ text: 'You are hit for 12.', fg: 'RED' }] })[0];
    expect(o.speech).toBe('danger: You are hit for 12.');
    expect(o.changes.at(-1)?.rule).toBe('T2-1');
    expect(f.push({ text: 'plain', spans: [{ text: 'plain', fg: 'blue' }] })[0].speech).toBe('plain');
    expect(f.push({ text: 'ok', spans: [{ text: 'ok', fg: '#00FF00' }] })[0].speech).toBe('good: ok');
    expect(f.push('no spans')[0].speech).toBe('no spans');
  });
  test('timestamps', () => {
    const t = Date.UTC(2026, 11, 19, 13, 5, 9);
    const f = createSpeechFilter({ tier2: { timestamps: { utc: true } } });
    expect(f.push({ text: 'hello', time: t })[0].speech).toBe('13:05, hello');
    const g = createSpeechFilter({ tier2: { timestamps: { utc: true, seconds: true } } });
    expect(g.push({ text: 'hello', time: t })[0].speech).toBe('13:05:09, hello');
    expect(f.push('no time')[0].speech).toBe('no time');
    expect(f.push({ text: '====', time: t })[0].speech).toBeNull();
  });
});

describe('explain', () => {
  test('says what changed and why', () => {
    const o = filterLine('=====< Inventory >=====');
    const text = explain(o);
    expect(text).toContain('T0-4');
    expect(text).toContain('"Inventory"');
    expect(text).toContain('confidence 90 percent');
  });
  test('says when nothing changed or nothing is spoken', () => {
    expect(explain(filterLine('plain'))).toBe('The line was not changed.');
    expect(explain(filterLine('======'))).toContain('Nothing is spoken');
  });
  test('says when a rule failed', () => {
    const o = createSpeechFilter({ hooks: [() => { throw new Error('bad'); }] }).push('x')[0];
    expect(explain(o)).toContain('A rule failed (bad)');
  });
});

describe('tiers in the options', () => {
  test('tier 1 is off by default', () => {
    expect(filterLine('HP [#######---]').speech).toBe('HP');
    expect(filterLine('HP [#######---]', { tier1: true }).speech).toBe('HP 70 percent');
    expect(filterLine('HP [#######---]', { tier1: { bars: true } }).speech).toBe('HP 70 percent');
    expect(filterLine('Fire 🔥', { tier1: { bars: true } }).speech).toBe('Fire 🔥');
  });
  test('confidence is lower when a guessing rule fired', () => {
    expect(filterLine('plain text').confidence).toBe(1);
    expect(filterLine('HP [#######---]', { tier1: true }).confidence).toBeLessThan(1);
  });
});
