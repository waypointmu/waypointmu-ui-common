import { useEffect, useRef } from 'react';
import { getBuffer, useSessions } from '../../state/stores';
import { lineText } from '../../lib/runs';
import { useA11y } from '../../a11y/store';
import { SpeechBatcher } from '../../a11y/batch';
import { speakGame, useAnnouncements } from '../../a11y/announce';
import { spokenFor } from '../../a11y/annotation';
import { clockText, compileMute, speakable } from '../../a11y/speech-text';
import { REVIEW_KEY } from '../../a11y/keys';
import type { Line } from '../../api/types';

/** The lines of a buffer newer than `seq`, oldest first (walks back from the end: a long buffer is not scanned). */
export function newerThan(lines: readonly Line[], seq: number): Line[] {
  let i = lines.length;
  while (i > 0 && lines[i - 1].seq > seq) i--;
  return lines.slice(i);
}

/**
 * What a screen reader hears of the game's text (Accessibility mode; replaces the old Screen-reader mode mirror).
 * Append-only: every line is its own node with its own key (a repeated line is heard again), nothing is
 * replaced, `aria-atomic` is false so only additions are read, and it is never assertive. Lines are batched
 * (a few hundred ms at most), capped per batch (the rest are counted, not lost: they are in the review pane)
 * and only the foreground world speaks; other worlds are summarised by the watchers (a11y/Watchers.tsx).
 */
export function LiveRegion() {
  const enabled = useA11y((s) => s.enabled && s.speakNewLines);
  const fg = useSessions((s) => s.fg);
  const version = useSessions((s) => (fg ? s.versions[fg] : 0));
  const nodes = useAnnouncements((s) => s.game);
  const lastSeq = useRef(0);
  const sessionRef = useRef<string | null>(null);
  const batcher = useRef<SpeechBatcher>();
  if (!batcher.current)
    batcher.current = new SpeechBatcher({
      intervalMs: () => useA11y.getState().batchMs,
      maxLines: () => useA11y.getState().maxLines,
      reviewKey: REVIEW_KEY,
      emit: speakGame,
    });

  useEffect(() => {
    if (!enabled || !fg) {
      sessionRef.current = null;
      batcher.current?.clear();
      return;
    }
    const buf = getBuffer(fg);
    if (sessionRef.current !== fg) {
      sessionRef.current = fg;
      lastSeq.current = buf.last; // the backlog is not read aloud
      batcher.current?.clear();
      return;
    }
    const prefs = useA11y.getState();
    const mute = compileMute(prefs.mutePatterns);
    const out: string[] = [];
    for (const l of newerThan(buf.lines, lastSeq.current)) {
      if (l.kind === 'echo' && !prefs.speakEcho) continue;
      const own = speakable(lineText(l.spans), prefs.silenceDecoration);
      const own2 = own && !mute(own) ? own : '';
      // a TinyFugue trigger's annotation (/a11y): muted, or said in the line's place
      for (const text of l.a11y ? spokenFor(l, own2) : own2 ? [own2] : [])
        out.push(prefs.timestamps === 'every' ? `${clockText(l.ts)} ${text}` : text);
    }
    lastSeq.current = buf.last;
    batcher.current?.push(out);
  }, [enabled, fg, version]);

  useEffect(() => () => batcher.current?.dispose(), []);

  if (!enabled) return null;
  return (
    <div className="sr-only" role="log" aria-label="New game text" aria-live="polite" aria-atomic="false" aria-relevant="additions" data-testid="live-region">
      {nodes.map((m) => (
        <div key={m.id}>{m.text}</div>
      ))}
    </div>
  );
}
