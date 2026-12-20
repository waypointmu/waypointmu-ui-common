/*
 * Speaking through the system's own announcement call (macOS VoiceOver: NSAccessibilityAnnouncementRequestedNotification),
 * instead of the hidden live region. Off unless the host offers it AND the player turned it on ("Speak through VoiceOver
 * announcements (macOS)"). Never both: when this path takes a text, the live region does not get it.
 *
 * The host (the desktop app) says what it can do through the engine: announceNativeAvailable() and announceNative().
 * If a call fails (false, or an exception) the text is spoken through the live region instead and the path is switched off
 * for the rest of the run, so one broken call does not silence the game. Nothing here is stored or logged: the text is
 * spoken on this computer and goes nowhere else (docs/accessibility-privacy.md).
 */
import { create } from 'zustand';
import { useA11y } from './store';

export type NativePriority = 'high' | 'normal' | 'low';
export type NativeSend = (text: string, priority: NativePriority) => Promise<boolean>;

interface HostState {
  send: NativeSend | null;
  /** a call failed: back to the live region until the player turns the setting off and on */
  failed: boolean;
}

export const useNativeHost = create<HostState>(() => ({ send: null, failed: false }));

/** Called by the app when it knows what the host offers (null: nothing). */
export function setNativeHost(send: NativeSend | null): void {
  useNativeHost.setState({ send, failed: false });
  useA11y.setState({ nativeAvailable: send !== null }); // the manager shows its setting only when the host can do it
}

/** Is the native path taking the speech now? */
export function nativeActive(): boolean {
  const h = useNativeHost.getState();
  return !h.failed && !!h.send && useA11y.getState().nativeAvailable && useA11y.getState().nativeAnnounce;
}

/**
 * Hand a text to the system. `fallback` is called with the text if the call fails (the live region then speaks it).
 * Returns true when the native path took it (the caller must not also write it to the live region).
 */
export function sendNative(text: string, priority: NativePriority, fallback: (text: string) => void): boolean {
  const h = useNativeHost.getState();
  if (!nativeActive() || !h.send) return false;
  const fail = (): void => {
    useNativeHost.setState({ failed: true });
    fallback(text);
  };
  try {
    h.send(text, priority).then((ok) => ok || fail(), fail);
  } catch {
    fail();
    return true;
  }
  return true;
}

/** Turning the setting off and on again gives a failed path another try. */
useA11y.subscribe((s, prev) => {
  if (s.nativeAnnounce !== prev.nativeAnnounce) useNativeHost.setState({ failed: false });
});
