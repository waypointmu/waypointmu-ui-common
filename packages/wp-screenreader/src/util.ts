import { useEffect, useState } from 'react';

/** The value after it has stayed the same for `ms` (the status of a test box updates only when the typing stops). */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** How long typing must stop before the number of matches is said (and it is said only when the number changes: the text is the same, so the live region is not touched). */
export const COUNT_DEBOUNCE_MS = 600;

/** The most words a description (aria-describedby text) has: it is read on every focus, and it is page text as well. */
export const DESCRIPTION_WORDS = 12;

/**
 * A help text split into the short sentence that is the description and the rest (shown as text at Detailed only, never as a description):
 * the first sentence when it fits, else its first words up to a comma or a clause that fits.
 */
export function splitHelp(text: string, max = DESCRIPTION_WORDS): { short: string; rest: string } {
  const t = text.replace(/\s+/g, ' ').trim();
  const words = (x: string): number => (x === '' ? 0 : x.split(' ').length);
  const m = /^.*?[.!?](?=\s|$)/.exec(t);
  const first = m ? m[0] : t;
  if (words(first) <= max) return { short: first, rest: t.slice(first.length).trim() };
  const cut = t.split(' ').slice(0, max).join(' ');
  const at = Math.max(cut.lastIndexOf(','), cut.lastIndexOf(';'), cut.lastIndexOf(':'));
  const short = (at > 12 ? cut.slice(0, at) : cut.replace(/[\s,;:]+$/, '')) + '.';
  return { short, rest: t.slice(short.length - 1).replace(/^[\s,;:]+/, '').trim() };
}
