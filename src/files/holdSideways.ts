// SPDX-License-Identifier: GPL-3.0-or-later
//
// The File Manager never scrolls sideways. Its roots and panes are overflow-x: hidden with min-width: 0 children, so nothing
// should be wider than they are; but dragging a text selection past an edge scrolls the nearest scrollable ancestor, even an
// overflow: hidden one, and anything that does overflow (a wide table, a long unbroken name) lets it. This puts the pane back:
// a scroll event on one of these elements that left it scrolled sideways sets it to 0 again. Text inside a wide table or a
// diff scrolls in its own container (.wpf-xscroll), which is not in the list.
import { useEffect } from 'react';

/** The roots, panes and drawers that must stay at scrollLeft 0. */
export const HOLD_SIDEWAYS = '.wpf, .wpf-card, .wpf-body, .wpa, .wpa-body, .wpa-editor, .wpa-files, .wpa-results, .wpa-output, .wpp-side, .wpp-results, .wpp-scroll, .wpg-pane, .wpg-game, .wbres, .wbres-body';

let users = 0;
const hold = (e: Event): void => {
  const t = e.target;
  if (t instanceof HTMLElement && t.scrollLeft !== 0 && t.matches(HOLD_SIDEWAYS)) t.scrollLeft = 0;
};

/** Holds the File Manager's roots and panes at scrollLeft 0 while the component is mounted (one listener for all users). */
export function useHoldSideways(): void {
  useEffect(() => {
    if (users++ === 0) document.addEventListener('scroll', hold, true);
    return () => {
      if (--users === 0) document.removeEventListener('scroll', hold, true);
    };
  }, []);
}
