import { useEffect } from 'react';
import { a11yOn } from './store';

/**
 * Tooltips that appear on keyboard focus as well as on hover (WCAG 1.4.13, and "no content only on hover"). The browser
 * shows a `title` only for the pointer; a keyboard user who tabs to an icon button would see no hint. While an element that
 * has a `title` is focused by keyboard, its text is shown in a small box below it; Escape dismisses it without moving
 * the focus, and it goes when the focus leaves. It is visual only (a screen reader already has the element's name, and the
 * title is its description where it differs), so it is hidden from the accessibility tree.
 */
export function FocusTips() {
  useEffect(() => {
    let tip: HTMLDivElement | null = null;
    // keyboard or pointer last: a focus the mouse gave (a click on a button) shows no tip, the pointer has the hover one
    let keyboard = false;
    const hide = (): void => {
      tip?.remove();
      tip = null;
    };
    const show = (el: HTMLElement): void => {
      hide();
      const text = el.getAttribute('title');
      if (!text) return;
      tip = document.createElement('div');
      tip.className = 'focus-tip';
      tip.setAttribute('aria-hidden', 'true');
      tip.textContent = text;
      document.body.append(tip);
      const r = el.getBoundingClientRect();
      const w = tip.offsetWidth;
      const left = Math.max(4, Math.min(r.left, window.innerWidth - w - 4));
      const below = r.bottom + 6;
      const top = below + tip.offsetHeight + 4 > window.innerHeight ? Math.max(4, r.top - tip.offsetHeight - 6) : below;
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
    };
    const onFocusIn = (e: FocusEvent): void => {
      const el = e.target as HTMLElement | null;
      // only a keyboard focus, and only a control: a focused text box needs no tip
      if (!el?.matches?.('button[title],[role="tab"][title],[role="menuitem"][title],a[title],[role="separator"][title],select[title]')) return hide();
      if (!keyboard) return hide();
      show(el);
    };
    const onKey = (e: KeyboardEvent): void => {
      keyboard = true;
      if (e.key === 'Escape' && tip) {
        hide();
        // dismissed first, the next Escape does what it always did; in Accessibility mode the same press also goes on (the toolbar's
        // Escape returns to the input line): the tip is visual only, a screen reader user must not need two presses
        if (!a11yOn()) e.stopPropagation();
      }
    };
    const onPointer = (): void => {
      keyboard = false;
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', onKey, true);
      hide();
    };
  }, []);
  return null;
}
