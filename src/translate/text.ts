// What of a line goes to a translator. Only what the game sent: never what the player typed (echo lines)
// or the client's own messages. Colours live beside the text in spans, so only characters are passed on.
import type { Line } from '../api/types';
import { classify } from '../lib/widelines';

const MAX_CHARS = 2000;
// eslint-disable-next-line no-control-regex -- taking terminal codes out is the point
const CODES = /\x1b\[[0-9;?]*[ -/]*[@-~]|[\x00-\x08\x0b-\x1f\x7f]/g;
// a game that repeats a login or password command back
const SECRET = /^\W*(connect|con|cd|ch|create|password|@password|@newpassword|@pcreate)\s+\S+/i;
const BOX = /[\u2500-\u259f]/;

/** The text to translate, or null: blank lines, rules, box drawing, ASCII art, columns and the like are left alone. */
export function translatableText(line: Pick<Line, 'kind' | 'spans'>): string | null {
  if (line.kind !== 'game') return null;
  const text = line.spans
    .filter((s) => !('img' in s && s.img))
    .map((s) => s.s)
    .join('')
    .replace(CODES, '')
    .trim();
  if (!text || text.length > MAX_CHARS || SECRET.test(text) || BOX.test(text)) return null;
  const kind = classify(text);
  if (kind === 'blank' || kind === 'rule' || kind === 'layout') return null;
  // needs a word, and to be mostly letters and digits rather than punctuation drawing a shape
  if (!/\p{L}{2}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text)) return null;
  const ink = text.replace(/\s/g, '');
  const words = ink.match(/[\p{L}\p{M}\p{N}]/gu)?.length ?? 0;
  return words / ink.length >= 0.6 ? text : null;
}
