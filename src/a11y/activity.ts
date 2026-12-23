/*
 * Activity in worlds other than the one you are in: when it is announced, what is important enough to
 * always be announced, and the sentence used. Pure apart from ActivityTracker's timers.
 * See docs/accessibility-mode.md ("Activity in other worlds").
 */
import { lines, sayAt } from './strings';
import type { Level } from './verbosity';
import { displayWorldName } from '../lib/worldName';

/** How often new text in a world other than the front one is announced. */
export type Freq = 'every' | 'once' | 'interval' | 'never';
/** A world's own choice: the global one (inherit), one of the four, or only important lines. */
export type WorldFreq = 'inherit' | Freq | 'important';
export type Cue = 'speak' | 'sound' | 'both';

export const FREQ_LABEL: Record<Freq, string> = {
  every: 'Every time (each batch of new text; can be noisy)',
  once: 'Once, until I visit that world',
  interval: 'At most once every N seconds',
  never: 'Never',
};
export const WORLD_FREQ_LABEL: Record<WorldFreq, string> = {
  inherit: 'Inherit the global choice',
  every: 'Every time',
  once: 'Once, until I visit that world',
  interval: 'At most once every N seconds',
  never: 'Never',
  important: 'Important lines only',
};
export const FREQS: readonly Freq[] = ['every', 'once', 'interval', 'never'];
export const WORLD_FREQS: readonly WorldFreq[] = ['inherit', 'every', 'once', 'interval', 'never', 'important'];
export const CUES: readonly Cue[] = ['speak', 'sound', 'both'];

export const DEFAULT_TEMPLATE = 'Activity detected in {world}';
export const TEMPLATE_MAX = 200;
/** Important lines of one world are announced at most once in this long; the rest are summarised. */
export const IMPORTANT_GAP_MS = 2000;

/** null when the template is usable, otherwise why not (said next to the field). */
export function validateTemplate(t: string): string | null {
  const s = t.trim();
  if (s === '') return 'The sentence cannot be empty.';
  if (s.length > TEMPLATE_MAX) return `The sentence is longer than ${TEMPLATE_MAX} characters.`;
  if (!s.includes('{world}')) return 'The sentence must contain {world}, which is replaced by the world name.';
  const other = /\{([^}]*)\}/g;
  for (let m = other.exec(s); m; m = other.exec(s)) if (m[1] !== 'world') return `Unknown placeholder {${m[1]}}. Only {world} can be used.`;
  if (/[{}]/.test(s.replace(/\{world\}/g, ''))) return 'A brace is not part of {world}.';
  return null;
}

export const renderTemplate = (t: string, world: string): string => {
  const ok = validateTemplate(t) === null ? t.trim() : DEFAULT_TEMPLATE;
  return ok.replace(/\{world\}/g, world);
};

export interface ActivityPrefs {
  activityFreq: Freq;
  activityEvery: number;
  worldFreq: Record<string, WorldFreq>;
  activityTemplate: string;
  importantWords: string;
}

/** The choice that applies to a world: 'important' means only important lines. */
export function effectiveFreq(p: Pick<ActivityPrefs, 'activityFreq' | 'worldFreq'>, world: string): Freq | 'important' {
  const w = p.worldFreq[world] ?? 'inherit';
  return w === 'inherit' ? p.activityFreq : w;
}

/** The configured important words, one per row or separated by commas. */
export const wordList = (s: string): string[] =>
  s
    .split(/[\n,]/)
    .map((x) => x.trim())
    .filter((x) => x !== '');

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (w: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}_])${esc(w)}(?![\\p{L}\\p{N}_])`, 'iu');

/** A page or whisper, as MUSH-family games print them: "Bob pages: hi", "From afar, Bob pages: hi", "Bob whispers: hi". */
const PAGE = /^(?:From afar,\s+|Long distance,\s+)?\S.{0,40}?\s+pages?(?:\s*\([^)]*\))?\s*[:,]/;
const WHISPER = /^\S.{0,40}?\s+whispers?(?:\s*\([^)]*\))?\s*[:,"]/;
const WHISPER_TO_YOU = /^You (?:sense|hear) that .{1,40}? (?:is )?(?:whispering|paging)\b/;

export interface ImportantCtx {
  /** the character this world logs in as, if the world is saved with one */
  charName?: string;
  /** the configured words */
  words: string[];
}

/** Why a line is important, or null. Documented in docs/accessibility-mode.md. */
export function importantReason(text: string, c: ImportantCtx): 'page' | 'name' | 'word' | null {
  if (PAGE.test(text) || WHISPER.test(text) || WHISPER_TO_YOU.test(text)) return 'page';
  if (c.charName && c.charName.trim() !== '' && wordRe(c.charName.trim()).test(text)) return 'name';
  for (const w of c.words) if (wordRe(w).test(text)) return 'word';
  return null;
}

interface WorldMem {
  announced: boolean;
  lastAt: number;
  lastImportant: number;
  held: number;
  timer: ReturnType<typeof setTimeout> | undefined;
}

export interface TrackerOut {
  /** the spoken words (the sentence, or an important line) */
  say(text: string): void;
  /** a cue sound for a plain activity notice; the sentence is what to say if the sound cannot play */
  cue(sentence: string): void;
}

/**
 * Remembers, per world, what has been announced. One instance per Accessibility mode session.
 * Plain activity: text(). Important lines: important(). Visiting a world: visit().
 */
export class ActivityTracker {
  private mem = new Map<string, WorldMem>();
  constructor(
    private readonly out: TrackerOut,
    private readonly prefs: () => ActivityPrefs & { activityCue: Cue },
    private readonly now: () => number = Date.now,
    /** the wording level (the Verbosity setting); Normal when not given */
    private readonly level: () => Level = () => 'normal',
  ) {}

  private m(id: string): WorldMem {
    let x = this.mem.get(id);
    if (!x) this.mem.set(id, (x = { announced: false, lastAt: -Infinity, lastImportant: -Infinity, held: 0, timer: undefined }));
    return x;
  }

  /** The world came to the front: "once" starts over, and held important lines are dropped (they are in the review pane). */
  visit(id: string): void {
    const x = this.m(id);
    x.announced = false;
    x.held = 0;
    if (x.timer) clearTimeout(x.timer);
    x.timer = undefined;
  }

  /** New plain text arrived in a world that is not in front. */
  text(id: string, name: string): void {
    const p = this.prefs();
    const f = effectiveFreq(p, name);
    if (f === 'never' || f === 'important') return;
    const x = this.m(id);
    const t = this.now();
    if (f === 'once' && x.announced) return;
    if (f === 'interval' && t - x.lastAt < p.activityEvery * 1000) return;
    x.announced = true;
    x.lastAt = t;
    this.notice(renderTemplate(p.activityTemplate, displayWorldName(name)));
  }

  /** An important line arrived in a world that is not in front. Always announced, at most once per IMPORTANT_GAP_MS per world. */
  important(id: string, name: string, line: string): void {
    const x = this.m(id);
    const t = this.now();
    if (t - x.lastImportant >= IMPORTANT_GAP_MS && x.held === 0) {
      x.lastImportant = t;
      this.out.say(`${displayWorldName(name)}: ${line}`);
      return;
    }
    x.held++;
    if (!x.timer) {
      const wait = Math.max(0, x.lastImportant + IMPORTANT_GAP_MS - t);
      x.timer = setTimeout(() => this.summarise(id, name), wait);
    }
  }

  private summarise(id: string, name: string): void {
    const x = this.m(id);
    x.timer = undefined;
    if (x.held === 0) return;
    const n = x.held;
    x.held = 0;
    x.lastImportant = this.now();
    this.out.say(sayAt(this.level(), 'act.more', { name: displayWorldName(name), n, lines: lines(n) }) ?? '');
  }

  private notice(sentence: string): void {
    const c = this.prefs().activityCue;
    if (c !== 'sound') this.out.say(sentence);
    if (c !== 'speak') this.out.cue(sentence);
  }

  dispose(): void {
    for (const x of this.mem.values()) if (x.timer) clearTimeout(x.timer);
    this.mem.clear();
  }
}

/** "Trek 12 new lines; Home none" for the worlds, in tab order. */
export function countsText(rows: readonly { name: string; unread: number }[], level: Level = 'normal'): string {
  if (rows.length === 0) return sayAt(level, 'count.none') ?? '';
  return rows.map((r) => (r.unread > 0 ? sayAt(level, 'count.row', { name: displayWorldName(r.name), n: r.unread, lines: lines(r.unread) }) : `${displayWorldName(r.name)} none`)).join('; ');
}
