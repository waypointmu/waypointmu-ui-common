/** The review pane's pure parts: the window of lines it shows and moving through it. */
import type { Line } from '../api/types';

/** The newest `cap` lines (the pane never shows more: it is a plain list, not a virtual one). */
export function reviewWindow(lines: readonly Line[], cap: number): readonly Line[] {
  return lines.length <= cap ? lines : lines.slice(lines.length - cap);
}

export type Move = 'up' | 'down' | 'first' | 'last' | 'page-up' | 'page-down';
export const PAGE = 10;

/** Where a move from `i` ends in a list of `n` lines (never outside it). */
export function moveIndex(i: number, n: number, m: Move): number {
  if (n <= 0) return 0;
  const to =
    m === 'up' ? i - 1 : m === 'down' ? i + 1 : m === 'first' ? 0 : m === 'last' ? n - 1 : m === 'page-up' ? i - PAGE : i + PAGE;
  return Math.min(n - 1, Math.max(0, to));
}

/** The index of the line with `seq`, else the nearest one before it (the line it was moved up from), else 0. */
export function indexOfSeq(lines: readonly Line[], seq: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].seq <= seq) {
      at = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return Math.max(0, at);
}

/** The next index after (or before) `from` whose text contains `query` (any case), wrapping; -1 when none. */
export function findNext(texts: readonly string[], from: number, query: string, dir: 1 | -1): number {
  const q = query.toLowerCase();
  if (!q || texts.length === 0) return -1;
  for (let step = 1; step <= texts.length; step++) {
    const i = (((from + dir * step) % texts.length) + texts.length) % texts.length;
    if (texts[i].toLowerCase().includes(q)) return i;
  }
  return -1;
}
