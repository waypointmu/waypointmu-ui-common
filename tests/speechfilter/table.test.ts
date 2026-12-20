import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { createSpeechFilter, parseTable, splitRow, tableSpeech, tableTsv } from '../../src/a11y/speechfilter';
import type { FilterOutput } from '../../src/a11y/speechfilter';
import { fakeClock, runLines, speechOf } from './helpers';

const WHO = [
  'Table: Who',
  'Columns: Name | Alias | Status | On for | Idle | Class | Empire',
  'Zia | PSI | role-play | 1 hour 3 minutes | 57 minutes | Lt Commander | Federation',
  'Nveid | Nv | out of character | 6 hours 42 minutes | not idle | Ghost->Machine | The System',
  'End table.',
];
const T1 = { tier1: { declaredTables: true } };

const parse = (lines: string[]) => parseTable(lines)!;

describe('parseTable', () => {
  test('a valid table', () => {
    const t = parse(WHO);
    expect(t.title).toBe('Who');
    expect(t.columns).toEqual(['Name', 'Alias', 'Status', 'On for', 'Idle', 'Class', 'Empire']);
    expect(t.rows).toHaveLength(2);
    expect(t.rows[1][5]).toBe('Ghost->Machine');
    expect(t.rowHeader).toBe(0);
    expect(t.warnings).toBe(0);
    expect(t.raw).toEqual(WHO);
  });
  test('the keywords are case insensitive, with spaces around; End table without a full stop', () => {
    const t = parse(['  TABLE:  Who  ', '  columns: A | B  ', ' x | y ', ' end TABLE ']);
    expect(t.title).toBe('Who');
    expect(t.columns).toEqual(['A', 'B']);
    expect(t.rows).toEqual([['x', 'y']]);
  });
  test('optional header lines in any order before the first row', () => {
    const t = parse(['Table: Items', 'summary: Everything you carry.', 'Columns: Item | Qty', 'ROWHEADER: 2', 'Caption: Inventory', 'sword | 1', 'End table.']);
    expect(t.summary).toBe('Everything you carry.');
    expect(t.caption).toBe('Inventory');
    expect(t.rowHeader).toBe(1);
    expect(t.rows).toEqual([['sword', '1']]);
  });
  test('Rowheader 0 or none means no row header; a number out of range is a warning and the default', () => {
    expect(parse(['Table: T', 'Columns: A | B', 'Rowheader: 0', 'x | y']).rowHeader).toBe(-1);
    expect(parse(['Table: T', 'Columns: A | B', 'Rowheader: none', 'x | y']).rowHeader).toBe(-1);
    const bad = parse(['Table: T', 'Columns: A | B', 'Rowheader: 7', 'x | y']);
    expect(bad.rowHeader).toBe(0);
    expect(bad.warnings).toBe(1);
  });
  test('a caption-like line after the first row is a row', () => {
    const t = parse(['Table: T', 'Columns: A | B', 'x | y', 'Summary: z | w']);
    expect(t.rows).toHaveLength(2);
    expect(t.summary).toBe('');
  });
  test('unknown lines before the columns line are ignored; a block without columns is not a table', () => {
    expect(parse(['Table: T', 'hello there', 'Columns: A', 'x']).rows).toEqual([['x']]);
    expect(parseTable(['Table: T', 'x | y'])).toBeNull();
    expect(parseTable(['Table: T', 'Columns: ', 'x'])).toBeNull();
    expect(parseTable(['Columns: A | B'])).toBeNull();
  });
  test('ragged rows: padded or merged, and counted', () => {
    const t = parse(['Table: T', 'Columns: A | B | C', 'only | two', 'a | b | c | d | e', 'ok | ok | ok']);
    expect(t.rows).toEqual([
      ['only', 'two', ''],
      ['a', 'b', 'c | d | e'],
      ['ok', 'ok', 'ok'],
    ]);
    expect(t.warnings).toBe(2);
  });
  test('empty cells stay empty; empty column names get a name', () => {
    const t = parse(['Table: T', 'Columns: A |  | C', ' | x | ', ' | | ']);
    expect(t.columns).toEqual(['A', 'Column 2', 'C']);
    expect(t.rows).toEqual([
      ['', 'x', ''],
      ['', '', ''],
    ]);
  });
  test('an escaped pipe is a pipe in the cell', () => {
    expect(splitRow('a \\| b | c', 'pipe')).toEqual(['a | b', 'c']);
    expect(splitRow('C:\\dir | x', 'pipe')).toEqual(['C:\\dir', 'x']);
    expect(parse(['Table: T', 'Columns: Cmd | Does', 'a \\| b | pipes']).rows[0]).toEqual(['a | b', 'pipes']);
  });
  test('tab separated when the columns line has tabs', () => {
    const t = parse(['Table: T', 'Columns: Name\tAlias\tIdle', 'Zia\tPSI\t5 min', 'Nv\t\t', 'a | b\tc\td']);
    expect(t.separator).toBe('tab');
    expect(t.columns).toEqual(['Name', 'Alias', 'Idle']);
    expect(t.rows).toEqual([
      ['Zia', 'PSI', '5 min'],
      ['Nv', '', ''],
      ['a | b', 'c', 'd'],
    ]);
  });
  test('numbers stay text', () => {
    expect(parse(['Table: T', 'Columns: A | B', '007 | 1,000.50', '+3 | 1e3']).rows).toEqual([
      ['007', '1,000.50'],
      ['+3', '1e3'],
    ]);
  });
  test('a blank line ends a table without an end marker', () => {
    const t = parse(['Table: T', 'Columns: A', 'x', '', 'later']);
    expect(t.rows).toEqual([['x']]);
  });
  test('more than 500 rows: 500 kept, the rest counted', () => {
    const lines = ['Table: Big', 'Columns: N | Sq', ...Array.from({ length: 700 }, (_, i) => `${i} | ${i * i}`), 'End table.'];
    const t = parse(lines);
    expect(t.rows).toHaveLength(500);
    expect(t.droppedRows).toBe(200);
    const sp = tableSpeech(t, { mode: 'values', rows: 25 });
    expect(sp.text).toContain('Big table, 700 rows, 2 columns.');
    expect(sp.text).toContain('475 more rows. Alt+Shift+D opens it.');
    expect(sp.text).toContain('200 rows past 500 were not kept.');
  });
  test('Unicode: accents, CJK, emoji, right to left text', () => {
    const t = parse(['Table: Joueurs', 'Columns: Nom | Rang', 'Zoë | 隊長', '😀 Ana | مرحبا']);
    expect(t.rows).toEqual([
      ['Zoë', '隊長'],
      ['😀 Ana', 'مرحبا'],
    ]);
    expect(tableTsv(t)).toBe('Nom\tRang\nZoë\t隊長\n😀 Ana\tمرحبا');
  });
  test('tsv replaces tabs and line breaks inside a cell', () => {
    const t = parse(['Table: T', 'Columns: A | B', 'x | y']);
    t.rows[0][0] = 'a\tb\nc';
    expect(tableTsv(t)).toBe('A\tB\na b c\ty');
  });
});

describe('stored table preferences from before the choice existed', () => {
  test('the old default (25) becomes auto, another number stays "first N", a new value is kept', async () => {
    const { sanitizeFilters } = await import('../../src/a11y/filter/settings');
    const t = (table: unknown) => sanitizeFilters({ table }).table;
    expect(t({ mode: 'values', rows: 25 })).toEqual({ mode: 'values', speak: 'auto', rows: 5 });
    expect(t({ rows: 8 })).toEqual({ mode: 'values', speak: 'first', rows: 8 });
    expect(t({ speak: 'none', rows: 25 })).toEqual({ mode: 'values', speak: 'none', rows: 25 });
    expect(t(undefined)).toEqual({ mode: 'values', speak: 'auto', rows: 5 });
  });
});

describe('speech', () => {
  const t = parse(WHO);
  test('values only: the lead and the column names once, then each row as its values', () => {
    expect(tableSpeech(t, { mode: 'values', rows: 25 }).text).toBe(
      'Who table, 2 rows, 7 columns. Columns: name, alias, status, on for, idle, class, empire. ' +
        'Zia, PSI, role-play, 1 hour 3 minutes, 57 minutes, Lt Commander, Federation. ' +
        'Nveid, Nv, out of character, 6 hours 42 minutes, not idle, Ghost->Machine, The System.',
    );
  });
  test('with column names', () => {
    const s = tableSpeech(t, { mode: 'names', rows: 1 }).text;
    expect(s).toContain('name Zia, alias PSI, status role-play, on for 1 hour 3 minutes');
    expect(s).toContain('1 more row. Alt+Shift+D opens it.');
  });
  test('empty cells: skipped in values mode, "blank" with column names', () => {
    const e = parse(['Table: T', 'Columns: A | B | C', 'x | | z', ' | | ']);
    expect(tableSpeech(e, { mode: 'values', rows: 9 }).text).toContain('x, z. Blank row.');
    expect(tableSpeech(e, { mode: 'names', rows: 9 }).text).toContain('a x, b blank, c z. a blank, b blank, c blank.');
  });
  test('row header and values', () => {
    expect(tableSpeech(t, { mode: 'rowheader', rows: 1 }).text).toContain('Zia: PSI, role-play, 1 hour 3 minutes');
  });
  test('summary is spoken once, in the head; an acronym keeps its capitals; "table" is not said twice', () => {
    const s = parse(['Table: Stats table', 'Summary: Your numbers', 'Columns: HP | Name', '5 | x']);
    const sp = tableSpeech(s, { mode: 'values', rows: 5 });
    expect(sp.head).toBe('Stats table, 1 row, 2 columns. Columns: HP, name. Your numbers.');
    expect(sp.text.match(/Your numbers/g)).toHaveLength(1);
  });
  describe('rows spoken: auto, all, first N, none', () => {
    const big = (n: number) => parse(['Table: Big', 'Columns: N', ...Array.from({ length: n }, (_, i) => `r${i}`)]);
    const o = { mode: 'values' as const, rows: 5 };
    test('auto: up to 12 rows are read in full, values only, no note', () => {
      const s = tableSpeech(big(12), { ...o, speak: 'auto' }).text;
      expect(s).toContain('r11.');
      expect(s).not.toContain('more row');
    });
    test('auto: a 13 row table speaks the first 5 and a note with the key', () => {
      const s = tableSpeech(big(13), { ...o, speak: 'auto' }).text;
      expect(s).toContain('r4.');
      expect(s).not.toContain('r5');
      expect(s).toMatch(/8 more rows\. Alt\+Shift\+D opens it\.$/);
    });
    test('all: every kept row, whatever the length', () => {
      const s = tableSpeech(big(60), { ...o, speak: 'all' }).text;
      expect(s).toContain('r59.');
      expect(s).not.toContain('more row');
    });
    test('first N: N rows then the note', () => {
      const s = tableSpeech(big(30), { ...o, rows: 3, speak: 'first' }).text;
      expect(s).toContain('r2.');
      expect(s).not.toContain('r3');
      expect(s).toContain('27 more rows. Alt+Shift+D opens it.');
    });
    test('none: the head only (name, rows, columns), no row and no note', () => {
      const t = big(30);
      expect(tableSpeech(t, { ...o, speak: 'none' }).text).toBe(tableSpeech(t, { ...o, speak: 'none' }).head);
    });
    test('the filter defaults to auto; a bare rows number keeps meaning first N', () => {
      const lines = ['Table: Long', 'Columns: K', ...Array.from({ length: 13 }, (_, i) => `r${i}`), 'End table.'];
      expect(runLines(lines, T1)[0].speech).toMatch(/8 more rows/);
      expect(runLines(lines, { ...T1, table: { rows: 13 } })[0].speech).not.toMatch(/more row/);
    });
  });
  test('an empty title and no rows', () => {
    expect(tableSpeech(parse(['Table:', 'Columns: A']), { mode: 'values', rows: 5 }).text).toBe('Table, no rows, 1 column. Columns: a.');
  });
});

describe('in the filter stream', () => {
  const only = (o: FilterOutput[]) => o.filter((x) => x.speech !== null);
  test('the block is one unit: speech on the first line, none on the others, the table on the first line', () => {
    const out = runLines(WHO, T1);
    expect(out).toHaveLength(5);
    expect(out[0].speech).toMatch(/^Who table, 2 rows, 7 columns\. Columns: name, alias/);
    expect(out.slice(1).every((o) => o.speech === null && o.review === '')).toBe(true);
    expect(out[0].table?.data.rows).toHaveLength(2);
    expect(out[0].table?.head).toMatch(/empire\.$/);
    expect(out.map((o) => o.block?.kind)).toEqual(Array(5).fill('dtable'));
    expect(out[0].changes[0].rule).toBe('T1-12');
    expect(out[0].raw).toBe(WHO[0]);
    expect(out[2].raw).toBe(WHO[2]);
  });
  test('it is off unless the rule is on, and the lines then pass through', () => {
    expect(speechOf(WHO, {})[0]).toBe('Table: Who');
    expect(speechOf(WHO, { enabled: { 'T1-12': false }, tier1: true })[0]).toBe('Table: Who');
    expect(speechOf(WHO, { enabled: { 'T1-12': true } })[0]).toMatch(/^Who table/);
  });
  test('ANSI is stripped before the block is recognised', () => {
    const lines = WHO.map((l, i) => (i === 0 ? `\u001b[1;33m${l}\u001b[0m` : i === 2 ? `\u001b[32mZia\u001b[0m | PSI | a | b | c | d | e` : l));
    const out = runLines(lines, T1);
    expect(out[0].speech).toMatch(/^Who table/);
    expect(out[0].table?.data.rows[0][0]).toBe('Zia');
  });
  test('complete as soon as the end marker arrives, without a tick', () => {
    const clock = fakeClock();
    const f = createSpeechFilter({ ...T1, clock: clock.now });
    const out: FilterOutput[] = [];
    for (const l of WHO) out.push(...f.push(l));
    expect(out).toHaveLength(5);
    expect(f.held).toBe(0);
  });
  test('a missing end marker: a blank line ends the table', () => {
    const out = runLines(['Table: T', 'Columns: A | B', 'x | y', '', 'You say hi.'], T1);
    expect(out[0].speech).toBe('T table, 1 row, 2 columns. Columns: a, b. x, y.');
    expect(out[3].block).toBeUndefined();
    expect(out[4].speech).toBe('You say hi.');
  });
  test('a missing end marker: the prompt (flush) and the time limit release it', () => {
    const clock = fakeClock();
    const f = createSpeechFilter({ ...T1, clock: clock.now });
    expect(f.push('Table: T')).toEqual([]);
    expect(f.push('Columns: A')).toEqual([]);
    expect(f.push('x')).toEqual([]);
    clock.advance(500);
    expect(f.tick()).toEqual([]); // a confirmed table is held longer than the 150 ms of a guess
    clock.advance(3000);
    const out = f.tick();
    expect(out).toHaveLength(3);
    expect(out[0].speech).toBe('T table, 1 row, 1 column. Columns: a. x.');
    const g = createSpeechFilter({ ...T1, clock: clock.now });
    g.push('Table: T');
    g.push('Columns: A');
    g.push('y');
    expect(only(g.flush())).toHaveLength(1);
  });
  test('a stray "Table:" line is released after the short hold, and unrelated lines are left alone', () => {
    const clock = fakeClock();
    const f = createSpeechFilter({ ...T1, clock: clock.now });
    expect(f.push('Table: set for four')).toEqual([]);
    clock.advance(200);
    const out = f.tick();
    expect(out.map((o) => o.speech)).toEqual(['Table: set for four']);
    expect(speechOf(['Table: set for four', 'The waiter nods.'], T1)).toEqual(['Table: set for four', 'The waiter nods.']);
  });
  test('a new Table: inside an open one closes the first', () => {
    const out = runLines(['Table: One', 'Columns: A', 'x', 'Table: Two', 'Columns: B', 'y', 'End table.', 'End table.'], T1);
    const heads = out.filter((o) => o.table).map((o) => o.table!.data.title);
    expect(heads).toEqual(['One', 'Two']);
    expect(out[0].speech).toBe('One table, 1 row, 1 column. Columns: a. x.');
    expect(out[3].speech).toBe('Two table, 1 row, 1 column. Columns: b. y.');
    expect(out[7].speech).toBe('End table.'); // a stray marker is an ordinary line
  });
  test('a long table speaks the first rows and a note; the table keeps them all', () => {
    const rows = Array.from({ length: 40 }, (_, i) => `r${i} | v${i}`);
    const out = runLines(['Table: Long', 'Columns: K | V', ...rows, 'End table.'], { ...T1, table: { rows: 25 } });
    expect(out[0].speech).toContain('r24, v24.');
    expect(out[0].speech).not.toContain('r25');
    expect(out[0].speech).toMatch(/15 more rows\. Alt\+Shift\+D opens it\.$/);
    expect(out[0].table?.data.rows).toHaveLength(40);
  });
  test('options: mode and rows', () => {
    expect(speechOf(WHO, { ...T1, table: { mode: 'names', rows: 1 } })[0]).toContain('name Zia, alias PSI');
  });
  test('the same table again is "Same as before." and keeps its table', () => {
    const out = runLines([...WHO, 'You wave.', ...WHO], { ...T1, tier1: { declaredTables: true, blockRepeats: true } });
    expect(out[0].speech).toMatch(/^Who table/);
    expect(out[6].speech).toBe('Same as before.');
    expect(out[6].table?.data.title).toBe('Who');
    expect(out.slice(7).every((o) => o.speech === null)).toBe(true);
    // a different table is spoken again
    const other = runLines([...WHO, 'Table: Who', 'Columns: Name', 'Zed', 'End table.'], { tier1: { declaredTables: true, blockRepeats: true } });
    expect(other[5].speech).toMatch(/^Who table, 1 row/);
  });
  test('the heuristic table rules still work for tables that are not declared', () => {
    const out = speechOf(['Item    Qty', 'Sword    12', 'Shield    7'], { tier1: true });
    expect(out).toEqual(['Columns: Item, Qty', 'Item Sword, Qty 12', 'Item Shield, Qty 7']);
    const mixed = speechOf(['Item    Qty', 'Sword    12', 'Shield    7', 'Table: Who', 'Columns: A', 'x', 'End table.'], { tier1: true });
    expect(mixed[3]).toBe('Who table, 1 row, 1 column. Columns: a. x.');
  });
});

describe('the sample file for game developers', () => {
  const sample = readFileSync('docs/samples/declared-tables-sample-output.txt', 'utf8').split('\n');
  const block = (title: string): string[] => {
    const i = sample.indexOf(`Table: ${title}`);
    const j = sample.indexOf('End table.', i);
    return sample.slice(i, j + 1).map((l) => l.replace(/<TAB>/g, '\t'));
  };
  test('the who list and the inventory say what the sample says', () => {
    expect(speechOf(block('Who'), T1)[0]).toBe(
      'Who table, 2 rows, 7 columns. Columns: name, alias, status, on for, idle, class, empire. Zia, PSI, role-play, 1 hour 3 minutes, 57 minutes, Lt Commander, Federation. ' +
        'Nveid, Nv, out of character, 6 hours 42 minutes, not idle, Ghost->Machine, The System.',
    );
    expect(speechOf(block('Inventory'), T1)[0]).toBe('Inventory table, 3 rows, 3 columns. Columns: item, qty, worn. You carry 3 things. rusty key, 1. bread | cheese, 4. cloak, 1, yes.');
    expect(speechOf(block('Inventory'), { ...T1, table: { mode: 'names' } })[0]).toContain('item rusty key, qty 1, worn blank. item bread | cheese, qty 4, worn blank. item cloak, qty 1, worn yes.');
    expect(parse(block('Exits')).rows).toEqual([['north', 'The Market', 'open'], ['east', 'The Bank', 'locked']]);
  });
});
