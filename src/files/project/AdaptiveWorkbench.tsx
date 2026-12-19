// The same three parts in different containers, by the window's shape (gplus/shape.ts):
//   desktop            project | editor | results, draggable, results collapsible to a strip
//   tablet landscape   the editor and at most one side pane
//   tablet portrait    project as a drawer, results as a bottom sheet
//   phone              one view at a time (Files | Edit | Results) and a row of symbols
// The three slot elements are the same for every shape and never change place in the tree, so a
// resize or rotation keeps the editor's text, cursor and scroll: only class names change.
import { useHoldSideways } from '../holdSideways';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import './project.css';

/** desktop: files | editor | results. side: a narrow files pane beside the editor, results as a sheet.
 * phone: one view at a time. Chosen by the width the workbench itself has (not the window's, not the device's). */
export type Layout = 'desktop' | 'side' | 'phone';
export interface Box {
  width: number;
  height: number;
}
/** Below this the files pane and the editor cannot both have room: one view at a time. */
export const PHONE_BELOW = 640;
/** From this the three parts stand side by side. */
export const DESKTOP_FROM = 1000;
/** Shorter than this (a phone on its side) the chrome shrinks. */
export const SHORT_BELOW = 500;
export type View = 'files' | 'edit' | 'results' | 'output';

export const SYMBOLS = ['[', ']', '{', '}', '%', ';', '#'];

interface Saved {
  files: number;
  results: number;
  /** the width of the optional Output pane, and the height of the results pane when it docks at the bottom */
  output: number;
  /** the height of the bottom drawer; null: about a third of the window until the player drags it */
  resultsH: number | null;
  desktop: { files: boolean; results: boolean; output: boolean };
  /** the files pane docked beside the editor */
  sideFiles: boolean;
  side: View;
  phone: View;
}
// the results (the Workbench) start closed: the editor has the room until the player asks for more
const DEFAULTS: Saved = { files: 280, results: 360, output: 380, resultsH: null, desktop: { files: true, results: false, output: false }, sideFiles: true, side: 'edit', phone: 'edit' };

export function layoutOf(width: number): Layout {
  return width < PHONE_BELOW ? 'phone' : width < DESKTOP_FROM ? 'side' : 'desktop';
}

/** The width of the files pane beside the editor: the editor keeps at least 360px. */
export const sidePane = (width: number): number => Math.min(320, Math.max(240, width - 360));

/** The element's own size, followed with a ResizeObserver. Without layout (no observer, or a box of
 * nothing) the window's size stands in. */
export function useBox(ref: { current: HTMLElement | null }): Box {
  const window_ = (): Box => ({ width: window.innerWidth, height: window.visualViewport?.height ?? window.innerHeight });
  const [box, setBox] = useState<Box>(window_);
  useEffect(() => {
    const el = ref.current;
    const measure = (): void => {
      const r = el?.getBoundingClientRect();
      setBox((old) => {
        const n = r && r.width > 0 ? { width: Math.round(r.width), height: Math.round(r.height) } : window_();
        return n.width === old.width && n.height === old.height ? old : n;
      });
    };
    measure();
    let ro: ResizeObserver | undefined;
    if (el && typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    }
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [ref]);
  return box;
}

const height = (): number => window.visualViewport?.height ?? window.innerHeight;

/** Whether an on-screen keyboard seems to be up: the visible height fell far below the tallest seen at this width. */
function useKeyboard(): boolean {
  const seen = useRef({ width: 0, height: 0 });
  const measure = (): boolean => {
    const width = window.innerWidth;
    const h = height();
    if (width !== seen.current.width) seen.current = { width, height: h };
    else seen.current.height = Math.max(seen.current.height, h);
    return h < seen.current.height - 150;
  };
  const [k, set] = useState(measure);
  useEffect(() => {
    const on = () => set(measure());
    window.addEventListener('resize', on);
    window.visualViewport?.addEventListener('resize', on);
    return () => {
      window.removeEventListener('resize', on);
      window.visualViewport?.removeEventListener('resize', on);
    };
  }, []);
  return k;
}

function load(key: string): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Saved>;
    return { ...DEFAULTS, ...v, desktop: { ...DEFAULTS.desktop, ...v.desktop } };
  } catch {
    return DEFAULTS;
  }
}

export interface AdaptiveWorkbenchProps {
  files: ReactNode;
  editor: ReactNode;
  /** null: no results pane (not a preprocessor file) */
  results: ReactNode | null;
  /** what stands for a collapsed results pane (ResultsStrip) */
  resultsStrip?(open: () => void): ReactNode;
  /**
   * An optional fourth part beside the editor (the preprocessed output of a project). null or absent: none, and the
   * workbench is what it was. On narrow screens it is one more view, like the results.
   */
  output?: ReactNode | null;
  /** where the results sit on a desktop-wide window: right (default) or under the editor and the output */
  resultsDock?: 'right' | 'bottom';
  /** a row above the panes (a project's notes and dialogs; nothing when it has none) */
  toolbar?: ReactNode;
  /** what the status bar shows at its left (the cursor, the language) and at its right (a project's build) */
  editorStatus?: ReactNode;
  statusBar?: ReactNode;
  /** the name of the results part on its toggle in the status bar ("Workbench"); default "Results" */
  resultsLabel?: string;
  /** a new number opens the results part (a hint's button) */
  openResults?: number;
  /** a new number closes it (the drawer's own close button) */
  closeResults?: number;
  /** what is shown above the panes, under the toolbar (a dismissible hint) */
  hint?: ReactNode;
  /** a toggle of the Output pane from outside (a shortcut): a new number toggles it */
  toggleOutput?: number;
  /** a symbol of the phone's row was tapped: insert it at the editor's cursor */
  onInsert(text: string): void;
  /** change it (a jump, a file opened) to bring the editor to the front on narrow screens */
  showEditor?: number;
  /** nothing is open: a phone shows the files */
  noFile?: boolean;
  storageKey?: string;
  /** the files pane takes over most of the window; the editor stays as a strip with its tabs */
  expanded?: boolean;
  /** nothing is open: the files pane has the whole width, with no editor, splitters or status bar */
  bare?: boolean;
  /** animate the change (off for prefers-reduced-motion) */
  animate?: boolean;
  /** the size of the dialog, when the caller measures it; else the workbench measures itself */
  box?: Box;
}

export function AdaptiveWorkbench({ files, editor, results, resultsStrip, output = null, resultsDock = 'right', toolbar, editorStatus, statusBar, resultsLabel = 'Results', openResults, closeResults, hint, toggleOutput, onInsert, showEditor, noFile, storageKey = 'wpmu.files.layout.v2', expanded = false, bare = false, animate = true, box }: AdaptiveWorkbenchProps) {
  const self = useRef<HTMLDivElement>(null);
  useHoldSideways();
  const own = useBox(self);
  const size = box ?? own;
  const keyboard = useKeyboard();
  const layout = layoutOf(size.width);
  const short = size.height < SHORT_BELOW;
  const [saved, setSaved] = useState(() => load(storageKey));
  const update = (f: (s: Saved) => Saved) => setSaved(f);
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(saved));
    } catch {
      /* private mode: remembered for as long as the screen lives */
    }
  }, [saved, storageKey]);

  const first = useRef(showEditor);
  useEffect(() => {
    if (showEditor === first.current) return;
    first.current = showEditor;
    update((s) => ({ ...s, side: 'edit', phone: 'edit' }));
  }, [showEditor]);

  let view: View = layout === 'desktop' ? 'edit' : saved[layout];
  if (layout === 'side' && view === 'files') view = 'edit';
  if (view === 'results' && results === null) view = 'edit';
  if (view === 'output' && output === null) view = 'edit';
  if (noFile && layout === 'phone') view = 'files';
  const open = {
    files: expanded || (layout === 'desktop' ? saved.desktop.files : layout === 'side' ? saved.sideFiles : view === 'files'),
    results: results !== null && (layout === 'desktop' ? saved.desktop.results : view === 'results'),
    output: output !== null && (layout === 'desktop' ? saved.desktop.output : view === 'output'),
  };
  const toggle = (side: 'files' | 'results' | 'output') => {
    if (layout === 'desktop') update((s) => ({ ...s, desktop: { ...s.desktop, [side]: !s.desktop[side] } }));
    else if (layout === 'side' && side === 'files') update((s) => ({ ...s, sideFiles: !s.sideFiles }));
    else update((s) => ({ ...s, [layout]: s[layout] === side ? 'edit' : side }));
  };
  const toggled = useRef(toggleOutput);
  useEffect(() => {
    if (toggleOutput === toggled.current) return;
    const first = toggled.current === undefined;
    toggled.current = toggleOutput;
    // the first number seen (the owner's controller appearing) is a start, not a request
    if (!first && output !== null) toggle('output');
  }, [toggleOutput]); // eslint-disable-line react-hooks/exhaustive-deps
  const opened = useRef(openResults);
  useEffect(() => {
    if (openResults === opened.current) return;
    opened.current = openResults;
    if (results !== null && !open.results) toggle('results');
  }, [openResults]); // eslint-disable-line react-hooks/exhaustive-deps
  const closed = useRef(closeResults);
  useEffect(() => {
    if (closeResults === closed.current) return;
    closed.current = closeResults;
    if (open.results) toggle('results');
  }, [closeResults]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (v: View) => layout !== 'desktop' && update((s) => ({ ...s, [layout]: v }));

  const bottom = resultsDock === 'bottom' && layout === 'desktop';
  const resize = (side: 'files' | 'results' | 'output', by: number) =>
    update((s) => ({ ...s, [side]: Math.min(Math.max(s[side] + by, 160), Math.max(160, size.width - 480)) }));
  // the drawer's height: what the player dragged it to, else about a third of the window
  const drawerH = saved.resultsH ?? Math.min(360, Math.max(160, Math.round(size.height * 0.3)));
  const resizeHeight = (by: number) => update((s) => ({ ...s, resultsH: Math.min(Math.max((s.resultsH ?? drawerH) + by, 120), Math.max(120, size.height - 200)) }));
  const splitter = (side: 'files' | 'results' | 'output') => {
    const sign = side === 'files' ? 1 : -1;
    const down = (e: ReactPointerEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      let x = e.clientX;
      el.setPointerCapture?.(e.pointerId);
      const move = (m: globalThis.PointerEvent) => {
        resize(side, sign * (m.clientX - x));
        x = m.clientX;
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    };
    return (
      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- key handling for a composite widget (dialog, region, toolbar, splitter); focus stays on its children and this only implements the pattern keys
      <div
        className={`wpa-split wpa-split-${side}`}
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize the ${side} pane`}
        aria-valuenow={saved[side]}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- deliberate tab stop: a focusable separator (splitter pattern, arrow keys) or a scrollable region that must be reachable by keyboard
        tabIndex={0}
        hidden={layout !== 'desktop' || !open[side] || (side === 'results' && bottom)}
        onPointerDown={down}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') resize(side, -20 * sign);
          if (e.key === 'ArrowRight') resize(side, 20 * sign);
        }}
      />
    );
  };
  const width = (side: 'files' | 'results' | 'output') =>
    layout === 'desktop' && !(side === 'results' && bottom) ? { width: saved[side] } : layout === 'side' && side === 'files' ? { width: sidePane(size.width) } : undefined;
  // the results docked under the editor: a horizontal splitter of its own, moved by the arrow keys too
  const hsplit = () => {
    const down = (e: ReactPointerEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      let y = e.clientY;
      el.setPointerCapture?.(e.pointerId);
      const move = (m: globalThis.PointerEvent) => {
        resizeHeight(-(m.clientY - y));
        y = m.clientY;
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    };
    return (
      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- key handling for a composite widget (dialog, region, toolbar, splitter); focus stays on its children and this only implements the pattern keys
      <div
        className="wpa-hsplit"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the results pane"
        aria-valuenow={drawerH}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- deliberate tab stop: a focusable separator (splitter pattern, arrow keys) or a scrollable region that must be reachable by keyboard
        tabIndex={0}
        hidden={!bottom || !open.results}
        onPointerDown={down}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') resizeHeight(20);
          if (e.key === 'ArrowDown') resizeHeight(-20);
        }}
      />
    );
  };
  // the transition runs only for a moment after a change, so that dragging a splitter stays direct
  const [moving, setMoving] = useState(false);
  const seenExpanded = useRef(expanded);
  useEffect(() => {
    if (seenExpanded.current === expanded) return;
    seenExpanded.current = expanded;
    if (!animate) return;
    setMoving(true);
    const t = window.setTimeout(() => setMoving(false), 300);
    return () => window.clearTimeout(t);
  }, [expanded, animate]);
  const typing = layout === 'phone' && keyboard && view === 'edit';

  return (
    <div ref={self} className={`wpa wpa-${layout}${short ? ' wpa-short' : ''}${bottom ? ' wpa-dock-bottom' : ''}${typing ? ' wpa-typing' : ''}${expanded ? ' wpa-expanded' : ''}${bare && layout !== 'phone' ? ' wpa-bare' : ''}${moving ? ' wpa-anim' : ''}`} data-layout={layout} data-view={view}>
      {toolbar}
      {hint}
      <div className="wpa-body" style={bottom ? ({ '--wpa-results-h': `${drawerH}px` } as CSSProperties) : undefined}>
        <div className={`wpa-files${open.files ? ' wpa-open' : ''}`} style={width('files')}>{files}</div>
        {splitter('files')}
        <div className="wpa-editor">{editor}</div>
        {output !== null && splitter('output')}
        {output !== null && <div className={`wpa-output${open.output ? ' wpa-open' : ''}`} style={width('output')}>{output}</div>}
        {bottom && hsplit()}
        {splitter('results')}
        {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- pointer or key handling delegated to a container whose focusable children carry the semantics; there is a keyboard route (Esc, arrows) for every action here */}
        <div className={`wpa-results${open.results ? ' wpa-open' : ''}`} style={width('results')} onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && open.results && layout !== 'phone') { e.preventDefault(); e.stopPropagation(); toggle('results'); } }}>{results}</div>
        {layout === 'desktop' && results !== null && !open.results && resultsStrip && <div className="wpa-strip">{resultsStrip(() => toggle('results'))}</div>}
      </div>
      {layout !== 'phone' && (
        <div className="wpa-statusbar">
          <button type="button" className="wpa-sbtn" aria-pressed={open.files} aria-label="Files" title="Show or hide the file list" onClick={() => toggle('files')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v14H4z M9.5 5v14" /></svg>
            <span>Files</span>
          </button>
          <div className="wpa-sleft">{editorStatus}</div>
          <div className="wpa-sright">
            {statusBar}
            {output !== null && (
              <button type="button" className="wpa-sbtn" aria-pressed={open.output} aria-label="Output" title={`${open.output ? 'Hide' : 'Show'} the output`} onClick={() => toggle('output')}>
                <span>Output</span>
              </button>
            )}
            {results !== null && (
              <button type="button" className="wpa-sbtn wpa-sprimary" aria-pressed={open.results} aria-label={resultsLabel} title={`${open.results ? 'Hide' : 'Show'} the ${resultsLabel}`} onClick={() => toggle('results')}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v14H4z M4 14h16" /></svg>
                <span>{resultsLabel}</span>
              </button>
            )}
          </div>
        </div>
      )}
      {layout === 'phone' && (statusBar || editorStatus) && <div className="wpa-statusbar wpa-statusphone"><div className="wpa-sleft">{editorStatus}</div><div className="wpa-sright">{statusBar}</div></div>}
      {layout === 'phone' && view === 'edit' && (
        <div className="wpa-symbols" role="toolbar" aria-label="Symbols">
          {SYMBOLS.map((s) => (
            // keeping the focus in the editor keeps the keyboard up
            <button key={s} type="button" aria-label={`Insert ${s}`} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => onInsert(s)}>{s}</button>
          ))}
        </div>
      )}
      {layout === 'phone' && !typing && (
        <nav className="wpa-views" aria-label="Views">
          {(['files', 'edit', ...(output !== null ? ['output'] : []), 'results'] as View[]).map((v) => (
            <button key={v} type="button" aria-current={view === v ? 'page' : undefined} disabled={v === 'results' && results === null} onClick={() => go(v)}>
              {v === 'files' ? 'Files' : v === 'edit' ? 'Edit' : v === 'output' ? 'Output' : 'Results'}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
