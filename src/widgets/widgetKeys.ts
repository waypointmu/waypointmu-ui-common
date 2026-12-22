// Keyboard for a declared widget's tab strip (the chat's channels and people). Ctrl/Cmd+1..9 picks a tab, Alt+Left/Right
// the previous or next one, Left/Right/Home/End move between tabs while one has focus, and "/" outside a text box opens
// the strip's More picker. Ctrl/Cmd+R fills the page recipient with the last sender (the Reply button), Up/Down in the To box
// walk the recent partners and Esc closes an open picker. It presses the tab buttons the widget drew, so the package's own click handlers run.
import type { KeyboardEvent } from 'react';

const TABS = '.mw-r-widget .mw-r-tabs';

const tabButtons = (root: Element): HTMLButtonElement[] =>
  [...root.querySelectorAll<HTMLButtonElement>(`${TABS} button.mw-r-tab, ${TABS} .mw-r-tab button`)];

/** The tab buttons of the widget's first strip (the channels; a hidden node is not drawn at all). */
const strip = (root: Element, _from: Element | null): HTMLButtonElement[] => tabButtons(root.querySelector(TABS) ?? root);

export function widgetKeys(e: KeyboardEvent<HTMLElement>): void {
  if (e.defaultPrevented || e.nativeEvent.isComposing) return;
  const root = e.currentTarget;
  const t = e.target as HTMLElement;
  const typing = t.matches('input, textarea, select, [contenteditable="true"]');
  const mod = e.ctrlKey || e.metaKey;
  if (!root.querySelector('.mw-r-widget .mw-r-tabs')) return;
  const go = (b: HTMLButtonElement | undefined): void => {
    if (!b) return;
    e.preventDefault();
    b.click();
  };
  if (mod && !e.altKey && (e.key === 'r' || e.key === 'R')) {
    const reply = root.querySelector<HTMLButtonElement>('[data-node$=":reply"]');
    if (reply) return go(reply);
  }
  if (e.key === 'Escape') {
    const open = root.querySelector<HTMLButtonElement>('[data-node="more"][aria-pressed="true"], [data-node="thrmore"][aria-pressed="true"]');
    if (open) return go(open);
  }
  if (t.matches('[data-node$=":toin"] input') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    const people = [...root.querySelectorAll<HTMLButtonElement>('[data-node^="thr:"]')];
    const at = people.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    return go(people[(at + (e.key === 'ArrowDown' ? 1 : -1) + people.length) % people.length]);
  }
  if (mod && !e.altKey && /^[1-9]$/.test(e.key)) {
    const real = strip(root, null).filter((b) => !b.matches('[data-node="more"]') && !b.matches('[data-node="thrmore"]'));
    return go(real[Number(e.key) - 1]);
  }
  if (e.altKey && !mod && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    const all = strip(root, null).filter((b) => !b.matches('[data-node="more"]'));
    const at = all.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    const next = all[(at + (e.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length];
    return go(next);
  }
  if (!typing && e.key === '/' && !mod && !e.altKey) {
    const more = root.querySelector<HTMLButtonElement>('[data-node="more"]');
    if (more) {
      e.preventDefault();
      more.click();
      let tries = 0;
      const focus = (): void => {
        const input = root.querySelector<HTMLInputElement>('[data-node$=":find"] input');
        if (input) input.focus();
        else if (++tries < 20) setTimeout(focus, 40);
      };
      focus();
    }
    return;
  }
  // roving focus along the strip the focused tab is in
  if (!typing && t.matches('.mw-r-tabs button') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
    const all = tabButtons(t.closest('.mw-r-tabs') as Element);
    const at = all.indexOf(t as HTMLButtonElement);
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : at + (e.key === 'ArrowRight' ? 1 : -1);
    if (to >= 0 && to < all.length) {
      e.preventDefault();
      all[to].focus();
    }
  }
}
