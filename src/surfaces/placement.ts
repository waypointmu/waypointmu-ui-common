// Where an item sits in its region: pure functions the components and the tests share.
import type { SlotAnchor, SlotEntry, SlotLen } from '../api/types';

/** The most an over item may be drawn at unless the player allows overlays to dim the text. */
export const MAX_OVER_OPACITY = 0.85;

/** The most of its region an item drawn over it may take, in percent: the text area is protected more. */
export function overCap(entry: Pick<SlotEntry, 'window'>): number {
  return entry.window === 'textport' ? 30 : 50;
}

/** A region of a window: a band of its content rectangle, in percent of it (the others: all of it). */
export function regionBand(region: string | undefined): { left: number; top: number; width: number; height: number } {
  switch (region) {
    case 'top':
      return { left: 0, top: 0, width: 100, height: 25 };
    case 'bottom':
      return { left: 0, top: 75, width: 100, height: 25 };
    case 'left':
      return { left: 0, top: 0, width: 25, height: 100 };
    case 'right':
      return { left: 75, top: 0, width: 25, height: 100 };
    default:
      return { left: 0, top: 0, width: 100, height: 100 };
  }
}

const len = (l: SlotLen | undefined, cap: number | null): string | undefined => {
  if (!l) return undefined;
  if (l.pct) return `${cap ? Math.min(cap, l.pct) : l.pct}%`;
  if (l.px) return `${l.px}px`;
  return undefined;
};

/** The opacity an over item is drawn at. */
export function overOpacity(entry: Pick<SlotEntry, 'opacity'>, allowDim: boolean): number {
  const want = entry.opacity ?? MAX_OVER_OPACITY;
  return allowDim ? Math.min(1, want) : Math.min(MAX_OVER_OPACITY, want);
}

/** CSS for an item drawn over its region: anchored, sized, never past its share of the region. */
export function overStyle(entry: SlotEntry, allowDim: boolean): Record<string, string | number> {
  const cap = overCap(entry);
  const a: SlotAnchor = entry.anchor ?? 'ne';
  const style: Record<string, string | number> = {
    position: 'absolute',
    maxWidth: `${cap}%`,
    maxHeight: `${cap}%`,
    opacity: overOpacity(entry, allowDim),
  };
  const w = len(entry.size?.w, cap);
  const h = len(entry.size?.h, cap);
  if (w) style.width = w;
  if (h) style.height = h;
  if (a === 'fill') {
    // never the whole region: the most the caps allow, centred
    style.left = '50%';
    style.top = '50%';
    style.transform = 'translate(-50%, -50%)';
    return style;
  }
  const v = a.includes('n') ? 'top' : a.includes('s') ? 'bottom' : null;
  const hz = a.includes('w') ? 'left' : a.includes('e') ? 'right' : null;
  if (v) style[v] = 0;
  if (hz) style[hz] = 0;
  if (!v || !hz) {
    // an edge-centred anchor: centred on the other axis
    if (!v) {
      style.top = '50%';
      style.transform = `${(style.transform as string) ?? ''} translateY(-50%)`.trim();
    }
    if (!hz) {
      style.left = '50%';
      style.transform = `${(style.transform as string) ?? ''} translateX(-50%)`.trim();
    }
  }
  return style;
}

/** Which side of its region a strip item (inline or edge) takes. */
export function stripSide(entry: Pick<SlotEntry, 'mode' | 'anchor' | 'region'>): 'top' | 'bottom' | 'left' | 'right' {
  if (entry.mode === 'inline') {
    const r = entry.region;
    return r === 'bottom' ? 'bottom' : r === 'left' ? 'left' : r === 'right' ? 'right' : 'top';
  }
  const a = entry.anchor ?? 's';
  return a.startsWith('n') ? 'top' : a === 'w' || a === 'nw' || a === 'sw' ? 'left' : a === 'e' || a === 'ne' || a === 'se' ? 'right' : 'bottom';
}
