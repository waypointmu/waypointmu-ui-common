/** Moving between the output, the review pane and the input line, and typing across them. */

import { holdSpeech } from './announce';

export const INPUT_SELECTOR = '.inputline textarea, .inputline input';

export function inputElement(): HTMLTextAreaElement | HTMLInputElement | null {
  return document.querySelector<HTMLTextAreaElement | HTMLInputElement>(INPUT_SELECTOR);
}

export function focusInput(): boolean {
  const el = inputElement();
  if (!el || el.disabled) return false;
  if (document.activeElement === el) return true; // already there: no focus event, nothing to hold back
  holdSpeech(); // VoiceOver announces the focus and drops queued live region speech: what is said meanwhile waits a moment
  el.focus();
  return true;
}

export function focusOutput(): boolean {
  const el = document.querySelector<HTMLElement>('.output');
  if (!el) return false;
  el.focus();
  return true;
}

/** A key that types a character (with AltGr that is Ctrl+Alt on Windows). */
export function isPrintable(e: { key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean; getModifierState?: (k: never) => boolean }): boolean {
  if (e.key.length !== 1 && !/^[\p{L}\p{N}\p{P}\p{S}]$/u.test(e.key)) return false;
  if (e.metaKey) return false;
  if (e.ctrlKey || e.altKey) return !!(e.getModifierState as ((k: string) => boolean) | undefined)?.call(e, 'AltGraph');
  return true;
}

/** Put text into the input line at its caret, as if typed (React sees an input event). */
export function insertIntoField(el: HTMLTextAreaElement | HTMLInputElement, text: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  const next = el.value.slice(0, start) + text + el.value.slice(end);
  if (set) set.call(el, next);
  else el.value = next;
  el.setSelectionRange(start + text.length, start + text.length);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Typing in the output or the review pane: the printable key goes to the input line (focus moves there and the
 * character is inserted), as in VIPMud. Returns whether the key was taken. Keys that navigate (arrows, Page keys,
 * Tab, Escape, function keys) and every Ctrl/Alt/Meta chord are left alone, so a screen reader's own keys pass.
 */
export function forwardKeyToInput(e: KeyboardEvent | React.KeyboardEvent): boolean {
  if (e.defaultPrevented) return false;
  if (!isPrintable(e)) return false;
  const el = inputElement();
  if (!el || el.disabled) return false;
  e.preventDefault();
  el.focus();
  insertIntoField(el, e.key);
  return true;
}
