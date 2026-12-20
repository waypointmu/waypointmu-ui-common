/*
 * What a TinyFugue trigger or hook said about a line for the screen reader (the engine's /a11y commands,
 * docs/accessibility-tf-hooks.md): speak a text, play the cue, mute the line, tag a category.
 *
 * Only Accessibility mode honours it. The annotation of a line is read here for the sound and the important say
 * (they happen when the line arrives, in whichever world it came from) and by the live region for the rest (a
 * muted line is not spoken, an ordinary say takes the place of the line's own speech and goes through the
 * batching and its flood limit like any other line). Everything that speaks outside the batcher is rate limited here.
 */
import type { A11yNote, Line } from '../api/types';
import { announce } from './announce';
import { logDrop, withSource } from './debuglog';
import { playCue } from './cue';
import { a11yOn, useA11y } from './store';
import { lineText } from '../lib/runs';

/** At most this many say announcements per window (the rest are in the review pane); the cue has its own, shorter gap. */
export const SAY_LIMIT = { count: 5, windowMs: 3000 };
export const SOUND_GAP_MS = 300;
/** The longest say that is spoken. */
export const SAY_MAX = 500;

let sayTimes: number[] = [];
let lastSound = -Infinity;

export function resetAnnotationLimits(): void {
  sayTimes = [];
  lastSound = -Infinity;
}

/** Whether another say may be spoken now (and counts it). */
export function maySay(now = Date.now()): boolean {
  sayTimes = sayTimes.filter((t) => now - t < SAY_LIMIT.windowMs);
  if (sayTimes.length >= SAY_LIMIT.count) return false;
  sayTimes.push(now);
  return true;
}

function cue(now: number): void {
  if (now - lastSound < SOUND_GAP_MS) return;
  lastSound = now;
  playCue();
}

/** The accessibility cue, rate limited like every sound that lines ask for. */
export const soundCue = (now = Date.now()): void => cue(now);

/** The text a say is spoken as: no decoration, bounded. */
export function sayText(note: A11yNote): string {
  return (note.say ?? '').replace(/\s+/g, ' ').trim().slice(0, SAY_MAX);
}

/** A line arrived (live, not scrollback): its sound, and its say when important. `where` names a world that is not in front. */
export function onLiveLine(line: Line, where?: string): void {
  const a = line.a11y;
  if (!a || !a11yOn()) return;
  const now = Date.now();
  // a category the player keeps quiet (Accessibility manager > Verbosity and speech) stays quiet here too
  const route = useA11y.getState().categories[(a.category ?? 'other').toLowerCase()] ?? useA11y.getState().categories.other ?? 'speak';
  if (route === 'mute') return;
  if (a.sound) cue(now);
  if (route === 'speak' && a.say && a.important) {
    const t = sayText(a);
    if (t && maySay(now)) withSource('game line (TF /a11y say)', () => announce(where ? `${where}: ${t}` : t));
    else if (t) logDrop('say rate limit', 1, t, 'game line (TF /a11y say)');
  }
}

/** An announcement outside any line (a hook, a typed command): sound, and the say. */
export function onA11yEvent(p: { session: string; a11y: A11yNote }, where?: string): void {
  const a = p.a11y;
  if (!a || !a11yOn()) return;
  const now = Date.now();
  if (a.sound) cue(now);
  const t = sayText(a);
  if (t && maySay(now)) withSource('TF /a11y say', () => announce(where ? `${where}: ${t}` : t));
  else if (t) logDrop('say rate limit', 1, t, 'TF /a11y say');
}

/**
 * What the live region speaks for a line of the foreground world: null for none (muted, or an important say that was
 * already spoken), else the text. `plain` is the line's own speakable text.
 */
export function spokenFor(line: Line, plain: string): string[] {
  const a = line.a11y;
  if (!a) return plain ? [plain] : [];
  const say = sayText(a);
  if (a.mute && !say) return [];
  if (say && !a.important) return a.also && plain ? [say, plain] : [say];
  if (say && a.important) return a.also && plain && !a.mute ? [plain] : [];
  return a.mute ? [] : plain ? [plain] : [];
}

/** The plain text of a line, for tests and the review pane. */
export const plainOf = (l: Line): string => lineText(l.spans);
