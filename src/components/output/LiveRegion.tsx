import { useEffect, useRef } from 'react';
import { getBuffer, useSessions } from '../../state/stores';
import { useA11y } from '../../a11y/store';
import { SpeechBatcher } from '../../a11y/batch';
import { speakGame, useAnnouncements } from '../../a11y/announce';
import { soundCue } from '../../a11y/annotation';
import { REVIEW_KEY } from '../../a11y/keys';
import { speechOf, worldFilter } from '../../a11y/filter/pipeline';
import type { Ready } from '../../a11y/filter/pipeline';
import { useFilters } from '../../a11y/filter/settings';
import type { Line } from '../../api/types';

/** The lines of a buffer newer than `seq`, oldest first (walks back from the end: a long buffer is not scanned). */
export function newerThan(lines: readonly Line[], seq: number): Line[] {
  let i = lines.length;
  while (i > 0 && lines[i - 1].seq > seq) i--;
  return lines.slice(i);
}

/** How often a held line is released while the filter is holding one (a table or a run of repeats). */
export const TICK_MS = 50;

/**
 * What a screen reader hears of the game's text (Accessibility mode).
 * Append-only: every line is its own node with its own key (a repeated line is heard again), nothing is
 * replaced, `aria-atomic` is false so only additions are read, and it is never assertive. The pipeline is
 * TinyFugue annotation > speech filter > category > batching (a few hundred ms at most, capped per batch: the rest are counted,
 * not lost: they are in the review pane) and only the foreground world speaks; other worlds are summarised by the
 * watchers (a11y/Watchers.tsx). docs/accessibility-manager.md describes the filter in the pipeline.
 */
export function LiveRegion() {
  const enabled = useA11y((s) => s.enabled && s.speakNewLines);
  const fg = useSessions((s) => s.fg);
  const version = useSessions((s) => (fg ? s.versions[fg] : 0));
  const nodes = useAnnouncements((s) => s.game);
  const sessionRef = useRef<string | null>(null);
  const batcher = useRef<SpeechBatcher>();
  const timer = useRef<ReturnType<typeof setInterval>>();
  if (!batcher.current)
    batcher.current = new SpeechBatcher({
      intervalMs: () => useA11y.getState().batchMs,
      maxLines: () => useA11y.getState().maxLines,
      reviewKey: REVIEW_KEY,
      emit: speakGame,
    });

  const say = (ready: Ready[]): void => {
    if (ready.length === 0) return;
    const prefs = useA11y.getState();
    const out: string[] = [];
    let beep = false;
    for (const r of ready) {
      const s = speechOf(r, { timestamps: prefs.timestamps === 'every' });
      out.push(...s.lines);
      beep ||= s.sound;
    }
    if (beep) soundCue();
    batcher.current?.push(out);
  };

  const stopTimer = (): void => {
    if (timer.current) clearInterval(timer.current);
    timer.current = undefined;
  };

  useEffect(() => {
    if (!enabled || !fg) {
      sessionRef.current = null;
      stopTimer();
      batcher.current?.clear();
      return;
    }
    const buf = getBuffer(fg);
    const name = useSessions.getState().sessions[fg]?.name ?? '';
    const wf = worldFilter(fg, name);
    if (sessionRef.current !== fg) {
      sessionRef.current = fg;
      // the backlog is not read aloud, but the filter sees it so that its blocks and repeats are in step
      wf.feed(newerThan(buf.lines, wf.lastSeq));
      wf.flush();
      batcher.current?.clear();
      return;
    }
    say(wf.feed(newerThan(buf.lines, wf.lastSeq)));
    if (wf.held > 0 && !timer.current)
      timer.current = setInterval(() => {
        say(wf.tick());
        if (wf.held === 0) stopTimer();
      }, TICK_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, fg, version]);

  // nothing is held back when the player types or the window is hidden; a new filter is made (after flushing the old one) when the choices change
  useEffect(() => {
    if (!enabled || !fg) return undefined;
    const wf = worldFilter(fg, useSessions.getState().sessions[fg]?.name ?? '');
    const flush = (): void => say(wf.flush());
    const hidden = (): void => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('keydown', flush, true);
    document.addEventListener('visibilitychange', hidden);
    const off = useFilters.subscribe((s, prev) => {
      if (s.rev !== prev.rev) say(wf.refresh());
    });
    return () => {
      document.removeEventListener('keydown', flush, true);
      document.removeEventListener('visibilitychange', hidden);
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, fg]);

  useEffect(
    () => () => {
      stopTimer();
      batcher.current?.dispose();
    },
    [],
  );

  if (!enabled) return null;
  return (
    <div className="sr-only" role="log" aria-label="New game text" aria-live="polite" aria-atomic="false" aria-relevant="additions" data-testid="live-region">
      {nodes.map((m) => (
        <div key={m.id}>{m.text}</div>
      ))}
    </div>
  );
}
