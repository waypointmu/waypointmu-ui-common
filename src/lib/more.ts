/**
 * TinyFugue's `more` as a pager. With `/more on` the pane follows the live end only until the text that arrived
 * since the player was last caught up fills one screen; then it holds still, with the first unseen row at the top
 * of the screen, until the player pages forward. Everything is anchored by ROW (a line's seq), never by pixels:
 * rows are measured lazily, so pixel positions drift while the heights settle. Heights are only used to decide
 * how many rows make a screenful, and tall rows (pictures) count for what they take up.
 */
export interface MoreState {
  /** seq of the last row the player had seen when last caught up; rows after it are new */
  anchorSeq: number;
  /** the pane is held back by the pager */
  held: boolean;
  /** while held: seq of the row at the top of the page on show */
  topSeq: number;
}

/** The rows of the pane, as the pager needs them: oldest first, the height measured where it is known, else estimated. */
export interface Rows {
  count: number;
  seqAt(i: number): number;
  heightAt(i: number): number;
}

export type MoreAction =
  | { kind: 'follow' } // scroll to the live end
  | { kind: 'hold'; top: number } // stop following; put row `top` at the top of the screen
  | { kind: 'none' };

export const caughtUp = (lastSeq: number): MoreState => ({ anchorSeq: lastSeq, held: false, topSeq: lastSeq });

/** After this long without output, what is on screen counts as read: the next page starts after it. */
export const QUIET_MS = 1000;

/** New output after a quiet spell: the rows up to `seenSeq` were on screen the whole time, so the player has read them. */
export function settle(s: MoreState, seenSeq: number, idleMs: number): MoreState {
  return !s.held && idleMs >= QUIET_MS && seenSeq > s.anchorSeq ? { ...s, anchorSeq: seenSeq, topSeq: seenSeq } : s;
}

/** Index of the first row whose seq is >= `seq` (rows.count when there is none). */
export function firstAtOrAfter(rows: Rows, seq: number): number {
  let lo = 0;
  let hi = rows.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rows.seqAt(mid) < seq) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Index of the first row whose seq is > `seq`. Seqs may be fractional (local lines): "after" is strict. */
export function firstAfter(rows: Rows, seq: number): number {
  let lo = 0;
  let hi = rows.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rows.seqAt(mid) <= seq) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** How many rows, from `top`, fit whole on a screen (at least one: a row taller than the screen is a page by itself). */
export function pageRows(rows: Rows, top: number, clientHeight: number): number {
  if (top >= rows.count) return 0;
  let used = 0;
  let n = 0;
  for (let i = top; i < rows.count; i++) {
    const h = rows.heightAt(i);
    if (n > 0 && used + h > clientHeight) break;
    used += h;
    n++;
    if (used >= clientHeight) break;
  }
  return n;
}

/** Rows after the last whole row on the page that starts at `top`: what is still waiting. Counted in rows, not pixels. */
export const waitingRows = (rows: Rows, top: number, clientHeight: number): number =>
  Math.max(0, rows.count - top - pageRows(rows, top, clientHeight));

/** The height of the rows from `from` on, stopping once it reaches `limit`. */
function heightFrom(rows: Rows, from: number, limit: number): number {
  let sum = 0;
  for (let i = from; i < rows.count && sum < limit; i++) sum += rows.heightAt(i);
  return sum;
}

/** New rows arrived (or sizes changed) while following: keep following, or, a screenful being in, hold at the first unseen row. */
export function moreFollow(s: MoreState, rows: Rows, clientHeight: number): { state: MoreState; action: MoreAction } {
  if (s.held) return { state: s, action: { kind: 'none' } };
  const first = firstAfter(rows, s.anchorSeq);
  if (first < rows.count && clientHeight > 0 && heightFrom(rows, first, clientHeight) >= clientHeight) {
    return { state: { ...s, held: true, topSeq: rows.seqAt(first) }, action: { kind: 'hold', top: first } };
  }
  return { state: s, action: { kind: 'follow' } };
}

/** The row at the top of the page on show while held. */
export const heldTop = (s: MoreState, rows: Rows): number => firstAtOrAfter(rows, s.topSeq);

/**
 * One screen forward: the page starts at the first row after the one shown. When what is left fits on a screen, the
 * player is caught up (the pane goes to the live end).
 */
export function morePage(
  s: MoreState,
  rows: Rows,
  clientHeight: number,
): { state: MoreState; top: number; caught: boolean } {
  const top = heldTop(s, rows);
  const next = top + Math.max(1, pageRows(rows, top, clientHeight));
  if (next >= rows.count || heightFrom(rows, next, clientHeight + 1) <= clientHeight) {
    return { state: caughtUp(rows.count ? rows.seqAt(rows.count - 1) : s.anchorSeq), top: next, caught: true };
  }
  return { state: { ...s, topSeq: rows.seqAt(next) }, top: next, caught: false };
}

/** The text of the paused indicator. */
export function pausedLabel(p: { paused: boolean; unread: number; more?: boolean }): string {
  if (p.more) return `--More-- (${p.unread})`;
  return `${p.unread > 0 ? `${p.unread} new line${p.unread === 1 ? '' : 's'}` : 'Paused'} \u00b7 jump to live (End)`;
}

export const pausedAria = (unread: number): string =>
  `More: ${unread} line${unread === 1 ? '' : 's'} waiting, press Page Down`;

interface KeyInfo {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/** Space or Tab pages a held pane, but only where it cannot be text being typed or a control being used. */
export function moreKey(e: KeyInfo, target: { held: boolean; inOutput: boolean; inInput: boolean; inputEmpty: boolean; control: boolean }): boolean {
  if (!target.held || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return false;
  if (e.key !== ' ' && e.key !== 'Tab') return false;
  if (target.inInput) return target.inputEmpty;
  return target.inOutput || !target.control;
}
