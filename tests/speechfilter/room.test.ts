import { describe, expect, test } from 'vitest';
import { createSpeechFilter } from '../../src/a11y/speechfilter';
import type { RoomOptions, SpeechFilterOptions } from '../../src/a11y/speechfilter';
import { BUILTIN_RULES } from '../../src/a11y/filter/catalog';
import { fakeClock, speechOf } from './helpers';

// invented rooms, three layouts (none is real game text)
const LAYOUT_A = [
  '-----< (#412RU) >-----',
  'The Lantern Room',
  'A round room with a brass lamp in the middle. Maps cover the walls. A ladder leads up.',
  '--- < Harbour Light > ---',
  '',
  'Room Contents:',
  '  Alma (OOC) (Asleep)',
  '  Ben (OOC) (Asleep)',
  '  a brass lamp',
  '  a chart table',
  '  a coat rack',
  '  a ship model (Unmanned)',
  '  a barrel',
  'Possible Routes:',
  "<ST>  The Stairs     - Lower Deck",
  "<DK>  Captain's Dock     - Pier Two",
  '<MC>  Mess     - Galley',
];
const LAYOUT_B = [
  'The Reading Nook(#77R)',
  'Shelves of books line a small alcove.',
  'Contents:',
  'Cora (Idle)',
  'a leather chair',
  'Obvious exits:',
  'North <N> - The Hall',
  'East <E> - The Garden',
];
const LAYOUT_C = [
  '===< The Old Library >===',
  'Dust hangs in the air.',
  '',
  'You see:',
  'a stack of books',
  'Exits: north, south, up',
];

const room = (o: RoomOptions = {}, extra: SpeechFilterOptions = {}): SpeechFilterOptions => ({ tier0: true, tier2: { room: o }, ...extra });
const first = (lines: string[], o: RoomOptions = {}, extra: SpeechFilterOptions = {}): string | null => speechOf(lines, room(o, extra))[0];

describe('T2-3 room summary', () => {
  test('layout A: name, short description, people with the shared flags said once, object count, exit codes', () => {
    const out = speechOf(LAYOUT_A, room());
    expect(out[0]).toBe('The Lantern Room. A round room with a brass lamp in the middle. Description continues, review to read. Here: Alma, Ben; all out of character, asleep; 5 objects. Exits, 3: S T, D K, M C.');
    expect(out.slice(1).every((x) => x === null)).toBe(true);
    expect(out.length).toBe(LAYOUT_A.length);
  });
  test('the summary of a typical room is short', () => {
    const t = first(LAYOUT_A, { descriptionSentences: 0 }) ?? '';
    expect(t.split(/\s+/).length).toBeLessThanOrEqual(30);
  });
  test('layout B: a name with an id starts the block; object names; exit codes', () => {
    expect(first(LAYOUT_B)).toBe('The Reading Nook. Shelves of books line a small alcove. Here: Cora, idle; a leather chair. Exits, 2: N, E.');
  });
  test('layout C: a titled banner starts a block, inline exits, words from the lists', () => {
    expect(first(LAYOUT_C)).toBe('The Old Library. Dust hangs in the air. Here: a stack of books. Exits, 3: north, south, up.');
  });
  test('normal detail names objects and exits; detailed adds destinations and the area and the whole description', () => {
    expect(first(LAYOUT_A, { detail: 'normal', descriptionSentences: 0 })).toBe(
      "The Lantern Room. Description, review to read. Here: Alma, Ben; all out of character, asleep; a brass lamp, a chart table, a coat rack and 2 more. Exits, 3: The Stairs, S T; Captain's Dock, D K; Mess, M C.",
    );
    const d = first(LAYOUT_A, { detail: 'detailed' }) ?? '';
    expect(d).toContain('A round room with a brass lamp in the middle. Maps cover the walls. A ladder leads up.');
    expect(d).toContain('Area: Harbour Light.');
    expect(d).toContain('The Stairs, S T, to Lower Deck');
    expect(d).toContain('a ship model, unmanned');
  });
  test('people beyond the limit are counted; description sentences are configurable', () => {
    const many = ['-----< (#9) >-----', 'Crowd Hall', '', 'Contents:', 'A (Asleep)', 'B (Asleep)', 'C (Asleep)', 'D (Asleep)', 'E (Asleep)', 'F (Asleep)', 'Exits:', 'north <N>'];
    expect(first(many, { maxPeople: 2 })).toContain('Here: A, B and 4 more; all asleep.');
    expect(first(LAYOUT_A, { descriptionSentences: 3, detail: 'brief' })).toContain('A ladder leads up. Here');
    expect(first(LAYOUT_A, { descriptionSentences: 3, detail: 'brief' })).not.toContain('Description continues');
  });
  test('the header words and the layout are options', () => {
    const lines = ['-----< (#3) >-----', 'Hut', 'Look around:', 'a bowl', 'Ways:', '<D>  Door - Outside'];
    expect(first(lines)).not.toContain('Here:'); // not a room by the default words: Tier 0 only
    expect(first(lines, { contentsWords: 'Look around', exitsWords: 'Ways', template: '{exits} {here} {name}' })).toBe('Exits, 1: D. Here: a bowl. Hut.');
  });
  test('an own start pattern starts a block', () => {
    const lines = ['@@ Boat deck @@', 'Contents:', 'a rope', 'Exits: aft'];
    expect(first(lines)).not.toContain('Here:');
    expect(first(lines, { startPatterns: '^@@ ' })).toBe('Boat deck. Here: a rope. Exits, 1: aft.');
  });
  test('a partial block falls back to the Tier 0 output, line by line', () => {
    const lines = ['-----< (#412RU) >-----', 'The Lantern Room', 'A round room.'];
    expect(speechOf(lines, room())).toEqual(['(#412RU)', 'The Lantern Room', 'A round room.'].map((x, i) => (i === 0 ? speechOf([lines[0]], { tier0: true })[0] : x)));
  });
  test('a block that is cut in the contents still gets a summary of what there is', () => {
    const t = first(LAYOUT_A.slice(0, 9));
    expect(t).toContain('Here: Alma, Ben');
    expect(t).not.toContain('Exits');
  });
  test('lines after the exits are not part of the room', () => {
    const out = speechOf([...LAYOUT_B, 'Cora waves.'], room());
    expect(out[out.length - 1]).toBe('Cora waves.');
    expect(out[0]).toContain('Exits, 2');
  });
  test('a long block of unrelated text after a banner is released as it is', () => {
    const lines = ['=== Notes ===', ...Array.from({ length: 30 }, (_, i) => `note number ${i}`)];
    const out = speechOf(lines, room());
    expect(out.every((x) => x !== null)).toBe(true);
  });
  test('off: nothing is summarised', () => {
    const out = speechOf(LAYOUT_A, { tier0: true });
    expect(out.filter((x) => x !== null).length).toBeGreaterThan(8);
  });
  test('review text keeps every line (the summary is speech only)', () => {
    const f = createSpeechFilter({ tier0: true, tier2: { room: {} }, clock: fakeClock().now });
    const outs = [...LAYOUT_B.flatMap((l) => f.push(l)), ...f.flush()];
    expect(outs.map((o) => o.review).join('|')).toContain('Cora (Idle)');
    expect(outs[0].block?.kind).toBe('room');
  });
  test('held for the block to arrive, then released by the clock', () => {
    const c = fakeClock();
    const f = createSpeechFilter({ tier0: true, tier2: { room: { holdMs: 500 } }, clock: c.now });
    const got: (string | null)[] = [];
    for (const l of LAYOUT_A.slice(0, 8)) {
      got.push(...f.push(l).map((o) => o.speech));
      c.advance(40);
    }
    expect(got).toEqual([]); // 8 lines in 320 ms: still being held
    c.advance(400);
    expect(f.tick().length).toBe(8);
    expect(f.held).toBe(0);
  });
});

describe('T1-11 same block again', () => {
  test('an identical room look is "Room unchanged."; a different one is read', () => {
    const o = room({}, { tier1: { blockRepeats: true } });
    const out = speechOf([...LAYOUT_B, ...LAYOUT_B, ...LAYOUT_B.map((l) => l.replace('Cora (Idle)', 'Cora (Asleep)'))], o);
    const n = LAYOUT_B.length;
    expect(out[0]).toContain('Here: Cora, idle');
    expect(out[n]).toBe('Room unchanged.');
    expect(out.slice(n + 1, 2 * n).every((x) => x === null)).toBe(true);
    expect(out[2 * n]).toContain('Cora, asleep');
  });
  test('whitespace differences do not matter, other kinds say "Same as before."', () => {
    const o = { tier1: { tables: true, blockRepeats: true } };
    const t = ['Item    Qty', 'Sword    12', 'Shield    7'];
    const out = speechOf([...t, 'x', ...t.map((l) => l.replace(/ {4}/, '      ')), 'y'], o);
    expect(out.filter((x) => x === 'Same as before.').length).toBe(1);
  });
  test('off by default', () => {
    const out = speechOf([...LAYOUT_B, ...LAYOUT_B], room());
    expect(out.includes('Room unchanged.')).toBe(false);
  });
});

describe('the manager entries', () => {
  test('T2-3 and T1-11 are in the catalogue with an example that the filter reproduces', () => {
    for (const id of ['T2-3', 'T1-11']) {
      const r = BUILTIN_RULES.find((x) => x.id === id);
      expect(r, id).toBeTruthy();
      const o = id === 'T2-3' ? room() : { tier1: { tables: true, blockRepeats: true } };
      expect(speechOf(r!.example.before, o)).toEqual(r!.example.after);
    }
  });
});
