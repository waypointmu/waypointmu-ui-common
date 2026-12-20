/*
 * The speech pacer: what stands between the filtered lines and the screen reader.
 *
 * The problem it solves (docs/accessibility-voiceover-notes.md): a polite live region cannot be cancelled. Whatever is put
 * into it queues inside the screen reader, and VoiceOver speaks it at its own pace. A room look of 35 lines typed ten times
 * in a row is minutes of speech by the time the player stops typing, and clearing our region does not clear theirs.
 * So the pacer keeps its own queue and hands the reader only what the reader can speak in a few seconds:
 *
 *   coalescing  lines of a burst are collected until the output has been quiet for `quietMs` (at most `maxWaitMs` after the
 *               first), then made into ONE announcement: a burst is one live region update, never one per chunk.
 *   cap         an announcement has at most `maxLines` lines; the rest is counted ("N more lines. Alt+Shift+B reads the last
 *               lines") and stays in the review pane. Its text is further cut into chunks of `maxChars`.
 *   budget      the pacer estimates how long what it has handed over takes to speak (words at `wordsPerSec`) and hands over
 *               no more than `budgetSec` of it at once; the rest waits in OUR queue, where it can still be dropped.
 *   epochs      every command the player sends starts a new epoch: what is still waiting in our queue is dropped ("N lines
 *               skipped") because the player has moved on. Important lines (a page to you, your name) are never dropped.
 *   staleness   a queued announcement older than `staleSec` is dropped the same way.
 *   priority    the first announcement of an epoch, and anything important, is "high". With a channel that can interrupt (the
 *               native macOS announcements) high interrupts the reader and starts its budget again; the live region
 *               cannot interrupt, so there high only means "never dropped".
 *
 * Pure apart from timers and the clock, which are injectable. No DOM.
 */
import { logDrop } from './debuglog';

export type Priority = 'high' | 'normal';

export interface SpokenLine {
  text: string;
  /** never dropped (a page, your name, a word you chose) */
  important?: boolean;
}

export interface PacerSettings {
  /** how long the output must be quiet before a burst is handed on, ms */
  quietMs: number;
  /** longest a burst is collected, ms */
  maxWaitMs: number;
  /** most lines in one announcement */
  maxLines: number;
  /** most characters in one announcement */
  maxChars: number;
  /** most seconds of speech handed to the reader at once */
  budgetSec: number;
  /** speaking rate the estimate assumes, words per second */
  wordsPerSec: number;
  /** a queued announcement older than this is dropped, seconds (0: never) */
  staleSec: number;
  /** a command starts a new epoch that drops what is waiting */
  interruptOnSend: boolean;
}

export interface PacerOptions {
  settings: () => PacerSettings;
  /** hands text to the reader: one announcement, its lines in order */
  emit: (lines: string[], priority: Priority) => void;
  /** the channel can interrupt what the reader is saying (high priority resets the estimate) */
  canInterrupt?: () => boolean;
  /** how to name the key that reads the last lines in notes */
  readKey?: string;
  now?: () => number;
}

interface Entry {
  lines: string[];
  at: number;
  important: boolean;
  /** a note ("N more lines"): spoken, but not counted as a line when dropped */
  note?: boolean;
}

export const DEFAULT_PACE: PacerSettings = {
  quietMs: 150,
  maxWaitMs: 600,
  maxLines: 25,
  maxChars: 4000,
  budgetSec: 6,
  wordsPerSec: 3.5,
  staleSec: 10,
  interruptOnSend: true,
};

/** A pause the reader makes between lines, seconds. */
const LINE_GAP = 0.2;

export function estimateSeconds(lines: readonly string[], wordsPerSec: number): number {
  let words = 0;
  for (const l of lines) words += l.split(/\s+/).filter((w) => w !== '').length;
  return words / Math.max(0.5, wordsPerSec) + lines.length * LINE_GAP;
}

export const skippedText = (n: number, readKey: string): string => `${n} more ${n === 1 ? 'line' : 'lines'}. ${readKey} reads the last lines.`;
/** Short on purpose: the note itself is speech the reader has to get through. */
export const droppedText = (n: number): string => `${n} ${n === 1 ? 'line' : 'lines'} skipped.`;

/** Lines cut into groups of at most `maxChars` characters (a line is never split). */
export function chunkByChars(lines: readonly string[], maxChars: number): string[][] {
  const out: string[][] = [];
  let cur: string[] = [];
  let n = 0;
  for (const l of lines) {
    if (cur.length && n + l.length > maxChars) {
      out.push(cur);
      cur = [];
      n = 0;
    }
    cur.push(l);
    n += l.length + 1;
  }
  if (cur.length) out.push(cur);
  return out;
}

export class SpeechPacer {
  private buf: SpokenLine[] = [];
  private queue: Entry[] = [];
  private quiet: ReturnType<typeof setTimeout> | undefined;
  private maxWait: ReturnType<typeof setTimeout> | undefined;
  private drainTimer: ReturnType<typeof setTimeout> | undefined;
  /** when the reader is expected to be done with what it has been given (ms, pacer clock) */
  private busyUntil = 0;
  private epochFirst = true;
  private dropped = 0;
  private readonly now: () => number;
  stats = { announcements: 0, dropped: 0, capped: 0, handedSec: 0 };

  constructor(private readonly o: PacerOptions) {
    this.now = o.now ?? Date.now;
  }

  private get s(): PacerSettings {
    return this.o.settings();
  }
  private get key(): string {
    return this.o.readKey ?? 'Alt+Shift+B';
  }
  private canInterrupt(): boolean {
    return !!this.o.canInterrupt?.();
  }

  /** New lines (already filtered), oldest first. */
  push(lines: readonly SpokenLine[]): void {
    const fresh = lines.filter((l) => l.text.trim() !== '');
    if (fresh.length === 0) return;
    if (this.buf.length === 0) this.maxWait = setTimeout(() => this.flush(), Math.max(0, this.s.maxWaitMs));
    this.buf.push(...fresh);
    if (this.quiet) clearTimeout(this.quiet);
    this.quiet = setTimeout(() => this.flush(), Math.max(0, this.s.quietMs));
  }

  /** Make what has been collected one announcement (over the cap: the first lines and a note) and try to hand it on. */
  flush(): void {
    this.enqueueBuffer();
    this.drain();
  }

  private stopCollecting(): void {
    if (this.quiet) clearTimeout(this.quiet);
    if (this.maxWait) clearTimeout(this.maxWait);
    this.quiet = this.maxWait = undefined;
  }

  private enqueueBuffer(): void {
    this.stopCollecting();
    const batch = this.buf;
    this.buf = [];
    if (batch.length === 0) return;
    const at = this.now();
    let run: string[] = [];
    let skipped = 0;
    const closeRun = (): void => {
      if (run.length === 0) return;
      const cap = Math.max(1, this.s.maxLines);
      let keep = run;
      if (run.length > cap) {
        keep = run.slice(0, cap);
        skipped += run.length - cap;
        this.stats.capped += run.length - cap;
        logDrop('flood cap', run.length - cap, `${run.length - cap} of ${run.length} lines over the cap of ${cap} were not handed over`);
      }
      for (const chunk of chunkByChars(keep, this.s.maxChars)) this.queue.push({ lines: chunk, at, important: false });
      run = [];
    };
    for (const l of batch) {
      if (l.important) {
        closeRun();
        this.queue.push({ lines: [l.text], at, important: true });
      } else run.push(l.text);
    }
    closeRun();
    if (skipped > 0) this.queue.push({ lines: [skippedText(skipped, this.key)], at, important: false, note: true });
  }

  /** The player sent a command: what is waiting is not wanted any more. */
  newEpoch(): void {
    if (!this.s.interruptOnSend) return;
    this.epochFirst = true;
    this.discard(false, 'epoch change (command sent)');
    if (this.canInterrupt()) this.busyUntil = 0;
  }

  /** Throw away everything not handed over (the "quiet" command). */
  clear(): void {
    this.discard(true, 'quiet command');
    this.dropped = 0;
    this.busyUntil = 0;
  }

  /** Drop what is waiting; important lines stay unless `all`. */
  private discard(all: boolean, reason = 'discarded'): void {
    this.stopCollecting();
    if (this.drainTimer) clearTimeout(this.drainTimer);
    this.drainTimer = undefined;
    const at = this.now();
    let n = 0;
    const keep: Entry[] = [];
    for (const e of this.queue) {
      if (e.important && !all) keep.push(e);
      else if (!e.note) n += e.lines.length;
    }
    for (const l of this.buf) {
      if (l.important && !all) keep.push({ lines: [l.text], at, important: true });
      else n++;
    }
    this.buf = [];
    this.queue = keep;
    this.dropped += n;
    this.stats.dropped += n;
    if (n > 0) logDrop(reason, n, `${n} waiting ${n === 1 ? 'line' : 'lines'} thrown away`);
    if (this.queue.length > 0) this.drain();
  }

  private dropStale(now: number): void {
    const age = this.s.staleSec * 1000;
    if (age <= 0) return;
    const keep: Entry[] = [];
    for (const e of this.queue) {
      if (!e.important && now - e.at > age) {
        if (!e.note) {
          this.dropped += e.lines.length;
          this.stats.dropped += e.lines.length;
          logDrop('stale', e.lines.length, `${e.lines.length} ${e.lines.length === 1 ? 'line' : 'lines'} waited longer than ${this.s.staleSec} seconds`);
        }
      } else keep.push(e);
    }
    this.queue = keep;
  }

  private drain(): void {
    if (this.drainTimer) clearTimeout(this.drainTimer);
    this.drainTimer = undefined;
    const s = this.s;
    this.dropStale(this.now());
    while (this.queue.length > 0) {
      const now = this.now();
      const busy = Math.max(0, (this.busyUntil - now) / 1000);
      const e = this.queue[0];
      const high = this.epochFirst || e.important;
      // an interrupting announcement starts the reader afresh: the old estimate does not apply
      const fresh = high && this.canInterrupt();
      const avail = fresh ? s.budgetSec : s.budgetSec - busy;
      let take = 0;
      let sec = 0;
      for (const l of e.lines) {
        const t = estimateSeconds([l], s.wordsPerSec);
        if (sec + t > avail && !(take === 0 && (fresh || busy === 0))) break;
        sec += t;
        take++;
        if (sec >= avail) break;
      }
      if (take === 0) break; // the reader is busy: it waits in our queue
      const lines = e.lines.slice(0, take);
      e.lines = e.lines.slice(take);
      if (e.lines.length === 0) this.queue.shift();
      const out = this.dropped > 0 ? [droppedText(this.dropped), ...lines] : lines;
      const spent = this.dropped > 0 ? estimateSeconds([out[0]], s.wordsPerSec) : 0;
      this.dropped = 0;
      this.epochFirst = false;
      this.busyUntil = (fresh ? now : Math.max(now, this.busyUntil)) + (sec + spent) * 1000;
      this.stats.announcements++;
      this.stats.handedSec += sec + spent;
      this.o.emit(out, high ? 'high' : 'normal');
    }
    if (this.queue.length > 0) {
      // wake when the reader has room for the next line (and now and then, so that stale text is dropped)
      const t = estimateSeconds([this.queue[0].lines[0]], s.wordsPerSec);
      const wait = this.busyUntil - this.now() - (s.budgetSec - t) * 1000;
      this.drainTimer = setTimeout(() => this.drain(), Math.min(1000, Math.max(50, wait)));
    }
  }

  /** What the accessibility log records with each announcement (a11y/debuglog.ts). */
  logState(): Record<string, number> {
    return { waitingLines: this.waiting, busySec: Math.round(Math.max(0, (this.busyUntil - this.now()) / 10)) / 100, pacerDropped: this.stats.dropped, capped: this.stats.capped, pacerHandedSec: Math.round(this.stats.handedSec * 100) / 100 };
  }

  /** Lines still waiting (not notes). */
  get waiting(): number {
    return this.queue.reduce((n, e) => n + (e.note ? 0 : e.lines.length), 0) + this.buf.length;
  }

  dispose(): void {
    this.clear();
  }
}
