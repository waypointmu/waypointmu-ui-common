// Where the input bar's layout menu opens, and which item an arrow key lands on. Pure, so both are testable
// without a window.

export type MenuSide = 'up' | 'down';

/**
 * The side of its anchor the menu opens on. `anchor` is the pinned bar (or the floating box) in the viewport;
 * the menu prefers `prefer` (up from the bottom-left icon, down from a floating title strip) and flips only
 * when that side cannot hold `menuH` and the other can. When neither fits, the roomier side wins.
 */
export function menuSide(anchor: { top: number; bottom: number }, menuH: number, viewH: number, prefer: MenuSide): MenuSide {
  const up = anchor.top;
  const down = viewH - anchor.bottom;
  const room = (s: MenuSide): number => (s === 'up' ? up : down);
  const other: MenuSide = prefer === 'up' ? 'down' : 'up';
  if (room(prefer) >= menuH) return prefer;
  if (room(other) >= menuH) return other;
  return room(prefer) >= room(other) ? prefer : other;
}

/** The next enabled item index for an arrow/Home/End key, wrapping; -1 when nothing can take focus. */
export function menuStep(key: string, cur: number, enabled: readonly boolean[]): number {
  const n = enabled.length;
  if (!n || !enabled.some(Boolean)) return -1;
  const from = key === 'Home' ? -1 : key === 'End' ? n : cur;
  const dir = key === 'ArrowUp' || key === 'End' ? -1 : 1;
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return cur;
  for (let i = 1; i <= n; i++) {
    const k = (((from + dir * i) % n) + n) % n;
    if (enabled[k]) return k;
  }
  return cur;
}
