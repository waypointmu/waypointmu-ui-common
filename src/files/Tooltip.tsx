// A small accessible tooltip. Hover (after a short delay), keyboard focus and a touch long-press show it;
// Escape, blur, scroll, leaving and pointer-down hide it. It is a portal, placed to stay on screen, and the
// trigger gets aria-describedby while it is shown. The trigger keeps its own accessible name.
import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

export const TIP_DELAY = 450;

/** "New file (Ctrl+N)" */
export const tipText = (label: string, keys?: string): string => (keys ? `${label} (${keys})` : label);

type Triggers = {
  onMouseEnter?(e: unknown): void;
  onMouseLeave?(e: unknown): void;
  onFocus?(e: unknown): void;
  onBlur?(e: unknown): void;
  onKeyDown?(e: unknown): void;
  onPointerDown?(e: unknown): void;
  onTouchStart?(e: unknown): void;
  onTouchEnd?(e: unknown): void;
  'aria-describedby'?: string;
};

export function Tooltip({ text, children, delay = TIP_DELAY, truncated }: { text: ReactNode; children: ReactElement<Triggers & { ref?: unknown }>; delay?: number; truncated?: boolean }) {
  const id = useId();
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const timer = useRef(0);
  const target = useRef<HTMLElement | null>(null);
  const tip = useRef<HTMLDivElement>(null);
  const visible = at !== null;

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setAt(null);
    setPlace(null);
  }, []);
  const show = useCallback((wait: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const r = target.current?.getBoundingClientRect();
      // a name's tip is only for a name that is cut off
      if (truncated && target.current && target.current.scrollWidth <= target.current.clientWidth) return;
      if (r) setAt({ x: r.left + r.width / 2, y: r.bottom });
    }, wait);
  }, [truncated]);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!visible) return;
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') hide();
    };
    document.addEventListener('keydown', esc, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('keydown', esc, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [visible, hide]);

  // below the trigger, or above it when there is no room; kept inside the window
  useLayoutEffect(() => {
    if (!at || !tip.current) return;
    const w = tip.current.offsetWidth;
    const h = tip.current.offsetHeight;
    const r = target.current?.getBoundingClientRect();
    const left = Math.max(4, Math.min(at.x - w / 2, window.innerWidth - w - 4));
    const below = at.y + 6 + h <= window.innerHeight;
    setPlace({ left, top: below ? at.y + 6 : Math.max(4, (r?.top ?? at.y) - h - 6) });
  }, [at]);

  const p = children.props;
  const child = cloneElement(children, {
    ref: (el: HTMLElement | null) => {
      target.current = el;
      const r = (children as unknown as { ref?: unknown }).ref;
      if (typeof r === 'function') r(el);
      else if (r && typeof r === 'object') (r as { current: unknown }).current = el;
    },
    'aria-describedby': visible ? id : p['aria-describedby'],
    onMouseEnter: (e: unknown) => (p.onMouseEnter?.(e), show(delay)),
    onMouseLeave: (e: unknown) => (p.onMouseLeave?.(e), hide()),
    onFocus: (e: unknown) => {
      p.onFocus?.(e);
      // focus that came from a click is not a keyboard visit
      let visibleFocus = true;
      try {
        visibleFocus = target.current?.matches(':focus-visible') !== false;
      } catch {
        /* no :focus-visible: treat every focus as the keyboard's */
      }
      if (visibleFocus) show(0);
    },
    onBlur: (e: unknown) => (p.onBlur?.(e), hide()),
    onPointerDown: (e: unknown) => (p.onPointerDown?.(e), window.clearTimeout(timer.current), setAt(null)),
    onTouchStart: (e: unknown) => (p.onTouchStart?.(e), show(600)),
    onTouchEnd: (e: unknown) => {
      p.onTouchEnd?.(e);
      if (!visible) window.clearTimeout(timer.current);
      else window.setTimeout(hide, 1500);
    },
  } as Triggers & { ref: unknown });

  return (
    <>
      {child}
      {visible &&
        createPortal(
          <div
            ref={tip}
            id={id}
            role="tooltip"
            className="wpf-tip"
            style={{ left: place?.left ?? 0, top: place?.top ?? 0, visibility: place ? 'visible' : 'hidden' }}
          >
            {text}
          </div>,
          document.body,
        )}
    </>
  );
}
