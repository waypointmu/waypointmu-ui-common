/** Character classes. Everything here is precompiled once. */

/** ASCII characters that make dividers when repeated. Letters and digits are never in this set. */
const ASCII_DC = '=-*~#_+.^<>/\\|';

/** Box drawing and block elements, braille art, Unicode dashes and bars. */
export const BAR_CLASS = '\\u2500-\\u259f\\u2800-\\u28ff\\u2010-\\u2015\\u2212\\u2e3a\\u2e3b\\ufe58\\ufe63\\uff0d\\uff1d\\uff3f\\u2043';

export function isBarCode(c: number): boolean {
  return (
    (c >= 0x2500 && c <= 0x259f) ||
    (c >= 0x2800 && c <= 0x28ff) ||
    (c >= 0x2010 && c <= 0x2015) ||
    c === 0x2212 ||
    c === 0x2e3a ||
    c === 0x2e3b ||
    c === 0xfe58 ||
    c === 0xfe63 ||
    c === 0xff0d ||
    c === 0xff1d ||
    c === 0xff3f ||
    c === 0x2043
  );
}

const DC_TABLE = new Uint8Array(128);
for (const ch of ASCII_DC) DC_TABLE[ch.charCodeAt(0)] = 1;

/** A decoration character: the ASCII divider set or a bar/box/block character. */
export function isDc(c: number): boolean {
  return c < 128 ? DC_TABLE[c] === 1 : isBarCode(c);
}

/** Vertical borders: pipes and the box drawing verticals. */
export const VBAR_CLASS = '|\\u00a6\\u2502\\u2503\\u2551\\u254e\\u254f\\u2506\\u2507\\u250a\\u250b';
export const VBAR_RE = new RegExp(`[${VBAR_CLASS}]`);
export const VBAR_SPLIT_CAPTURE = new RegExp(`(\\s*[${VBAR_CLASS}]+\\s*)`);
export const VBAR_SPACED = new RegExp(`(?:^|\\s)[${VBAR_CLASS}](?=\\s|$)`, 'g');
export const VBAR_EDGE = new RegExp(`^\\s*[${VBAR_CLASS}]|[${VBAR_CLASS}]\\s*$`);

/** Four or more of one ASCII divider character. */
export const RUN_ASCII = /([=\-*~#_+.^<>/\\|])\1{3,}/g;
/** Four or more box, block, braille or dash characters, mixed or not. */
export const RUN_BAR = new RegExp(`[${BAR_CLASS}]{4,}`, 'g');
export const HAS_RUN_ASCII = /([=\-*~#_+.^<>/\\|])\1{3,}/;
export const HAS_RUN_BAR = new RegExp(`[${BAR_CLASS}]{4,}`);

const ALNUM = /[\p{L}\p{N}]/u;
export const hasAlnum = (s: string): boolean => ALNUM.test(s);

/** Counts of letters and digits, and of non-blank characters (by code point). */
export function counts(s: string): { alnum: number; nonBlank: number } {
  let alnum = 0;
  let nonBlank = 0;
  for (const ch of s) {
    if (/\s/u.test(ch)) continue;
    nonBlank++;
    if (ALNUM.test(ch)) alnum++;
  }
  return { alnum, nonBlank };
}

/** Letters and digits of a text, as a sorted array of code points (for multiset comparisons). */
export function alnumMultiset(s: string): string[] {
  const out: string[] = [];
  for (const ch of s) if (ALNUM.test(ch)) out.push(ch);
  return out.sort();
}

export const isSpaceCode = (c: number): boolean => c === 32 || c === 9;
