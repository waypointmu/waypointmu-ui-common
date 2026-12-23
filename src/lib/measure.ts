/**
 * The width of one cell of a monospace font: measured at 20 times the size and divided back, so a browser that
 * rounds small text metrics does not make 13px text 8 px instead of 7.8 (that is two columns wrong over 150).
 * Falls back to 0.6 em when there is no canvas.
 */
export function charWidth(fontFamily: string, fontSize: number): number {
  try {
    const ctx = document.createElement('canvas').getContext('2d');
    if (ctx) {
      ctx.font = `${fontSize * 20}px ${fontFamily}`;
      const w = ctx.measureText('M').width / 20;
      if (w > 0) return w;
    }
  } catch {
    /* fall back to the estimate */
  }
  return fontSize * 0.6;
}

/**
 * Terminal size (cols x rows) of a text area for NAWS. `width` is the room the text itself has (the caller takes
 * off padding, the scrollbar and any column beside the text, such as timestamps). Null when it cannot be measured.
 */
export function measureCells(
  width: number,
  height: number,
  fontFamily: string,
  fontSize: number,
  lineHeight: number,
): { cols: number; rows: number } | null {
  if (width <= 0 || height <= 0) return null;
  const cw = charWidth(fontFamily, fontSize);
  // a hair under the exact quotient: 1197/7.8 style sums that land on a whole column by rounding must not
  // tell the game a column the text does not have (the line would wrap one character from the end)
  return { cols: Math.max(20, Math.floor(width / cw + 1e-6)), rows: Math.max(5, Math.floor(height / lineHeight)) };
}

/**
 * The columns the text of an output pane really has: the pane's content box (padding and scrollbar off) less the
 * timestamp column and the gap after it when timestamps are shown. The font is the one the browser applies to the
 * pane, not the setting it was meant to come from.
 */
export function paneCells(el: HTMLElement, fallbackFamily: string, fallbackSize: number, lineHeight: number) {
  const cs = getComputedStyle(el);
  const family = cs.fontFamily || fallbackFamily;
  const size = parseFloat(cs.fontSize) || fallbackSize;
  const inside = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  let beside = 0;
  const ts = el.querySelector<HTMLElement>('.row .ts');
  if (ts) {
    const row = ts.parentElement ? getComputedStyle(ts.parentElement) : null;
    beside = ts.getBoundingClientRect().width + (row ? parseFloat(row.columnGap) || 0 : 0);
  }
  const c = measureCells(el.clientWidth - inside - beside, el.clientHeight, family, size, lineHeight);
  return c;
}
