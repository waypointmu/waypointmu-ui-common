/**
 * Accuracy measurement for the FIGlet decoder (dev tool, not part of the test run):
 *   npx vite-node tests/speechfilter/art/eval.ts [wordsPerFont] [fontFilter]
 * Prints the markdown tables of docs/ascii-art-decoding.md.
 */
import { decodeBlock, renderFiglet } from '../../../src/a11y/speechfilter/figlet';
import { rng } from '../helpers';
import { banner, figletFonts } from './figgen';
import { BUNDLED_FONTS } from './fontdata';

const N = Number(process.argv[2] ?? 200);
const ONLY = process.argv[3];
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const SYMBOLS = '.!?-&';

export function randomText(r: () => number): string {
  const len = 3 + Math.floor(r() * 10);
  let s = '';
  for (let i = 0; i < len; i++) {
    const k = r();
    if (k < 0.1 && i > 0 && i < len - 1 && s[s.length - 1] !== ' ') s += ' ';
    else if (k < 0.15 && i > 0) s += SYMBOLS[Math.floor(r() * SYMBOLS.length)];
    else s += ALPHA[Math.floor(r() * ALPHA.length)];
  }
  return s.trim();
}

const norm = (l: readonly string[]): string => l.map((x) => x.trimEnd()).join('\n').trim();

function ok(truth: string, got: { text: string; font: string } | null, lines: string[]): { strict: boolean; equiv: boolean; ci: boolean } {
  if (!got) return { strict: false, equiv: false, ci: false };
  const strict = got.text === truth;
  const f = BUNDLED_FONTS.find((x) => x.id === got.font)!;
  const equiv = strict || norm(renderFiglet(got.text, f)) === norm(lines);
  return { strict, equiv, ci: got.text.toLowerCase() === truth.toLowerCase() };
}

const rows: string[] = [];
let tStrict = 0, tEquiv = 0, tWrong = 0, tNull = 0, tAll = 0;
for (const font of BUNDLED_FONTS) {
  if ((ONLY && font.id !== ONLY) || N === 0) continue;
  const r = rng(font.id.length * 977 + 13);
  let strict = 0, equiv = 0, ci = 0, none = 0, wrong = 0, ms = 0;
  for (let i = 0; i < N; i++) {
    const text = randomText(r);
    const lines = banner(text, font.id);
    const t0 = performance.now();
    const got = decodeBlock(lines, BUNDLED_FONTS);
    ms += performance.now() - t0;
    const k = ok(text, got, lines);
    if (k.strict) strict++;
    if (k.equiv) equiv++;
    if (k.ci) ci++;
    if (process.env.VERBOSE && (!got || !k.equiv)) console.error('FAIL', font.id, JSON.stringify(text), JSON.stringify(got));
    if (!got) none++;
    else if (!k.equiv) wrong++;
  }
  tStrict += strict; tEquiv += equiv; tWrong += wrong; tNull += none; tAll += N;
  rows.push(`| ${font.id} | ${font.height} | ${(100 * strict / N).toFixed(1)}% | ${(100 * equiv / N).toFixed(1)}% | ${(100 * ci / N).toFixed(1)}% | ${none} | ${wrong} | ${(ms / N).toFixed(0)} |`);
  console.error(rows[rows.length - 1]);
}
if (N > 0) console.log('\n| font | height | exact | same picture | same word ignoring case | not decoded | wrong | ms per block |\n|---|---|---|---|---|---|---|---|');
if (N > 0) console.log(rows.join('\n'));
if (N > 0) console.log(`\nall fonts: exact ${(100 * tStrict / tAll).toFixed(2)}%, same picture ${(100 * tEquiv / tAll).toFixed(2)}%, not decoded ${tNull}, wrong ${tWrong}, of ${tAll}`);

// ---- false positives: lettering in fonts that are not bundled must not be decoded
if (!ONLY && N > 0) {
  const ids = new Set(BUNDLED_FONTS.map((f) => f.id));
  const others = figletFonts().filter((f) => !ids.has(f));
  let tried = 0, fp = 0;
  const examples: string[] = [];
  const r = rng(4242);
  for (const f of others) {
    for (let i = 0; i < 3; i++) {
      const text = randomText(r);
      let lines: string[];
      try {
        lines = banner(text, f);
      } catch { continue; }
      if (lines.length < 3 || lines.length > 16) continue;
      tried++;
      const got = decodeBlock(lines, BUNDLED_FONTS);
      if (got) {
        fp++;
        const same = ok(text, got, lines).equiv;
        examples.push(`${f}: "${text}" -> "${got.text}" (${got.font}, ${got.confidence}) ${same ? 'same picture' : 'WRONG'}`);
      }
    }
  }
  console.log(`\nunbundled fonts (${others.length} fonts, ${tried} blocks): decoded ${fp}`);
  for (const e of examples) console.log('  ' + e);
}

// ---- robustness: the same blocks with typical damage (ROBUST=n words per font)
const R = Number(process.env.ROBUST ?? 0);
if (R > 0) {
  const variants: [string, (l: string[], r: () => number) => string[]][] = [
    ['trailing spaces', (l) => l.map((x) => x + '   ')],
    ['ANSI colours (changing mid-row)', (l) => l.map((x) => `\u001b[1;31m${x.slice(0, 8)}\u001b[0;32m${x.slice(8)}\u001b[0m`)],
    ['extra blank lines around', (l) => ['', '', ...l, '', '']],
    ['indented', (l) => l.map((x) => '        ' + x)],
    ['one stray character', (l, r) => {
      const row = Math.floor(r() * l.length);
      const col = Math.floor(r() * Math.max(1, l[row].length));
      return l.map((x, i) => (i === row ? x.slice(0, col) + (x[col] === ' ' || x[col] === undefined ? '.' : 'x') + x.slice(col + 1) : x));
    }],
    ['three stray characters', (l, r) => {
      let out = l;
      for (let k = 0; k < 3; k++) {
        const row = Math.floor(r() * out.length);
        const col = Math.floor(r() * Math.max(1, out[row].length));
        out = out.map((x, i) => (i === row ? x.slice(0, col) + (x[col] === ' ' || x[col] === undefined ? '.' : 'x') + x.slice(col + 1) : x));
      }
      return out;
    }],
  ];
  console.log('\n| damage | decoded right | not decoded | wrong |\n|---|---|---|---|');
  for (const [name, fn] of variants) {
    let right = 0, none = 0, wrong = 0, all = 0;
    const r = rng(31337);
    for (const f of BUNDLED_FONTS) {
      for (let i = 0; i < R; i++) {
        const text = randomText(r);
        const lines = banner(text, f.id);
        const got = decodeBlock(fn(lines, r), BUNDLED_FONTS);
        all++;
        if (!got) none++;
        else if (ok(text, got, lines).equiv || got.text.toLowerCase() === text.toLowerCase()) right++;
        else {
          wrong++;
          if (process.env.VERBOSE) console.error('WRONG', name, f.id, JSON.stringify(text), JSON.stringify(got));
        }
      }
    }
    console.log(`| ${name} | ${(100 * right / all).toFixed(1)}% | ${(100 * none / all).toFixed(1)}% | ${wrong} |`);
  }
}
