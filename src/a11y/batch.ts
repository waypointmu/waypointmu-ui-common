/*
 * Batching and flood control for what is spoken (accessibility research 2.2: batch 50-150 ms, never one
 * update per line, bound what a screen reader has to chew through). Pure and timer-driven so it is testable.
 */

import { logDrop } from './debuglog';

export interface BatchPlan {
  /** Lines to speak, in order. */
  speak: string[];
  /** Lines not spoken because the batch was over the cap (they are still in the review pane). */
  skipped: number;
}

/** At most `maxLines` of the batch are spoken (the first ones: the order of play); the rest are counted. */
export function planBatch(lines: readonly string[], maxLines: number): BatchPlan {
  const cap = Math.max(1, maxLines);
  if (lines.length <= cap) return { speak: [...lines], skipped: 0 };
  return { speak: lines.slice(0, cap), skipped: lines.length - cap };
}

/** The sentence said when lines were over the cap. `reviewKey` is how to read them. */
export const skippedNote = (n: number, reviewKey: string): string =>
  `${n} more ${n === 1 ? 'line' : 'lines'}, review with ${reviewKey}`;

/** Group lines so one announcement is never longer than `maxChars` (a long burst is several announcements). */
export function chunkLines(lines: readonly string[], maxChars: number): string[][] {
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

export interface BatcherOptions {
  intervalMs: () => number;
  maxLines: () => number;
  reviewKey: string;
  /** Called with each announcement: its lines, in order (one call per chunk). */
  emit: (lines: string[]) => void;
}

export const MAX_CHUNK_CHARS = 4000;

/** Collects lines for `intervalMs`, then emits them as one batch under the flood cap. */
export class SpeechBatcher {
  private pending: string[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Lines dropped from speech in the last flush (for tests and the status summary). */
  totalSkipped = 0;

  constructor(private readonly o: BatcherOptions) {}

  push(lines: readonly string[]): void {
    if (lines.length === 0) return;
    this.pending.push(...lines);
    if (!this.timer) this.timer = setTimeout(() => this.flush(), Math.max(0, this.o.intervalMs()));
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    const batch = this.pending;
    this.pending = [];
    if (batch.length === 0) return;
    const plan = planBatch(batch, this.o.maxLines());
    const spoken = plan.skipped ? [...plan.speak, skippedNote(plan.skipped, this.o.reviewKey)] : plan.speak;
    this.totalSkipped += plan.skipped;
    if (plan.skipped) logDrop('flood cap', plan.skipped, `${plan.skipped} of ${batch.length} lines over the cap of ${this.o.maxLines()} were not spoken`);
    for (const chunk of chunkLines(spoken, MAX_CHUNK_CHARS)) this.o.emit(chunk);
  }

  /** Throw away what has not been emitted (the "quiet" command). */
  clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    if (this.pending.length > 0) logDrop('batch cleared', this.pending.length, `${this.pending.length} waiting lines thrown away before they were handed over`);
    this.pending = [];
  }

  dispose(): void {
    this.clear();
  }
}
