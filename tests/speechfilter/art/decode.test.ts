// T2-8 in the filter: decoded lettering, names from the neighbouring line, the plain summary as the fallback, and the cost.
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import { artFontsLoaded, explain, loadArtFonts, setArtFonts } from '../../../src/a11y/speechfilter';
import { DECODER_STATS } from '../../../src/a11y/speechfilter/figlet';
import { artNameOf, properName } from '../../../src/a11y/speechfilter/artname';
import { analyzeLine } from '../../../src/a11y/speechfilter/line';
import { resolve } from '../../../src/a11y/speechfilter/options';
import { builtinRule } from '../../../src/a11y/filter/catalog';
import { filterOptions, useFilters } from '../../../src/a11y/filter/settings';
import { createSpeechFilter } from '../../../src/a11y/speechfilter';
import { runLines, speechOf } from '../helpers';
import { banner } from './figgen';
import * as S from './samples';

const DECODE = { tier2: { map: true, artDecode: true } } as const;
const PLAIN = { tier2: { map: true } } as const;

beforeAll(async () => {
  await loadArtFonts();
});
afterEach(async () => {
  await loadArtFonts();
});

const demo = banner('DEMO', 'Standard');
const unknown = banner('DEMO', 'Isometric1'); // not a bundled font: cannot be decoded

describe('decoded lettering', () => {
  test('is off by default: the plain summary', () => {
    expect(speechOf(demo, PLAIN)[0]).toBe('art, 5 lines, review to read');
    expect(speechOf(demo, { tier2: { artDecode: false, map: true } })[0]).toBe('art, 5 lines, review to read');
  });
  test('says the word, keeps the block verbatim in the review view', () => {
    const o = runLines(demo, DECODE);
    expect(o[0].speech).toBe('Art: DEMO, 5 lines, review to read');
    expect(o.slice(1).every((x) => x.speech === null)).toBe(true);
    expect(o.map((x) => x.review)).toEqual(demo.map((l) => l.trimEnd()));
    expect(o.map((x) => x.raw)).toEqual(demo);
  });
  test('explain says which font and how sure', () => {
    const o = runLines(demo, DECODE)[0];
    expect(o.changes.map((c) => c.rule)).toEqual(['T2-8']);
    expect(o.changes[0].reason).toBe('ASCII art, decoded with font Standard (confidence 1)');
    expect(explain(o)).toContain('decoded with font Standard (confidence 1)');
  });
  test('works in a stream with the lines around it, and with colour', () => {
    const lines = ['Welcome to... Nowhere', ...demo.map((l) => `\u001b[1;35m${l}\u001b[0m`), 'Running DemoServer 1.0', '-----------------------'];
    const sp = speechOf(lines, DECODE);
    expect(sp[0]).toBe('Welcome to... Nowhere');
    expect(sp[1]).toBe('Art: DEMO, 5 lines, review to read');
    expect(sp[6]).toBe('Running DemoServer 1.0');
    expect(sp[7]).toBeNull();
  });
  test('the rule id switches it on, and implies the art detector', () => {
    expect(speechOf(demo, { enabled: { 'T2-8': true } })[0]).toBe('Art: DEMO, 5 lines, review to read');
    expect(speechOf(demo, { ...DECODE, enabled: { 'T2-8': false } })[0]).toBe('art, 5 lines, review to read');
    expect(String(speechOf(demo, { ...DECODE, enabled: { 'T2-2': false } })[0])).not.toMatch(/lines, review/);
  });
  test('an unknown font gets the plain summary, never a guess', () => {
    expect(speechOf(unknown, DECODE)[0]).toBe('art, 11 lines, review to read');
  });
  test('a hand drawn logo gets the plain summary', () => {
    expect(speechOf(S.LOGO, DECODE)[0]).toBe('art, 7 lines, review to read');
  });
  test('a map is never read as lettering', () => {
    expect(speechOf(S.ROOM_MAP, DECODE)[0]).toBe('map, 5 lines, review to read');
  });
  test('before the font data has loaded, the plain summary is used (and the load starts)', async () => {
    setArtFonts(null);
    expect(artFontsLoaded()).toBeNull();
    expect(speechOf(demo, DECODE)[0]).toBe('art, 5 lines, review to read');
    await loadArtFonts();
    expect(artFontsLoaded()).not.toBeNull();
    expect(speechOf(demo, DECODE)[0]).toBe('Art: DEMO, 5 lines, review to read');
  });
});

describe('a name next to the art', () => {
  test('Welcome to... before the art', () => {
    const sp = speechOf(['Welcome to... Dark Tower - tower.example.invalid 4000', ...unknown], DECODE);
    expect(sp[0]).toBe('Welcome to... Dark Tower - tower.example.invalid 4000');
    expect(sp[1]).toBe('Art: Dark Tower, 11 lines, review to read');
  });
  test('You are in ... before the art', () => {
    expect(speechOf(['You are in The Old Keep.', ...unknown], DECODE)[1]).toBe('Art: The Old Keep, 11 lines, review to read');
  });
  test('the name after the art, and a framed title', () => {
    expect(speechOf([...unknown, 'Welcome to Iron Harbor'], DECODE)[0]).toBe('Art: Iron Harbor, 11 lines, review to read');
    expect(speechOf(['=====< Grey Moor >=====', ...unknown], DECODE)[1]).toBe('Art: Grey Moor, 11 lines, review to read');
  });
  test('stars between letters', () => {
    expect(speechOf(['Welcome to... D*E*M*O - demo.example.invalid 4201', ...unknown], DECODE)[1]).toBe('Art: DEMO, 11 lines, review to read');
  });
  test('the decoded word wins over a name', () => {
    expect(speechOf(['Welcome to... Dark Tower', ...demo], DECODE)[1]).toBe('Art: DEMO, 5 lines, review to read');
  });
  test('a name needs the option; without it the art is just summarised', () => {
    expect(speechOf(['Welcome to... Dark Tower', ...unknown], PLAIN)[1]).toBe('art, 11 lines, review to read');
  });
  test('conservative: sentences, lowercase, long or digit-heavy text is not a name', () => {
    for (const t of [
      'Welcome to the jungle',
      'Welcome to... a land of many things and troubles',
      'You are in a dark room',
      'You are in the middle of a vast cavern, and it is cold.',
      'Welcome to 4000 4001',
      'Welcome to... mush.example.invalid 4201',
      'Press any key to continue',
      'Welcome!',
      'Some Title Line',
    ]) {
      expect(speechOf([t, ...unknown], DECODE)[1], t).toBe('art, 11 lines, review to read');
    }
  });
  test('the name function', () => {
    expect(properName('Dark Tower')).toBe('Dark Tower');
    expect(properName('Hall of the Wind')).toBe('Hall of the Wind');
    expect(properName('the keep')).toBeNull();
    expect(properName('One Two Three Four Five')).toBeNull();
    expect(properName('X')).toBeNull();
    expect(properName('Dark Tower, a mud')).toBeNull();
    const cfg = resolve(PLAIN);
    const r = (t: string) => analyzeLine({ text: t }, cfg, []);
    expect(artNameOf(r('Welcome to... Dark Tower'))).toBe('Dark Tower');
    expect(artNameOf(r('A line of prose about nothing'))).toBeNull();
    expect(artNameOf(null)).toBeNull();
  });
});

describe('the rule in the Accessibility manager list', () => {
  test('is an advanced rule with its explanation and a before and after example', () => {
    const r = builtinRule('T2-8')!;
    expect(r.group).toBe('advanced');
    expect(r.title).toBe('ASCII art lettering');
    expect(r.explain.length).toBeGreaterThan(40);
    expect(r.example.before.length).toBe(5);
    expect(r.example.after[0]).toBe('Art: DEMO, 5 lines, review to read');
  });
  test('is off in the recommended mode and works once the player turns it on', () => {
    const p = useFilters.getState();
    expect(filterOptions(p).enabled?.['T2-8']).toBe(false);
    const on = filterOptions({ ...p, mode: 'custom', enabled: { 'T2-2': true, 'T2-8': true } });
    expect(on.enabled?.['T2-8']).toBe(true);
    const f = createSpeechFilter(on);
    const out = [...demo.flatMap((l) => f.push(l)), ...f.flush()];
    expect(out[0].speech).toBe('Art: DEMO, 5 lines, review to read');
  });
});

describe('cost', () => {
  const N = 20_000;
  const prose = Array.from({ length: N }, (_x, i) => `Aria says, "Line number ${i} of an ordinary conversation, nothing to see here."`);
  function ms(lines: string[], options: Parameters<typeof runLines>[1]): number {
    const t0 = performance.now();
    runLines(lines, options);
    return performance.now() - t0;
  }
  test('the decoder only runs on blocks the detector flagged', () => {
    const calls = DECODER_STATS.calls;
    runLines([...prose.slice(0, 500), ...S.TABLE_NUMBERS, ...S.WHO, ...S.PROSE, ...S.DIVIDERS, ...S.ROOM_MAP, ...S.BOX, ...S.BULLETS], DECODE);
    expect(DECODER_STATS.calls).toBe(calls); // nothing here is lettering
    runLines([...prose.slice(0, 50), ...demo, ...prose.slice(0, 50)], DECODE);
    expect(DECODER_STATS.calls).toBe(calls + 1);
  });
  test('prose lines are not slower with the art detector on', () => {
    ms(prose.slice(0, 3000), PLAIN); // warm up
    const off = Math.min(ms(prose, {}), ms(prose, {}));
    const on = Math.min(ms(prose, PLAIN), ms(prose, PLAIN));
    const dec = Math.min(ms(prose, DECODE), ms(prose, DECODE));
    console.log(`art detector, ${N} prose lines: off ${off.toFixed(0)} ms, art on ${on.toFixed(0)} ms, art + decoding on ${dec.toFixed(0)} ms`);
    // generous: the detector is one pass over a line that is already being cleaned
    expect(on).toBeLessThan(off * 2 + 150);
    expect(dec).toBeLessThan(off * 2 + 150);
  });
});
