// The canvas content form: a package's gfx.sketch surface drawn on a 2D canvas scaled into the
// item's box, with the package's declared hit regions as real buttons over it. The alt text is the
// canvas's accessible name (a screen reader says it instead of the drawing).
import { useEffect, useRef, type MouseEvent } from 'react';
import type { SlotEntry } from '../api/types';
import { drawFrame } from './renderer';
import { frameKey, useOverlays } from './store';

const keepFocus = (e: MouseEvent): void => e.preventDefault();

export function CanvasItem({ session, e, click }: { session: string; e: SlotEntry; click: (e: SlotEntry, item: string) => void }) {
  const c = e.canvas;
  const cmds = useOverlays((s) => (c ? s.frames[frameKey(session, e.package, c.surface)] : undefined));
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!c || !ctx || !cmds) return;
    drawFrame(ctx, cmds, c.w, c.h, c.w, c.h);
  }, [cmds, c]);
  if (!c) return null;
  return (
    <span className="ov-canvas" style={{ aspectRatio: `${c.w} / ${c.h}` }}>
      <canvas ref={ref} width={c.w} height={c.h} role="img" aria-label={c.alt} />
      {(c.hit ?? []).map((h) => (
        <button
          key={h.id}
          type="button"
          className="ov-hit"
          aria-label={h.label}
          title={h.label}
          style={{ left: `${(h.x / c.w) * 100}%`, top: `${(h.y / c.h) * 100}%`, width: `${(h.w / c.w) * 100}%`, height: `${(h.h / c.h) * 100}%` }}
          onMouseDown={keepFocus}
          onClick={() => click(e, h.id)}
        />
      ))}
    </span>
  );
}
