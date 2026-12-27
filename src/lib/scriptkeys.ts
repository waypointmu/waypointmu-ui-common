// The chords scripts bound (wpmu.keys). A key handler cannot wait for the engine, so the window
// keeps what the engine last said each session's bindings take (scriptKeys, the "scriptkeys"
// event) and gives such a press to scriptKey instead of the input line.

export interface ChordKey {
  key: string;
  code?: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

const NAMED: Record<string, string> = {
  Escape: 'Esc',
  Tab: 'Tab',
  Enter: 'Enter',
  ' ': 'Space',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
};

const NUMPAD: Record<string, string> = {
  Add: 'Add',
  Subtract: 'Subtract',
  Multiply: 'Multiply',
  Divide: 'Divide',
  Decimal: 'Decimal',
  Enter: 'Enter',
  Equal: 'Equal',
};

/** The chord of a keystroke as the engine spells it (keys.Canonical), or null for one with none. */
export function chordOf(e: ChordKey): string | null {
  let key: string | null = null;
  let shift = e.shiftKey;
  const pad = /^Numpad(\d|Add|Subtract|Multiply|Divide|Decimal|Enter|Equal)$/.exec(e.code ?? '');
  const physical = /^(?:Key([A-Z])|Digit(\d))$/.exec(e.code ?? '');
  if (pad) key = 'Num' + (NUMPAD[pad[1]] ?? pad[1]); // its own key, whatever Num Lock says
  else if (/^F([1-9]|1\d|2[0-4])$/.test(e.key)) key = e.key;
  else if (NAMED[e.key]) key = NAMED[e.key];
  else if ((e.ctrlKey || e.altKey || e.metaKey) && physical) {
    // macOS Option composes a character: the physical key is what a binding names
    key = (physical[1] ?? physical[2]).toLowerCase();
  } else if ([...e.key].length === 1 && e.key !== '+') {
    key = /\p{L}/u.test(e.key) ? e.key.toLowerCase() : e.key;
    // Shift is already in the character ("?"), except for letters and with another modifier
    if (!/\p{L}/u.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) shift = false;
  }
  if (!key) return null;
  return (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (shift ? 'Shift+' : '') + (e.metaKey ? 'Meta+' : '') + key;
}

const bound = new Map<string, Set<string>>();

export function setScriptKeys(sessionId: string, chords: readonly string[]): void {
  if (chords.length === 0) bound.delete(sessionId);
  else bound.set(sessionId, new Set(chords));
}

/** The chord of the keystroke when a script binding of the session takes it, else null. */
export function scriptChord(sessionId: string, e: ChordKey): string | null {
  if (!bound.has(sessionId)) return null;
  const c = chordOf(e);
  return c && bound.get(sessionId)?.has(c) ? c : null;
}
