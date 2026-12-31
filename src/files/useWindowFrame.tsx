// SPDX-License-Identifier: GPL-3.0-or-later
//
// The File Manager as a window inside the app (FilesPanel `windowed`): a sensible size in the middle, moved by
// its heading, resized from the bottom right corner and never outside the app window. The size the user
// chooses is kept by the host (WindowSize); the place lasts as long as the app window.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, HTMLAttributes, PointerEvent as ReactPointerEvent, ReactNode } from 'react';

// about the Worlds window's size
const DEFAULT = { w: 900, h: 620 };
const LEAST = { w: 420, h: 320 };
const MARGIN = 12;
const NUDGE = 24;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where the host keeps the size the user gave the window. */
export interface WindowSize {
  get(): { w: number; h: number } | undefined;
  /** (0, 0): forget it */
  set(w: number, h: number): void;
}

const places = new Map<string, { x: number; y: number }>();

const within = (v: number, low: number, high: number): number => Math.max(low, Math.min(high, v));

/** The wanted size and place (no place: the middle) as they fit a window of vw by vh. */
export function fitFrame(size: { w: number; h: number }, at: { x: number; y: number } | null, vw: number, vh: number): Rect {
  const w = within(size.w, Math.min(LEAST.w, vw - 2 * MARGIN), vw - 2 * MARGIN);
  const h = within(size.h, Math.min(LEAST.h, vh - 2 * MARGIN), vh - 2 * MARGIN);
  return { w, h, x: at ? within(at.x, 0, vw - w) : Math.round((vw - w) / 2), y: at ? within(at.y, 0, vh - h) : Math.round((vh - h) / 2) };
}

export function useWindowFrame(store: WindowSize | undefined, key: string): { style?: CSSProperties; head: HTMLAttributes<HTMLDivElement>; grip: ReactNode } {
  const [size, setSize] = useState(() => store?.get() ?? DEFAULT);
  const [at, setAt] = useState(() => places.get(key) ?? null);
  const [view, setView] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const stop = useRef<() => void>(() => undefined);
  const on = !!store;
  useEffect(() => {
    if (!on) return;
    const resized = (): void => setView({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', resized);
    return () => {
      window.removeEventListener('resize', resized);
      stop.current();
    };
  }, [on]);
  if (!store) return { head: {}, grip: null };

  const rect = fitFrame(size, at, view.w, view.h);
  const moveTo = (x: number, y: number): void => {
    const to = fitFrame(rect, { x, y }, view.w, view.h);
    places.set(key, to);
    setAt({ x: to.x, y: to.y });
  };
  const follow = (e: ReactPointerEvent, move: (dx: number, dy: number) => void, done?: () => void): void => {
    e.preventDefault();
    const from = { x: e.clientX, y: e.clientY };
    const onMove = (m: PointerEvent): void => move(m.clientX - from.x, m.clientY - from.y);
    const end = (): void => {
      stop.current();
      done?.();
    };
    stop.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  const resizeFrom = (e: ReactPointerEvent): void => {
    if (e.button !== 0) return;
    let last: { w: number; h: number } | null = null;
    // the top left corner stays where it is
    places.set(key, rect);
    setAt({ x: rect.x, y: rect.y });
    follow(
      e,
      (dx, dy) => {
        const to = fitFrame({ w: Math.min(rect.w + dx, view.w - rect.x), h: Math.min(rect.h + dy, view.h - rect.y) }, rect, view.w, view.h);
        last = { w: Math.round(to.w), h: Math.round(to.h) };
        setSize(last);
      },
      () => last && store.set(last.w, last.h),
    );
  };

  return {
    style: { position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h },
    head: {
      title: 'Drag to move (double-click to reset)',
      onPointerDown: (e) => {
        if (e.button !== 0 || (e.target as HTMLElement).closest('button,a,input,select,textarea')) return;
        follow(e, (dx, dy) => moveTo(rect.x + dx, rect.y + dy));
      },
      onDoubleClick: (e) => {
        if ((e.target as HTMLElement).closest('button,a,input')) return;
        places.delete(key);
        setAt(null);
        setSize(DEFAULT);
        store.set(0, 0);
      },
      // the keyboard's way to move it, as in the other dialogs
      onKeyDown: (e) => {
        if (!e.altKey || !e.shiftKey || !e.key.startsWith('Arrow')) return;
        e.preventDefault();
        e.stopPropagation();
        const dx = e.key === 'ArrowLeft' ? -NUDGE : e.key === 'ArrowRight' ? NUDGE : 0;
        const dy = e.key === 'ArrowUp' ? -NUDGE : e.key === 'ArrowDown' ? NUDGE : 0;
        moveTo(rect.x + dx, rect.y + dy);
      },
    },
    grip: <div className="wpf-grip" aria-hidden="true" title="Drag to resize" onPointerDown={resizeFrom} />,
  };
}
