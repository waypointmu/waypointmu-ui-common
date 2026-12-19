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

function push(channel: Channel, texts: string[]): void {
  const fresh = texts.filter((t) => t.trim() !== '');
  if (fresh.length === 0) return;
  // the browser's call takes one string: lines of a batch are joined
  const native = useA11y.getState().nativeNotify ? nativeNotifier() : null;
  if (native) {
    try {
      native(fresh.join('\n'), channel === 'assertive');
      useAnnouncements.setState({ last: fresh[fresh.length - 1] });
      return;
    } catch {
      /* the call failed: the live region below is the fallback */
    }
  }
  useAnnouncements.setState((s) => {
    const added = fresh.map((text) => ({ id: ++nextId, text }));
    return { [channel]: [...s[channel], ...added].slice(-REGION_CAP[channel]), last: fresh[fresh.length - 1] } as Partial<AnnState>;
  });
}

/** A status message: polite, so it waits for the screen reader to finish what it is saying. */
export const announce = (text: string): void => push('polite', [text]);
/** An error: the one thing that may interrupt. */
export const announceAlert = (text: string): void => push('assertive', [text]);
/** New game lines, each its own node so a repeated line is still heard. */
export const speakGame = (lines: string[]): void => push('game', lines);
/** Empty the regions (the "quiet" command): what has not been spoken yet is not. */
export const silence = (): void => useAnnouncements.setState({ polite: [], assertive: [], game: [] });
export const resetAnnouncements = (): void => useAnnouncements.setState({ polite: [], assertive: [], game: [], last: '' });
