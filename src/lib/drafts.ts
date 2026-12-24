/**
 * Unsent input text ("draft"), where the cursor and selection were, and the editor-mode flag, kept per WORLD (lib/worldkey.ts: the
 * stable world id, never the display name) so what was typed survives tab switches, /dc, reconnects and restarts. A closed world's
 * draft is purged (purgeDraft). Nothing here ever moves text from one key to another. localStorage can be missing or throw (private windows, blocked storage):
 * everything falls back to memory and never throws.
 */
export interface InputDraft {
  editor: boolean;
  text: string;
  /** Where the caret was (UTF-16 index); absent in a draft saved before the caret was kept. */
  cursor?: number;
  /** The far end of the selection when something was selected (cursor is then its start). */
  selEnd?: number;
}

const PREFIX = 'squat.input.';
const mem = new Map<string, InputDraft>();
/** Keys whose world was just closed: the closing tab's input line still saves on its way out, and that must not bring the draft back. */
const closed = new Set<string>();

const clampIdx = (n: unknown, len: number): number | undefined =>
  typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(len, Math.floor(n))) : undefined;

export function loadDraft(key: string): InputDraft {
  closed.delete(key); // the world is open again: it saves as usual
  const m = mem.get(key);
  if (m) return m;
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (raw) {
      const v = JSON.parse(raw) as Partial<InputDraft>;
      const text = typeof v.text === 'string' ? v.text : '';
      const d: InputDraft = { editor: v.editor === true, text };
      const cursor = clampIdx(v.cursor, text.length);
      if (cursor !== undefined) d.cursor = cursor;
      const selEnd = clampIdx(v.selEnd, text.length);
      if (selEnd !== undefined && cursor !== undefined && selEnd !== cursor) d.selEnd = selEnd;
      mem.set(key, d);
      return d;
    }
  } catch {
    /* storage unavailable or corrupt: start empty */
  }
  return { editor: false, text: '' };
}

export function saveDraft(key: string, d: InputDraft): void {
  if (closed.has(key)) return;
  mem.set(key, d);
  try {
    if (!d.editor && d.text === '') window.localStorage.removeItem(PREFIX + key);
    else window.localStorage.setItem(PREFIX + key, JSON.stringify(d));
  } catch {
    /* quota or storage disabled: the in-memory copy still survives tab switches */
  }
}

/** The world was closed (the X on its tab): its unsent text is gone for good. */
export function purgeDraft(key: string): void {
  mem.delete(key);
  closed.add(key);
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    /* storage unavailable */
  }
}

export function clearDrafts(): void {
  mem.clear();
  closed.clear();
}

const PREF = 'squat.editor.prefs';
export interface EditorPrefs {
  wrap: boolean;
  lineNumbers: boolean;
}
export function loadEditorPrefs(): EditorPrefs {
  try {
    const v = JSON.parse(window.localStorage.getItem(PREF) ?? '{}') as Partial<EditorPrefs>;
    return { wrap: v.wrap === true, lineNumbers: v.lineNumbers !== false };
  } catch {
    return { wrap: false, lineNumbers: true };
  }
}
export function saveEditorPrefs(p: EditorPrefs): void {
  try {
    window.localStorage.setItem(PREF, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}
