// A node's layout (waypointmu ui/layout.go and docs/design/04 section 2) as CSS. A cell is the
// nominal 8 x 16 px the engine's window manager assumes.
import type { CSSProperties } from 'react';
import type { Node, NodeLayout } from './types';

export type Dir = 'row' | 'col' | 'grid' | 'stack' | 'abs';
type Axis = 'x' | 'y';

/** The layout with its GUI overrides applied. */
export function effLayout(l: NodeLayout | undefined): NodeLayout {
  if (!l) return {};
  const o = l.gui;
  if (!o) return l;
  const out: NodeLayout = { ...l };
  for (const [k, v] of Object.entries(o)) {
    if (v !== undefined && v !== '' && v !== 0 && v !== false) (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

export function shown(l: NodeLayout): boolean {
  return !l.hidden && !(l.only && l.only.length > 0 && !l.only.includes('gui'));
}

const TERM = /([+-]?)(\d*\.?\d+)(c|px|%|u)?/y;

/** "12c", "30%", "100%-20px", "-10c", "16" as a CSS length; undefined for "", auto, fr and junk.
 * fromEnd: the length began with a minus (x, y and sizes measured from the far edge). */
export function cssLength(
  s: string | undefined,
  axis: Axis,
): { css: string; fromEnd: boolean; pct: boolean } | undefined {
  const src = (s ?? '').trim();
  if (!src || src === 'auto' || src.endsWith('fr')) return undefined;
  const cell = axis === 'x' ? 8 : 16;
  let px = 0;
  let pct = 0;
  TERM.lastIndex = 0;
  while (TERM.lastIndex < src.length) {
    const first = TERM.lastIndex === 0;
    const m = TERM.exec(src);
    if (!m || (!first && !m[1])) return undefined;
    const v = Number(m[2]) * (m[1] === '-' ? -1 : 1);
    if (m[3] === '%') pct += v;
    else if (m[3] === 'c') px += v * cell;
    else px += v; // px, and the abstract unit (1/8 cell wide, 1/16 tall: one nominal px)
  }
  const fromEnd = src.startsWith('-');
  const css =
    pct && px ? `calc(${pct}% ${px < 0 ? '-' : '+'} ${Math.abs(px)}px)` : pct ? `${pct}%` : `${px}px`;
  return { css, fromEnd, pct: !!pct && !px };
}

export function frOf(l: NodeLayout, main: string | undefined): number {
  const m = /^(\d*\.?\d+)fr$/.exec((main ?? '').trim());
  if (m) return Number(m[1]);
  return (!main || main === 'auto') && l.weight && l.weight > 0 ? l.weight : 0;
}

// what takes free space when it states no size: along a row, and (the second set) down a column
const WIDE = new Set([
  'col',
  'row',
  'grid',
  'stack',
  'box',
  'tabs',
  'split',
  'scroll',
  'layer',
  'frame',
  'workspace',
  'spacer',
  'textport',
  'console',
  'log',
  'gauge',
  'spark',
  'graph',
  'bar-list',
  'list',
  'table',
  'tree',
  'kv',
  'slider',
  'input',
  'cmdline',
  'canvas',
  'map',
  'scene',
  'editor',
  'diff',
  'menubar',
  'statusbar',
  'band',
  'radar',
  'image',
  'separator',
]);
const TALL = new Set([
  'spacer',
  'textport',
  'console',
  'log',
  'scroll',
  'editor',
  'diff',
  'split',
  'workspace',
  'frame',
  'layer',
]);

/** A child's size and place in a parent laid out as dir. */
export function childStyle(node: Node, dir: Dir): CSSProperties {
  const l = effLayout(node.layout);
  const st: CSSProperties = {};
  const size = (s: string | undefined, axis: Axis) => cssLength(s, axis)?.css;
  if (l.min_w) st.minWidth = size(l.min_w, 'x');
  if (l.min_h) st.minHeight = size(l.min_h, 'y');
  if (l.max_w) st.maxWidth = size(l.max_w, 'x');
  if (l.max_h) st.maxHeight = size(l.max_h, 'y');
  if (l.order) st.order = l.order;
  if (l.overflow === 'scroll') st.overflow = 'auto';
  else if (l.overflow === 'clip') st.overflow = 'hidden';
  if (dir === 'abs') {
    st.position = 'absolute';
    const x = cssLength(l.x, 'x');
    const y = cssLength(l.y, 'y');
    st.left = x ? (x.fromEnd ? `calc(100% + ${x.css})` : x.css) : 0;
    st.top = y ? (y.fromEnd ? `calc(100% + ${y.css})` : y.css) : 0;
    const w = cssLength(l.w, 'x');
    const h = cssLength(l.h, 'y');
    // "-20px" ends that far before the parent's far edge; unset takes the rest
    if (!w) st.right = 0;
    else if (w.fromEnd) st.right = w.css.replace(/^-/, '');
    else st.width = w.css;
    if (!h) st.bottom = 0;
    else if (h.fromEnd) st.bottom = h.css.replace(/^-/, '');
    else st.height = h.css;
    return st;
  }
  if (dir === 'grid' || dir === 'stack') {
    if (l.w) st.width = size(l.w, 'x');
    if (l.h) st.height = size(l.h, 'y');
    if (dir === 'stack') st.gridArea = '1 / 1';
    return st;
  }
  const row = dir === 'row';
  const main = row ? l.w : l.h;
  const cross = row ? l.h : l.w;
  const fr = frOf(l, main);
  const len = cssLength(main, row ? 'x' : 'y');
  if (l.align_self) st.alignSelf = ALIGN[l.align_self];
  const basis = cssLength(l.basis, row ? 'x' : 'y')?.css;
  if (l.grow || l.shrink !== undefined || basis) {
    // as ui/flex.go: a basis, else the size, else (with a share to grow by) nothing, else content
    const share = l.grow || (basis || len ? 0 : fr);
    st.flex = `${share} ${l.shrink ?? 1} ${basis ?? len?.css ?? (fr ? '0px' : 'auto')}`;
  } else if (fr) st.flex = `${fr} 1 0px`;
  else if (len)
    st.flex = `0 ${len.pct ? 4 : 1} ${len.css}`; // percentages give way before fixed sizes
  // (one whose style already sizes it, an icon of 15px say, takes no share of what is left)
  else if ((row ? WIDE : TALL).has(node.widget) && !(node.props?.style as { css?: Record<string, unknown> } | undefined)?.css?.[row ? 'width' : 'height']) st.flex = row ? '1 1 0px' : '1 1 auto';
  else st.flex = '0 1 auto';
  const c = cssLength(cross, row ? 'y' : 'x');
  if (c) st[row ? 'height' : 'width'] = c.css;
  return st;
}

export function dirOf(node: Node): Dir {
  const d = effLayout(node.layout).dir;
  if (d === 'row' || d === 'col' || d === 'grid' || d === 'stack' || d === 'abs') return d;
  const w = node.widget;
  if (w === 'row' || w === 'grid' || w === 'stack') return w;
  if (w === 'layer') return 'abs';
  if (w === 'split') return node.props?.dir === 'col' ? 'col' : 'row';
  return 'col';
}

const ALIGN: Record<string, string> = {
  stretch: 'stretch',
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  baseline: 'baseline',
};
const JUSTIFY: Record<string, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  'space-between': 'space-between',
  'space-around': 'space-around',
  'space-evenly': 'space-evenly',
};

const PLACED = new Set(['box', 'row', 'col', 'grid', 'stack']);

/** A container's own arrangement of its children. */
export function containerStyle(node: Node, dir: Dir = dirOf(node)): CSSProperties {
  const l = effLayout(node.layout);
  const st: CSSProperties = {};
  const pad = cssLength(l.pad, 'x');
  if (pad) st.padding = `${cssLength(l.pad, 'y')?.css} ${pad.css}`;
  const gap = cssLength(l.gap, dir === 'row' ? 'x' : 'y')?.css;
  // children placed by x and y stay inside their container (Mudlet's own "layer" is left as it was)
  if (dir === 'abs') return { ...st, position: 'relative', ...(PLACED.has(node.widget) ? { overflow: 'clip' } : {}) };
  if (dir === 'grid') {
    return {
      ...st,
      display: 'grid',
      gridTemplateColumns: `repeat(${l.cols && l.cols > 0 ? l.cols : 2}, minmax(0, 1fr))`,
      columnGap: cssLength(l.gap, 'x')?.css ?? 4,
      rowGap: cssLength(l.gap, 'y')?.css ?? 4,
    };
  }
  if (dir === 'stack') return { ...st, display: 'grid' };
  // a row whose minimums do not fit stacks: wrapping does that
  const wrap = l.wrap || (dir === 'row' && (node.children ?? []).some((c) => effLayout(c.layout).min_w));
  return {
    ...st,
    display: 'flex',
    flexDirection: dir === 'row' ? 'row' : 'column',
    flexWrap: wrap ? 'wrap' : undefined,
    // wrapped lines pack at the start, as in a terminal
    alignContent: l.wrap ? 'flex-start' : undefined,
    justifyContent: l.justify ? JUSTIFY[l.justify] : undefined,
    alignItems: l.align ? ALIGN[l.align] : undefined,
    gap: gap ?? 4,
  };
}
