/* eslint-disable no-misleading-character-class, no-control-regex -- control and format characters on purpose */
import { createSpeechFilter } from '../../src/a11y/speechfilter';
import type { FilterOutput, LineInput, SpeechFilterOptions } from '../../src/a11y/speechfilter';

/** Show control and invisible characters as \uXXXX so golden files stay readable and diffable. */
export function visible(s: string): string {
  return s.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

export function fakeClock(start = 1000): { now: () => number; advance: (ms: number) => void } {
  let t = start;
  return { now: () => t, advance: (ms) => (t += ms) };
}

/** Push all lines, flush, and return the outputs in input order. */
export function runLines(lines: readonly (string | LineInput)[], options: SpeechFilterOptions = {}): FilterOutput[] {
  const clock = fakeClock();
  const f = createSpeechFilter({ clock: clock.now, ...options });
  const out: FilterOutput[] = [];
  for (const l of lines) out.push(...f.push(l));
  out.push(...f.flush());
  return out.sort((a, b) => a.seq - b.seq);
}

export function speechOf(lines: readonly (string | LineInput)[], options: SpeechFilterOptions = {}): (string | null)[] {
  return runLines(lines, options).map((o) => o.speech);
}

/** mulberry32: a small seeded generator, so random tests are repeatable. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(r: () => number, xs: readonly T[]): T {
  return xs[Math.floor(r() * xs.length)];
}

/** Random text from an alphabet of letters, digits, decoration, spaces and some non-Latin text. */
export function randomLine(r: () => number, alphabet: readonly string[], maxLen = 60): string {
  const n = Math.floor(r() * maxLen);
  let s = '';
  for (let i = 0; i < n; i++) s += pick(r, alphabet);
  return s;
}

/** Any code point (surrogate halves included), to look for exceptions. */
export function randomUnicode(r: () => number, maxLen = 40): string {
  const n = Math.floor(r() * maxLen);
  let s = '';
  for (let i = 0; i < n; i++) {
    const k = r();
    if (k < 0.1) s += String.fromCharCode(0xd800 + Math.floor(r() * 0x800)); // lone surrogate or half of one
    else if (k < 0.3) s += String.fromCharCode(Math.floor(r() * 32));
    else if (k < 0.6) s += String.fromCharCode(32 + Math.floor(r() * 95));
    else if (k < 0.8) s += String.fromCharCode(0x80 + Math.floor(r() * 0x2f80));
    else s += String.fromCodePoint(0x10000 + Math.floor(r() * 0x10ffff - 0x10000));
  }
  return s;
}

export const DECOR = ['=', '-', '*', '~', '#', '_', '+', '.', '|', '\u2500', '\u2550', '\u2588', '\u2591', '/', '\\', '<', '>', '[', ']', '(', ')'];
export const TEXTY = ['a', 'b', 'c', 'e', 'x', 'Z', 'q', '0', '1', '7', '9', ' ', ' ', ' ', ',', '.', ':', '!', '\u00e9', '\u4e16', '\u0645', '\u3042'];
