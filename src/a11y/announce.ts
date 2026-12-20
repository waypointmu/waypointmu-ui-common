/*
 * The announcer: one place everything spoken goes through. Three channels, each a visually hidden live
 * region mounted once (Announcer.tsx):
 *   polite    status messages (connection changes, pause, activity elsewhere, command results)
 *   assertive errors only (never game text)
 *   game      new lines of the foreground world, append-only
 * Where the browser has ariaNotify() (feature-detected) it is used instead of the DOM, and the region is
 * not written (it would be spoken twice); otherwise the region is the fallback. The regions keep a
 * bounded number of nodes: old ones are removed, which a screen reader does not announce.
 */
import { create } from 'zustand';
import { useA11y } from './store';
import { nativeActive, sendNative } from './nativeAnnounce';
import type { Priority } from './pacer';
import { logAnnounce, logDrop } from './debuglog';

export type Channel = 'polite' | 'assertive' | 'game';

export interface Message {
  id: number;
  text: string;
}

/** DOM cap per region: the most nodes it ever holds. */
export const REGION_CAP: Record<Channel, number> = { polite: 12, assertive: 4, game: 60 };

interface AnnState {
  polite: Message[];
  assertive: Message[];
  game: Message[];
  /** Everything announced, newest last (the tests and "repeat last"). */
  last: string;
}

let nextId = 0;
export const useAnnouncements = create<AnnState>(() => ({ polite: [], assertive: [], game: [], last: '' }));

type Notifier = { ariaNotify?: (text: string, opts?: { priority?: 'normal' | 'high' }) => void };

/** The browser's native announcement call, if there is one. */
export function nativeNotifier(): ((text: string, high: boolean) => void) | null {
  if (typeof document === 'undefined') return null;
  const d = document as unknown as Notifier;
  if (typeof d.ariaNotify === 'function')
    return (t, high) => (d.ariaNotify as NonNullable<Notifier['ariaNotify']>).call(document, t, { priority: high ? 'high' : 'normal' });
  const root = document.documentElement as unknown as Notifier;
  if (typeof root.ariaNotify === 'function')
    return (t, high) => (root.ariaNotify as NonNullable<Notifier['ariaNotify']>).call(document.documentElement, t, { priority: high ? 'high' : 'normal' });
  return null;
}

/**
 * How long a spoken node stays in its region. The regions are page text as well as live regions: browse mode meets whatever is in them
 * when the reader arrows through the page, so a node is removed once it has certainly been read (a screen reader reads an addition when
 * it is added; removing it later is not announced). The regions themselves stay in the page and stay exposed: a live region that is
 * hidden or created late is not spoken. The review pane and the log keep the record.
 */
export const REGION_LINGER_MS = 8000;
/** Changeable for tests that move a fake clock far ahead and read the regions afterwards. */
export const regionTiming = { lingerMs: REGION_LINGER_MS };

function toRegion(channel: Channel, fresh: string[]): void {
  const added = fresh.map((text) => ({ id: ++nextId, text }));
  useAnnouncements.setState((s) => ({ [channel]: [...s[channel], ...added].slice(-REGION_CAP[channel]), last: fresh[fresh.length - 1] }) as Partial<AnnState>);
  const gone = new Set(added.map((m) => m.id));
  setTimeout(() => {
    useAnnouncements.setState((s) => (s[channel].some((m) => gone.has(m.id)) ? ({ [channel]: s[channel].filter((m) => !gone.has(m.id)) } as Partial<AnnState>) : s));
  }, regionTiming.lingerMs);
}

/**
 * A focus change makes VoiceOver say what it focused and drops the live region speech it had queued. So speech that is made while
 * the focus is moving (a world connects, the input line is focused) is held back for a moment, in order, and said after the focus
 * announcement. `holdSpeech` is called by whatever moves the focus.
 */
export const FOCUS_HOLD_MS = 450;
let heldUntil = 0;
let heldTimer: ReturnType<typeof setTimeout> | undefined;
let held: Array<() => void> = [];
export function holdSpeech(ms = FOCUS_HOLD_MS): void {
  heldUntil = Math.max(heldUntil, Date.now() + ms);
}
function releaseHeld(): void {
  heldTimer = undefined;
  const rest = held;
  held = [];
  for (const f of rest) f();
}

function push(channel: Channel, texts: string[], priority?: Priority): void {
  const fresh = texts.filter((t) => t.trim() !== '');
  if (fresh.length === 0) return;
  if (Date.now() < heldUntil || held.length > 0) {
    held.push(() => push(channel, texts, priority));
    if (!heldTimer) heldTimer = setTimeout(releaseHeld, Math.max(0, heldUntil - Date.now()));
    return;
  }
  // the system's own announcement call, when the player asked for it: it takes the text INSTEAD of the live region (never both)
  if (nativeActive()) {
    const high = priority ? priority === 'high' : channel === 'assertive';
    useAnnouncements.setState({ last: fresh[fresh.length - 1] });
    if (sendNative(fresh.join('\n'), high ? 'high' : 'normal', (t) => toRegion(channel, t.split('\n')))) {
      logAnnounce('native', [fresh.join('\n')], { priority: high ? 'assertive' : 'polite' });
      return;
    }
  }
  // the browser's call takes one string: lines of a batch are joined
  const native = useA11y.getState().nativeNotify ? nativeNotifier() : null;
  if (native) {
    try {
      native(fresh.join('\n'), channel === 'assertive');
      logAnnounce('ariaNotify', [fresh.join('\n')], { priority: channel === 'assertive' ? 'assertive' : 'polite', source: channel === 'game' ? 'game line' : undefined });
      useAnnouncements.setState({ last: fresh[fresh.length - 1] });
      return;
    } catch {
      /* the call failed: the live region below is the fallback */
    }
  }
  logAnnounce(channel === 'assertive' ? 'alert' : channel, fresh);
  toRegion(channel, fresh);
}

/** A status message: polite, so it waits for the screen reader to finish what it is saying. */
export const announce = (text: string, priority?: Priority): void => push('polite', [text], priority);
/** An error: the one thing that may interrupt. */
export const announceAlert = (text: string): void => push('assertive', [text]);
/** New game lines, each its own node so a repeated line is still heard. */
export const speakGame = (lines: string[], priority?: Priority): void => push('game', lines, priority);
/** Empty the regions (the "quiet" command): what has not been spoken yet is not. */
/** Things that hold speech back (the pacer's queue) and must forget it when the player says "quiet". */
export const silenceHooks = new Set<() => void>();
export const silence = (): void => {
  const st = useAnnouncements.getState();
  const n = st.polite.length + st.assertive.length + st.game.length;
  if (n > 0) logDrop('quiet command', n, `${n} ${n === 1 ? 'node' : 'nodes'} removed from the live regions`);
  for (const h of silenceHooks) h();
  useAnnouncements.setState({ polite: [], assertive: [], game: [] });
};
export const resetAnnouncements = (): void => {
  heldUntil = 0;
  held = [];
  if (heldTimer) clearTimeout(heldTimer);
  heldTimer = undefined;
  useAnnouncements.setState({ polite: [], assertive: [], game: [], last: '' });
};
