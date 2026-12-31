import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { useSettings, useUi } from '../../state/stores';
import { useA11y } from '../../a11y/store';
import './dialog-frame.css';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export interface DialogProps {
  title: string;
  onClose(): void;
  children: ReactNode;
  wide?: boolean;
  footer?: ReactNode;
  /** Let the user resize the dialog from its bottom-right corner (default: on for wide dialogs). The size the
   * user chooses is kept in the settings (client.json), by title. */
  resizable?: boolean;
  /**
   * A fixed size, set by the window and never by the content, so changing a page, a tab or a selection inside
   * never moves or resizes the dialog; the content pane scrolls instead (dialog-frame.css):
   * prefs 960x680, large 900x640 (the default for wide dialogs), medium 640x560, small 520x460, each at most 90%
   * of the window. Without one (short prompts) the dialog fits its content.
   */
  size?: DialogSizeName;
  /** Extra class names for the dialog frame (a screen of its own on a phone, say). */
  className?: string;
  /** The id of ONE short sentence that says what the dialog is for (screen readers read it when the dialog opens). */
  describedBy?: string;
  /** The close control is the word "Close", not a glyph, even when Accessibility mode is off (the question that turns the mode on). */
  textualClose?: boolean;
}

export type DialogSizeName = 'prefs' | 'large' | 'medium' | 'small';

/** Keep (or with w = 0, forget) the size the user gave a resizable dialog. */
export function saveDialogSize(key: string, w: number, h: number): void {
  const cur = useSettings.getState().settings;
  const sizes = { ...(cur.dialogSizes ?? {}) };
  if (w > 0 && h > 0) sizes[key] = { w, h };
  else if (key in sizes) delete sizes[key];
  else return;
  const next = { ...cur, dialogSizes: sizes };
  useSettings.getState().set(next);
  void useUi
    .getState()
    .engine?.saveSettings(next)
    .catch(() => undefined);
}

interface Pos {
  x: number;
  y: number;
}

/** Where each dialog was last left, kept for the lifetime of the app window (not saved to disk). */
const rememberedPos = new Map<string, Pos>();
const NUDGE = 24;

/** Elements this module made inert, with how many open dialogs asked for it (stacked dialogs). */
const isolated = new WeakMap<Element, number>();

/**
 * While a dialog is open the rest of the page is inert (no focus, no clicks, hidden from a screen reader's
 * browse mode), so a virtual cursor cannot wander out of the modal. The dialog's own branch, the toasts and the
 * hidden announcement regions stay live. At every level between the dialog and the app root the dialog's siblings are
 * made inert, so a dialog drawn inside a region (the accessible shell's finders) isolates the rest of that region too;
 * what mounts later (the shell loads after a start-up dialog opened) is made inert when it appears, and a focus that
 * was inside it comes into the dialog. Returns the undo.
 */
function isolateBackground(dialog: HTMLElement | null): () => void {
  const root = dialog?.closest('.app');
  if (!dialog || !root) return () => undefined;
  const path = new Set<Element>();
  const parents: Element[] = [root];
  for (let n: Element | null = dialog; n && n !== root; n = n.parentElement) {
    path.add(n);
    if (n !== dialog) parents.push(n);
  }
  const mine = new Set<Element>();
  // `later`: what came after the dialog opened (a dialog drawn over this one is not background; it isolates this one itself)
  const hold = (c: Element, later = false): void => {
    if ((later && (c.matches('.backdrop,[role="dialog"]') || c.querySelector('[role="dialog"]'))) || path.has(c) || mine.has(c) || c.classList.contains('toasts') || c.classList.contains('route-menu') || c.classList.contains('sr-only') || c.classList.contains('focus-tip')) return;
    mine.add(c);
    isolated.set(c, (isolated.get(c) ?? 0) + 1);
    c.setAttribute('inert', '');
    c.setAttribute('aria-hidden', 'true');
  };
  for (const p of parents) for (const c of p.children) hold(c);
  // a focus that goes to what is held inert (late content that focuses itself) comes back into the dialog
  const refocus = (): void => {
    setTimeout(() => {
      const a = document.activeElement;
      if (dialog.isConnected && (!a || a === document.body || (!dialog.contains(a) && !a.closest('.backdrop,.toasts')))) (dialog.querySelector<HTMLElement>('[data-autofocus],input,select,textarea') ?? dialog.querySelector<HTMLElement>(FOCUSABLE) ?? dialog).focus();
    }, 0);
  };
  const onFocusIn = (e: FocusEvent): void => {
    const t = e.target instanceof Element ? e.target : null;
    // a focus outside the dialog, in the app's background (not the toasts, not another dialog drawn over this one): late content that
    // focuses itself before it was held inert. Hold everything, and the focus comes back.
    if (!t || dialog.contains(t) || !root.contains(t) || t.closest('.toasts,.backdrop')) return;
    for (const p of parents) for (const c of p.children) hold(c, true);
    refocus();
  };
  document.addEventListener('focusin', onFocusIn);
  const watcher = new MutationObserver((records) => {
    let added = false;
    for (const r of records) {
      r.addedNodes.forEach((n) => {
        // a dialog that opens over this one isolates this one itself: it is not background
        if (n instanceof Element && !mine.has(n)) {
          hold(n, true);
          added = true;
        }
      });
    }
    if (!added) return;
    refocus();
  });
  for (const p of parents) watcher.observe(p, { childList: true });
  return () => {
    watcher.disconnect();
    document.removeEventListener('focusin', onFocusIn);
    for (const c of mine) {
      const n = (isolated.get(c) ?? 1) - 1;
      if (n > 0) isolated.set(c, n);
      else {
        isolated.delete(c);
        c.removeAttribute('inert');
        c.removeAttribute('aria-hidden');
      }
    }
  };
}

/**
 * Accessible modal: labelled, focus trapped, Escape closes, focus restored on close.
 * Drag it by its title bar (double-click the title bar to put it back); Alt+Shift+Arrow keys move
 * it too. Large dialogs can be resized from the bottom-right corner.
 */
export function Dialog({ title, onClose, children, wide, footer, resizable = wide, size, className, describedBy, textualClose }: DialogProps) {
  const a11y = useA11y((s) => s.enabled) || !!textualClose; // Accessibility mode: the close control is a word, not a glyph
  const fixed: DialogSizeName | undefined = size ?? (wide ? 'large' : undefined);
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [pos, setPos] = useState<Pos>(() => rememberedPos.get(title) ?? { x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{
    sx: number;
    sy: number;
    ox: number;
    oy: number;
    bl: number;
    bt: number;
    w: number;
    h: number;
  } | null>(null);
  const posRef = useRef(pos);
  posRef.current = pos;

  /** Clamp a translation so the whole dialog stays inside the window. `bl`/`bt` = untranslated left/top. */
  const clampTo = (x: number, y: number, bl: number, bt: number, w: number, h: number): Pos => {
    if (w === 0) return { x, y }; // no layout (e.g. tests): nothing to clamp against
    // the near edge wins: a dialog that cannot fit still shows its title and its left side
    const within = (v: number, at: number, size: number, room: number): number => Math.max(-at, Math.min(room - at - size, v));
    return { x: within(x, bl, w, window.innerWidth), y: within(y, bt, h, window.innerHeight) };
  };
  const baseOf = (): { bl: number; bt: number; w: number; h: number } => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return { bl: 0, bt: 0, w: 0, h: 0 };
    return { bl: r.left - posRef.current.x, bt: r.top - posRef.current.y, w: r.width, h: r.height };
  };

  // a remembered place, a smaller app window or a new size must not leave part of it outside
  const keepInside = (): void => {
    const b = baseOf();
    const at = posRef.current;
    const next = clampTo(at.x, at.y, b.bl, b.bt, b.w, b.h);
    if (next.x === at.x && next.y === at.y) return;
    posRef.current = next;
    setPos(next);
  };

  const startDrag = (e: ReactMouseEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button,a,input,select,textarea')) return;
    e.preventDefault();
    drag.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y, ...baseOf() };
    setDragging(true);
  };

  useEffect(() => {
    if (!dragging) return;
    const move = (e: MouseEvent): void => {
      const d = drag.current;
      if (!d) return;
      setPos(clampTo(d.ox + e.clientX - d.sx, d.oy + e.clientY - d.sy, d.bl, d.bt, d.w, d.h));
    };
    const up = (): void => {
      drag.current = null;
      setDragging(false);
      rememberedPos.set(title, posRef.current);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    return () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    };
  }, [dragging, title]);

  const resetLayout = (): void => {
    rememberedPos.delete(title);
    setPos({ x: 0, y: 0 });
    const el = ref.current;
    if (el) {
      el.style.width = '';
      el.style.height = '';
    }
    if (resizable) saveDialogSize(title, 0, 0);
  };

  // Restore the size the user gave this dialog, and keep a new one when a resize ends (the grip sets the
  // inline size; the settings keep it in client.json).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !resizable) return;
    const saved = useSettings.getState().settings.dialogSizes?.[title];
    if (saved && saved.w > 0 && saved.h > 0) {
      el.style.width = `${saved.w}px`;
      el.style.height = `${saved.h}px`;
    }
    let last = `${el.style.width}|${el.style.height}`;
    const commit = (): void => {
      const now = `${el.style.width}|${el.style.height}`;
      if (now === last) return;
      last = now;
      saveDialogSize(
        title,
        Math.round(parseFloat(el.style.width) || 0),
        Math.round(parseFloat(el.style.height) || 0),
      );
    };
    document.addEventListener('mouseup', commit);
    return () => {
      document.removeEventListener('mouseup', commit);
      commit();
    };
  }, [title, resizable]);

  // after the size is restored (above), and whenever the window or the dialog changes size
  useLayoutEffect(() => {
    keepInside();
    window.addEventListener('resize', keepInside);
    const watch = typeof ResizeObserver === 'undefined' || !ref.current ? null : new ResizeObserver(() => keepInside());
    if (ref.current) watch?.observe(ref.current);
    return () => {
      window.removeEventListener('resize', keepInside);
      watch?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads only refs and the window
  }, []);

  useEffect(() => {
    // where the focus goes back to: the control that had it, which is body when it was removed as the dialog opened (a menu
    // that closed); then what the opener asked for (data-focus-return="pending", set by the accessible shell's menu), then the input
    const active = document.activeElement as HTMLElement | null;
    const prev = active && active !== document.body ? active : null;
    const asked = document.querySelector<HTMLElement>('[data-focus-return="pending"]');
    asked?.removeAttribute('data-focus-return');
    const el = ref.current;
    const first =
      el?.querySelector<HTMLElement>('[data-autofocus],input,select,textarea') ??
      el?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? el)?.focus();
    // the rest of the page is inert and hidden from a screen reader while a dialog is open, in both modes: the backdrop
    // only keeps the pointer out, it does not stop a virtual cursor or Tab from reaching the page behind
    const away = isolateBackground(el);
    // a short question describes itself: its first paragraph is the dialog's description
    const lead = el?.querySelector<HTMLElement>(':scope > .body > p:first-child');
    // only when it is short: a long first paragraph is page text, and read as a description on every focus it is noise
    if (el && lead && !el.hasAttribute('aria-describedby') && (lead.textContent ?? '').trim().split(/\s+/).length <= 12) {
      lead.id ||= `${titleId}-d`;
      el.setAttribute('aria-describedby', lead.id);
    }
    return () => {
      away();
      // the opener may be gone (a menu that closed): the control the opener named, else the input line, where play continues
      if (prev && prev.isConnected) prev.focus?.();
      else if (asked && asked.isConnected) asked.focus();
      else document.querySelector<HTMLElement>('.inputline textarea, .inputline input')?.focus();
    };
  }, [titleId]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      onClose();
      return;
    }
    if (e.altKey && e.shiftKey && e.key.startsWith('Arrow')) {
      // keyboard alternative to dragging
      e.preventDefault();
      e.stopPropagation();
      const dx = e.key === 'ArrowLeft' ? -NUDGE : e.key === 'ArrowRight' ? NUDGE : 0;
      const dy = e.key === 'ArrowUp' ? -NUDGE : e.key === 'ArrowDown' ? NUDGE : 0;
      const b = baseOf();
      const next = clampTo(pos.x + dx, pos.y + dy, b.bl, b.bt, b.w, b.h);
      setPos(next);
      rememberedPos.set(title, next);
      return;
    }
    if (e.key !== 'Tab') return;
    const items = [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter(
      (x) => !x.hasAttribute('disabled'),
    );
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const firstEl = items[0];
    const lastEl = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === firstEl || active === ref.current)) {
      e.preventDefault();
      lastEl.focus();
    } else if (!e.shiftKey && active === lastEl) {
      e.preventDefault();
      firstEl.focus();
    } else if (active instanceof HTMLElement && !items.includes(active) && ref.current?.contains(active)) {
      // the focus is on something that is not a tab stop (a roving item, tabindex -1): Tab goes to the next stop after it, and wraps
      const after = (a: HTMLElement, b: HTMLElement): boolean => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      const next = e.shiftKey ? [...items].reverse().find((x) => after(x, active)) : items.find((x) => after(active, x));
      e.preventDefault();
      (next ?? (e.shiftKey ? lastEl : firstEl)).focus();
    }
  };

  return (
    <div className="backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- key handling for a composite widget (dialog, region, toolbar, splitter); focus stays on its children and this only implements the pattern keys */}
      <div
        ref={ref}
        className={`dialog${wide ? ' wide' : ''}${fixed ? ` fixed size-${fixed}` : ''}${resizable ? ' resizable' : ''}${dragging ? ' dragging' : ''}${className ? ` ${className}` : ''}`}
        style={pos.x || pos.y ? { transform: `translate(${pos.x}px, ${pos.y}px)` } : undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- pointer or key handling delegated to a container whose focusable children carry the semantics; there is a keyboard route (Esc, arrows) for every action here */}
        <div
          className="dhead"
          title="Drag to move (double-click to reset)"
          onMouseDown={startDrag}
          onDoubleClick={(e) => {
            if (!(e.target as HTMLElement).closest('button,a,input')) resetLayout();
          }}
        >
          <h2 id={titleId}>{title}</h2>
          <button type="button" className={a11y ? 'x textual' : 'x'} aria-label="Close dialog" onClick={onClose}>
            {a11y ? 'Close' : <>&times;</>}
          </button>
        </div>
        <div className="body">{children}</div>
        {footer && <div className="dfoot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="lbl">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}
