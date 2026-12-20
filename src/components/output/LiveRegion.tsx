import { useEffect, useRef } from 'react';
import { getBuffer, useSessions } from '../../state/stores';
import { useA11y } from '../../a11y/store';
import { SpeechPacer } from '../../a11y/pacer';
import type { PacerSettings } from '../../a11y/pacer';
import { silenceHooks, speakGame, useAnnouncements } from '../../a11y/announce';
import { nativeActive } from '../../a11y/nativeAnnounce';
import { importantReason, wordList } from '../../a11y/activity';
import { INPUT_SELECTOR } from '../../a11y/forward';
import { logFilterOutput } from '../../a11y/debugfilter';
import { setPacerProvider } from '../../a11y/debuglog';
import { soundCue } from '../../a11y/annotation';
import { speechOf, worldFilter } from '../../a11y/filter/pipeline';
import type { Ready } from '../../a11y/filter/pipeline';
import { useFilters } from '../../a11y/filter/settings';
import type { Line } from '../../api/types';
import { lineText } from '../../lib/runs';

/** The lines of a buffer newer than `seq`, oldest first (walks back from the end: a long buffer is not scanned). */
export function newerThan(lines: readonly Line[], seq: number): Line[] {
  let i = lines.length;
  while (i > 0 && lines[i - 1].seq > seq) i--;
  return lines.slice(i);
}

/** The pacer's settings are the player's preferences (a11y/store.ts). */
export function pacerSettings(): PacerSettings {
  const p = useA11y.getState();
  return {
    quietMs: p.batchMs,
    maxWaitMs: Math.max(p.batchMs, p.batchMaxMs),
    maxLines: p.maxLines,
    maxChars: 4000,
    budgetSec: p.paceSeconds,
    wordsPerSec: p.paceWpm / 60,
    staleSec: p.staleSeconds,
    interruptOnSend: p.interruptOnSend,
  };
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
  const visited = useRef<Set<string> | null>(null);
  const batcher = useRef<SpeechPacer>();
  const timer = useRef<ReturnType<typeof setInterval>>();
  if (!batcher.current)
    batcher.current = new SpeechPacer({
      settings: pacerSettings,
      canInterrupt: nativeActive,
      emit: speakGame,
    });

  const say = (ready: Ready[]): void => {
    if (ready.length === 0) return;
    const prefs = useA11y.getState();
    const out: string[] = [];
    let beep = false;
    for (const r of ready) {
      // the client's own "Disconnected." line: the announcer has said that the world disconnected (and how to reconnect), once
      if (r.line.kind === 'system' && lineText(r.line.spans).trim() === 'Disconnected.') continue;
      const s = speechOf(r, { timestamps: prefs.timestamps === 'every' });
      logFilterOutput(r, s.lines);
      out.push(...s.lines);
      beep ||= s.sound;
    }
    if (beep) soundCue();
    const words = wordList(prefs.importantWords);
    batcher.current?.push(out.map((text) => ({ text, important: importantReason(text, { words }) !== null })));
  };

  const stopTimer = (): void => {
    if (timer.current) clearInterval(timer.current);
    timer.current = undefined;
  };

  useEffect(() => {
    if (!enabled || !fg) {
      sessionRef.current = null;
      if (!enabled) visited.current = null;
      stopTimer();
      batcher.current?.clear();
      return;
    }
    const buf = getBuffer(fg);
    const name = useSessions.getState().sessions[fg]?.name ?? '';
    const wf = worldFilter(fg, name);
    // the worlds the player has been in since the mode was turned on (the world in front at that moment counts: its scrollback is old)
    if (!visited.current) visited.current = new Set([fg]);
    if (sessionRef.current !== fg) {
      sessionRef.current = fg;
      batcher.current?.clear(); // what the world left was for the world left
      if (visited.current.has(fg)) {
        // a world the player has been in: its backlog is not read aloud, but the filter sees it so that its blocks and repeats are in step
        wf.feed(newerThan(buf.lines, wf.lastSeq));
        wf.flush();
        return;
      }
      // a world that is new to the player (just opened, reconnected, or connected in the background): what it has said so far is news,
      // spoken under the same pacing as anything else (a long start is cut with a count; the review pane has it all)
      visited.current.add(fg);
    }
    say(wf.feed(newerThan(buf.lines, wf.lastSeq)));
    if (wf.held > 0 && !timer.current)
      timer.current = setInterval(() => {
        say(wf.tick());
        if (wf.held === 0) stopTimer();
      }, TICK_MS);
     
  }, [enabled, fg, version]);

  // nothing is held back when the player types or the window is hidden; a new filter is made (after flushing the old one) when the choices change
  useEffect(() => {
    if (!enabled || !fg) return undefined;
    const wf = worldFilter(fg, useSessions.getState().sessions[fg]?.name ?? '');
    const flush = (): void => say(wf.flush());
    // a command sent: what is still waiting to be spoken is old news (the pacer drops it and says how many lines)
    const sent = (e: KeyboardEvent): void => {
      if (e.key === 'Enter' && !e.shiftKey && e.target instanceof Element && e.target.matches(INPUT_SELECTOR)) batcher.current?.newEpoch();
    };
    const hidden = (): void => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('keydown', flush, true);
    document.addEventListener('keydown', sent, true);
    document.addEventListener('visibilitychange', hidden);
    const off = useFilters.subscribe((s, prev) => {
      if (s.rev !== prev.rev) say(wf.refresh());
    });
    return () => {
      document.removeEventListener('keydown', flush, true);
      document.removeEventListener('keydown', sent, true);
      document.removeEventListener('visibilitychange', hidden);
      off();
    };
     
  }, [enabled, fg]);

  useEffect(() => {
    const quiet = (): void => batcher.current?.clear();
    silenceHooks.add(quiet);
    setPacerProvider(() => batcher.current?.logState() ?? null);
    return () => {
      silenceHooks.delete(quiet);
      setPacerProvider(null);
      stopTimer();
      batcher.current?.dispose();
    };
  }, []);

  if (!enabled) return null;
  return (
    <div className="sr-only" role="log" aria-label="New game text" aria-live="polite" aria-atomic="false" aria-relevant="additions" data-testid="live-region">
      {nodes.map((m) => (
        <div key={m.id}>{m.text}</div>
      ))}
    </div>
  );
}
