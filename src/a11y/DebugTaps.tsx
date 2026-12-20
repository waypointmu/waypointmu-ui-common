import { useEffect } from 'react';
import { useSessions, useUi } from '../state/stores';
import { logDom, logEvent, logFocus, nowMs, setWorldProvider, useDebugLog } from './debuglog';
import './debuglog.css';

/*
 * The parts of the accessibility log that watch the page (docs/accessibility-debug-log.md): focus changes with who caused them,
 * dialogs, world switches, connection changes and what is really added to the live regions. They run only while the log is
 * recording, and everything they install is taken away when it stops (the tests check that nothing is left behind).
 * The caption strip is here too: the last announcement as text for a sighted helper. It is hidden from the accessibility tree
 * and inert, so it never doubles what the reader says.
 */

/** Marks what the log must never record about itself: the viewer and the caption. */
export const IGNORE_ATTR = 'data-debuglog-ignore';

const LIVE = '[aria-live]:not([aria-live="off"]), [role="log"], [role="status"], [role="alert"]';

// ---- what an element is, as a screen reader would say it ----
const INPUT_ROLE: Record<string, string> = {
  button: 'button', submit: 'button', reset: 'button', image: 'button', checkbox: 'checkbox', radio: 'radio', range: 'slider',
  number: 'spin button', search: 'search field', email: 'text field', url: 'text field', tel: 'text field', password: 'secure text field', text: 'text field',
};
const TAG_ROLE: Record<string, string> = {
  a: 'link', button: 'button', textarea: 'text area', select: 'pop up button', summary: 'disclosure', li: 'list item', table: 'table', dialog: 'dialog',
  h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading', progress: 'progress', meter: 'meter', details: 'group', img: 'image',
};

export function roleOf(el: Element): string {
  const explicit = el.getAttribute('role');
  if (explicit) return explicit.split(/\s+/)[0];
  const tag = el.tagName.toLowerCase();
  if (tag === 'input') return INPUT_ROLE[(el.getAttribute('type') ?? 'text').toLowerCase()] ?? 'text field';
  if (tag === 'a' && !el.hasAttribute('href')) return 'generic';
  return TAG_ROLE[tag] ?? (el.hasAttribute('tabindex') ? 'focusable group' : 'generic');
}

/** A simplified accessible name: labelledby, label, associated label, alt, title, placeholder, then the text. */
export function nameOf(el: Element): string {
  const doc = el.ownerDocument;
  const clean = (t: string | null | undefined): string => (t ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const t = clean(by.split(/\s+/).map((id) => doc.getElementById(id)?.textContent ?? '').join(' '));
    if (t) return t;
  }
  const al = clean(el.getAttribute('aria-label'));
  if (al) return al;
  const id = el.getAttribute('id');
  const lab = id ? doc.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
  const wrap = el.closest('label');
  const lt = clean((lab ?? wrap)?.textContent);
  if (lt) return lt;
  const alt = clean(el.getAttribute('alt'));
  if (alt) return alt;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' && ['button', 'submit', 'reset'].includes((el.getAttribute('type') ?? '').toLowerCase())) {
    const v = clean(el.getAttribute('value'));
    if (v) return v;
  }
  const title = clean(el.getAttribute('title'));
  if (title) return title;
  const ph = clean(el.getAttribute('placeholder'));
  if (ph) return ph;
  // elements that take their name from their content
  if (['button', 'a', 'summary', 'li'].includes(tag) || /^h[1-6]$/.test(tag) || ['button', 'link', 'tab', 'menuitem', 'option', 'heading'].includes(el.getAttribute('role') ?? '')) return clean(el.textContent);
  return '';
}

const LANDMARK: Record<string, string> = { nav: 'navigation', main: 'main', aside: 'complementary', footer: 'contentinfo', header: 'banner', form: 'form', section: 'region', dialog: 'dialog' };

/** "dialog "Accessibility manager" > region "Debug log"": the landmarks and dialogs around an element, outermost first. */
export function pathOf(el: Element): string {
  const parts: string[] = [];
  for (let p: Element | null = el.parentElement; p; p = p.parentElement) {
    const role = p.getAttribute('role') ?? LANDMARK[p.tagName.toLowerCase()];
    if (!role || !['dialog', 'alertdialog', 'navigation', 'main', 'complementary', 'contentinfo', 'banner', 'form', 'region', 'search', 'toolbar', 'menu', 'tablist', 'log', 'group'].includes(role)) continue;
    const name = nameOf(p);
    // a region or form without a name is not a landmark; a group is only worth saying with a name
    if ((role === 'region' || role === 'form' || role === 'group') && !name) continue;
    parts.unshift(name ? `${role} "${name}"` : role);
  }
  return parts.join(' > ');
}

/** A short tag for the code that called element.focus(): the first stack frame outside this file. */
export function stackTag(stack = new Error().stack ?? ''): string {
  for (const raw of stack.split('\n').slice(1)) {
    if (/DebugTaps|debuglog/.test(raw)) continue;
    const m = /at\s+(?:(.+?)\s+\()?(.*?)(?::(\d+))?(?::\d+)?\)?$/.exec(raw.trim());
    if (!m) continue;
    const fn = m[1] ?? '';
    const file = (m[2] ?? '').split(/[\\/]/).pop()?.replace(/\?.*$/, '') ?? '';
    if (!file && !fn) continue;
    return `${fn ? `${fn} ` : ''}${file}${m[3] ? `:${m[3]}` : ''}`.trim().slice(0, 80);
  }
  return 'unknown caller';
}

export function describeFocus(el: Element, cause: string): { role: string; name: string; path: string; cause: string } {
  return { role: roleOf(el), name: nameOf(el), path: pathOf(el), cause };
}

function regionLabel(region: Element): string {
  const name = region.getAttribute('aria-label') ?? region.getAttribute('data-testid') ?? '';
  const live = region.getAttribute('aria-live') ?? (region.getAttribute('role') === 'alert' ? 'assertive' : 'polite');
  return `live region (${live})${name ? ` "${name}"` : ''}`;
}

/** Install the watchers; returns the function that takes every one of them away. */
export function installTaps(): () => void {
  const undo: Array<() => void> = [];
  const doc = document;

  // the world in front, for every entry
  setWorldProvider(() => {
    const s = useSessions.getState();
    return s.fg ? s.sessions[s.fg]?.name : undefined;
  });
  undo.push(() => setWorldProvider(() => undefined));

  // focus: who moved it. element.focus() is wrapped so a call from the app is told from the user's own Tab or click.
  let programmatic: string | null = null;
  const proto = HTMLElement.prototype;
  const original = proto.focus;
  const wrapped = function (this: HTMLElement, ...args: Parameters<HTMLElement['focus']>): void {
    const was = programmatic;
    programmatic = stackTag();
    try {
      original.apply(this, args);
    } finally {
      programmatic = was;
    }
  };
  proto.focus = wrapped;
  undo.push(() => {
    if (proto.focus === wrapped) proto.focus = original;
  });
  let lastKey: { key: string; at: number } | null = null;
  let lastPointer = -Infinity;
  const onKey = (e: KeyboardEvent): void => void (lastKey = { key: e.key, at: nowMs() });
  const onPointer = (): void => void (lastPointer = nowMs());
  const onFocusIn = (e: FocusEvent): void => {
    const el = e.target;
    if (!(el instanceof Element) || el.closest(`[${IGNORE_ATTR}]`)) return;
    const now = nowMs();
    const cause =
      programmatic !== null
        ? `programmatic focus() from ${programmatic}`
        : lastKey && now - lastKey.at < 400 && lastKey.at >= lastPointer
          ? `user key: ${lastKey.key}`
          : now - lastPointer < 400
            ? 'user pointer'
            : 'unknown (the screen reader, the window or the system)';
    const d = describeFocus(el, cause);
    logFocus(d);
  };
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('pointerdown', onPointer, true);
  doc.addEventListener('focusin', onFocusIn, true);
  undo.push(() => {
    doc.removeEventListener('keydown', onKey, true);
    doc.removeEventListener('pointerdown', onPointer, true);
    doc.removeEventListener('focusin', onFocusIn, true);
  });

  // dialogs, worlds, connection state
  undo.push(
    useUi.subscribe((s, prev) => {
      if (s.dialog !== prev.dialog) {
        if (prev.dialog) logEvent('dialog', `dialog closed: ${prev.dialog}`);
        if (s.dialog) logEvent('dialog', `dialog opened: ${s.dialog}`);
      }
    }),
  );
  undo.push(
    useSessions.subscribe((s, prev) => {
      if (s.fg !== prev.fg) logEvent('world', `world switched: ${prev.fg ? (prev.sessions[prev.fg]?.name ?? prev.fg) : '(none)'} -> ${s.fg ? (s.sessions[s.fg]?.name ?? s.fg) : '(none)'}`, s.fg ? s.sessions[s.fg]?.name : undefined);
      for (const [id, x] of Object.entries(s.sessions)) {
        const was = prev.sessions[id];
        if (!was) logEvent('connection', `${x.name}: ${x.state}`, x.name);
        else if (was.state !== x.state || was.link !== x.link) logEvent('connection', `${x.name}: ${was.state}${was.link ? `/${was.link}` : ''} -> ${x.state}${x.link ? `/${x.link}` : ''}`, x.name);
      }
    }),
  );

  // what is really added to the live regions
  const mo = new MutationObserver((records) => {
    for (const r of records) {
      const nodes: Node[] = r.type === 'childList' ? [...r.addedNodes] : [r.target];
      for (const n of nodes) {
        const el = n.nodeType === 1 ? (n as Element) : n.parentElement;
        if (!el || el.closest(`[${IGNORE_ATTR}]`)) continue;
        const region = el.closest(LIVE);
        // a whole region appearing with its text is not announced by readers; what is added to it later is
        if (!region || (r.type === 'childList' && n === region)) continue;
        const text = (n.textContent ?? '').trim();
        if (text) logDom(regionLabel(region), text);
      }
    }
  });
  mo.observe(doc.body, { childList: true, subtree: true, characterData: true });
  undo.push(() => mo.disconnect());

  return () => {
    for (const u of undo.reverse()) u();
  };
}

/** Mounted once by the app, next to the watchers. */
export function DebugLog() {
  const enabled = useDebugLog((s) => s.enabled);
  const caption = useDebugLog((s) => s.caption);
  const last = useDebugLog((s) => s.lastText);
  useEffect(() => (enabled ? installTaps() : undefined), [enabled]);
  if (!caption) return null;
  return (
    <div className="a11y-caption" aria-hidden="true" {...({ inert: '' } as object)} {...{ [IGNORE_ATTR]: '' }} data-testid="a11y-caption">
      {last === '' ? '(nothing announced yet)' : last}
    </div>
  );
}
