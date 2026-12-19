import { computeAccessibleName } from 'dom-accessibility-api';
import { expect } from 'vitest';

/** The text a screen reader user gets from the outline: landmarks, headings and the controls in order. */
export function outline(root: HTMLElement): string[] {
  const out: string[] = [];
  const sel = 'header,nav,main,form,footer,aside,section[aria-label],h1,h2,h3,button,a[href],input,select,textarea,[role=menuitem],[role=status]';
  root.querySelectorAll<HTMLElement>(sel).forEach((e) => {
    const t = e.tagName.toLowerCase();
    const name = computeAccessibleName(e).replace(/\s+/g, ' ').trim();
    if (/^h[1-3]$/.test(t)) out.push(`${t}: ${name}`);
    else if (['header', 'nav', 'main', 'form', 'footer', 'aside', 'section'].includes(t)) out.push(`landmark ${t}${name ? ` "${name}"` : ''}`);
    else if (t === 'input' || t === 'select' || t === 'textarea') out.push(`field "${name}"`);
    else out.push(`${t === 'a' ? 'link' : 'button'} "${name}"`);
  });
  return out;
}

/** Every interactive element of a screen has a native role, a name, the visible text inside the name, and a name nobody else on the screen has. */
/**
 * `sameCommand`: names that may appear twice because the two controls are the same command in two places (the transient application menu
 * and the toolbar both offer 'Accessibility manager'); each needs a reason in the test that passes it.
 */
export function checkVoiceNames(root: HTMLElement, sameCommand: string[] = []): void {
  const els = [...root.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,[role=menuitem]')].filter((e) => !e.closest('[inert],[hidden]') && e.getAttribute('type') !== 'hidden');
  const names = new Map<string, number>();
  for (const e of els) {
    const tag = e.tagName.toLowerCase();
    expect(['button', 'a', 'input', 'select', 'textarea'], `${tag} is a native control`).toContain(tag);
    const name = computeAccessibleName(e).replace(/\s+/g, ' ').trim();
    expect(name, `a name for ${e.outerHTML.slice(0, 80)}`).not.toBe('');
    const visible = (tag === 'input' || tag === 'select' || tag === 'textarea' ? '' : (e.textContent ?? '')).replace(/\s+/g, ' ').trim().toLowerCase();
    if (/[\p{L}\p{N}]/u.test(visible)) expect(name.toLowerCase(), `the name of "${name}" holds its visible text "${visible}"`).toContain(visible);
    // radio buttons and options of one group share a legend, not a name: they are told apart by their own label text
    names.set(name, (names.get(name) ?? 0) + 1);
  }
  const dup = [...names].filter(([k, n]) => n > 1 && !sameCommand.includes(k)).map(([k]) => k);
  expect(dup, 'names used twice on one screen').toEqual([]);
}

