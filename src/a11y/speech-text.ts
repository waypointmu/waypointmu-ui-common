/** What of a line is worth speaking: decoration, mute patterns, timestamps. Pure. */

// box drawing, block elements and braille patterns (ASCII art), and runs of three or more of one symbol
const ART = /[\u2500-\u259f\u2800-\u28ff]/g;
const RUN = /([-=_*~#+.<>|^:;\\/])\1{2,}/g;

/** The text with decoration taken out; '' when nothing worth speaking is left (a rule, a box edge, a banner of symbols). */
export function speakable(text: string, silenceDecoration: boolean): string {
  if (!silenceDecoration) return text;
  const cleaned = text.replace(ART, ' ').replace(RUN, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned === '') return '';
  // a line with no letter or digit at all and a few characters long is decoration ("+-+-+", "<<<>>>")
  if (!/[\p{L}\p{N}]/u.test(cleaned) && text.trim().length >= 3) return '';
  return cleaned;
}

/** Is the whole line decoration (the review pane hides these from a screen reader when the preference is on)? */
export const isDecoration = (text: string): boolean => text.trim() !== '' && speakable(text, true) === '';

export type Muter = (text: string) => boolean;

/** Rows of text or /regex/ (optionally /regex/i); a row that is not a valid expression is matched as text. */
export function compileMute(patterns: string): Muter {
  const tests: Muter[] = [];
  for (const raw of patterns.split('\n')) {
    const row = raw.trim();
    if (!row) continue;
    const m = /^\/(.+)\/([a-z]*)$/.exec(row);
    if (m) {
      try {
        const re = new RegExp(m[1], m[2].includes('i') ? m[2] : m[2] + 'i');
        tests.push((t) => re.test(t));
        continue;
      } catch {
        /* not an expression: text */
      }
    }
    const low = row.toLowerCase();
    tests.push((t) => t.toLowerCase().includes(low));
  }
  return (t) => tests.some((f) => f(t));
}

const two = (n: number): string => String(n).padStart(2, '0');

/** HH:MM:SS in local time. */
export const clockText = (ms: number): string => {
  const d = new Date(ms);
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};

/** "2 hours 5 minutes" for how long a world has been connected (spoken, so words). */
export function spokenDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const parts: string[] = [];
  if (h) parts.push(`${h} ${h === 1 ? 'hour' : 'hours'}`);
  if (m) parts.push(`${m} ${m === 1 ? 'minute' : 'minutes'}`);
  if (!h && !m) parts.push(`${s} ${s === 1 ? 'second' : 'seconds'}`);
  return parts.join(' ');
}
