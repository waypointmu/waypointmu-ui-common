/*
 * Accessibility shortcuts. Every one is Alt+Shift+<letter> (Option+Shift on a Mac), matched on the physical
 * key (event.code) so a Mac's composed characters and non-US layouts do not matter.
 *
 * Why these avoid screen reader keys: NVDA uses Insert or CapsLock, JAWS Insert (CapsLock on laptops), Narrator
 * CapsLock or Insert, VoiceOver Control+Option. None of those modifiers is used here. Alt+Shift alone is not
 * used (Windows switches keyboard layout on it); Control+Alt is not used (that is AltGr, which types characters
 * on many layouts). Alt+Shift+M (mute sound) and Alt+Shift+Arrows (resize) already existed in the client.
 */
import type { KeyLike } from '../lib/keymap';

export type A11yAction =
  | 'toggle-mode'
  | 'review'
  | 'focus-input'
  | 'focus-output'
  | 'read-newest'
  | 'read-previous'
  | 'read-next'
  | 'read-last'
  | 'read-room'
  | 'time'
  | 'status'
  | 'quiet'
  | 'activity'
  | 'rules'
  | 'review-raw'
  | 'read-raw'
  | 'why'
  | 'manager'
  | 'reconnect'
  | 'mark'
  | 'table'
  | 'worlds'
  | 'menu'
  | 'dismiss-toast';

export const A11Y_KEYS: Record<string, { action: A11yAction; label: string; what: string }> = {
  KeyA: { action: 'toggle-mode', label: 'Alt+Shift+A', what: 'Turn Accessibility mode on or off' },
  KeyR: { action: 'review', label: 'Alt+Shift+R', what: 'Open the review pane (Escape closes it)' },
  KeyI: { action: 'focus-input', label: 'Alt+Shift+I', what: 'Go to the input line' },
  KeyO: { action: 'focus-output', label: 'Alt+Shift+O', what: 'Go to the game output' },
  KeyL: { action: 'read-newest', label: 'Alt+Shift+L', what: 'Read the newest line' },
  KeyP: { action: 'read-previous', label: 'Alt+Shift+P', what: 'Read the previous line, moving back through the output' },
  KeyN: { action: 'read-next', label: 'Alt+Shift+N', what: 'Read the next line, moving forward' },
  KeyB: { action: 'read-last', label: 'Alt+Shift+B', what: 'Read the last lines again (how many is a preference)' },
  KeyG: { action: 'read-room', label: 'Alt+Shift+G', what: 'Read the newest room description again, all of it' },
  KeyT: { action: 'time', label: 'Alt+Shift+T', what: 'Say the time and how long this world has been connected' },
  KeyS: { action: 'status', label: 'Alt+Shift+S', what: 'Say where you are: world, state, activity in other worlds' },
  KeyW: { action: 'activity', label: 'Alt+Shift+W', what: 'Read the new lines waiting in every world' },
  KeyU: { action: 'rules', label: 'Alt+Shift+U', what: 'Open the announcement rules: what the client says for lines you choose' },
  KeyC: { action: 'review-raw', label: 'Alt+Shift+C', what: 'Switch the review pane between the clean text and the raw lines' },
  KeyE: { action: 'read-raw', label: 'Alt+Shift+E', what: 'Read the line you are on exactly as the game sent it' },
  KeyY: { action: 'why', label: 'Alt+Shift+Y', what: 'Say why the line you are on was changed' },
  KeyF: { action: 'manager', label: 'Alt+Shift+F', what: 'Open the Accessibility manager: filters, verbosity and sounds' },
  KeyK: { action: 'reconnect', label: 'Alt+Shift+K', what: 'Reconnect this world when it has disconnected' },
  KeyJ: { action: 'mark', label: 'Alt+Shift+J', what: 'Put a marker in the accessibility log (when the log is on), to line it up with what you heard' },
  KeyD: { action: 'table', label: 'Alt+Shift+D', what: 'Open the newest table the game sent as a real table, for your screen reader\'s table keys' },
  KeyV: { action: 'worlds', label: 'Alt+Shift+V', what: 'Open Switch world: the open worlds and the saved ones' },
  KeyH: { action: 'menu', label: 'Alt+Shift+H', what: 'Open the menu: Worlds, Preferences, Help and the rest' },
  KeyX: { action: 'dismiss-toast', label: 'Alt+Shift+X', what: 'Dismiss the newest message (an error stays until you do)' },
  KeyQ: { action: 'quiet', label: 'Alt+Shift+Q', what: 'Stop what is waiting to be spoken' },
};

/** How the spoken "N more lines" note names the review key. */
export const REVIEW_KEY = 'Alt+Shift+R';

/** The action a key event is, or null. Only the mode switch works while the mode is off. */
export function a11yKeyAction(e: KeyLike & { code?: string }, modeOn: boolean): A11yAction | null {
  if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || !e.code) return null;
  const k = A11Y_KEYS[e.code];
  if (!k) return null;
  // the marker works whenever the log may be on: a tester presses it in any screen
  if (!modeOn && k.action !== 'toggle-mode' && k.action !== 'mark') return null;
  return k.action;
}

/** The keys as a readable list (the help text and `/accessibility keys`). */
export const keyListText = (): string =>
  Object.values(A11Y_KEYS)
    .map((k) => `${k.label}: ${k.what}`)
    .join('. ');
