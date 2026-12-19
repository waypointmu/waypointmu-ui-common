/**
 * The CodeMirror 6 extension for MUSH softcode and umpp: the synchronous TypeScript highlighter
 * (engine.ts) paints at once; gmpp's semantic overlay (overlay.ts), when a host is given, refines it.
 * A hand-written incremental tokenizer instead of a StreamLanguage: the reader needs multi-line
 * state that StreamLanguage cannot carry (block comments over lines, `#if` depth, trailing
 * backslash joins, nested brackets of a command that goes on in an indented line) and gmpp's State
 * contract is exactly "restart at a logical line with a saved state". See incremental.ts.
 */
import { Decoration, EditorView, ViewPlugin } from "@codemirror/view";
import type { DecorationSet, ViewUpdate } from "@codemirror/view";
import {
  Facet,
  RangeSetBuilder,
  StateEffect,
  StateField,
} from "@codemirror/state";
import type { EditorState, Extension } from "@codemirror/state";
import { CLASS_NAMES, C, FLAG_NAMES, type Tok } from "./classes";
import type { Options } from "./engine";
import {
  applyEdit,
  buildCache,
  eachToken,
  type TokenCache,
} from "./incremental";
import {
  OverlayController,
  OverlayModel,
  highlightDebug,
  type EditInfo,
  type HighlightHost,
} from "./overlay";
import "../../../styles/mushsyntax.css";

export type SyntaxMode = "umpp" | "mush" | "lisp";

export interface OverlayOptions {
  host: HighlightHost;
  /** the file the text belongs to (a path of the open project): gives gmpp the project's macros and off lines */
  file?: string;
  /** the project P = {root, dir} the file is part of: gmpp then reads it with the project's options and macros */
  project?: { root: string; dir: string };
  debounceMs?: number;
  /** count the places where gmpp and the local tokenizer disagree (highlightDebug) */
  dev?: boolean;
}

export interface MushSyntaxOptions {
  /** umpp (default): MUSH text with the preprocessor layer; mush: plain MUSH, no `#` comments or directives; lisp */
  mode?: SyntaxMode;
  /** macros defined from outside, for the `#if` branches (the branch not taken is greyed) */
  defines?: { name: string; value?: string; params?: boolean }[];
  closedDefines?: boolean;
  deprecated?: readonly string[];
  strict?: boolean;
  tier1?: boolean;
  /** above this many characters nothing is highlighted (default 1.5 million) */
  limit?: number;
  overlay?: OverlayOptions;
}

export const SYNTAX_LIMIT = 1_500_000;

const optionsFacet = Facet.define<MushSyntaxOptions, MushSyntaxOptions>({
  combine: (v) => v[v.length - 1] ?? {},
});

/** Options of the local reader for a configuration. */
export function engineOptions(o: MushSyntaxOptions): Options {
  const mode = o.mode ?? "umpp";
  return {
    withOff: true,
    closedDefines: o.closedDefines,
    defines: o.defines,
    dialect: mode === "lisp" ? "lisp" : "auto",
    umpp: mode !== "mush",
    strict: o.strict,
    tier1: o.tier1,
    deprecated: o.deprecated ? new Set(o.deprecated) : undefined,
  };
}

interface Cached {
  cache: TokenCache | null;
  opts: MushSyntaxOptions;
}

const buildFor = (
  state: EditorState,
  opts: MushSyntaxOptions,
): TokenCache | null =>
  state.doc.length > (opts.limit ?? SYNTAX_LIMIT)
    ? null
    : buildCache(state.doc.toString(), engineOptions(opts));

export const syntaxField = StateField.define<Cached>({
  create(state) {
    const opts = state.facet(optionsFacet);
    return { cache: buildFor(state, opts), opts };
  },
  update(v, tr) {
    const opts = tr.state.facet(optionsFacet);
    if (opts !== v.opts) return { cache: buildFor(tr.state, opts), opts };
    if (!tr.docChanged) return v;
    if (tr.newDoc.length > (opts.limit ?? SYNTAX_LIMIT))
      return { cache: null, opts };
    if (!v.cache) return { cache: buildFor(tr.state, opts), opts };
    let from = Infinity;
    let toOld = 0;
    let toNew = 0;
    tr.changes.iterChangedRanges((fa, ta, _fb, tb) => {
      from = Math.min(from, fa);
      toOld = Math.max(toOld, ta);
      toNew = Math.max(toNew, tb);
    });
    const r = applyEdit(
      v.cache,
      tr.newDoc.toString(),
      { from, toOld, toNew },
      engineOptions(opts),
    );
    return { cache: r.cache, opts };
  },
});

/** The local token cache of an editor state (null above the size limit). */
export const syntaxCache = (state: EditorState): TokenCache | null =>
  state.field(syntaxField).cache;

const overlayTick = StateEffect.define<null>();

// ---- decorations

const marks = new Map<number, Decoration>();
const FLAG_CLASS = FLAG_NAMES.map((n) => ` gm-f-${n}`);

function markFor(t: Tok): Decoration | null {
  if (t.c === C.Text && t.f === 0) return null;
  const rainbow = t.c === C.Bracket || t.c === C.Brace || t.c === C.Paren;
  const key = (t.c << 16) | (t.f << 3) | (rainbow ? (t.d % 6) + 1 : 0) | 0;
  // (flags use 7 bits: shift by 3 leaves the low 3 bits for the depth 0-6)
  let d = marks.get(key);
  if (!d) {
    let cls = `gm-${CLASS_NAMES[t.c]}`;
    for (let i = 0; i < FLAG_CLASS.length; i++)
      if (t.f & (1 << i)) cls += FLAG_CLASS[i];
    if (rainbow) cls += ` gm-d${t.d % 6}`;
    d = Decoration.mark({ class: cls });
    marks.set(key, d);
  }
  return d;
}

function editInfo(u: ViewUpdate): EditInfo {
  let from = Infinity;
  let toOld = 0;
  u.changes.iterChangedRanges((fa, ta) => {
    from = Math.min(from, fa);
    toOld = Math.max(toOld, ta);
  });
  const old = u.startState.doc;
  const lf = old.lineAt(from);
  const lt = old.lineAt(toOld);
  return {
    lineFrom: lf.from,
    lineTo: Math.min(old.length, lt.to + 1),
    delta: u.state.doc.length - old.length,
    firstLine: lf.number,
    dLines: u.state.doc.lines - old.lines,
  };
}

const defineStrings = (o: MushSyntaxOptions): string[] =>
  (o.defines ?? []).map((d) =>
    d.params
      ? `${d.name}=${d.value ?? ""}`
      : d.value
        ? `${d.name}=${d.value}`
        : d.name,
  );

class Painter {
  decorations: DecorationSet = Decoration.none;
  model: OverlayModel | null = null;
  controller: OverlayController | null = null;
  private opts: MushSyntaxOptions;

  constructor(private view: EditorView) {
    this.opts = view.state.facet(optionsFacet);
    this.setupOverlay();
    this.decorations = this.paint();
  }

  private setupOverlay(): void {
    this.controller?.dispose();
    this.controller = null;
    this.model = null;
    const o = this.opts;
    const ov = o.overlay;
    if (!ov || (o.mode ?? "umpp") === "mush") return;
    const model = new OverlayModel();
    this.model = model;
    const view = this.view;
    this.controller = new OverlayController({
      host: ov.host,
      model,
      debounceMs: ov.debounceMs,
      dev: ov.dev,
      getText: () => view.state.doc.toString(),
      visibleLines: () => ({
        from: view.state.doc.lineAt(view.viewport.from).number,
        to: view.state.doc.lineAt(view.viewport.to).number,
      }),
      localTokens: (a, b) => {
        const c = syntaxCache(view.state);
        const out: Tok[] = [];
        if (c) eachToken(c, a, b, (t) => out.push(t));
        return out;
      },
      base: () => ({
        root: ov.project?.root,
        dir: ov.project?.dir,
        file: ov.file,
        dialect: o.mode === "lisp" ? "lisp" : "auto",
        defines: defineStrings(o),
        deprecated: o.deprecated ? [...o.deprecated] : undefined,
      }),
      onChange: () => {
        // never from inside an update
        queueMicrotask(() => {
          if (this.view.dom.isConnected)
            this.view.dispatch({ effects: overlayTick.of(null) });
        });
      },
    });
    this.controller.schedule();
  }

  update(u: ViewUpdate): void {
    const opts = u.state.facet(optionsFacet);
    if (opts !== this.opts) {
      this.opts = opts;
      this.setupOverlay();
    } else if (u.docChanged && this.model && this.controller) {
      this.model.edit(editInfo(u));
      this.controller.noteEdit();
    }
    const tick = u.transactions.some((t) =>
      t.effects.some((e) => e.is(overlayTick)),
    );
    if (
      u.docChanged ||
      u.viewportChanged ||
      tick ||
      opts !== this.opts ||
      u.startState.field(syntaxField) !== u.state.field(syntaxField)
    ) {
      this.decorations = this.paint();
    }
  }

  destroy(): void {
    this.controller?.dispose();
  }

  private paint(): DecorationSet {
    const cache = syntaxCache(this.view.state);
    const b = new RangeSetBuilder<Decoration>();
    if (!cache) return b.finish();
    const doc = this.view.state.doc;
    let last = -1;
    const add = (t: Tok): void => {
      if (t.s < last || t.e > doc.length) return;
      const d = markFor(t);
      if (!d) return;
      b.add(t.s, t.e, d);
      last = t.e;
    };
    const model = this.model;
    for (const r of this.view.visibleRanges) {
      const from = doc.lineAt(r.from).from;
      const to = Math.min(doc.length, doc.lineAt(r.to).to + 1);
      if (model && model.valid.length > 0) {
        model.eachValid(from, to, (a, c, ok) => {
          if (ok) model.tokensIn(a, c, add);
          else eachToken(cache, a, c, add);
        });
      } else eachToken(cache, from, to, add);
    }
    return b.finish();
  }
}

const painter = ViewPlugin.fromClass(Painter, {
  decorations: (p) => p.decorations,
});

/** The extension: put it in an editor's extensions, or in a Compartment to change the options later. */
export function mushSyntax(opts: MushSyntaxOptions = {}): Extension {
  return [optionsFacet.of(opts), syntaxField, painter];
}

export { highlightDebug };
