import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { boxCss } from '../../lib/boxdraw';
import { useVirtualizer } from '@tanstack/react-virtual';
import { CONSOLE_ID, getBuffer, useSessions, useSettings, useUi } from '../../state/stores';
import { useRenderOptions, useRenderTheme } from '../../state/hooks';
import { INITIAL_PAUSE, isAtBottom, pauseReducer } from '../../lib/pause';
import type { PauseEvent, PauseState } from '../../lib/pause';
import type { HighlightRange } from '../../lib/runs';
import { LineRow } from './LineRow';
import { TranslatedLine, TranslationStatus, useTabTranslation } from './Translation';
import { registerOutput } from './handle';
import { measureCells, paneCells } from '../../lib/measure';
import { noteZoom } from '../../lib/fitNotes';
import { blockAt, classify, MAX_COLS } from '../../lib/widelines';
import { useSearchHighlights } from '../search/search-state';
import { useControllerRef } from '../../state/controller-context';
import { WorldStartArt, WORLD_START_ART_HEIGHT } from '../brand/Brand';
import { BusyLine } from '../busy/BusyIndicator';
import { parts } from '../../parts';
import { onPictureSettled } from '../../lib/pictures';
import { caughtUp, heldTop, settle, moreFollow, morePage, pausedAria, pausedLabel, waitingRows } from '../../lib/more';
import type { Rows } from '../../lib/more';
import type { MoreState } from '../../lib/more';
import { useTfMore } from '../../lib/tfvars';
import { useA11yOn } from '../../a11y/store';
import { focusInput, forwardKeyToInput } from '../../a11y/forward';
import { useTextScale } from '../../state/textScale';

const OVERSCAN = 20;
const EMPTY_HIGHLIGHTS: readonly HighlightRange[] = [];

export function OutputPane({ sessionId }: { sessionId: string }) {
  const controller = useControllerRef();
  const version = useSessions((s) => s.versions[sessionId] ?? 0);
  const timestamps = useSettings((s) => s.settings.timestamps);
  const pauseEnabled = useSettings((s) => s.settings.pauseOnScroll);
  const a11y = useA11yOn();
  const textScale = useTextScale((s) => s.scale);
  const fontSize = useSettings((s) => s.settings.fontSize) * textScale;
  const theme = useRenderTheme();
  const opts = useRenderOptions();
  const highlights = useSearchHighlights(sessionId);
  const buffer = getBuffer(sessionId);
  const lines = buffer.lines;
  const parentRef = useRef<HTMLDivElement>(null);
  const [pause, setPause] = useState<PauseState>(INITIAL_PAUSE);
  const pauseRef = useRef<PauseState>(INITIAL_PAUSE);
  // `/more on` (TinyFugue's pager): follow only until a screenful of new text has arrived
  const more = useTfMore((s) => s.more);
  const moreOn = useRef(more);
  moreOn.current = more;
  const moreRef = useRef<MoreState>(caughtUp(0));
  // while the pager holds: re-assert the held page when a size change moves its top row (the start we last put at the top)
  const heldStart = useRef(-1);
  const lastArrival = useRef(0);
  const seenSeq = useRef(0);
  const reassert = useRef<() => void>(() => undefined);
  const lastTop = useRef(0);
  const lastHeight = useRef(0);
  const lastContent = useRef(0);
  // a phone: when a finger (or its momentum) last moved the text
  const finger = useRef({ down: false, at: 0 });
  const prevCount = useRef(lines.length);
  const prevDropped = useRef(buffer.droppedFront);
  const loadingOlder = useRef(false);
  const lineHeight = Math.round(fontSize * 1.4);
  const fontFamily = useSettings((s) => s.settings.fontFamily);
  // a webfont that arrives after the first measurement changes the cell size and the border glyphs
  const [fontEpoch, fontsChanged] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fonts?.load) return;
    let live = true;
    const loaded = () => live && fontsChanged();
    void fonts.load(`${fontSize}px ${fontFamily}`, 'M\u2502').then(loaded, () => undefined);
    fonts.addEventListener?.('loadingdone', loaded);
    return () => {
      live = false;
      fonts.removeEventListener?.('loadingdone', loaded);
    };
  }, [fontFamily, fontSize]);
  const borderCss = useMemo(
    () => boxCss(fontFamily, fontSize, lineHeight),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fontFamily, fontSize, lineHeight, fontEpoch],
  );

  const dispatch = useCallback(
    (e: PauseEvent) => {
      const next = pauseReducer(pauseRef.current, e);
      if (next === pauseRef.current) return;
      // letting go of a pause (back at the live end, or the pager's page reached it) is being caught up again
      if (pauseRef.current.paused && !next.paused) moreRef.current = caughtUp(getBuffer(sessionId).last);
      pauseRef.current = next;
      setPause(next);
      useSessions.getState().setPaused(sessionId, next);
    },
    [sessionId],
  );

  // New session shown: reset pause state.
  useEffect(() => {
    pauseRef.current = INITIAL_PAUSE;
    setPause(INITIAL_PAUSE);
    useSessions.getState().setPaused(sessionId, INITIAL_PAUSE);
    prevCount.current = getBuffer(sessionId).lines.length;
    prevDropped.current = getBuffer(sessionId).droppedFront;
  }, [sessionId]);

  // the Relay Beacon above a world's first line, like a banner: it scrolls away as the game's text arrives
  const firstSeq = useSessions((s) => s.sessions[sessionId]?.firstSeq);
  const startArt =
    sessionId !== CONSOLE_ID &&
    (buffer.exhausted || lines.length === 0 || (firstSeq !== undefined && lines[0].seq <= firstSeq));
  const virtualizer = useVirtualizer({
    count: lines.length,
    paddingStart: startArt ? WORLD_START_ART_HEIGHT : 0,
    getScrollElement: () => parentRef.current,
    estimateSize: () => lineHeight,
    overscan: OVERSCAN,
    getItemKey: (i) => lines[i]?.seq ?? i,
    // rows are measured as they render and the sizes move: a held page stays on its row, never on a pixel
    onChange: (_inst, sync) => {
      if (!sync) reassert.current();
    },
  });

  const toEnd = useCallback(() => {
    const el = parentRef.current;
    if (!el) return;
    if (lines.length) virtualizer.scrollToIndex(lines.length - 1, { align: 'end' });
    el.scrollTop = el.scrollHeight;
    lastTop.current = el.scrollTop;
    lastHeight.current = el.clientHeight;
  }, [lines.length, virtualizer]);

  /** To the live end, and caught up: the pager starts counting a new screen from here. */
  const scrollToBottom = useCallback(() => {
    toEnd();
    moreRef.current = caughtUp(getBuffer(sessionId).last);
    heldStart.current = -1;
  }, [toEnd, sessionId]);

  /** The rows as the pager sees them: measured heights where the virtualizer has them, its estimate for the rest. */
  const rowsOf = useCallback((): Rows => {
    virtualizer.getTotalSize(); // brings the measurements up to date
    const rows = getBuffer(sessionId).lines;
    const mc = virtualizer.measurementsCache;
    return { count: rows.length, seqAt: (i) => rows[i].seq, heightAt: (i) => mc[i]?.size ?? lineHeight };
  }, [virtualizer, sessionId, lineHeight]);

  /** Put the held page's first row at the top of the screen. Sets the offset itself: the row's start is known exactly. */
  const showHeld = useCallback(() => {
    const el = parentRef.current;
    if (!el) return;
    const rows = rowsOf();
    const top = heldTop(moreRef.current, rows);
    const start = virtualizer.measurementsCache[top]?.start;
    if (top >= rows.count || start === undefined || !Number.isFinite(start)) return;
    heldStart.current = start;
    el.scrollTop = start;
    lastTop.current = el.scrollTop;
  }, [rowsOf, virtualizer]);

  const countWaiting = useCallback((): number => {
    const el = parentRef.current;
    const rows = rowsOf();
    return waitingRows(rows, heldTop(moreRef.current, rows), el?.clientHeight ?? 0);
  }, [rowsOf]);

  // Sizes move as rows are measured: keep the held page on its row. Never from inside the virtualizer's own callback
  // (it would feed back into it), and a bounded number of times per hold, so it settles instead of chasing.
  const reassertTimer = useRef(0);
  const reassertLeft = useRef(0);
  useEffect(() => () => cancelAnimationFrame(reassertTimer.current), []);
  reassert.current = () => {
    if (!moreRef.current.held || reassertTimer.current) return;
    reassertTimer.current = requestAnimationFrame(() => {
      reassertTimer.current = 0;
      if (!moreRef.current.held) return;
      const rows = rowsOf();
      const start = virtualizer.measurementsCache[heldTop(moreRef.current, rows)]?.start;
      if (start !== undefined && Math.abs(start - heldStart.current) > 1 && reassertLeft.current > 0) {
        reassertLeft.current--;
        showHeld();
      }
      dispatch({ type: 'hold', unread: countWaiting() });
    });
  };

  /** New text arrived: follow the live end, unless `/more on` and a screenful has come in since the player caught up. */
  const followLive = useCallback(() => {
    const el = parentRef.current;
    if (!el) return;
    if (!moreOn.current) {
      toEnd();
      moreRef.current = caughtUp(getBuffer(sessionId).last);
      return;
    }
    if (moreRef.current.held) {
      reassert.current();
      return;
    }
    // output after a quiet spell: what was on screen then has been read, so the page starts after it
    const now = Date.now();
    moreRef.current = settle(moreRef.current, seenSeq.current, now - lastArrival.current);
    lastArrival.current = now;
    seenSeq.current = getBuffer(sessionId).last;
    const r = moreFollow(moreRef.current, rowsOf(), el.clientHeight);
    moreRef.current = r.state;
    if (r.action.kind === 'follow') toEnd();
    else if (r.action.kind === 'hold') {
      reassertLeft.current = 8;
      showHeld();
      dispatch({ type: 'hold', unread: countWaiting() });
    }
  }, [toEnd, dispatch, rowsOf, showHeld, countWaiting, sessionId]);

  /** One screen forward through what the pager holds back; false when nothing is held. */
  const pageMore = useCallback((): boolean => {
    const el = parentRef.current;
    if (!el || !pauseRef.current.more) return false;
    const r = morePage(moreRef.current, rowsOf(), el.clientHeight);
    if (r.caught) {
      dispatch({ type: 'jump' });
      toEnd();
      moreRef.current = r.state;
      heldStart.current = -1;
    } else {
      moreRef.current = r.state;
      reassertLeft.current = 8;
      showHeld();
      dispatch({ type: 'hold', unread: countWaiting() });
    }
    return true;
  }, [dispatch, rowsOf, toEnd, showHeld, countWaiting]);

  // the pager switched on starts counting from here; switched off it lets go at once
  useEffect(() => {
    const el = parentRef.current;
    if (!el) return;
    moreRef.current = caughtUp(getBuffer(sessionId).last);
    if (!more && pauseRef.current.more) {
      dispatch({ type: 'jump' });
      toEnd();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [more]);

  // Follow output unless paused; count unread while paused.
  useLayoutEffect(() => {
    const added = lines.length - prevCount.current + (buffer.droppedFront - prevDropped.current);
    prevCount.current = lines.length;
    prevDropped.current = buffer.droppedFront;
    if (pauseRef.current.paused && !pauseRef.current.more) {
      if (added > 0) dispatch({ type: 'lines', count: added });
    } else {
      followLive();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  // Initial mount / session switch: start at the live end.
  useLayoutEffect(() => {
    scrollToBottom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const loadOlder = useCallback(async () => {
    if (!controller || loadingOlder.current || buffer.exhausted) return 0;
    loadingOlder.current = true;
    const oldFirst = buffer.first;
    try {
      const added = await controller.loadOlder(sessionId);
      if (added > 0) {
        const idx = getBuffer(sessionId).lines.findIndex((l) => l.seq >= oldFirst);
        if (idx > 0) requestAnimationFrame(() => virtualizer.scrollToIndex(idx, { align: 'start' }));
      }
      return added;
    } finally {
      loadingOlder.current = false;
    }
  }, [controller, buffer, sessionId, virtualizer]);

  const onScroll = useCallback(() => {
    const el = parentRef.current;
    if (!el) return;
    // a pane that changed height moved the text itself: that is not the player scrolling up
    const resized = el.clientHeight !== lastHeight.current;
    lastHeight.current = el.clientHeight;
    // on a phone rows also get shorter as they are scaled: the text moved, not the player
    const shrank = el.scrollHeight < lastContent.current && document.documentElement.dataset.wpmuForm === 'phone';
    lastContent.current = el.scrollHeight;
    let byItself = false;
    if (document.documentElement.dataset.wpmuForm === 'phone') {
      // the input growing and the keyboard arriving move the text too: only a finger pauses
      const now = Date.now();
      byItself = !finger.current.down && now - finger.current.at > 700;
      if (!byItself) finger.current.at = now;
      if (byItself && !pauseRef.current.paused) {
        requestAnimationFrame(() => {
          if (!pauseRef.current.paused && !finger.current.down) followRef.current();
        });
      }
    }
    const movedUp = !resized && !shrank && !byItself && el.scrollTop < lastTop.current - 1;
    lastTop.current = el.scrollTop;
    dispatch({ type: 'scroll', atBottom: isAtBottom(el, 6), movedUp, enabled: pauseEnabled });
    // paged by hand (the scrollbar, the browser's own Page Down) through what the pager holds: count what still waits
    if (el.scrollTop < lineHeight * 30) void loadOlder();
  }, [dispatch, pauseEnabled, loadOlder, lineHeight]);

  useEffect(() => {
    const el = parentRef.current;
    if (!el) return;
    const down = (): void => void (finger.current = { down: true, at: Date.now() });
    const up = (): void => void (finger.current = { down: false, at: Date.now() });
    const events = [['touchstart', down], ['touchmove', down], ['touchend', up], ['touchcancel', up], ['wheel', up]] as const;
    events.forEach(([e, f]) => el.addEventListener(e, f, { passive: true }));
    return () => events.forEach(([e, f]) => el.removeEventListener(e, f));
  }, []);

  useEffect(() => {
    registerOutput({
      pageUp: () => parentRef.current?.scrollBy({ top: -(parentRef.current.clientHeight * 0.9) }),
      pageDown: () => {
        if (!pageMore()) parentRef.current?.scrollBy({ top: parentRef.current.clientHeight * 0.9 });
      },
      moreHeld: () => !!pauseRef.current.more,
      jumpLive: () => {
        dispatch({ type: 'jump' });
        scrollToBottom();
      },
      scrollToSeq: async (seq: number) => {
        for (
          let guard = 0;
          guard < 50 && getBuffer(sessionId).first > seq && !getBuffer(sessionId).exhausted;
          guard++
        ) {
          if ((await loadOlder()) === 0) break;
        }
        const idx = getBuffer(sessionId).lines.findIndex((l) => l.seq >= seq);
        if (idx < 0) return;
        // the player asked for this line: a phone must not take the move for the text's own and snap back
        finger.current = { down: false, at: Date.now() };
        virtualizer.scrollToIndex(idx, { align: 'center' });
        // hold there, also when the keyboard or the search bar changes the pane's height
        requestAnimationFrame(() => {
          const el = parentRef.current;
          if (el && !isAtBottom(el, 6))
            dispatch({ type: 'scroll', atBottom: false, movedUp: true, enabled: pauseEnabled });
        });
      },
    });
    return () => registerOutput(null);
  }, [dispatch, scrollToBottom, loadOlder, sessionId, virtualizer, pageMore, pauseEnabled]);

  // a pane made lower (a game screen taking the room, a smaller window) stays at the live end
  const followRef = useRef(followLive);
  followRef.current = followLive;
  useEffect(() => {
    const el = parentRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (!pauseRef.current.paused) followRef.current();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // a picture that arrives makes its row taller (the virtualizer re-measures the row): at the live end, stay there
  useEffect(
    () =>
      onPictureSettled(() => {
        requestAnimationFrame(() => {
          if (!pauseRef.current.paused) followRef.current();
        });
      }),
    [],
  );

  // a translation that arrives makes its row taller: at the live end, stay there
  const translation = useTabTranslation(sessionId);
  const followFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(followFrame.current), []);
  const onTranslated = useCallback(() => {
    if (followFrame.current) return;
    followFrame.current = requestAnimationFrame(() => {
      followFrame.current = 0;
      if (!pauseRef.current.paused) followRef.current();
    });
  }, []);

  // translation only: the lines the player tapped to see as they came
  const [revealed, setRevealed] = useState<ReadonlySet<number>>(() => new Set());
  useEffect(() => setRevealed(new Set()), [sessionId]);

  // Tell the engine our size (NAWS), debounced.
  const engine = useUi((s) => s.engine);
  const mudlet = useSessions((s) => !!s.sessions[sessionId]?.mudlet);
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = parentRef.current;
    if (!el || !engine || typeof ResizeObserver === 'undefined') return;
    let t: ReturnType<typeof setTimeout> | undefined;
    let sent = '';
    // a world in Mudlet mode: its scripts place their windows in px of the whole pane
    // (getMainWindowSize, calcFontSize). Only the focused window says its size (or one that never
    // did): two windows on one engine (the browser preview beside the app) that took turns would
    // resize every Geyser layout back and forth, each move resizing the other window's pane.
    const reportMudlet = (force: boolean): void => {
      const wrap = wrapRef.current;
      const c = measureCells(el.clientWidth, el.clientHeight, fontFamily, fontSize, lineHeight);
      if (!c || !mudlet || !wrap || wrap.clientWidth <= 0 || wrap.clientHeight <= 0) return;
      if (sent && !force && !document.hasFocus()) return;
      const key = `${wrap.clientWidth}x${wrap.clientHeight}x${el.clientWidth / c.cols}x${lineHeight}x${fontSize}`;
      if (key === sent && !force) return;
      sent = key;
      void engine
        .mudletMetrics(wrap.clientWidth, wrap.clientHeight, el.clientWidth / c.cols, lineHeight, fontSize)
        .catch(() => undefined);
    };
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => {
        // the columns the TEXT can use: not the pane's side padding (8px each on the desktop), not a timestamp column,
        // and in the font the browser applies, not the one the setting names (paneCells)
        const c = paneCells(el, fontFamily, fontSize, lineHeight);
        // A phone never says it is narrower than 80: games lay their tables out for the width they are
        // told (a who list splits every player over two lines at 45), and wide blocks are scaled to fit here.
        const phone = document.documentElement.dataset.wpmuForm === 'phone';
        if (c) void engine.resize(sessionId, phone ? Math.max(80, c.cols) : c.cols, c.rows).catch(() => undefined);
        reportMudlet(false);
      }, 250);
    });
    const onFocus = (): void => reportMudlet(true);
    ro.observe(el);
    if (wrapRef.current) ro.observe(wrapRef.current);
    window.addEventListener('focus', onFocus);
    return () => {
      clearTimeout(t);
      ro.disconnect();
      window.removeEventListener('focus', onFocus);
    };
  }, [engine, sessionId, fontFamily, fontSize, lineHeight, mudlet, fontEpoch]);
  const { MudletOverlay, useMudletInsetStyle = () => undefined } = parts();
  const insetStyle = useMudletInsetStyle(sessionId);

  // On a phone (the web client says so on <html>): how much fits across, for lines a wrap would ruin.
  const [fit, setFit] = useState<{ px: number; cw: number } | null>(null);
  const [unscaled, setUnscaled] = useState<ReadonlySet<number>>(() => new Set());
  useEffect(() => {
    const el = parentRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = (): void => {
      if (document.documentElement.dataset.wpmuForm !== 'phone') return setFit(null);
      const ctx = document.createElement('canvas').getContext('2d');
      if (!ctx) return;
      ctx.font = `${fontSize * 20}px ${fontFamily}`;
      const cw = ctx.measureText('M').width / 20;
      const pad = getComputedStyle(el);
      const px = el.clientWidth - (parseFloat(pad.paddingLeft) || 0) - (parseFloat(pad.paddingRight) || 0) - (timestamps ? 9 * cw : 0);
      if (cw > 0 && px > 0) setFit((f) => (f && f.px === px && f.cw === cw ? f : { px, cw }));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [fontFamily, fontSize, timestamps, fontEpoch]);
  const textAt = (i: number): string | undefined => lines[i]?.spans.map((s) => s.s).join('');
  const wide = (i: number): { zoom?: number; ruleCols?: number; block?: number } => {
    if (!fit) return {};
    const cols = Math.floor(fit.px / fit.cw);
    const t = textAt(i) ?? '';
    if ('wpmuFitNotes' in document.documentElement.dataset && (sessionId === CONSOLE_ID || t.startsWith('% '))) {
      const zoom = noteZoom(t, fit.px, fit.cw);
      const seq = lines[i].seq;
      // a tap shows it wrapped at full size, as with a block
      if (zoom) return unscaled.has(seq) ? { block: seq } : { block: seq, zoom };
    }
    const kind = classify(t);
    if (kind === 'prose' && t.length > 40) return {};
    const b = blockAt(i, textAt);
    if (b) {
      if (b.width <= cols || b.width > MAX_COLS) return {};
      const seq = lines[b.start].seq;
      return unscaled.has(seq) ? { block: seq } : { block: seq, zoom: Math.floor((fit.px / (b.width * fit.cw * 1.04)) * 1000) / 1000 };
    }
    return kind === 'rule' && t.trimEnd().length > cols ? { ruleCols: cols } : {};
  };
  // a tap on a scaled block shows it full size (wrapped), and a second tap fits it again
  const tapBlock = (e: React.MouseEvent): void => {
    const target = e.target as HTMLElement;
    const row = target.closest<HTMLElement>('[data-block]');
    if (!row || target.closest('a') || window.getSelection()?.toString()) return;
    const seq = Number(row.dataset.block);
    setUnscaled((old) => {
      const next = new Set(old);
      if (!next.delete(seq)) next.add(seq);
      return next;
    });
  };

  // a tap on a translated line shows what the game sent above it, and a second tap puts it away
  const tapTranslated = (e: React.MouseEvent): boolean => {
    const target = e.target as HTMLElement;
    const row = target.closest<HTMLElement>('.row');
    if (!row?.querySelector(':scope > .tr-line') || target.closest('a, button, [role="button"]') || window.getSelection()?.toString())
      return false;
    const seq = Number(row.dataset.seq);
    setRevealed((old) => {
      const next = new Set(old);
      if (!next.delete(seq)) next.add(seq);
      return next;
    });
    return true;
  };
  const only = !!translation?.only;
  const onTap = (e: React.MouseEvent): void => {
    if (only && tapTranslated(e)) return;
    if (fit) tapBlock(e);
  };

  const items = virtualizer.getVirtualItems();
  const style = { height: `${virtualizer.getTotalSize()}px` };

  return (
    <div className="output-wrap" ref={wrapRef} style={insetStyle}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- key handling for a composite widget (dialog, region, toolbar, splitter); focus stays on its children and this only implements the pattern keys */}
      <div
        ref={parentRef}
        className="output"
        role="log"
        aria-label="Game output"
        aria-live="off"
        // Accessibility mode: not a tab stop (Alt+Shift+O goes there), and typing in it goes to the input line
        tabIndex={a11y ? -1 : 0}
        onKeyDown={(e) => {
          // select all in the output: the rows that are drawn (the list is virtual), not the whole window
          if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'a') {
            const inner = e.currentTarget.querySelector('.output-inner');
            const sel = window.getSelection();
            if (inner && sel) {
              e.preventDefault();
              sel.selectAllChildren(inner);
            }
            return;
          }
          if (!a11y) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            focusInput();
          } else forwardKeyToInput(e);
        }}
        onScroll={onScroll}
        data-testid="output"
        style={{ lineHeight: `${lineHeight}px` }}
      >
        {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- pointer shortcut; the keyboard route is the owning listbox, tree or palette (aria-activedescendant or roving focus) */}
        <div className="output-inner" style={style} onClick={fit || only ? onTap : undefined}>
          {startArt && <WorldStartArt />}
          {items.map((vi) => {
            const line = lines[vi.index];
            if (!line) return null;
            const w = wide(vi.index);
            return (
              <div
                key={vi.key}
                data-index={vi.index}
                data-seq={line.seq}
                data-block={w.block}
                ref={virtualizer.measureElement}
                className={`row k-${line.kind}${line.prompt ? ' prompt' : ''}${translation ? ' translated' : ''}${only && !revealed.has(line.seq) && !highlights?.has(line.seq) ? ' tr-only' : ''}`}
                style={{ transform: `translateY(${vi.start}px)` }}
              >
                <LineRow
                  line={line}
                  theme={theme}
                  opts={opts}
                  timestamps={timestamps}
                  highlights={highlights?.get(line.seq) ?? EMPTY_HIGHLIGHTS}
                  zoom={w.zoom}
                  ruleCols={w.ruleCols}
                />
                {translation && <TranslatedLine line={line} pair={translation} onShown={onTranslated} />}
              </div>
            );
          })}
        </div>
      </div>
      {borderCss && <style>{borderCss}</style>}
      {MudletOverlay && <MudletOverlay session={sessionId} />}
      <BusyLine />
      {translation && <TranslationStatus pair={translation} />}
      {pause.paused && (
        <button
          type="button"
          className="jump-live"
          aria-label={pause.more ? pausedAria(pause.unread) : undefined}
          onClick={() => (pause.more ? pageMore() : getOutputJump(dispatch, scrollToBottom))}
        >
          {pausedLabel(pause)}
        </button>
      )}
    </div>
  );
}

function getOutputJump(dispatch: (e: PauseEvent) => void, scrollToBottom: () => void): void {
  dispatch({ type: 'jump' });
  scrollToBottom();
}
