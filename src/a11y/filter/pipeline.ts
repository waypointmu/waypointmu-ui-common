/*
 * The speech filter in the client: one filter per world, fed every displayed line, between the engine's own lines and what is
 * spoken. Order of the pipeline for a line of the world in front:
 *
 *   TinyFugue annotation (/a11y: say, mute, sound, category)  >  speech filter (rules)  >  category routing  >  announcer
 *
 * The filter turns the line into `speech` (or nothing); an annotation's say replaces that speech and a mute silences it; the
 * category (from the annotation, else from a rule of the player) decides whether the line is spoken, only makes the sound, or
 * is kept quiet. The review pane reads `review` (clean) or the raw line from the same outputs.
 * Only while Accessibility mode is on: nothing here runs, and nothing is stored, otherwise.
 */
import { createSpeechFilter } from '../speechfilter';
import type { FilterOutput, LineInput, SpeechFilter, Span as FSpan } from '../speechfilter';
import type { Line } from '../../api/types';
import { lineText } from '../../lib/runs';
import { useFilters, filterOptions, optionsKey } from './settings';
import { onResetA11y, useA11y } from '../store';
import type { CategoryRoute } from '../store';
import { spokenFor } from '../annotation';
import { clockText } from '../speech-text';
import { useTables } from '../tables/store';
import { tableHint } from '../tables/commands';

/** The most outputs a world's filter remembers for the review pane (the review buffer is never larger). */
const INDEX_CAP = 20000;

/** The wall clock: what the held-line timers measure (a test can move it). */
const now = (): number => Date.now();

export interface Ready {
  line: Line;
  out: FilterOutput;
}

const toSpans = (l: Line): FSpan[] =>
  l.spans.map((s) => ({ text: s.s, fg: s.fg === undefined ? undefined : String(s.fg).toLowerCase(), bg: s.bg === undefined ? undefined : String(s.bg).toLowerCase(), bold: s.b, italic: s.i, underline: s.u }));

export const inputOf = (l: Line, world: string): LineInput => ({ text: lineText(l.spans), spans: toSpans(l), kind: l.kind, category: l.a11y?.category, world, time: l.ts });

/** One world's filter and what it has produced. */
export class WorldFilter {
  private filter: SpeechFilter;
  private key: string;
  /** the filter's own line number to the line (kept only until the output comes out: a held line waits here) */
  private waiting = new Map<number, Line>();
  private count = 0;
  /** output by line seq, for the review pane */
  readonly index = new Map<number, FilterOutput>();
  /** the highest line seq fed to the filter */
  lastSeq = 0;

  constructor(
    readonly session: string,
    private world: string,
  ) {
    const p = useFilters.getState();
    this.key = optionsKey(p);
    this.filter = createSpeechFilter({ ...filterOptions(p, world), clock: now });
  }

  get held(): number {
    return this.filter.held;
  }

  /** Has the player changed the choices? Then the old filter is flushed (its last lines returned) and a new one made. */
  refresh(): Ready[] {
    const p = useFilters.getState();
    const k = optionsKey(p);
    if (k === this.key) return [];
    const rest = this.drain(this.filter.flush());
    this.key = k;
    this.filter = createSpeechFilter({ ...filterOptions(p, this.world), clock: now });
    this.waiting.clear();
    this.count = 0;
    this.index.clear(); // the review pane works the lines out again with the new choices
    return rest;
  }

  private drain(outs: FilterOutput[]): Ready[] {
    const res: Ready[] = [];
    for (const out of outs) {
      const line = this.waiting.get(out.seq);
      this.waiting.delete(out.seq);
      if (!line) continue;
      this.index.set(line.seq, out);
      if (this.index.size > INDEX_CAP) this.index.delete(this.index.keys().next().value as number);
      if (out.table) useTables.getState().add(this.session, this.world, line.seq, line.ts, out.table.data); // the Table dialog lists it
      res.push({ line, out });
    }
    return res;
  }

  /** Feed lines in order. Your own echo is fed only when it is spoken (it is shown as it is otherwise). Returns the outputs that are ready, in order. */
  feed(lines: readonly Line[], echo = useA11y.getState().speakEcho): Ready[] {
    const res: Ready[] = [...this.refresh()];
    for (const l of lines) {
      if (l.seq > this.lastSeq) this.lastSeq = l.seq;
      if (l.kind === 'echo' && !echo) continue;
      this.waiting.set(this.count++, l);
      res.push(...this.drain(this.filter.push(inputOf(l, this.world))));
      if (l.prompt) res.push(...this.flush());
    }
    return res;
  }

  tick(): Ready[] {
    return this.drain(this.filter.tick());
  }

  /** At a prompt, on typing, when the window is hidden: nothing is held back any longer. */
  flush(): Ready[] {
    return this.drain(this.filter.flush());
  }

  /**
   * Make sure every line of the window has an output (lines that were there before the pane was opened, or before the player
   * changed the choices): they go through a filter of their own, in order.
   */
  fill(lines: readonly Line[]): void {
    this.refresh();
    const missing = lines.filter((l) => l.kind !== 'echo' && !this.index.has(l.seq));
    if (missing.length === 0) return;
    const f = createSpeechFilter(filterOptions(useFilters.getState(), this.world));
    const by = new Map<number, Line>();
    let n = 0;
    const take = (outs: FilterOutput[]): void => {
      for (const o of outs) {
        const l = by.get(o.seq);
        if (l) this.index.set(l.seq, o);
      }
    };
    for (const l of missing) {
      by.set(n++, l);
      take(f.push(inputOf(l, this.world)));
    }
    take(f.flush());
  }

  /** The clean (review) text of a line. */
  review(l: Line): string {
    if (l.kind === 'echo') return lineText(l.spans);
    return this.index.get(l.seq)?.review ?? lineText(l.spans);
  }
}

const filters = new Map<string, WorldFilter>();

export function worldFilter(session: string, world: string): WorldFilter {
  let f = filters.get(session);
  if (!f) filters.set(session, (f = new WorldFilter(session, world)));
  return f;
}
export const dropWorldFilter = (session: string): void => void filters.delete(session);
export const resetWorldFilters = (): void => filters.clear();
onResetA11y.push(resetWorldFilters);

// ---------------------------------------------------------------- what is spoken

export interface Spoken {
  /** lines to speak, in order */
  lines: string[];
  /** a sound is wanted (a rule's sound, an annotation's sound, or a category set to "sound only") */
  sound: boolean;
}

export const CATEGORY_OTHER = 'other';
export const routeOf = (category: string | undefined): CategoryRoute => {
  const c = useA11y.getState().categories;
  return c[(category ?? CATEGORY_OTHER).toLowerCase()] ?? c[CATEGORY_OTHER] ?? 'speak';
};

/**
 * A declared table that arrives while the review pane is closed says once how to open it, inside its own first sentences (after the
 * column names, before the rows): "Who table, 9 rows, 7 columns. Columns: name, alias. Alt+Shift+D opens it. Zia, ...". Not a second announcement.
 */
export function withTableHint(out: FilterOutput, speech: string): string {
  const t = out.table;
  if (!t || useA11y.getState().reviewOpen || !speech.startsWith(t.head) || speech.slice(t.head.length).includes(' opens it.')) return speech;
  return `${t.head} ${tableHint()}${speech.slice(t.head.length)}`;
}

/** What to say for one ready output: annotation over filter, then the category's route. Pure apart from reading the preferences. */
export function speechOf(r: Ready, opts: { timestamps: boolean }): Spoken {
  const category = r.line.a11y?.category ?? r.out.category;
  const route = routeOf(category);
  const wantsSound = !!r.out.sound || !!r.line.a11y?.sound;
  if (route === 'mute') return { lines: [], sound: false };
  const plain = withTableHint(r.out, r.out.speech ?? '');
  const said = spokenFor(r.line, plain);
  if (route === 'sound') return { lines: [], sound: said.length > 0 || wantsSound };
  return { lines: said.map((t) => (opts.timestamps ? `${clockText(r.line.ts)} ${t}` : t)), sound: !!r.out.sound };
}
