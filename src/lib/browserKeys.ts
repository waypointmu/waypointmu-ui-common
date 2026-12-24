/**
 * Combinations a browser owns: select all, copy, paste, cut, undo, redo, find, location, new tab, close tab, reload, new window and the
 * tab-number keys. The web build never takes them for a TinyFugue binding or an editing key.
 */
export function browserOwnedKey(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;
  return /^[acvxzyflrtwn0-9]$/i.test(e.key);
}
