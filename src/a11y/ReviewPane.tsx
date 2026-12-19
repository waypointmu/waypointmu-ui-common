import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { getBuffer, useSessions } from '../state/stores';
import { lineText } from '../lib/runs';
import type { Line } from '../api/types';
import { useA11y } from './store';
import { announce } from './announce';
import { clockText, isDecoration } from './speech-text';
import { findNext, indexOfSeq, moveIndex, reviewWindow } from './review';
import type { Move } from './review';
import { focusInput, forwardKeyToInput } from './forward';

const Row = memo(function Row({
  line,
  text,
  current,
  hidden,
  stamp,
}: {
  line: Line;
  text: string;
  current: boolean;
  hidden: boolean;
  stamp: boolean;
}) {
  return (
    <li
      data-seq={line.seq}
      data-review-current={current ? '' : undefined}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- deliberate tab stop: a focusable separator (splitter pattern, arrow keys) or a scrollable region that must be reachable by keyboard
      tabIndex={current ? 0 : -1}
      aria-hidden={hidden || undefined}
      className={`rline k-${line.kind}`}
    >
      {stamp && <span className="rts">{clockText(line.ts)} </span>}
      {text}
    </li>
  );
});

// a line's text and whether it is decoration, worked out once per line (the pane re-renders as lines arrive)
const memo1 = new WeakMap<Line, { t: string; d: boolean }>();
const info = (l: Line): { t: string; d: boolean } => {
  let v = memo1.get(l);
  if (!v) {
    const t = lineText(l.spans);
    memo1.set(l, (v = { t, d: isDecoration(t) }));
  }
  return v;
};

const KEYS: Record<string, Move> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  Home: 'first',
  End: 'last',
  PageUp: 'page-up',
  PageDown: 'page-down',
};

/**
 * The review pane (accessibility research 2.2, audit P1.3): the last N lines of the world as a plain,
 * non-virtualised, read-only list a screen reader can walk with its own commands or with these keys. One line
 * is the tab stop (roving tabindex). New lines are appended below without moving the cursor, the scroll or the
 * focus; Escape leaves for the input. Typing a character goes to the input line.
 */
export function ReviewPane({ sessionId }: { sessionId: string }) {
  const version = useSessions((s) => s.versions[sessionId] ?? 0);
  const cap = useA11y((s) => s.reviewLines);
  const silence = useA11y((s) => s.silenceDecoration);
  const stamps = useA11y((s) => s.timestamps === 'every');
  const buffer = getBuffer(sessionId);
  // the window is recomputed when lines arrive: `version` is what changes
  const lines = useMemo(() => reviewWindow(buffer.lines, cap), [buffer, cap, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const texts = useMemo(() => lines.map((l) => info(l).t), [lines]);
  const [seq, setSeq] = useState<number>(() => buffer.last); // the line the cursor is on, by number: new lines do not move it
  const [search, setSearch] = useState<string | null>(null);
  const [moved, setMoved] = useState(0); // bumped by the player's own moves: only those focus a line
  const list = useRef<HTMLOListElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const cur = Math.min(lines.length - 1, indexOfSeq(lines, seq));

  const close = (): void => {
    useA11y.getState().setReview(false);
    focusInput();
  };

  const go = (i: number): void => {
    const at = Math.min(lines.length - 1, Math.max(0, i));
    if (lines[at]) setSeq(lines[at].seq);
    setMoved((n) => n + 1);
  };

  // focus the cursor's line only after the player moved it (and when the pane opens): never when lines arrive
  useLayoutEffect(() => {
    if (moved === 0) return;
    const el = list.current?.querySelector<HTMLElement>('[data-review-current]');
    el?.focus();
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [moved]);
  useEffect(() => {
    go(lines.length - 1);
    // opening: the newest line
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (search !== null) searchBox.current?.focus();
  }, [search !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  const find = (dir: 1 | -1, q = search ?? ''): void => {
    const at = findNext(texts, cur, q, dir);
    if (at < 0) return announce(`No match for ${q}.`);
    go(at);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
    if (e.target instanceof HTMLInputElement) return;
    const mv = KEYS[e.key];
    if (mv && !e.altKey && !e.metaKey && (!e.ctrlKey || e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      go(moveIndex(cur, lines.length, mv));
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (search !== null) setSearch(null);
      else close();
      return;
    }
    if (e.key.toLowerCase() === 'f' && e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      setSearch((s) => s ?? '');
      return;
    }
    if (e.key === 'F3') {
      e.preventDefault();
      if (search) find(e.shiftKey ? -1 : 1);
      return;
    }
    if (e.altKey && e.shiftKey && e.code === 'KeyT' && lines[cur]) {
      e.preventDefault();
      e.stopPropagation();
      announce(`This line arrived at ${clockText(lines[cur].ts)}.`);
      return;
    }
    forwardKeyToInput(e);
  };

  const onCopy = (e: React.ClipboardEvent): void => {
    const sel = window.getSelection()?.toString() ?? '';
    if (sel !== '' || !texts[cur]) return;
    e.preventDefault(); // nothing selected: the line the cursor is on
    e.clipboardData.setData('text/plain', texts[cur]);
    announce('Copied the line.');
  };

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- key handling for a composite widget (dialog, region, toolbar, splitter); focus stays on its children and this only implements the pattern keys
    <section className="review" aria-label="Output review" data-testid="review-pane" onKeyDown={onKeyDown} onCopy={onCopy}>
      <p id="review-help" className="review-help">
        Review of the last {lines.length} lines. Up and Down move by a line, Home and End go to the first and last, Page Up and Page Down by ten,
        Control+F searches, Control+C copies the line, typing goes back to the input line, Escape closes the review.
      </p>
      {search !== null && (
        <div className="review-search" role="search">
          <label htmlFor="review-search-box">Search the review</label>
          <input
            id="review-search-box"
            ref={searchBox}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                find(e.shiftKey ? -1 : 1);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setSearch(null);
                setMoved((n) => n + 1);
              }
              e.stopPropagation();
            }}
          />
        </div>
      )}
      <ol ref={list} className="review-list" aria-label="Lines" aria-describedby="review-help" data-testid="review-list">
        {lines.map((l, i) => (
          <Row
            key={l.seq}
            line={l}
            text={texts[i]}
            current={i === cur}
            hidden={silence && info(l).d}
            stamp={stamps}
          />
        ))}
        {lines.length === 0 && <li className="rline">No text yet.</li>}
      </ol>
    </section>
  );
}
