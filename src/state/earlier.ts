import type { Line } from "../api/types";

/**
 * A page of scrollback that begins with lines of no number of their own (seq 0) is the tab's
 * EARLIER history: what this computer kept of the tab's earlier relay sessions (the desktop's
 * history spool), which the engine puts before the session's own lines. The buffer would put a line
 * without a number after the newest line, so these are numbered here instead, below everything held
 * (restored scrollback is numbered the same way: negative, in order). The block is the start of the
 * history: nothing older can be asked for, so paging stops there.
 */
export interface Placed {
  lines: Line[];
  /** the page began with the earlier-history block */
  earlier: boolean;
}

/** `lowest`: the smallest number the buffer holds (0 when it holds none). */
export function placeEarlier(page: readonly Line[], lowest: number): Placed {
  let n = 0;
  while (n < page.length && page[n].seq === 0 && page[n].session !== "") n++;
  if (n === 0) return { lines: [...page], earlier: false };
  const base = Math.min(lowest, 0) - 1;
  const out: Line[] = [];
  for (let i = 0; i < n; i++) out.push({ ...page[i], seq: base - (n - 1 - i) });
  for (let i = n; i < page.length; i++) out.push(page[i]);
  return { lines: out, earlier: true };
}

/** A line the client draws as a divider: where history is missing, or cannot be read here. */
export const isHistoryGap = (l: Pick<Line, "kind">): boolean =>
  l.kind === "history-gap";
