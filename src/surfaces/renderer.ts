// Replays the recorded commands of a gfx.sketch frame on a 2D canvas (docs/design/32-drawing-api.md).
// Every command of the frame is drawn: clear, fill, stroke, font, alpha, blend, lineCap, lineDash,
// shadow, save/restore, translate/rotate/scale/resetTransform, rect, roundRect, circle, ellipse,
// line, polygon, arc, bezier, path, text, textWrapped, clip (rect, circle, path) and resetClip.
// resetClip is approximate: a canvas cannot widen a clip except by restoring, so it ends the clips
// made since the last save() (the clips of a save() still open end with its restore()).
import type { GfxCommand } from '../api/types';

/** The part of CanvasRenderingContext2D the renderer uses (a recording fake satisfies it in tests). */
export type Ctx = CanvasRenderingContext2D;

export const rgba = (c: number): string => `rgba(${(c >>> 24) & 255}, ${(c >>> 16) & 255}, ${(c >>> 8) & 255}, ${((c & 255) / 255).toFixed(3)})`;

interface State {
  fill: number;
  stroke: number;
  strokeW: number;
  font: string;
  alpha: number;
  blend: string;
  cap: string;
  dash: number[];
  shadow: { colour: number; blur: number; dx: number; dy: number };
}

/**
 * Draws a frame scaled to fit width x height (the canvas's pixel size), keeping the surface's aspect
 * ratio: surface space is sw x sh. Anything outside the surface is clipped.
 */
export function drawFrame(ctx: Ctx, cmds: readonly GfxCommand[], sw: number, sh: number, width: number, height: number): void {
  const k = Math.min(width / sw, height / sh);
  const ox = (width - sw * k) / 2;
  const oy = (height - sh * k) / 2;
  const base = (): void => ctx.setTransform(k, 0, 0, k, ox, oy);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  base();
  ctx.beginPath();
  ctx.rect(0, 0, sw, sh);
  ctx.clip();
  const st: State = { fill: 0xffffffff, stroke: 0, strokeW: 0, font: '14px sans-serif', alpha: 1, blend: 'source-over', cap: 'butt', dash: [], shadow: { colour: 0, blur: 0, dx: 0, dy: 0 } };
  const stack: State[] = [];
  const marks: ('user' | 'clip')[] = []; // what each ctx.save() we made stands for
  const num = (c: GfxCommand, i: number): number => c.nums?.[i] ?? 0;
  const paint = (closed: boolean): void => {
    if (closed) {
      ctx.fillStyle = rgba(st.fill);
      ctx.fill();
    }
    if (st.strokeW > 0) {
      ctx.strokeStyle = rgba(st.stroke);
      ctx.lineWidth = st.strokeW;
      ctx.stroke();
    }
  };
  const restoreState = (): void => {
    ctx.fillStyle = rgba(st.fill);
    ctx.strokeStyle = rgba(st.stroke);
    ctx.lineWidth = st.strokeW;
    ctx.font = st.font;
    ctx.globalAlpha = st.alpha;
    ctx.globalCompositeOperation = st.blend as GlobalCompositeOperation;
    ctx.lineCap = st.cap as CanvasLineCap;
    ctx.setLineDash(st.dash);
    ctx.shadowColor = rgba(st.shadow.colour);
    ctx.shadowBlur = st.shadow.blur;
    ctx.shadowOffsetX = st.shadow.dx;
    ctx.shadowOffsetY = st.shadow.dy;
  };
  const path = (subs: NonNullable<GfxCommand['subs']>): boolean => {
    let closed = false;
    ctx.beginPath();
    for (const s of subs) {
      const n = s.nums ?? [];
      switch (s.op) {
        case 'moveTo':
          ctx.moveTo(n[0], n[1]);
          break;
        case 'lineTo':
          ctx.lineTo(n[0], n[1]);
          break;
        case 'arcTo':
          ctx.arcTo(n[0], n[1], n[2], n[3], n[4]);
          break;
        case 'bezierTo':
          ctx.bezierCurveTo(n[0], n[1], n[2], n[3], n[4], n[5]);
          break;
        case 'closePath':
          ctx.closePath();
          closed = true;
          break;
      }
    }
    return closed;
  };
  for (const c of cmds) {
    switch (c.op) {
      case 'CLEAR': {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'copy';
        ctx.fillStyle = rgba(c.colour ?? 0);
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
        break;
      }
      case 'FILL':
        st.fill = c.colour ?? 0;
        ctx.fillStyle = rgba(st.fill);
        break;
      case 'STROKE':
        st.stroke = c.colour ?? 0;
        st.strokeW = num(c, 0);
        ctx.strokeStyle = rgba(st.stroke);
        ctx.lineWidth = st.strokeW;
        break;
      case 'FONT':
        st.font = !c.str ? '14px sans-serif' : /\d\s*px/.test(c.str) ? c.str : `14px ${c.str}`;
        ctx.font = st.font;
        break;
      case 'ALPHA':
        st.alpha = Math.max(0, Math.min(1, num(c, 0)));
        ctx.globalAlpha = st.alpha;
        break;
      case 'BLEND':
        st.blend = c.str ?? 'source-over';
        ctx.globalCompositeOperation = st.blend as GlobalCompositeOperation;
        break;
      case 'LINECAP':
        st.cap = c.str ?? 'butt';
        ctx.lineCap = st.cap as CanvasLineCap;
        break;
      case 'LINEDASH':
        st.dash = [...(c.nums ?? [])];
        ctx.setLineDash(st.dash);
        break;
      case 'SHADOW':
        st.shadow = { colour: c.colour ?? 0, blur: num(c, 0), dx: num(c, 1), dy: num(c, 2) };
        ctx.shadowColor = rgba(st.shadow.colour);
        ctx.shadowBlur = st.shadow.blur;
        ctx.shadowOffsetX = st.shadow.dx;
        ctx.shadowOffsetY = st.shadow.dy;
        break;
      case 'SAVE':
        stack.push({ ...st, dash: [...st.dash], shadow: { ...st.shadow } });
        marks.push('user');
        ctx.save();
        break;
      case 'RESTORE': {
        // pops the clips made since the matching save() too
        while (marks.length && marks[marks.length - 1] === 'clip') {
          marks.pop();
          ctx.restore();
        }
        if (marks.length) {
          marks.pop();
          ctx.restore();
          Object.assign(st, stack.pop());
        }
        break;
      }
      case 'TRANSLATE':
        ctx.translate(num(c, 0), num(c, 1));
        break;
      case 'ROTATE':
        ctx.rotate(num(c, 0));
        break;
      case 'SCALE':
        ctx.scale(num(c, 0), num(c, 1));
        break;
      case 'RESETTRANSFORM':
        base();
        break;
      case 'RECT':
        ctx.beginPath();
        ctx.rect(num(c, 0), num(c, 1), num(c, 2), num(c, 3));
        paint(true);
        break;
      case 'ROUNDRECT':
        ctx.beginPath();
        ctx.roundRect(num(c, 0), num(c, 1), num(c, 2), num(c, 3), num(c, 4));
        paint(true);
        break;
      case 'CIRCLE':
        ctx.beginPath();
        ctx.arc(num(c, 0), num(c, 1), num(c, 2), 0, Math.PI * 2);
        paint(true);
        break;
      case 'ELLIPSE':
        ctx.beginPath();
        ctx.ellipse(num(c, 0), num(c, 1), num(c, 2), num(c, 3), 0, 0, Math.PI * 2);
        paint(true);
        break;
      case 'LINE':
        ctx.beginPath();
        ctx.moveTo(num(c, 0), num(c, 1));
        ctx.lineTo(num(c, 2), num(c, 3));
        paint(false);
        break;
      case 'POLYGON': {
        const n = c.nums ?? [];
        ctx.beginPath();
        ctx.moveTo(n[0], n[1]);
        for (let i = 2; i + 1 < n.length; i += 2) ctx.lineTo(n[i], n[i + 1]);
        ctx.closePath();
        paint(true);
        break;
      }
      case 'ARC':
        ctx.beginPath();
        ctx.arc(num(c, 0), num(c, 1), num(c, 2), num(c, 3), num(c, 4));
        paint(false);
        break;
      case 'BEZIER':
        ctx.beginPath();
        ctx.moveTo(num(c, 0), num(c, 1));
        ctx.bezierCurveTo(num(c, 2), num(c, 3), num(c, 4), num(c, 5), num(c, 6), num(c, 7));
        paint(false);
        break;
      case 'PATH':
        paint(path(c.subs ?? []));
        break;
      case 'TEXT':
        ctx.fillStyle = rgba(st.fill);
        ctx.fillText(c.str ?? '', num(c, 0), num(c, 1));
        break;
      case 'TEXTWRAPPED': {
        ctx.fillStyle = rgba(st.fill);
        const [x, y, maxW, lh] = [num(c, 0), num(c, 1), num(c, 2), num(c, 3)];
        let line = '';
        let yy = y;
        for (const word of (c.str ?? '').split(/\s+/)) {
          const test = line ? `${line} ${word}` : word;
          if (line && ctx.measureText(test).width > maxW) {
            ctx.fillText(line, x, yy);
            line = word;
            yy += lh;
          } else line = test;
        }
        if (line) ctx.fillText(line, x, yy);
        break;
      }
      case 'CLIPRECT':
        ctx.save();
        marks.push('clip');
        ctx.beginPath();
        ctx.rect(num(c, 0), num(c, 1), num(c, 2), num(c, 3));
        ctx.clip();
        break;
      case 'CLIPCIRCLE':
        ctx.save();
        marks.push('clip');
        ctx.beginPath();
        ctx.arc(num(c, 0), num(c, 1), num(c, 2), 0, Math.PI * 2);
        ctx.clip();
        break;
      case 'CLIPPATH':
        ctx.save();
        marks.push('clip');
        path(c.subs ?? []);
        ctx.clip();
        break;
      case 'RESETCLIP': {
        const m = ctx.getTransform();
        while (marks.length && marks[marks.length - 1] === 'clip') {
          marks.pop();
          ctx.restore();
        }
        ctx.setTransform(m);
        restoreState();
        break;
      }
    }
  }
  while (marks.length) {
    marks.pop();
    ctx.restore();
  }
  ctx.restore();
}

/** The commands a renderer cannot draw faithfully (none today): listed so the doc and tests agree. */
export const APPROXIMATE = ['RESETCLIP'] as const;
