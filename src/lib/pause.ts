/** TF-style "more" pause logic: stop following output while the user is scrolled up. */

export interface PauseState {
  paused: boolean;
  unread: number; // lines that arrived while paused
  /** held by the pager (`/more on`, lib/more.ts) rather than by scrolling up */
  more?: boolean;
}

export const INITIAL_PAUSE: PauseState = { paused: false, unread: 0 };

export interface ScrollMetrics {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}

export const isAtBottom = (m: ScrollMetrics, threshold = 4): boolean =>
  m.scrollHeight - m.scrollTop - m.clientHeight <= threshold;

export type PauseEvent =
  | { type: 'scroll'; atBottom: boolean; movedUp: boolean; enabled: boolean }
  | { type: 'lines'; count: number }
  | { type: 'hold'; unread: number } // the pager filled a screen
  | { type: 'jump' };

export function pauseReducer(s: PauseState, e: PauseEvent): PauseState {
  switch (e.type) {
    case 'hold':
      return s.paused && s.more && s.unread === e.unread ? s : { paused: true, unread: e.unread, more: true };
    case 'scroll':
      // held by the pager: only reaching the live end lets go (scrolling up or down inside the held text does not)
      if (s.more) return e.atBottom ? INITIAL_PAUSE : s;
      if (!e.enabled) return s.paused ? INITIAL_PAUSE : s;
      if (e.atBottom) return s.paused || s.unread ? INITIAL_PAUSE : s;
      // Content growth can make "not at bottom" momentarily true; only a real upward move pauses.
      if (e.movedUp && !s.paused) return { paused: true, unread: 0 };
      return s;
    case 'lines':
      if (s.more) return s; // the pager counts what waits itself, in pixels
      return s.paused && e.count > 0 ? { ...s, unread: s.unread + e.count } : s;
    case 'jump':
      return INITIAL_PAUSE;
  }
}
