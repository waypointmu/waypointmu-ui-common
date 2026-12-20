/** The line-level pipeline: one line in, a LineResult out (no state, no blocks). */
import { hasAlnum } from './chars';
import { ruleInfo } from './catalogue';
import type { Resolved } from './options';
import { ALL_ON, controlsOnly, dividerKind, plainText, structure, untouchedByTier0 } from './tier0';
import type { SilentKind, Step } from './tier0';
import { tier1Pre, tier1Speech } from './tier1';
import { applyRules } from './userrules';
import type { CompiledRule } from './userrules';
import type { Change, FilterOutput, LineInput, Span } from './types';

export interface LineResult {
  input: LineInput;
  raw: string;
  /** control characters, invisible characters and markup removed: what user rules and the block detectors see */
  plain: string;
  /** the review form */
  review: string;
  speech: string | null;
  silent: SilentKind | null;
  steps: (Step & { reason?: string })[];
  sound?: string;
  category?: string;
  colourWord?: string;
  /** a user rule changed or silenced this line: blocks leave it alone */
  touched: boolean;
  cells: string[] | null;
  /** decoration-only line (divider, border) */
  sep: boolean;
  num: number | null;
  numText: string;
  art: boolean;
  errors?: string[];
}

const TIER0_ALWAYS = new Set(['T0-0', 'T0-11']);

export function makeIsOn(cfg: Resolved): (id: string) => boolean {
  const e = cfg.enabled;
  const t0 = cfg.tier0;
  return (id: string) => e[id] !== false && (t0 || TIER0_ALWAYS.has(id));
}

const NUMBERED = /^\s*(?:\[(\d{1,4})\]|\((\d{1,4})\)|(\d{1,4})[.):])\s+(\S.*)$/;
const VBAR_EDGE_OR_TWO = /^\s*[|\u00a6\u2502\u2503\u2551]|[|\u00a6\u2502\u2503\u2551]\s*$/;

/** Cells of a table row: split at pipes or at runs of two spaces/tabs; null when fewer than two non-empty cells. */
export function splitCells(plain: string): string[] | null {
  const t = plain.trim();
  if (t.length < 3 || t.length > 400) return null;
  let parts: string[] | null = null;
  if (VBAR_EDGE_OR_TWO.test(t) || (t.match(/\s[|\u00a6\u2502\u2503\u2551]\s/g)?.length ?? 0) >= 2) parts = t.split(/\s*[|\u00a6\u2502\u2503\u2551]+\s*/);
  else if (/\t| {2}/.test(t)) parts = t.split(/\t+| {2,}/);
  if (!parts) return null;
  const cells = parts.map((c) => c.trim()).filter((c) => c !== '');
  return cells.length >= 2 ? cells : null;
}

/**
 * Could this line be one row of a picture? One pass over the characters, no allocation. A picture row has almost no ordinary
 * tokens: words of two or more letters, plain numbers, and the one-letter words a, A and I. Everything else (runs of symbols, lone
 * letters in circles, rows of one digit repeated as in block lettering, mixed letter and digit lumps) counts as picture. A line is a
 * candidate when at most 30 percent of its visible characters sit in ordinary tokens.
 */
export function artFeatures(plain: string): boolean {
  const n = plain.length;
  if (n < 2 || n > 300) return false;
  ordinaryCount(plain);
  return ORD.nonBlank >= 2 && ORD.ordinary * 10 <= ORD.nonBlank * 3;
}

/** Results of the last `ordinaryCount` call (module scratch, so the per-line path allocates nothing). */
export const ORD = { nonBlank: 0, ordinary: 0 };

/** Visible characters of `plain`, and how many of them are in ordinary tokens (see `artFeatures`); the answer is left in `ORD`. */
export function ordinaryCount(plain: string): void {
  const n = plain.length;
  let nonBlank = 0;
  let ordinary = 0;
  let i = 0;
  while (i < n) {
    let c = plain.charCodeAt(i);
    if (c <= 32) {
      i++;
      continue;
    }
    const start = i;
    let letters = 0;
    let digits = 0;
    let sameDigit = true;
    let firstDigit = -1;
    let sameLetter = true;
    let firstLetter = -1;
    while (i < n && (c = plain.charCodeAt(i)) > 32) {
      if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) {
        letters++;
        if (firstLetter < 0) firstLetter = c | 32;
        else if ((c | 32) !== firstLetter) sameLetter = false;
      } else if (c >= 48 && c <= 57) {
        digits++;
        if (firstDigit < 0) firstDigit = c;
        else if (c !== firstDigit) sameDigit = false;
      } else if ((c >= 0xc0 && c < 0x2000) || (c >= 0x3000 && c < 0xd800)) {
        letters++; // accented letters, other scripts, CJK and Hangul are text
        sameLetter = false;
      }
      i++;
    }
    const len = i - start;
    nonBlank += len;
    const others = len - letters - digits;
    if (letters >= 2 && digits === 0) {
      // 'OO' or 'mmm' is a stroke of lettering, not a word
      if (others * 3 <= len && !(sameLetter && firstLetter >= 0)) ordinary += len;
    } else if (letters === 1 && digits === 0 && len <= 2) {
      const ch = plain.charCodeAt(start);
      if (ch === 97 || ch === 65 || ch === 73) ordinary += len; // a, A, I
    } else if (digits > 0 && letters === 0) {
      if (others <= digits && !(digits >= 2 && sameDigit && others === 0)) ordinary += len;
    }
  }
  ORD.nonBlank = nonBlank;
  ORD.ordinary = ordinary;
}

function firstColour(spans: readonly Span[] | undefined): string | undefined {
  if (!spans) return undefined;
  for (const s of spans) if (s.text.trim() !== '') return s.fg === undefined ? undefined : String(s.fg).toLowerCase();
  return undefined;
}

function blank(input: LineInput, raw: string): LineResult {
  return { input, raw, plain: '', review: '', speech: null, silent: 'blank', steps: [], touched: false, cells: null, sep: false, num: null, numText: '', art: false, category: input.category };
}

export function fallbackResult(input: LineInput, err: unknown): LineResult {
  const raw = input.text;
  let text = '';
  try {
    text = controlsOnly(raw);
  } catch {
    text = '';
  }
  const msg = err instanceof Error ? err.message : String(err);
  return {
    input,
    raw,
    plain: text,
    review: text,
    speech: text === '' ? null : text,
    silent: text === '' ? 'blank' : null,
    steps: [{ rule: 'R-fallback', before: raw, after: text, reason: `a rule failed (${msg}); the line is spoken unfiltered` }],
    touched: false,
    cells: null,
    sep: false,
    num: null,
    numText: '',
    art: false,
    category: input.category,
    errors: [msg],
  };
}

const MARKER: Record<string, string> = { divider: '[divider]', spinner: '' };

export function analyzeLine(input: LineInput, cfg: Resolved, rules: readonly CompiledRule[]): LineResult {
  const raw = input.text;
  try {
    return analyze(input, raw, cfg, rules);
  } catch (e) {
    return fallbackResult(input, e);
  }
}

function analyze(input: LineInput, raw: string, cfg: Resolved, rules: readonly CompiledRule[]): LineResult {
  if (raw === '') return blank(input, raw);
  const isOn = makeIsOn(cfg);
  const steps: (Step & { reason?: string })[] = [];
  const plain = plainText(raw, isOn, steps);
  const f = cfg.tier1;
  let work = plain;
  if (f.rangeLists || f.bars || f.rulers) work = tier1Pre(plain, f, isOn, steps);
  let review: string;
  let silent: SilentKind | null = null;
  if (steps.length === 0 && work === raw && cfg.tier0 && untouchedByTier0(work) && !cfg.enabled['T0-*']) {
    review = work;
  } else {
    const r = structure(work, isOn, steps);
    review = r.text;
    silent = r.silent;
  }
  if (silent) review = MARKER[silent] ?? '';
  let speech: string | null = silent ? null : review;
  if (speech !== null && (f.exits || f.arrows || f.emoji)) speech = tier1Speech(speech, f, isOn, steps);

  let touched = false;
  let sound: string | undefined;
  let category = input.category;
  let ignored = false;
  if (rules.length > 0) {
    const fx = applyRules(rules, plain, speech, input.category, input.spans);
    if (fx.hits.length > 0) {
      touched = fx.speech !== speech || fx.ignored;
      speech = fx.speech;
      ignored = fx.ignored;
      sound = fx.sound;
      category = fx.category ?? category;
      for (const s of fx.steps) steps.push(s);
    }
  }
  for (const h of cfg.hooks) {
    const res = h({ text: plain, speech, review });
    if (res) {
      if (res.speech !== undefined) speech = res.speech;
      if (res.review !== undefined) review = res.review;
    }
  }
  // guard: never silence a line that has letters or digits unless a rule asked for it
  if (!ignored && !silent && (speech === null || speech.trim() === '') && hasAlnum(plain)) {
    const fb = controlsOnly(raw);
    steps.push({ rule: 'R-fallback', before: raw, after: fb, reason: 'the filter left nothing to say for a line with text, so the line is spoken unfiltered' });
    speech = fb;
    review = fb;
  }
  const res: LineResult = { input, raw, plain, review, speech: speech === '' ? null : speech, silent, steps, touched, cells: null, sep: false, num: null, numText: '', art: false, sound, category };
  if (input.spans && cfg.colourWords) {
    const c = firstColour(input.spans);
    const w = c === undefined ? undefined : cfg.colourWords.get(c);
    if (w) res.colourWord = w;
  }
  if (cfg.blocks && !touched && !ignored) {
    const t = plain.trim();
    if (f.tables || f.numberedLists || cfg.map.on) {
      res.sep = silent === 'divider' || (silent === null && dividerKind(t)?.kind === 'divider');
      if (f.tables && !res.sep) res.cells = splitCells(plain);
      if (f.numberedLists) {
        const m = NUMBERED.exec(plain);
        if (m) {
          res.num = Number(m[1] ?? m[2] ?? m[3]);
          res.numText = m[4].trim();
        }
      }
      if (cfg.map.on && !res.num) res.art = artFeatures(plain);
    }
  }
  return res;
}

export function toChanges(steps: readonly (Step & { reason?: string })[]): Change[] {
  return steps.map((s) => ({ rule: s.rule, before: s.before, after: s.after, reason: s.reason ?? ruleInfo(s.rule)?.reason ?? '' }));
}

export function confidenceOf(steps: readonly Step[]): number {
  let c = 1;
  for (const s of steps) {
    const k = s.rule.startsWith('user:') ? 1 : (ruleInfo(s.rule)?.confidence ?? 1);
    if (k < c) c = k;
  }
  return c;
}

export function toOutput(r: LineResult, seq: number, world: string | undefined): FilterOutput {
  const o: FilterOutput = { seq, speech: r.speech, review: r.review, raw: r.raw, changes: toChanges(r.steps), confidence: confidenceOf(r.steps) };
  if (r.input.kind !== undefined) o.kind = r.input.kind;
  if (r.category !== undefined) o.category = r.category;
  if (r.sound !== undefined) o.sound = r.sound;
  const w = r.input.world ?? world;
  if (w !== undefined) o.world = w;
  if (r.errors) o.errors = r.errors;
  return o;
}

export { ALL_ON };
