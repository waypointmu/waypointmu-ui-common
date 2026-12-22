// "The game connection was lost, here is what was kept": the relay's `lost` frame and its close code 4410
// (wpmu internal/relay/held.go serveLost). A relay that stopped with a game open (crash, kill) kept the text it had written to
// disk. A client that asks to resume such a session gets `{"type":"lost",...}`, then the kept text, then the close 4410. This
// module is the reusable half: the words for it and a tiny store the tab's line reads. A host (web page, desktop link) calls
// `applyLost(sessionId, frame)` when it sees the frame, or `applyLostClose(sessionId, code)` for a 4410 that came without one.
import { create } from 'zustand';
import { announce } from '../a11y/announce';
import { useA11y } from '../a11y/store';

/** The close code of an attach to a game the relay lost. */
export const CLOSE_LOST = 4410;
export const isLostClose = (code: number | undefined): boolean => code === CLOSE_LOST;

/** The `lost` frame as the relay sends it. `start` and `end` are history offsets (bytes) of the kept text. */
export interface LostFrame {
  type?: 'lost';
  id?: string;
  /** The offset this client had seen up to (-1: none). */
  from?: number;
  start?: number;
  end?: number;
  /** "before": the kept text starts after what this client had, so some of what it missed is gone. "after": the client's offset is past what was kept. */
  gap?: 'before' | 'after';
  /** When the relay found the game lost (RFC 3339). */
  at?: string;
  reason?: string;
}

export interface LostInfo {
  session: string;
  frame: LostFrame;
  /** The sentence for the tab line and the screen reader. */
  text: string;
}

/** Whether a text frame is the `lost` frame (a host checks before it hands the frame to the terminal). */
export function parseLostFrame(text: string): LostFrame | undefined {
  if (!text.startsWith('{')) return undefined;
  try {
    const f = JSON.parse(text) as LostFrame;
    return f && f.type === 'lost' ? f : undefined;
  } catch {
    return undefined;
  }
}

const size = (n: number): string => (n < 1024 ? `${n} bytes` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

function clock(at: string | undefined): string {
  if (!at) return '';
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** The line: what happened, what is shown above, what is missing, what to do. Names no device. */
export function lostText(f: LostFrame | undefined): string {
  const at = clock(f?.at);
  const kept = f && typeof f.start === 'number' && typeof f.end === 'number' && f.end > f.start ? f.end - f.start : 0;
  const parts = [`The game connection was lost when the relay stopped${at ? ` (${at})` : ''}.`];
  if (kept > 0) parts.push(`${size(kept)} of the text was kept and is shown above.`);
  else parts.push('No text was kept for this game.');
  if (f?.gap === 'before') parts.push('Part of what you had not yet read is gone.');
  else if (f?.gap === 'after') parts.push('The last moments before the stop were not kept.');
  parts.push('Anything typed after that did not reach the game. Connect again to continue.');
  return parts.join(' ');
}

interface LostState {
  bySession: Record<string, LostInfo>;
  set(i: LostInfo): void;
  dismiss(session: string): void;
}

export const useLost = create<LostState>((set) => ({
  bySession: {},
  set: (i) => set((s) => ({ bySession: { ...s.bySession, [i.session]: i } })),
  dismiss: (session) =>
    set((s) => {
      const { [session]: _gone, ...bySession } = s.bySession;
      return { bySession };
    }),
}));

export const resetLost = (): void => useLost.setState({ bySession: {} });

/** The host saw a `lost` frame for a session: show the line, and say it in Accessibility mode. */
export function applyLost(session: string, frame: LostFrame | undefined): LostInfo {
  const info: LostInfo = { session, frame: frame ?? {}, text: lostText(frame) };
  useLost.getState().set(info);
  if (useA11y.getState().enabled) announce(info.text, 'high');
  return info;
}

/** The host saw close 4410 (with or without the frame before it). A frame already applied is kept. */
export function applyLostClose(session: string, code: number | undefined): LostInfo | undefined {
  if (!isLostClose(code)) return undefined;
  return useLost.getState().bySession[session] ?? applyLost(session, undefined);
}

/** The engine's `lost` event: a host that parses frames itself (the desktop link) emits it with the session and the frame. */
export interface LostEvent {
  session: string;
  frame?: LostFrame;
}
export const applyLostEvent = (e: LostEvent): LostInfo => applyLost(e.session, e.frame);
