/*
 * A note of the program's own (the console, a "% " line) that only just misses the screen is scaled down to
 * one line, as wide blocks of world output are. Longer ones wrap. A client opts in with
 * data-wpmu-fit-notes on <html> (the phone app); game text is never touched.
 */
const MOST = 1.4;

/** The zoom that puts `text` on one line of `px` at character width `cw`; undefined leaves it alone. */
export function noteZoom(text: string, px: number, cw: number): number | undefined {
  const cols = Math.floor(px / cw);
  const n = text.trimEnd().length;
  if (n <= cols || n > cols * MOST) return undefined;
  return Math.floor((px / (n * cw * 1.02)) * 1000) / 1000;
}
