// A panel's title bar shows the window buttons it can do without (fold, float, own window) only
// while every tab name still reads in full beside them; the menu holds the same actions.
import { useLayoutEffect, useState } from 'react';

/** One button of the title bar, in pixels (widgets.css .ws-tools button). */
const TOOL = 22;
/** The bar's own padding and the gap before the buttons. */
const PAD = 14;

/** Whether the names, at their full widths, and `buttons` buttons are too wide for the bar. */
export function crowded(bar: number, names: number[], buttons: number): boolean {
  if (bar <= 0) return false;
  return names.reduce((s, w) => s + w + 2, 0) + buttons * TOOL + PAD > bar;
}

/** A ref for the title bar, and whether it is too narrow for all its buttons. The widths asked for
 * do not depend on the answer, so it settles at once. */
export function useCrowded(): [(el: HTMLElement | null) => void, boolean] {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const [full, setFull] = useState(false);
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => {
      const names = [...el.querySelectorAll<HTMLElement>('.ws-tabs > .ws-tab, :scope > .ws-name')];
      setFull(crowded(el.clientWidth, names.map((n) => n.scrollWidth), el.querySelectorAll('.ws-tools > button').length));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  });
  return [setEl, full];
}
