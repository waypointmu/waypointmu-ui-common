// A block of preformatted lines given its size in pixels (a text map, a banner) is art: clipped it
// says nothing. When its box is smaller than it is, it is drawn smaller, never larger.
import { useLayoutEffect, useState } from 'react';
import type { Node } from './types';

const cssOf = (node: Node): Record<string, unknown> | undefined => (node.props?.style as { css?: Record<string, unknown> } | undefined)?.css;

export function isArt(node: Node): boolean {
  const kids = node.children ?? [];
  return (
    kids.length >= 3 &&
    kids.every((k) => {
      const css = cssOf(k);
      return css?.['white-space'] === 'pre' && !!css['font-size'];
    })
  );
}

/** How much smaller art of the natural size w x h is drawn in a box, 1 when it fits. */
export function artScale(w: number, h: number, boxW: number, boxH: number): number {
  const by = (have: number, need: number) => (have > 0 && need > have + 1 ? have / need : 1);
  return Math.min(by(boxW, w), by(boxH, h));
}

/** The smallest art is drawn: below this it scrolls instead. */
const LEAST = 0.3;

/** How far the panel holding el runs over its height: the containers between grow with what they
 * hold, so it is often only the panel that is too small. */
export function overflowAbove(el: Element): { over: number; panel: Element } {
  let over = 0;
  let panel = el.parentElement ?? el;
  for (let a = el.parentElement; a; a = a.parentElement) {
    over = Math.max(over, a.scrollHeight - a.clientHeight);
    panel = a;
    if (a.classList.contains('ws-content') || a.classList.contains('mw-fill')) break;
  }
  return { over, panel };
}

/** A ref for the element of node; it does nothing unless the node is art. */
export function useFitArt(node: Node): (el: HTMLElement | null) => void {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const art = isArt(node);
  useLayoutEffect(() => {
    if (!art || !el) return;
    const fit = () => {
      el.style.zoom = '';
      const { over } = overflowAbove(el);
      const h = el.scrollHeight;
      const k = Math.max(LEAST, artScale(el.scrollWidth, h, el.clientWidth, h - over));
      if (k < 1) el.style.zoom = String(Math.floor(k * 1000) / 1000);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(fit);
    seen.observe(el.closest('.ws-content') ?? overflowAbove(el).panel);
    return () => seen.disconnect();
  });
  return setEl;
}
