import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { getBuffer, useSessions, useUi } from '../state/stores';
import { lineText } from '../lib/runs';
import type { Line } from '../api/types';
import { useA11y } from './store';
import { announce } from './announce';
import { clockText } from './speech-text';
import { worldFilter } from './filter/pipeline';
import { useFilters } from './filter/settings';
import { useReviewView } from './filter/view';
import { suggestDraft } from './filter/draft';
import { readRawLine, whyLine } from './commands';
import { keyListText } from './keys';
import { say, useLevel } from './words';
import { findNext, indexOfSeq, moveIndex, reviewWindow } from './review';
import type { Move } from './review';
import { focusInput, forwardKeyToInput } from './forward';
import { TableView } from './tables/TableView';
import type { DeclaredTable } from './speechfilter/table';

const Row = memo(function Row({
  line,
  text,
  current,
  hidden,
  stamp,
  table,
}: {
  line: Line;
  text: string;
  current: boolean;
  hidden: boolean;
  stamp: boolean;
  /** a declared table: shown as a real table (static text: the reader's table keys work, the reader stays in browse mode) */
  table?: DeclaredTable;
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
      {table ? <TableView table={table} /> : text}
    </li>
  );
});

// a line that the filter says nothing for and that has nothing to read (a divider, a blank line) is hidden from a screen reader in the clean view
const MARKER = /^\[[a-z ]+\]$/;
const nothingToRead = (speech: string | null | undefined, review: string): boolean => speech === null && (review.trim() === '' || MARKER.test(review.trim()));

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
  const level = useLevel();
  /** a tooltip: the keys (Normal), the older sentence with them (Detailed), none (Minimal); a title is also read as a description */
  const tip = (id: 'rev.tip.raw' | 'rev.tip.readraw' | 'rev.tip.why', key: string): string | undefined => say(id, { key }) || undefined;
  const version = useSessions((s) => s.versions[sessionId] ?? 0);
  const cap = useA11y((s) => s.reviewLines);
  const rev = useFilters((s) => s.rev);
  const raw = useReviewView((s) => !!s.raw[sessionId]);
  const world = useSessions((s) => s.sessions[sessionId]?.name ?? '');
  const stamps = useA11y((s) => s.timestamps === 'every');
  const buffer = getBuffer(sessionId);
  // the window is recomputed when lines arrive: `version` is what changes
  const win = useMemo(() => reviewWindow(buffer.lines, cap), [buffer, cap, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const wf = worldFilter(sessionId, world);
  // the clean text of each line from the speech filter (or the raw text): worked out once per line and per set of choices
  const { lines, texts, quiet, tables } = useMemo(() => {
    wf.fill(win);
    const lines: Line[] = [];
    const texts: string[] = [];
    const quiet: boolean[] = [];
    const tables: (DeclaredTable | undefined)[] = [];
    for (const l of win) {
      const o = wf.index.get(l.seq);
      // clean view: a declared table is one entry shown as a real table, and its other lines (Columns, rows, End table) are not listed again; the raw view lists every line
      if (!raw && o?.block?.kind === 'dtable' && o.block.index > 0) continue;
      lines.push(l);
      tables.push(!raw ? o?.table?.data : undefined);
      const rawText = o ? o.raw : lineText(l.spans);
      const q = !raw && !!o && nothingToRead(o.speech, o.review);
      quiet.push(q);
      texts.push(raw || q ? rawText : wf.review(l)); // a hidden line still shows what it was, for the eye
    }
    return { lines, texts, quiet, tables };
  // `win` can be the buffer's own array, changed in place: `version` says it changed
  }, [win, version, raw, rev, wf]); // eslint-disable-line react-hooks/exhaustive-deps
  const [seq, setSeq] = useState<number>(() => buffer.last); // the line the cursor is on, by number: new lines do not move it
  const [search, setSearch] = useState<string | null>(null);
  const [moved, setMoved] = useState(0); // bumped by the player's own moves: only those focus a line
  const list = useRef<HTMLOListElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const cur = Math.min(lines.length - 1, indexOfSeq(lines, seq));

  // the line the cursor is on is known to the commands that read it raw or explain it
  const setCursor = useReviewView((s) => s.setCursor);
  useEffect(() => {
    setCursor(lines[cur] ? { session: sessionId, seq: lines[cur].seq } : null);
  }, [cur, lines, sessionId, setCursor]);
  useEffect(() => () => setCursor(null), [setCursor]);

  const makeFilter = (action: 'ignore' | 'speak'): void => {
    const t = texts[cur];
    if (!t || t.trim() === '') return announce(say('rev.nofilter'));
    useReviewView.getState().setDraft(suggestDraft(t, action));
    useUi.getState().openDialog('a11y-manager');
  };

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
    if (at < 0) return announce(say('rev.nomatch', { q }));
    go(at);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
    if (e.target instanceof HTMLInputElement) return;
    // a button or the key list: its own keys (Enter, Space, arrows) stay its own; only Escape leaves the review
    if (e.target instanceof HTMLButtonElement || (e.target instanceof HTMLElement && e.target.tagName === 'SUMMARY')) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
      return;
    }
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
      announce(say('rev.arrived', { clock: clockText(lines[cur].ts) }));
      return;
    }
    forwardKeyToInput(e);
  };

  const bar = useRef<HTMLDivElement>(null);
  const [barCur, setBarCur] = useState(0);
  const rove = (i: number): number => (i === barCur ? 0 : -1);
  const onBarKey = (e: React.KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'Home' && k !== 'End') return;
    const stops = [...(bar.current?.querySelectorAll<HTMLElement>(':scope > button, :scope > details > summary') ?? [])];
    const i = stops.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    e.stopPropagation(); // the list's own arrow keys are not these
    const n = k === 'Home' ? 0 : k === 'End' ? stops.length - 1 : (i + (k === 'ArrowRight' ? 1 : -1) + stops.length) % stops.length;
    stops[n]?.focus();
  };
  const onCopy = (e: React.ClipboardEvent): void => {
    const sel = window.getSelection()?.toString() ?? '';
    if (sel !== '' || !texts[cur]) return;
    e.preventDefault(); // nothing selected: the line the cursor is on
    e.clipboardData.setData('text/plain', texts[cur]);
    announce(say('rev.copied'));
  };

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- key handling for a composite widget (dialog, region, toolbar, splitter); focus stays on its children and this only implements the pattern keys
    <section className="review" aria-label="Output review" data-testid="review-pane" onKeyDown={onKeyDown} onCopy={onCopy}>
      <p id="review-help" className="review-help">
        {say('rev.help', { n: lines.length })}
      </p>
      {/* one tab stop (arrows move between the six): the review adds one stop to the page, not six */}
      <div className="review-bar" role="toolbar" aria-label="Review tools" aria-orientation="horizontal" ref={bar} onKeyDown={onBarKey}>
        <button
          type="button"
          tabIndex={rove(0)}
          onFocus={() => setBarCur(0)}
          aria-pressed={raw}
          aria-keyshortcuts="Alt+Shift+C"
          title={tip('rev.tip.raw', 'Alt+Shift+C')}
          onClick={() => {
            useReviewView.getState().setRaw(sessionId, !raw);
            announce(say(!raw ? 'review.raw' : 'review.clean'));
          }}
        >
          {say('rev.raw')}
        </button>
        <button type="button" tabIndex={rove(1)} onFocus={() => setBarCur(1)} aria-keyshortcuts="Alt+Shift+E" title={tip('rev.tip.readraw', 'Alt+Shift+E')} onClick={() => readRawLine()}>
          {say('rev.readraw')}
        </button>
        <button type="button" tabIndex={rove(2)} onFocus={() => setBarCur(2)} aria-keyshortcuts="Alt+Shift+Y" title={tip('rev.tip.why', 'Alt+Shift+Y')} onClick={() => whyLine()}>
          {say('rev.why')}
        </button>
        <button type="button" tabIndex={rove(3)} onFocus={() => setBarCur(3)} onClick={() => makeFilter('ignore')}>
          {say('rev.mute')}
        </button>
        <button type="button" tabIndex={rove(4)} onFocus={() => setBarCur(4)} onClick={() => makeFilter('speak')}>
          {say('rev.speak')}
        </button>
        <details className="review-keys">
          <summary tabIndex={rove(5)} onFocus={() => setBarCur(5)}>
            {say('rev.keys')}
          </summary>
          <p>{say('rev.keylist', { keys: keyListText() })}</p>
        </details>
      </div>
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
      <ol ref={list} className="review-list" aria-label="Lines" aria-describedby={level === 'minimal' ? undefined : 'review-help'} data-testid="review-list">
        {lines.map((l, i) => (
          <Row
            key={l.seq}
            line={l}
            text={texts[i]}
            current={i === cur}
            hidden={quiet[i]}
            stamp={stamps}
            table={tables[i]}
          />
        ))}
        {lines.length === 0 && <li className="rline">No text yet.</li>}
      </ol>
    </section>
  );
}
