/* eslint-disable no-control-regex, no-misleading-character-class -- this file is about control and format characters, on purpose */
/**
 * Tier 0: remove only unambiguous decoration. Pure functions on strings.
 *
 * Invariant (tested): no letter or digit of the input is dropped, except inside decoration that is by definition not text:
 * terminal control sequences, backspace overstrikes, markup tags, and SGR leftovers such as "[0m". Words in banner titles stay.
 */
import { BAR_CLASS, HAS_RUN_ASCII, HAS_RUN_BAR, RUN_ASCII, RUN_BAR, VBAR_EDGE, VBAR_RE, VBAR_SPACED, VBAR_SPLIT_CAPTURE, isBarCode, isDc } from './chars';

export interface Step {
  rule: string;
  before: string;
  after: string;
}

/** Is a built-in rule switched on? */
export type Use = (id: string) => boolean;
export const ALL_ON: Use = () => true;

export type SilentKind = 'blank' | 'divider' | 'spinner';

// ---------------------------------------------------------------- T0-0 control characters

const ESC_SEQ = /\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|[PX^_][^\u001b]*(?:\u001b\\)?|[()][0-2AB]|[@-Z\\-_])/g;
const SGR_LEFTOVER = /\[\d{1,3}(?:;\d{1,3}){0,6}m(?!\])/g;
const CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

function applyBackspaces(s: string): string {
  if (!s.includes('\b')) return s;
  const out: string[] = [];
  for (const ch of s) {
    if (ch === '\b') out.pop();
    else out.push(ch);
  }
  return out.join('');
}

/** The line with terminal control sequences, bell, backspace overstrikes and other control characters removed. Tabs stay. */
export function cleanControl(s: string): string {
  let t = s;
  if (t.includes('\u001b')) t = t.replace(ESC_SEQ, '');
  if (t.includes('[') && t.includes('m')) t = t.replace(SGR_LEFTOVER, '');
  t = applyBackspaces(t);
  t = t.replace(/[\n\u2028\u2029]/g, ' ').replace(/\r/g, '');
  return t.replace(CONTROLS, '');
}

/** Fallback form: control characters out, nothing else touched (tabs and runs of spaces become single spaces). */
export function controlsOnly(s: string): string {
  return cleanControl(s).replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------- T0-8 invisible characters

const INVISIBLE = /[\u00ad\u034f\u061c\u180b-\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufe00-\ufe0f\ufeff\ufff9-\ufffb\u{e0000}-\u{e007f}\u{e0100}-\u{e01ef}]/gu;
const JOINERS = /[\u200c\u200d]/g;
const ODD_SPACES = /[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g;
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
const PICTO = /\p{Extended_Pictographic}/u;
const LETTER = /\p{L}/u;

function removeInvisible(s: string): string {
  let t = s.replace(INVISIBLE, '').replace(ODD_SPACES, ' ');
  if (/[\ud800-\udfff]/.test(t)) t = t.replace(LONE_SURROGATE, '');
  if (t.includes('\u200c') || t.includes('\u200d')) {
    t = t.replace(JOINERS, (m, off: number, str: string) => {
      const prev = Array.from(str.slice(Math.max(0, off - 2), off)).pop() ?? '';
      const nextCp = str.codePointAt(off + 1);
      const next = nextCp === undefined ? '' : String.fromCodePoint(nextCp);
      if (m === '\u200d') return PICTO.test(prev) && PICTO.test(next) ? m : ''; // keeps emoji sequences whole
      // a zero width non-joiner is part of the spelling in Persian, Indic scripts and others
      return LETTER.test(prev) && LETTER.test(next) && (prev.codePointAt(0) ?? 0) >= 0x600 && (next.codePointAt(0) ?? 0) >= 0x600 ? m : '';
    });
  }
  return t;
}

// ---------------------------------------------------------------- T0-10 markup leftovers

const BLOCK_TAGS = new Set(['br', 'p', 'hr', 'li', 'ul', 'ol', 'dl', 'dt', 'dd', 'center', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'body', 'html', 'head', 'title', 'frame']);
const TAG_NAMES =
  'samp|a|b|i|u|s|em|strong|tt|code|pre|font|color|colour|high|nobr|small|big|span|p|br|hr|h[1-6]|ul|ol|li|dl|dt|dd|send|version|support|body|html|head|title|center|blockquote|xch_page|xch_pane|image|img|sound|music|expire|var|v|gauge|stat|frame|dest|filter|body|!--';
const MARKUP = new RegExp(`</?(${TAG_NAMES})(?:\\s[^<>\\n]{0,160})?/?>`, 'gi');

function removeMarkup(s: string): string {
  if (!s.includes('<')) return s;
  return s.replace(MARKUP, (_m, name: string) => (BLOCK_TAGS.has(name.toLowerCase()) ? ' ' : ''));
}

/** T0-0, T0-8, T0-10 in order: what is left is the line as a person would read it, before any structure rule. */
export function plainText(raw: string, isOn: Use, steps: Step[]): string {
  let s = raw;
  const step = (id: string, fn: (x: string) => string): void => {
    if (!isOn(id)) return;
    const r = fn(s);
    if (r !== s) {
      steps.push({ rule: id, before: s, after: r });
      s = r;
    }
  };
  step('T0-0', cleanControl);
  step('T0-8', removeInvisible);
  step('T0-10', removeMarkup);
  return s;
}

// ---------------------------------------------------------------- structure

const BAR_GROUP = new RegExp(`[\\[(][ =\\-*~#_+.^<>/\\\\|${BAR_CLASS}]*[\\])]`, 'g');
const MIXED_BAR = new RegExp(`[${BAR_CLASS}]`);

/** A line that is only decoration: what kind of silence is it? */
export function dividerKind(t: string): { id: string; kind: SilentKind } | null {
  if (t === '') return null;
  if (t.length <= 2 && /^[|/\\-]+$/.test(t)) return { id: 'T0-9', kind: 'spinner' };
  if (/^\.{1,3}$/.test(t)) return { id: 'T0-9', kind: 'spinner' };
  let n = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    if (c === 32 || c === 9) continue;
    if (!isDc(c) && !VBAR_RE.test(t[i])) return null;
    n++;
  }
  if (n < 3) return null;
  if (/^\.[. ]*$/.test(t) && n < 4) return null;
  return { id: /[+|\u00a6\u250c-\u254b\u2554-\u256c]/.test(t) ? 'T0-6' : 'T0-1', kind: 'divider' };
}

function stripBorders(s: string): string {
  if (!VBAR_RE.test(s)) return s;
  const edge = VBAR_EDGE.test(s);
  let spaced = 0;
  if (!edge) for (const _m of s.matchAll(VBAR_SPACED)) spaced++;
  if (!edge && spaced < 2) return s;
  // pieces alternate: cell, separator (bars with the space around them), cell, ...
  const pieces = s.split(VBAR_SPLIT_CAPTURE);
  let out = '';
  let gap = 0; // characters of the input between the last kept cell and the next one
  for (let i = 0; i < pieces.length; i++) {
    const text = pieces[i];
    if (i % 2 === 1) {
      gap += text.length;
      continue;
    }
    const cell = text.trim();
    gap += text.length - cell.length;
    if (cell === '') continue;
    // never longer than the input: a separator of one character becomes one space, anything longer a comma and a space
    out = out === '' ? cell : out + (gap >= 2 ? ', ' : ' ') + cell;
    gap = 0;
  }
  return out;
}

function frameCh(c: number): boolean {
  return c === 32 || c === 9 || isDc(c) || c === 0x5b || c === 0x5d || c === 0x28 || c === 0x29 || c === 0x7b || c === 0x7d || c === 0xab || c === 0xbb;
}

/** The strongest evidence of a frame in `part`: longest identical ASCII run (dots counted apart) and longest run of box characters. */
function frameEvidence(part: string): { run: number; dots: number; box: number } {
  let run = 0;
  let dots = 0;
  let box = 0;
  let i = 0;
  while (i < part.length) {
    const c = part.charCodeAt(i);
    let j = i + 1;
    if (isBarCode(c)) {
      while (j < part.length && isBarCode(part.charCodeAt(j))) j++;
      box = Math.max(box, j - i);
    } else if (isDc(c)) {
      while (j < part.length && part.charCodeAt(j) === c) j++;
      if (c === 0x2e) dots = Math.max(dots, j - i);
      else run = Math.max(run, j - i);
    }
    i = j;
  }
  return { run, dots, box };
}

/** Border or banner frame around a title. Returns the text and which rule did it. */
function stripFrame(s: string): { text: string; id: 'T0-3' | 'T0-4' } | null {
  const padded = /^([*#])\1?[ \t]{2,}(\S(?:.*\S)?)[ \t]{2,}\1\1?$/.exec(s);
  if (padded) return { text: padded[2], id: 'T0-3' };
  const n = s.length;
  let i = 0;
  while (i < n && frameCh(s.charCodeAt(i))) i++;
  let j = n;
  while (j > i && frameCh(s.charCodeAt(j - 1))) j--;
  if (i === 0 && j === n) return null;
  const lead = frameEvidence(s.slice(0, i));
  const trail = frameEvidence(s.slice(j));
  const two = (e: { run: number; dots: number; box: number }): boolean => e.run >= 3 || e.dots >= 4 || e.box >= 2;
  const one = (e: { run: number; dots: number; box: number }): boolean => e.run >= 4 || e.dots >= 4 || e.box >= 3;
  const inner = s.slice(i, j).trim();
  if (i > 0 && j < n && two(lead) && two(trail)) return { text: inner, id: 'T0-4' };
  if ((i > 0 && one(lead)) || (j < n && one(trail))) {
    // only the side that is a frame is removed
    const a = i > 0 && one(lead) ? i : 0;
    const b = j < n && one(trail) ? j : n;
    return { text: s.slice(a, b).trim(), id: 'T0-3' };
  }
  return null;
}

function joinPieces(parts: string[]): string {
  let res = '';
  for (const p of parts) {
    if (p.trim() === '') continue;
    if (res === '') res = p;
    else res += (/[,;:]$/.test(res) || /^[,;:.!?)]/.test(p) ? ' ' : ', ') + p;
  }
  return res;
}

const MARK = '\u0001';
function stripRuns(s: string): string {
  if (!HAS_RUN_ASCII.test(s) && !HAS_RUN_BAR.test(s)) return s;
  let t = s.replace(BAR_GROUP, (m) => (HAS_RUN_ASCII.test(m) || HAS_RUN_BAR.test(m) ? MARK : m));
  t = t.replace(RUN_ASCII, MARK).replace(RUN_BAR, MARK);
  return joinPieces(t.split(/\s*\u0001[\s\u0001]*/));
}

function alignGaps(s: string): string {
  const t = s.trim();
  if (!/\t| {2}/.test(t)) return t;
  const parts = t.split(/(\t+| {2,})/);
  // parts alternate: text, gap, text, gap, ...
  let wide = 0;
  let narrow = 0;
  for (let i = 1; i < parts.length; i += 2) {
    if (parts[i].includes('\t') || parts[i].length >= 3) wide++;
    else narrow++;
  }
  const alignment = wide >= 1 || narrow >= 3;
  let out = parts[0];
  for (let i = 1; i < parts.length; i += 2) {
    const next = parts[i + 1] ?? '';
    const sep = alignment && !/[,;:.!?]$/.test(out) && !/^[,;:.!?]/.test(next) ? ', ' : ' ';
    out += sep + next;
  }
  return out;
}

export interface Tier0Result {
  text: string;
  silent: SilentKind | null;
}

/** The structure rules (T0-1 .. T0-7, T0-9, T0-11) on text that has been through `plainText`. Steps are appended to `steps`. */
export function structure(plain: string, isOn: Use, steps: Step[]): Tier0Result {
  const t = plain.trim();
  if (t === '') {
    if (isOn('T0-11')) {
      if (plain !== '') steps.push({ rule: 'T0-11', before: plain, after: '' });
      return { text: '', silent: 'blank' };
    }
    return { text: plain, silent: null };
  }
  const div = dividerKind(t);
  if (div && isOn(div.id)) {
    steps.push({ rule: div.id, before: plain, after: '' });
    return { text: '', silent: div.kind };
  }
  let s = plain;
  for (let pass = 0; pass < 4; pass++) {
    const start = s;
    const step = (id: string, fn: (x: string) => string): void => {
      if (!isOn(id)) return;
      const r = fn(s);
      if (r !== s) {
        steps.push({ rule: id, before: s, after: r });
        s = r;
      }
    };
    step('T0-5', stripBorders);
    if (isOn('T0-3') || isOn('T0-4')) {
      const f = stripFrame(s);
      if (f && isOn(f.id) && f.text !== s) {
        steps.push({ rule: f.id, before: s, after: f.text });
        s = f.text;
      }
    }
    step('T0-2', stripRuns);
    step('T0-7', alignGaps);
    if (s === start) break;
  }
  if (s.trim() === '' && isOn('T0-1')) {
    if (steps.length === 0 || steps[steps.length - 1].after !== '') steps.push({ rule: 'T0-1', before: s, after: '' });
    return { text: '', silent: 'divider' };
  }
  // what is left may itself be a divider or a spinner frame (".|" became "."): the same rules, so a second pass changes nothing
  const left = dividerKind(s.trim());
  if (left && isOn(left.id)) {
    steps.push({ rule: left.id, before: s, after: '' });
    return { text: '', silent: left.kind };
  }
  return { text: s, silent: null };
}

/** Cheap test: the text is certainly unchanged by every Tier 0 rule (no regex runs). */
export function untouchedByTier0(s: string): boolean {
  const n = s.length;
  if (n === 0) return false;
  let prev = -1;
  let run = 0;
  let alnum = false;
  for (let i = 0; i < n; i++) {
    const c = s.charCodeAt(i);
    if (c < 32 || c === 127) return false;
    if (c === 32) {
      if (prev === 32 || i === 0 || i === n - 1) return false;
      run = 0;
    } else if (c < 128) {
      if (c === 60 || c === 124) return false; // '<' markup, '|' borders
      if (isDc(c)) {
        run = c === prev ? run + 1 : 1;
        if (run >= 3 && c !== 46) return false;
        if (run >= 4) return false;
      } else {
        run = 0;
        if ((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122)) alnum = true;
      }
    } else {
      if (c < 0xa0 || c === 0xad || (c >= 0x2000 && c <= 0x206f) || c === 0x3000 || c === 0xfeff || (c >= 0xfe00 && c <= 0xfe0f) || c >= 0xd800 || isBarCode(c)) return false;
      alnum = true;
      run = 0;
    }
    prev = c;
  }
  return alnum && !MIXED_BAR.test(s);
}
