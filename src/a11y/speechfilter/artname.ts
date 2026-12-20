/**
 * The name next to a piece of art: "Welcome to... Dark Tower", "You are in The Old Keep", or a title framed by decoration.
 * Conservative on purpose: a wrong name is worse than no name, so anything that does not look like a short proper name is refused.
 */
import type { LineResult } from './line';

const WELCOME = /^welcome(?:\s+back)?\s+to\b[\s.\u2026:,!-]*(\S.*)$/i;
const YOU_ARE = /^you\s+are\s+(?:now\s+)?(?:in|at|inside)\s+(\S.*?)[.!]?$/i;
const CUT = /\s+[-\u2013\u2014|:([]+\s+|\s+[-\u2013\u2014]{1,2}$|\s*[([].*$/;
const SMALL = new Set(['of', 'the', 'and', 'in', 'on', 'at', 'to', 'a', 'an', 'for']);
const WORD = /^[A-Za-z][A-Za-z0-9'\u2019&]*$/;

/** "M*U*S*H" is spelled with stars between single letters. */
const unstar = (s: string): string => s.replace(/\b(?:[A-Za-z]\*)+[A-Za-z]\b/g, (m) => m.replace(/\*/g, ''));

export function properName(text: string): string | null {
  let t = unstar(text.trim()).replace(/[\s.\u2026!,:;]+$/, '');
  t = t.split(CUT)[0].trim();
  if (t.length < 2 || t.length > 40) return null;
  const words = t.split(/\s+/);
  if (words.length > 4) return null;
  let proper = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!WORD.test(w)) return null;
    const cap = w[0] >= 'A' && w[0] <= 'Z';
    if (cap) proper++;
    else if (!SMALL.has(w) || (i === 0 && w !== 'the')) return null; // a lowercase word that is not a small joining word: a sentence, not a name
  }
  if (proper === 0) return null;
  return t;
}

/** The name a neighbouring line gives to the art, or null. */
export function artNameOf(r: LineResult | null | undefined): string | null {
  if (!r || r.touched || r.silent !== null) return null;
  const t = r.plain.trim();
  if (t === '' || t.length > 120) return null;
  let m = WELCOME.exec(t);
  if (m) return properName(m[1]);
  m = YOU_ARE.exec(t);
  if (m) return properName(m[1]);
  // a title framed by decoration ("=== Dark Tower ===", T0-4)
  if (r.steps.some((s) => s.rule === 'T0-4') && r.review.trim() !== '') return properName(r.review);
  return null;
}
