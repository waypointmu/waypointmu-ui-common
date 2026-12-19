/* eslint-disable no-control-regex -- the private marker \u0001 is deliberate */
/** Tier 1 line rules (those that need one line only). Table, repeat and numbered-list rules are block rules, see blocks.ts and stream.ts. */
import { nameEmoticons, nameSymbols } from './emoji';
import type { Tier1Flags } from './types';
import type { Step, Use } from './tier0';

// ---------------------------------------------------------------- T1-6 counted number list

const RANGE =
  /^([^\d]{0,40}?)(\d{1,6}) ([A-Za-z][A-Za-z'-]*(?: [A-Za-z][A-Za-z'-]*)?)\s*[:\u2013-]?\s+(\d{1,6}(?:(?:\s*,\s*|\s+)\d{1,6}){2,}(?:(?:\s*,\s*|\s+)(?:\.\.\.|\u2026)(?:\s*,\s*|\s+)\d{1,6})?)\s*\.?$/;

function rangeList(s: string): string {
  if (s.length > 600 || !/\d, ?\d|\d \d/.test(s)) return s;
  const m = RANGE.exec(s);
  if (!m) return s;
  const n = Number(m[2]);
  const toks = m[4].split(/[\s,]+/);
  const gap = toks.findIndex((t) => t === '...' || t === '\u2026');
  const nums = toks.filter((t) => /^\d+$/.test(t)).map(Number);
  const head = gap < 0 ? nums : nums.slice(0, gap);
  if (gap < 0 && nums.length < 4) return s;
  if (head.length < 3) return s;
  for (let i = 1; i < head.length; i++) if (head[i] !== head[i - 1] + 1) return s;
  const first = head[0];
  const last = gap < 0 ? head[head.length - 1] : nums[nums.length - 1];
  if (gap >= 0 && last <= head[head.length - 1]) return s;
  if (last - first + 1 !== n) return s;
  return `${m[1]}${n} ${m[3]} (${first} to ${last})`;
}

// ---------------------------------------------------------------- T1-3 bars

const FILL = '#=*>|+\u2588\u2593\u2592\u2589\u258a\u258b\u258c\u258d\u258e\u258f\u25a0\u25ae\u25ac';
const EMPTY = '-._ \u2591\u25a1\u25af\u25ab\u25ad\u00b7:';
const BAR_BRACKET = new RegExp(`(\\s?)[\\[(]([${FILL.replace(/[\\\]^-]/g, '\\$&')}${EMPTY.replace(/[\\\]^-]/g, '\\$&')}]{5,60})[\\])]`, 'g');
const BAR_BLOCKS = /(\s?)([\u2588\u2593\u2592\u2589\u258a\u258b\u258c\u258d\u258e\u258f\u25a0\u25ae\u25ac]+)([\u2591\u25a1\u25af\u25ab\u25ad]*)/g;

function percentOf(fill: number, total: number): number {
  return Math.round((100 * fill) / total);
}

function bars(s: string): string {
  if (!/[[(\u2588-\u258f\u25a0\u25ab-\u25af\u2591-\u2593]/.test(s)) return s;
  const adjacent = (before: string, after: string): boolean => /^\s*\d{1,3}\s*%/.test(after) || /\d{1,3}\s*%\s*$/.test(before);
  const withLabel = (before: string): boolean => /[\p{L}\p{N}]\s*:?\s*$/u.test(before);
  let t = s.replace(BAR_BRACKET, (m: string, lead: string, c: string, off: number, str: string) => {
    let fill = 0;
    let k = 0;
    while (k < c.length && FILL.includes(c[k])) {
      fill++;
      k++;
    }
    const rest = c.slice(k);
    if (fill === 0 || [...rest].some((ch) => !EMPTY.includes(ch))) return m;
    if (c.indexOf('>') >= 0 && c.indexOf('>') !== fill - 1) return m; // '>' is only a tip
    const before = str.slice(0, off);
    if (rest === '' && !withLabel(before)) return m;
    if (adjacent(before, str.slice(off + m.length))) return '';
    return `${lead}${percentOf(fill, c.length)} percent`;
  });
  t = t.replace(BAR_BLOCKS, (m: string, lead: string, f: string, e: string, off: number, str: string) => {
    const total = f.length + e.length;
    const before = str.slice(0, off);
    if (total < 4 || (e.length === 0 && (f.length < 6 || !withLabel(before)))) return m;
    if (adjacent(before, str.slice(off + m.length))) return '';
    return `${lead}${percentOf(f.length, total)} percent`;
  });
  return t;
}

// ---------------------------------------------------------------- T1-10 alternating rulers

const MARK = '\u0001';
function rulers(s: string): string {
  if (!/[=\-*~#_+.^]{6}/.test(s)) return s;
  const t = s.replace(/[=\-*~#_+.^]{6,}/g, (m) => {
    if (/^(.)\1+$/.test(m)) return m; // identical runs are T0-2's
    for (const p of [2, 3]) {
      let ok = true;
      for (let i = p; i < m.length && ok; i++) ok = m[i] === m[i - p];
      if (ok) return MARK;
    }
    return m;
  });
  if (t === s) return s;
  const parts = t.split(/\s*\u0001[\s\u0001]*/).filter((x) => x.trim() !== '');
  let res = '';
  for (const p of parts) res = res === '' ? p : res + (/[,;:]$/.test(res) || /^[,;:.!?)]/.test(p) ? ' ' : ', ') + p;
  return res;
}

/** The info-preserving line rules that run before the structure rules of Tier 0 (they would otherwise be destroyed by them). */
export function tier1Pre(plain: string, f: Tier1Flags, isOn: Use, steps: Step[]): string {
  let s = plain;
  const step = (id: string, on: boolean, fn: (x: string) => string): void => {
    if (!on || !isOn(id)) return;
    const r = fn(s);
    if (r !== s) {
      steps.push({ rule: id, before: s, after: r });
      s = r;
    }
  };
  step('T1-6', f.rangeLists, rangeList);
  step('T1-3', f.bars, bars);
  step('T1-10', f.rulers, rulers);
  return s;
}

// ---------------------------------------------------------------- speech only: T1-7, T1-8, T1-9

const ARROW_TO = /(^|\s)(?:->|-->|=>|==>|\u2192|\u279c|\u2794|\u27a1|\u21d2|\u27f6)(?=\s|$)/g;
const ARROW_FROM = /(^|\s)(?:<-|<--|\u2190|\u2b05|\u21d0)(?=\s|$)/g;
const ARROW_UP = /(^|\s)\u2191(?=\s|$)/g;
const ARROW_DOWN = /(^|\s)\u2193(?=\s|$)/g;
const BULLET = /^(?:[*\u2022\u25cf\u25aa\u25e6\u2023\u00b7]\s+(?=\S)|[-\u2013\u2014]\s+(?=[^\s\d]))/;

function arrows(s: string): string {
  let t = s;
  if (/[<=>-]/.test(t) || /[\u2190-\u21ff\u27a1\u2b05\u279c\u2794\u27f6]/.test(t)) {
    t = t.replace(ARROW_TO, '$1to').replace(ARROW_FROM, '$1from').replace(ARROW_UP, '$1up').replace(ARROW_DOWN, '$1down');
  }
  return t.replace(BULLET, '');
}

const DIRS: Readonly<Record<string, string>> = {
  n: 'north',
  s: 'south',
  e: 'east',
  w: 'west',
  ne: 'northeast',
  nw: 'northwest',
  se: 'southeast',
  sw: 'southwest',
  u: 'up',
  d: 'down',
};
const FULL_DIRS = new Set(['north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest', 'up', 'down', 'in', 'out']);
const EXITS = /^\[?\s*((?:obvious\s+)?exits?)\s*[:-]?\s*(.+?)\s*\]?\s*\.?$/i;

function exits(s: string): string {
  if (s.length > 200 || !/exit/i.test(s)) return s;
  const m = EXITS.exec(s);
  if (!m) return s;
  const toks = m[2].split(/[\s,;|/]+/).filter((x) => x !== '');
  let abbreviated = 0;
  const out: string[] = [];
  for (const raw of toks) {
    const k = raw.toLowerCase().replace(/^[<([]|[>)\]]$/g, '');
    if (k in DIRS) {
      abbreviated++;
      out.push(DIRS[k]);
    } else if (FULL_DIRS.has(k)) out.push(k);
    else return s;
  }
  if (abbreviated === 0 || out.length === 0) return s;
  return `${m[1]}: ${out.join(', ')}`;
}

/** The speech-only rules: the review view keeps the original form. */
export function tier1Speech(base: string, f: Tier1Flags, isOn: Use, steps: Step[]): string {
  let s = base;
  const step = (id: string, on: boolean, fn: (x: string) => string): void => {
    if (!on || !isOn(id)) return;
    const r = fn(s);
    if (r !== s) {
      steps.push({ rule: id, before: s, after: r });
      s = r;
    }
  };
  step('T1-9', f.exits, exits);
  step('T1-8', f.arrows, arrows);
  step('T1-7', f.emoji, (x) => nameEmoticons(nameSymbols(x)));
  return s;
}
