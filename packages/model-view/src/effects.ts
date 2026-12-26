// What a package's node style may do beyond colours and boxes: hover styles and keyframe animations,
// kept inside the node's own box. Everything is data; nothing a script sends is written as CSS text
// without being checked word by word.
import type { CSSProperties } from 'react';
import { isObj, list, num } from './values';

/** Takes out what would move a node out of its box or over its neighbours. */
export function boxed(st: Record<string, string | number>): void {
  for (const [k, v] of Object.entries(st)) {
    if (
      /^(position|zIndex|float|all|top|left|right|bottom)$/.test(k) ||
      /^(inset|animation)/.test(k) ||
      (/^margin/.test(k) && /(^|[\s(,*/+])-\s*[\d.]|-\s*var\(/.test(String(v))) ||
      (/^overflow/.test(k) && String(v).includes('visible'))
    )
      delete st[k];
  }
}

const ANIMATABLE = new Set(
  (
    'opacity transform translate scale rotate color background-color background-position border-color ' +
    'box-shadow text-shadow filter width height max-width max-height'
  ).split(' '),
);
// no quotes, braces, semicolons, colons, escapes or comments: a value cannot leave its declaration
const PLAIN = /^[\w\s#%.,()+-]{1,200}$/;
const EASING = /^(linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end|steps\(\d{1,3}\)|cubic-bezier\([\d\s.,-]+\))$/;
/** No faster than three times a second (flashing), no slower than a minute. */
const MIN_MS = 334;
const MAX_MS = 60_000;
const MAX_SETS = 256;

const sets = new Map<string, string>();
let sheet: HTMLStyleElement | undefined;

function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** The name of the @keyframes rule for these frames, written once; undefined when there is nothing to animate. */
function keyframes(frames: unknown[]): string | undefined {
  const body = frames
    .slice(0, 32)
    .map((f) => {
      if (!isObj(f) || !isObj(f.css)) return '';
      const decls = Object.entries(f.css)
        .filter(([k, v]) => ANIMATABLE.has(k) && PLAIN.test(String(v)) && !/url\s*\(/i.test(String(v)))
        .map(([k, v]) => `${k}:${String(v)}`);
      const at = Math.max(0, Math.min(1, num(f.at, 0)));
      return decls.length ? `${Math.round(at * 100)}%{${decls.join(';')}}` : '';
    })
    .join('');
  if (!body) return undefined;
  const known = sets.get(body);
  if (known) return known;
  if (sets.size >= MAX_SETS) return undefined;
  const name = `mwk-${hash(body)}`;
  if (!sheet?.isConnected) {
    sheet = document.createElement('style');
    sheet.setAttribute('data-mw-motion', '');
    sheet.textContent = [...sets].map(([b, n]) => `@keyframes ${n}{${b}}`).join('\n');
    document.head.appendChild(sheet);
  }
  sheet.textContent += `\n@keyframes ${name}{${body}}`;
  sets.set(body, name);
  return name;
}

/** A style's "animate": {frames: [{at, css}], ms, delay_ms, iterations, easing, direction, fill}. */
export function animationStyle(v: unknown): CSSProperties {
  if (!isObj(v)) return {};
  const name = keyframes(list(v.frames));
  if (!name) return {};
  const ms = Math.max(MIN_MS, Math.min(MAX_MS, num(v.ms, 1000)));
  const delay = Math.max(0, Math.min(MAX_MS, num(v.delay_ms, 0)));
  const easing = EASING.test(String(v.easing)) ? String(v.easing) : 'ease';
  const count = v.iterations === 'infinite' ? 'infinite' : String(Math.max(0, num(v.iterations, 1)));
  const direction = ['normal', 'reverse', 'alternate', 'alternate-reverse'].includes(String(v.direction))
    ? String(v.direction)
    : 'normal';
  const fill = ['forwards', 'backwards', 'both'].includes(String(v.fill)) ? String(v.fill) : 'none';
  return { animation: `${ms}ms ${easing} ${delay}ms ${count} ${direction} ${fill} ${name}` };
}

/** Whether a node's style can paint outside its own box: its parent then clips it (model.css). */
export function hasEffects(style: unknown): boolean {
  return isObj(style) && (isObj(style.css) || isObj(style.hover) || isObj(style.animate));
}

