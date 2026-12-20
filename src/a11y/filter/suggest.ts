/*
 * Suggested filters: noise found in the recent output of one world, offered as filters the player can accept. Pure: lines in,
 * suggestions out. Nothing here reads a store, writes anything or sends anything; the caller decides what to do with them.
 *
 * Four kinds of noise (docs/accessibility-manager.md, "Suggested filters"):
 *   shape   one line shape (digits, ids and times normalised) repeated 8 times or more within 5 minutes, with no important word
 *   prefix  a tag that starts a large share of the lines (a channel tag like <Public>, a spam burst): 40% or more
 *   symbols a run of symbol-heavy lines that no built-in rule covers
 *   block   the same block of lines, again and again
 *
 * Privacy: a suggestion has a sample line and numbers for the screen, and an `id` that is a hash of the SHAPE (never the text). Only
 * that hash is ever stored (a dismissed suggestion, so it is not offered again).
 */
import type { UserRule } from '../speechfilter';
import { validateRule } from '../speechfilter';
import type { FilterDraft } from './draft';
import { draftToRule, emptyDraft, escapeRegex, ruleId } from './draft';

export const SUGGEST_LIMITS = {
  /** the most recent lines looked at, per world */
  lines: 2000,
  /** shape: this many lines of one shape ... */
  shapeCount: 8,
  /** ... within this window (ms) */
  shapeWindowMs: 5 * 60 * 1000,
  /** prefix: this share of the lines (and at least `prefixMin` lines) */
  prefixShare: 0.4,
  prefixMin: 20,
  /** symbols: this many symbol-heavy lines in a row */
  symbolRun: 6,
  /** block: this many repeats of a block of 2 to 6 lines */
  blockRepeats: 4,
  blockMax: 6,
  /** at most this many suggestions per world */
  perWorld: 10,
} as const;

export type SuggestKind = 'shape' | 'prefix' | 'symbols' | 'block';
/** mute: do not speak it; replace: speak without the repeated part; same: speak "Same as before." in its place */
export type SuggestAction = 'mute' | 'replace' | 'same';

export interface SuggestLine {
  /** the plain text of the line */
  text: string;
  /** when it arrived, ms */
  ts: number;
}

export interface Suggestion {
  /** a hash of the shape and the kind: the only thing kept when the player dismisses it */
  id: string;
  kind: SuggestKind;
  world: string;
  /** one line as it came, for the screen (never stored) */
  sample: string;
  /** how many lines it covers in what was looked at */
  count: number;
  /** how often, in words: "12 times in 5 minutes" */
  often: string;
  action: SuggestAction;
  /** what the filter would do, in words */
  does: string;
  draft: FilterDraft;
  /** the lines looked at, and how many the filter would apply to */
  test: { matched: number; of: number };
}

export interface SuggestOptions {
  world: string;
  /** true for a line with an important word (the player's name, a page, a word they listed): such lines are never called noise */
  important?: (text: string) => boolean;
  /** true for a line the filters already keep quiet or reword: built-in rules and the player's own are not suggested again */
  covered?: (text: string) => boolean;
  /** ids of dismissed suggestions */
  dismissed?: ReadonlySet<string>;
}

// ---------------------------------------------------------------- shapes and hashes

/** The line with what changes from one line to the next (numbers, times, ids) replaced by `#`, and spaces made single. */
export function shapeOf(text: string): string {
  return text
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '#')
    .replace(/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{6,}\b/gi, '#')
    .replace(/#?\d+(?:[.,:/-]\d+)*/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 32 bit FNV-1a as 8 hex digits. */
export function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const KIND_CODE: Record<SuggestKind, string> = { shape: 's', prefix: 'p', symbols: 'y', block: 'b' };
export const suggestionId = (kind: SuggestKind, shape: string): string => `${KIND_CODE[kind]}-${fnv(shape)}`;

const isSymbol = (c: string): boolean => !/[\p{L}\p{N}\s]/u.test(c);
/** The share of a line's characters that are neither letters, digits nor spaces. */
export function symbolShare(text: string): number {
  const t = text.replace(/\s+/g, '');
  if (t.length === 0) return 0;
  let n = 0;
  for (const c of t) if (isSymbol(c)) n++;
  return n / [...t].length;
}

const short = (s: string, n = 120): string => (s.length > n ? `${s.slice(0, n - 1)}...` : s);
const times = (n: number): string => (n === 1 ? 'once' : `${n} times`);
const plain = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;

const TOKEN = '\\S{0,24}\\d\\S{0,24}';
/** A regular expression source for a shape: `#` stands for a token with a digit in it. Anchored at the start; at the end when short. */
export function shapeRegex(shape: string): string {
  const parts = shape.split('#').map((p) => p.split(/\s+/).map(escapeRegex).join('\\s{1,4}'));
  let src = parts.join(TOKEN);
  let truncated = false;
  while (`^\\s*${src}\\s*$`.length > 190 && parts.length > 1) {
    parts.pop();
    src = parts.join(TOKEN);
    truncated = true;
  }
  if (src.length > 170) {
    src = src.slice(0, 170).replace(/\\$/, '');
    truncated = true;
  }
  return `^\\s*${src}${truncated ? '' : '\\s*$'}`;
}

// ---------------------------------------------------------------- building a suggestion

function build(kind: SuggestKind, shapeKey: string, o: SuggestOptions, p: { sample: string; count: number; often: string; action: SuggestAction; regex: string; name: string; texts: readonly string[] }): Suggestion | null {
  const d: FilterDraft = {
    ...emptyDraft(),
    name: p.name.slice(0, 40),
    kind: 'regex',
    text: p.regex,
    ignoreCase: false,
    action: p.action === 'mute' ? 'ignore' : 'replace',
    with: p.action === 'same' ? 'Same as before.' : '',
    world: o.world === '' ? 'all' : o.world,
  };
  const rule: UserRule = draftToRule(d, 'test');
  if (validateRule(rule).length > 0) return null;
  let re: RegExp;
  try {
    re = new RegExp(rule.match.regex, rule.match.flags ?? '');
  } catch {
    return null;
  }
  const matched = p.texts.filter((t) => re.test(t)).length;
  if (matched === 0) return null;
  const does =
    p.action === 'mute' ? 'Do not speak these lines. They stay in the review pane.' : p.action === 'same' ? 'Say "Same as before." instead of the line.' : 'Speak the line without the repeated tag.';
  return { id: suggestionId(kind, shapeKey), kind, world: o.world, sample: short(p.sample), count: p.count, often: p.often, action: p.action, does, draft: d, test: { matched, of: p.texts.length } };
}

/** The filter a suggestion becomes when accepted: a normal user filter (the same draft the "make a filter" form uses). */
export function suggestionRule(s: Suggestion, taken: ReadonlySet<string>): UserRule {
  return draftToRule(s.draft, ruleId(s.draft.name || 'suggested', taken));
}

// ---------------------------------------------------------------- the analysis

const TAG = /^(?:<[^<>\s][^<>]{0,28}>|\[[^[\]\s][^[\]]{0,28}\]|\([^()\s][^()]{0,28}\)|\{[^{}\s][^{}]{0,28}\}|[A-Za-z][\w-]{0,18}:)(?=\s|$)/;

/** The tag that starts a line (<Public>, [OOC], Pub:), or null. */
export function tagOf(text: string): string | null {
  const m = TAG.exec(text.trimStart());
  return m ? m[0] : null;
}

/**
 * Look at the most recent lines of one world (oldest first) and say what is noise. Lines found by one detector are not looked at by
 * the next, so one run of noise is one suggestion. Order of the detectors: block, symbols, shape, prefix.
 */
export function analyse(all: readonly SuggestLine[], o: SuggestOptions): Suggestion[] {
  const L = SUGGEST_LIMITS;
  const lines = all.slice(-L.lines).filter((l) => l.text.trim() !== '');
  if (lines.length < L.shapeCount) return [];
  const important = o.important ?? (() => false);
  const covered = o.covered ?? (() => false);
  const dismissed = o.dismissed ?? new Set<string>();
  const texts = lines.map((l) => l.text);
  const skip = lines.map((l) => covered(l.text));
  const used = new Array<boolean>(lines.length).fill(false);
  const out: Suggestion[] = [];
  const offer = (s: Suggestion | null): void => {
    if (s && !dismissed.has(s.id) && !out.some((x) => x.id === s.id)) out.push(s);
  };
  const free = (i: number): boolean => !skip[i] && !used[i];

  // ---- (d) identical blocks, again and again: the longest blocks first
  for (let len = L.blockMax; len >= 2; len--) {
    const seen = new Map<string, number[]>();
    for (let i = 0; i + len <= lines.length; i++) {
      let ok = true;
      for (let k = 0; k < len && ok; k++) ok = free(i + k);
      if (!ok) continue;
      const key = texts.slice(i, i + len).map((t) => t.trim()).join('\n');
      if (key.replace(/\s/g, '') === '' || new Set(key.split('\n')).size < 2) continue; // blank, or one line repeated (that is a shape)
      const at = seen.get(key);
      if (at) at.push(i);
      else seen.set(key, [i]);
    }
    for (const [key, starts] of seen) {
      // non-overlapping repeats
      const keep: number[] = [];
      for (const s of starts) if (keep.length === 0 || s >= keep[keep.length - 1] + len) keep.push(s);
      if (keep.length < L.blockRepeats) continue;
      const rows = key.split('\n');
      if (rows.some((r) => important(r))) continue;
      const distinct = [...new Set(rows)];
      const regex = `^\\s*(?:${distinct.map(escapeRegex).join('|')})\\s*$`;
      const s = build('block', shapeOf(key), o, { sample: rows.join(' / '), count: keep.length * len, often: `${plain(len, 'line')} repeated ${times(keep.length)}`, action: 'mute', regex, name: `Repeated block: ${rows[0].slice(0, 24)}`, texts });
      if (!s) continue;
      if (dismissed.has(s.id)) {
        for (const st of keep) for (let k = 0; k < len; k++) used[st + k] = true;
        continue;
      }
      offer(s);
      for (const st of keep) for (let k = 0; k < len; k++) used[st + k] = true;
    }
  }

  // ---- (c) long runs of symbol-heavy lines, which no rule covers
  for (let i = 0; i < lines.length; ) {
    const heavy = (j: number): boolean => free(j) && texts[j].trim().length >= 4 && symbolShare(texts[j]) >= 0.5;
    if (!heavy(i)) {
      i++;
      continue;
    }
    let j = i;
    while (j < lines.length && heavy(j)) j++;
    const run = j - i;
    if (run >= L.symbolRun) {
      const rows = texts.slice(i, j);
      const pure = rows.every((r) => !/[\p{L}\p{N}]/u.test(r));
      const lead = /^\s*(\S{3,12}?)\1*/.exec(rows[0])?.[1] ?? '';
      const skeleton = rows[0].replace(/[\p{L}]+/gu, 'a').replace(/\d+/g, '#').replace(/(.)\1{2,}/g, '$1$1$1');
      const regex = pure ? '^[^A-Za-z0-9]{4,}$' : `^\\s*${escapeRegex(rows[0].trim().slice(0, 3))}`;
      if (!rows.some((r) => important(r)) && (pure || lead !== '')) {
        const s = build('symbols', skeleton, o, { sample: rows[0], count: run, often: `${plain(run, 'line')} in a row`, action: 'mute', regex, name: `Symbol lines: ${rows[0].trim().slice(0, 12)}`, texts });
        offer(s);
        for (let k = i; k < j; k++) used[k] = true;
      }
    }
    i = j;
  }

  // ---- (a) one shape, over and over, in a short time
  const byShape = new Map<string, number[]>();
  lines.forEach((l, i) => {
    if (!free(i)) return;
    const sh = shapeOf(l.text);
    if (sh.replace(/[#\s]/g, '').length < 3) return;
    const at = byShape.get(sh);
    if (at) at.push(i);
    else byShape.set(sh, [i]);
  });
  for (const [sh, idx] of byShape) {
    if (idx.length < L.shapeCount) continue;
    // the most lines of this shape inside one window
    let best = 0;
    for (let a = 0, b = 0; b < idx.length; b++) {
      while (lines[idx[b]].ts - lines[idx[a]].ts > L.shapeWindowMs) a++;
      best = Math.max(best, b - a + 1);
    }
    if (best < L.shapeCount) continue;
    if (idx.some((i) => important(texts[i]))) continue;
    const same = idx.every((i) => texts[i].trim() === texts[idx[0]].trim());
    const s = build('shape', sh, o, {
      sample: texts[idx[0]],
      count: idx.length,
      often: `${times(best)} in ${L.shapeWindowMs / 60000} minutes`,
      action: same ? 'same' : 'mute',
      regex: shapeRegex(sh),
      name: `Repeated: ${sh.slice(0, 28)}`,
      texts,
    });
    offer(s);
    for (const i of idx) used[i] = true;
  }

  // ---- (b) a tag that dominates the output
  const live = lines.map((_, i) => i).filter(free);
  if (live.length >= L.prefixMin) {
    const byTag = new Map<string, number[]>();
    for (const i of live) {
      const t = tagOf(texts[i]);
      if (!t) continue;
      const at = byTag.get(t);
      if (at) at.push(i);
      else byTag.set(t, [i]);
    }
    for (const [tag, idx] of byTag) {
      if (idx.length < L.prefixMin * L.prefixShare || idx.length / live.length < L.prefixShare) continue;
      const imp = idx.some((i) => important(texts[i]));
      const burst = (() => {
        let best = 0;
        for (let a = 0, b = 0; b < idx.length; b++) {
          while (lines[idx[b]].ts - lines[idx[a]].ts > L.shapeWindowMs) a++;
          best = Math.max(best, b - a + 1);
        }
        return best >= L.shapeCount;
      })();
      const action: SuggestAction = imp || !burst ? 'replace' : 'mute';
      const pct = Math.round((idx.length / live.length) * 100);
      const s = build('prefix', tag, o, {
        sample: texts[idx[0]],
        count: idx.length,
        often: `${pct}% of ${live.length} lines start with ${tag}`,
        action,
        regex: `^\\s*${escapeRegex(tag)}\\s*`,
        name: `Tag ${tag}`,
        texts,
      });
      offer(s);
    }
  }

  return out.sort((x, y) => y.count - x.count).slice(0, L.perWorld);
}
