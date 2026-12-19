// What a screen reader says for a screen: the accessible name and description of the controls and of a dialog as it opens.
// Computed with the same helper as the voice-name walker (voice.ts). The budget test (brevity.test.tsx) and the before/after
// numbers in docs/accessibility-brevity.md come from here.
import { computeAccessibleDescription, computeAccessibleName } from 'dom-accessibility-api';

const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();
export const words = (s: string): number => (clean(s) === '' ? 0 : clean(s).split(' ').length);

export interface Spoken {
  name: string;
  description: string;
  role: string;
}

export function spoken(e: Element): Spoken {
  return { name: clean(computeAccessibleName(e)), description: clean(computeAccessibleDescription(e)), role: e.getAttribute('role') ?? e.tagName.toLowerCase() };
}

/** Every control a user can reach on a screen, in document order, with what is said for it. */
export function controls(root: ParentNode): Spoken[] {
  return [...root.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,[role=menuitem]')]
    .filter((e) => !e.closest('[hidden]') && e.getAttribute('type') !== 'hidden')
    .map(spoken);
}

/** The words heard when a dialog opens: its name, its description, then the control that has the focus (name and description). */
export function dialogOpen(dialog: HTMLElement): { text: string; words: number } {
  const d = spoken(dialog);
  const f = document.activeElement && dialog.contains(document.activeElement) ? spoken(document.activeElement) : null;
  const parts = [d.name, d.description, f?.name ?? '', f?.description ?? ''].filter(Boolean);
  const text = parts.join('. ');
  return { text, words: words(parts.join(' ')) };
}
