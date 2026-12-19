/* eslint-disable react-hooks/exhaustive-deps -- ported intact from the web client; the dependency lists are deliberate */
// The editor behind the tabs: one CodeMirror view, one state per open file, so that each file keeps its
// undo history, cursor and scroll position while another is shown. Loaded with the first file.
import { useEffect, useRef } from 'react';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore, redo, selectAll, undo } from '@codemirror/commands';
import {
  bracketMatching,
  codeFolding,
  foldGutter,
  foldKeymap,
  foldService,
  indentOnInput,
  indentUnit,
} from '@codemirror/language';
import { gotoLine, highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState, RangeSetBuilder, type Extension, type StateEffect } from '@codemirror/state';
import {
  Decoration,
  drawSelection,
  hoverTooltip,
  EditorView,
  GutterMarker,
  gutter,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import '../styles/codeeditor.css';
import type { EditorHooks, Finding } from './extensions';
import { fileType } from './fileTypes';

export interface CodeAreaProps {
  /** which open file; a new number is a fresh editor state */
  id: number;
  /** every open file: the states of the others are dropped */
  open: number[];
  value: string;
  typeId: string;
  ariaLabel: string;
  onChange(id: number, value: string): void;
  /** lines the preprocessor leaves out, shown greyed; 1-based */
  offLines?: number[];
  /** what a shell's checker found in the text: marked in a gutter of their own, the message on hover */
  findings?: Finding[];
  /** put the cursor on a line of file `id`; a new n is a new request */
  goto?: { id: number; line: number; n: number };
  /** type text at the cursor; a new n is a new request */
  insert?: { text: string; n: number };
  /** an editor command from a menu; a new n is a new request. copy and cut put the selection on the clipboard (a failure is told through onMessage). */
  command?: { name: EditorCommand; n: number };
  onMessage?(text: string): void;
  /** keys and a hover of a shell's workbench (kept by reference: a new object each render is fine) */
  hooks?: EditorHooks;
  /** the file's path (a highlighter may read it with its project) */
  path?: string;
  /** a new value makes the highlighter be loaded again (the project's options changed) */
  syntaxKey?: string | number;
  /** the cursor moved (also on a change of file) */
  onCursor?(c: { id: number; line: number; col: number }): void;
  /** with a key, each file's cursor and scroll are kept when the editor goes away and are back when it returns */
  stateKey?: string;
}

export type EditorCommand = 'undo' | 'redo' | 'cut' | 'copy' | 'selectAll' | 'find' | 'gotoLine';

const FOLD_LINES = 20_000;

/** Where the cursor and the scroll were, by key and file id, for an editor that comes back. */
const places = new Map<string, { anchor: number; head: number; top: number }>();

/** A line folds away the more deeply indented lines below it. */
export function indentFold(state: EditorState, lineStart: number): { from: number; to: number } | null {
  const first = state.doc.lineAt(lineStart);
  const depth = (text: string): number => /^[ \t]*/.exec(text)![0].replace(/\t/g, '    ').length;
  if (!first.text.trim()) return null;
  const own = depth(first.text);
  let to = first.to;
  const last = Math.min(state.doc.lines, first.number + FOLD_LINES);
  for (let n = first.number + 1; n <= last; n++) {
    const line = state.doc.line(n);
    if (!line.text.trim()) continue;
    if (depth(line.text) <= own) break;
    to = line.to;
  }
  return to > first.to ? { from: first.to, to } : null;
}

const language = new Compartment();
const aria = new Compartment();
const off = new Compartment();

const greyed = (lines: number[]): Extension =>
  EditorView.decorations.compute(['doc'], (state) => {
    const marks = new RangeSetBuilder<Decoration>();
    for (const n of [...lines].sort((a, b) => a - b)) {
      if (n < 1 || n > state.doc.lines) continue;
      const at = state.doc.line(n).from;
      marks.add(at, at, Decoration.line({ class: 'wpf-off' }));
    }
    return marks.finish();
  });

const finds = new Compartment();

const MARK: Record<Finding['severity'], string> = { error: '\u2715', warning: '!', info: 'i' };
class FindMark extends GutterMarker {
  constructor(
    readonly severity: Finding['severity'],
    readonly text: string,
  ) {
    super();
  }
  eq(o: GutterMarker): boolean {
    return o instanceof FindMark && o.severity === this.severity && o.text === this.text;
  }
  toDOM(): Node {
    const el = document.createElement('span');
    el.className = `wpf-find wpf-find-${this.severity}`;
    el.textContent = MARK[this.severity];
    el.title = this.text;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', `${this.severity}: ${this.text}`);
    return el;
  }
}

const RANK = { error: 0, warning: 1, info: 2 } as const;

/** One mark per line (the worst finding, the messages of all of them), and the line underlined. */
const findingsExtension = (list: Finding[]): Extension => {
  if (!list.length) return [];
  const byLine = new Map<number, Finding[]>();
  for (const f of list) {
    const n = Math.max(1, f.line);
    byLine.set(n, [...(byLine.get(n) ?? []), f]);
  }
  const worst = (fs: Finding[]): Finding['severity'] => [...fs].sort((a, b) => RANK[a.severity] - RANK[b.severity])[0].severity;
  const text = (fs: Finding[]): string => fs.map((f) => f.message).join('\n');
  return [
    gutter({
      class: 'wpf-findgutter',
      lineMarker(view, line) {
        const fs = byLine.get(view.state.doc.lineAt(line.from).number);
        return fs ? new FindMark(worst(fs), text(fs)) : null;
      },
      lineMarkerChange: () => true,
    }),
    EditorView.decorations.compute(['doc'], (state) => {
      const marks = new RangeSetBuilder<Decoration>();
      for (const n of [...byLine.keys()].sort((a, b) => a - b)) {
        if (n > state.doc.lines) continue;
        const fs = byLine.get(n)!;
        const at = state.doc.line(n).from;
        marks.add(at, at, Decoration.line({ class: `wpf-line-${worst(fs)}`, attributes: { title: text(fs) } }));
      }
      return marks.finish();
    }),
  ];
};

const label = (text: string): Extension =>
  EditorView.contentAttributes.of({
    'aria-label': text,
    'aria-multiline': 'true',
    spellcheck: 'false',
    autocapitalize: 'off',
    autocorrect: 'off',
  });

async function languageOf(typeId: string, path?: string): Promise<Extension> {
  const type = fileType(typeId);
  return [
    (await type.load?.({ path })) ?? [],
    type.fold ? [foldService.of((s, from) => indentFold(s, from)), codeFolding(), foldGutter()] : [],
    type.mush ? [] : bracketMatching(),
    // only real brackets are closed for the user in MUSH text: apostrophes are everywhere in it
    type.mush || type.id === 'tf' || type.id === 'text'
      ? EditorState.languageData.of(() => [{ closeBrackets: { brackets: ['(', '[', '{'] } }])
      : [],
  ];
}

interface Kept {
  state: EditorState;
  /** the type whose language the state holds */
  typeId: string;
  scroll?: StateEffect<unknown>;
}

export default function CodeArea({ id, open, value, typeId, ariaLabel, onChange, offLines, findings, goto, insert, command, onMessage, hooks, onCursor, path, syntaxKey, stateKey }: CodeAreaProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const kept = useRef(new Map<number, Kept>());
  const shownId = useRef<number | null>(null);
  const types = useRef(new Map<number, string>());
  const change = useRef(onChange);
  change.current = onChange;
  const hookRef = useRef(hooks);
  hookRef.current = hooks;
  const cursorRef = useRef(onCursor);
  cursorRef.current = onCursor;
  const at = (v: EditorView, pos: number): { line: number; col: number } => {
    const l = v.state.doc.lineAt(pos);
    return { line: l.number, col: pos - l.from + 1 };
  };

  const create = (doc: string): EditorState => {
    // Escape then Tab leaves the editor (Tab is otherwise indentation, which would trap the keyboard)
    let escaped = false;
    return EditorState.create({
      doc,
      extensions: [
        EditorView.domEventHandlers({
          keydown(e) {
            if (e.key === 'Escape') escaped = true;
            else if (e.key !== 'Tab' && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) escaped = false;
            return false;
          },
          blur() {
            escaped = false;
            return false;
          },
        }),
        // a workbench's keys (F12...) come first; the hooks are read when the key is pressed
        keymap.of(
          ['F12', 'Shift-F12'].map((key) => ({
            key,
            preventDefault: true,
            run: (v: EditorView) => {
              const k = hookRef.current?.keys?.find((x) => x.key === key);
              return k ? k.run(at(v, v.state.selection.main.head)) !== false : false;
            },
          })),
        ),
        hoverTooltip(
          async (v, pos) => {
            const h = hookRef.current?.hover;
            if (!h) return null;
            const text = await h(at(v, pos));
            return text ? { pos, above: true, create: () => ({ dom: Object.assign(document.createElement('div'), { className: 'wpf-hover', textContent: text }) }) } : null;
          },
          { hoverTime: 350 },
        ),
        keymap.of([
          {
            key: 'Tab',
            run: (v) => !escaped && indentMore(v),
            shift: (v) => !escaped && indentLess(v),
          },
          ...closeBracketsKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...defaultKeymap,
        ]),
        lineNumbers(),
        history(),
        drawSelection(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        highlightSelectionMatches(),
        search({ top: true }),
        indentUnit.of('  '),
        EditorState.tabSize.of(2),
        indentOnInput(),
        closeBrackets(),
        EditorView.lineWrapping,
        language.of([]),
        aria.of(label(ariaLabel)),
        off.of([]),
        finds.of([]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged && shownId.current !== null) change.current(shownId.current, u.state.doc.toString());
          if ((u.selectionSet || u.docChanged) && shownId.current !== null) cursorRef.current?.({ id: shownId.current, ...at(u.view, u.state.selection.main.head) });
        }),
      ],
    });
  };

  useEffect(() => {
    const v = new EditorView({ parent: host.current! });
    view.current = v;
    return () => {
      if (stateKey) {
        const shown = shownId.current;
        for (const [fid, k] of kept.current) places.set(`${stateKey}|${fid}`, { anchor: k.state.selection.main.anchor, head: k.state.selection.main.head, top: 0 });
        if (shown !== null) places.set(`${stateKey}|${shown}`, { anchor: v.state.selection.main.anchor, head: v.state.selection.main.head, top: v.scrollDOM.scrollTop });
      }
      v.destroy();
      view.current = null;
      shownId.current = null;
      kept.current.clear();
      types.current.clear();
    };
  }, []);

  // show the state of file `id`, keeping the one that was there
  useEffect(() => {
    const v = view.current!;
    const before = shownId.current;
    if (before !== id) {
      if (before !== null)
        kept.current.set(before, { state: v.state, typeId: types.current.get(before) ?? '', scroll: v.scrollSnapshot() });
      const then = kept.current.get(id);
      shownId.current = id;
      v.setState(then?.state ?? create(value));
      const back = !then && stateKey ? places.get(`${stateKey}|${id}`) : undefined;
      if (back) {
        // an editor that comes back: the cursor and the scroll where they were
        const len = v.state.doc.length;
        v.dispatch({ selection: { anchor: Math.min(back.anchor, len), head: Math.min(back.head, len) } });
        requestAnimationFrame(() => (v.scrollDOM.scrollTop = back.top));
      }
      if (then) types.current.set(id, then.typeId);
      if (then?.scroll) v.dispatch({ effects: then.scroll });
    }
    for (const other of [...kept.current.keys()]) if (!open.includes(other)) kept.current.delete(other);
  });

  // text set from outside (a format action): an edit like any other, so it can be undone
  useEffect(() => {
    const v = view.current!;
    const now = v.state.doc.toString();
    if (now === value) return;
    let from = 0;
    while (from < now.length && now[from] === value[from]) from++;
    let a = now.length;
    let b = value.length;
    while (a > from && b > from && now[a - 1] === value[b - 1]) {
      a--;
      b--;
    }
    v.dispatch({ changes: { from, to: a, insert: value.slice(from, b) }, userEvent: 'input.format' });
  }, [id, value]);

  useEffect(() => {
    view.current!.dispatch({ effects: aria.reconfigure(label(ariaLabel)) });
  }, [id, ariaLabel]);

  useEffect(() => {
    const want = `${typeId}|${syntaxKey ?? ''}`;
    if (types.current.get(id) === want) return;
    let late = false;
    void languageOf(typeId, path)
      // a highlighter that cannot be fetched leaves plain text, which can still be edited
      .catch(() => null)
      .then((ext) => {
        if (late || !view.current || shownId.current !== id) return;
        view.current.dispatch({ effects: language.reconfigure(ext ?? []) });
        if (ext) types.current.set(id, want);
        else types.current.delete(id);
      });
    return () => {
      late = true;
    };
  }, [id, typeId, syntaxKey]);

  const offKey = offLines?.join(',') ?? '';
  useEffect(() => {
    view.current!.dispatch({ effects: off.reconfigure(offKey ? greyed(offKey.split(',').map(Number)) : []) });
  }, [id, offKey]);

  const findKey = findings ? JSON.stringify(findings) : '';
  useEffect(() => {
    view.current!.dispatch({ effects: finds.reconfigure(findKey ? findingsExtension(JSON.parse(findKey) as Finding[]) : []) });
  }, [id, findKey]);

  const went = useRef(0);
  useEffect(() => {
    const v = view.current!;
    if (!goto || goto.n === went.current || goto.id !== id) return;
    went.current = goto.n;
    const where = v.state.doc.line(Math.min(Math.max(1, goto.line), v.state.doc.lines)).from;
    v.dispatch({ selection: { anchor: where }, effects: EditorView.scrollIntoView(where, { y: 'center' }) });
    v.focus();
  }, [id, goto]);

  const typed = useRef(insert?.n ?? 0);
  useEffect(() => {
    const v = view.current!;
    if (!insert || insert.n === typed.current) return;
    typed.current = insert.n;
    v.dispatch(v.state.replaceSelection(insert.text), { scrollIntoView: true, userEvent: 'input.type' });
    v.focus();
  }, [insert]);

  const ran = useRef(command?.n ?? 0);
  useEffect(() => {
    const v = view.current!;
    if (!command || command.n === ran.current) return;
    ran.current = command.n;
    v.focus();
    const sel = v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to);
    switch (command.name) {
      case 'undo':
        undo(v);
        break;
      case 'redo':
        redo(v);
        break;
      case 'selectAll':
        selectAll(v);
        break;
      case 'find':
        openSearchPanel(v);
        break;
      case 'gotoLine':
        gotoLine(v);
        break;
      case 'copy':
      case 'cut': {
        if (!sel) break;
        const cut = command.name === 'cut';
        void navigator.clipboard
          .writeText(sel)
          .then(() => cut && v.dispatch(v.state.replaceSelection(''), { userEvent: 'delete.cut' }))
          .catch(() => onMessage?.('The browser would not copy. Use Ctrl+C in the editor.'));
        break;
      }
    }
  }, [command]);

  return <div ref={host} className="codeeditor wpf-code" data-type={typeId} />;
}
