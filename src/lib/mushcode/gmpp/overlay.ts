/**
 * The semantic overlay: gmpp's own tokens (`gmpp.highlight`, `gmpp.highlight.lines`) refine what the
 * local tokenizer painted at once (project macros, off ranges from the project's defines, unknown
 * functions per dialect, object and attribute roles). The overlay only ever changes which tokens are
 * painted; it never clears anything before new tokens arrive, so there is no unstyled flash.
 *
 *  - OverlayModel (pure): gmpp's tokens for the line ranges it is sure about, mapped through edits.
 *  - OverlayController: debounced, stale responses discarded by document version, visible range first,
 *    then the rest; later edits re-read from the last checkpoint and stop where the returned State
 *    equals the one stored (gmpp's State contract, docs/highlight.md).
 */
import { classByName, type Tok } from "./classes";

// ---- the wire (waypointmu-client internal/gmppsvc/contract.go)

export interface WireToken {
  /** byte offsets */
  s: number;
  e: number;
  /** UTF-16 offsets (what a JavaScript string and CodeMirror index by) */
  us: number;
  ue: number;
  c: string;
  f?: number;
  d?: number;
  r?: number;
}
export interface WireCheckpoint {
  line: number;
  offset: number;
  state: unknown;
}
export interface WireResult {
  tokens: WireToken[];
  state: unknown;
  partial?: boolean;
  fromLine: number;
  toLine: number;
  checkpoints?: WireCheckpoint[];
  classesVersion?: number;
  generation?: number;
  took?: number;
  tookMs?: number;
}
export interface HighlightRequest {
  /** with `dir`: the project (P = {root, dir}) the file belongs to; `file` is then relative to dir */
  root?: string;
  dir?: string;
  file?: string;
  text?: string;
  dialect?: "auto" | "mush" | "lisp" | "umpp";
  /** "NAME", "NAME=value", "F(a,b)=body" */
  defines?: string[];
  deprecated?: string[];
  maxBytes?: number;
  checkpointEvery?: number;
  range?: { fromLine: number; toLine: number };
  state?: unknown;
  markUnclosed?: boolean;
}
export interface LinesRequest extends HighlightRequest {
  fromLine: number;
  toLine: number;
  state: unknown;
}
/** What the bridge gives the editor (the gmpp bridge client implements it). */
export interface HighlightHost {
  highlight(req: HighlightRequest): Promise<WireResult>;
  lines?(req: LinesRequest): Promise<WireResult>;
}

export function fromWire(tokens: readonly WireToken[]): Tok[] {
  const out: Tok[] = [];
  for (const t of tokens) {
    const c = classByName(t.c);
    if (c <= 0 || t.ue <= t.us) continue;
    out.push({ s: t.us, e: t.ue, c, f: t.f ?? 0, d: t.d ?? 0, r: t.r ?? -1 });
  }
  return out;
}

// ---- text lines

/** Offsets of the line starts of `text` (line 1 starts at 0), plus a final entry at text.length + 1. */
export function lineStarts(text: string): number[] {
  const out = [0];
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1))
    out.push(i + 1);
  out.push(text.length + 1);
  return out;
}

export function lineOfOffset(starts: readonly number[], off: number): number {
  let lo = 0;
  let hi = starts.length - 2;
  while (lo < hi) {
    const m = (lo + hi + 1) >>> 1;
    if (starts[m] <= off) lo = m;
    else hi = m - 1;
  }
  return lo + 1;
}

// ---- states

/** Equality of two wire states, ignoring the offsets of the macro log (they move with edits above). */
export function wireStateEqual(a: unknown, b: unknown): boolean {
  const strip = (k: string, v: unknown): unknown =>
    k === "off" ? undefined : v;
  return JSON.stringify(a, strip) === JSON.stringify(b, strip);
}

// ---- the model

export interface Checkpoint {
  /** 1-based line the state describes the start of */
  line: number;
  state: unknown;
}

/** How an edit touches the old text, in old coordinates (the line-aligned range it changes). */
export interface EditInfo {
  /** start of the first touched line and end (before the newline) of the last touched line, old text */
  lineFrom: number;
  lineTo: number;
  /** length change of the text */
  delta: number;
  /** 1-based number of the first touched line and the change in the number of lines */
  firstLine: number;
  dLines: number;
}

export class OverlayModel {
  /** gmpp's tokens, absolute, sorted */
  toks: Tok[] = [];
  /** line-aligned ranges [from, to) where gmpp's tokens are authoritative; sorted, disjoint */
  valid: [number, number][] = [];
  checkpoints: Checkpoint[] = [];
  /** the classes `partial` results leave out: set when gmpp read the text coarsely */
  partial = false;

  /** Maps the model through an edit: the touched lines lose their tokens (the local ones paint them). */
  edit(e: EditInfo): void {
    const { lineFrom, lineTo, delta } = e;
    const keep: Tok[] = [];
    for (const t of this.toks) {
      if (t.e <= lineFrom) keep.push(t);
      else if (t.s >= lineTo)
        keep.push({ ...t, s: t.s + delta, e: t.e + delta });
      // else: on a touched line
    }
    this.toks = keep;
    const v: [number, number][] = [];
    for (const [a, b] of this.valid) {
      if (b <= lineFrom) v.push([a, b]);
      else if (a >= lineTo) v.push([a + delta, b + delta]);
      else {
        if (a < lineFrom) v.push([a, lineFrom]);
        if (b > lineTo) v.push([lineTo + delta, b + delta]);
      }
    }
    this.valid = v.filter(([a, b]) => b > a);
    this.checkpoints = this.checkpoints
      .map((c) =>
        c.line > e.firstLine ? { ...c, line: c.line + e.dLines } : c,
      )
      .filter((c) => c.line >= 1);
  }

  /** Sets the tokens of [from, to) (line aligned) and marks it valid. */
  replace(from: number, to: number, toks: readonly Tok[]): void {
    const keep = this.toks.filter((t) => t.e <= from || t.s >= to);
    const merged = keep.concat(toks.filter((t) => t.s >= from && t.e <= to));
    merged.sort((a, b) => a.s - b.s);
    this.toks = merged;
    const v: [number, number][] = [];
    let placed = false;
    for (const [a, b] of this.valid) {
      if (b < from) v.push([a, b]);
      else if (a > to) {
        if (!placed) {
          v.push([from, to]);
          placed = true;
        }
        v.push([a, b]);
      } else {
        from = Math.min(from, a);
        to = Math.max(to, b);
      }
    }
    if (!placed) v.push([from, to]);
    this.valid = v;
  }

  /** The tokens that are painted for [from, to): the overlay's inside valid ranges. */
  eachValid(
    from: number,
    to: number,
    cb: (a: number, b: number, validRange: boolean) => void,
  ): void {
    let pos = from;
    for (const [a, b] of this.valid) {
      if (b <= pos) continue;
      if (a >= to) break;
      if (a > pos) cb(pos, a, false);
      cb(Math.max(a, pos), Math.min(b, to), true);
      pos = Math.min(b, to);
      if (pos >= to) return;
    }
    if (pos < to) cb(pos, to, false);
  }

  tokensIn(from: number, to: number, cb: (t: Tok) => void): void {
    const ts = this.toks;
    let lo = 0;
    let hi = ts.length;
    while (lo < hi) {
      const m = (lo + hi) >>> 1;
      if (ts[m].e <= from) lo = m + 1;
      else hi = m;
    }
    for (let i = lo; i < ts.length && ts[i].s < to; i++) cb(ts[i]);
  }

  /** Drops the validity of everything from `pos` on (the tokens there may be wrong). */
  invalidateFrom(pos: number): void {
    const v: [number, number][] = [];
    for (const [a, b] of this.valid) {
      if (a >= pos) continue;
      v.push([a, Math.min(b, pos)]);
    }
    this.valid = v;
  }

  /** Whole text valid? */
  covers(length: number): boolean {
    return (
      this.valid.length === 1 &&
      this.valid[0][0] === 0 &&
      this.valid[0][1] >= length
    );
  }
}

// ---- debug counters

/** Where local and gmpp tokens disagree (dev mode): counted, and the first few kept to look at. */
export const highlightDebug = {
  overlays: 0,
  divergences: 0,
  lines: 0,
  samples: [] as { line: number; local: string; gmpp: string }[],
  reset(): void {
    this.overlays = 0;
    this.divergences = 0;
    this.lines = 0;
    this.samples.length = 0;
  },
};

const sig = (t: Tok): string => `${t.c}:${t.s}-${t.e}:${t.f}`;

// ---- the controller

export interface Scheduler {
  set(fn: () => void, ms: number): unknown;
  clear(h: unknown): void;
}
const realScheduler: Scheduler = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export interface ControllerDeps {
  host: HighlightHost;
  model: OverlayModel;
  /** the current text */
  getText(): string;
  /** 1-based visible lines */
  visibleLines(): { from: number; to: number };
  /** the local tokens over a range, for the dev-mode comparison */
  localTokens?(from: number, to: number): Tok[];
  /** the request fields that do not change with the text */
  base(): HighlightRequest;
  /** the overlay changed: repaint */
  onChange(): void;
  debounceMs?: number;
  checkpointEvery?: number;
  /** a text of at most this many lines is read in one request, no visible-first split */
  singleShotLines?: number;
  scheduler?: Scheduler;
  /** count divergences (dev mode) */
  dev?: boolean;
  onError?(e: unknown): void;
}

export class OverlayController {
  /** bumps with every edit; a response for an older version is dropped */
  version = 0;
  inflight = 0;
  stale = 0;
  requests = 0;
  private timer: unknown = null;
  private dead = false;
  private running = false;
  private again = false;
  private d: Required<
    Pick<ControllerDeps, "debounceMs" | "checkpointEvery" | "singleShotLines">
  > &
    ControllerDeps;
  private sch: Scheduler;

  constructor(deps: ControllerDeps) {
    this.d = {
      debounceMs: 100,
      checkpointEvery: 64,
      singleShotLines: 400,
      ...deps,
    };
    this.sch = deps.scheduler ?? realScheduler;
  }

  /** The text changed (the model has been mapped already). */
  noteEdit(): void {
    this.version++;
    this.schedule();
  }

  /** Something other than the text changed (defines, dialect, visible range): read again. */
  invalidate(everything: boolean): void {
    if (everything) {
      this.d.model.valid = [];
      this.d.model.checkpoints = [];
    }
    this.version++;
    this.schedule();
  }

  schedule(): void {
    if (this.dead) return;
    if (this.timer !== null) this.sch.clear(this.timer);
    this.timer = this.sch.set(() => {
      this.timer = null;
      void this.refresh();
    }, this.d.debounceMs);
  }

  dispose(): void {
    this.dead = true;
    if (this.timer !== null) this.sch.clear(this.timer);
  }

  /** Reads what the model does not cover yet. */
  async refresh(): Promise<void> {
    if (this.dead) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    try {
      do {
        this.again = false;
        await this.pass();
      } while (this.again && !this.dead);
    } catch (e) {
      this.d.onError?.(e);
    } finally {
      this.running = false;
    }
  }

  private async pass(): Promise<void> {
    const { model, host } = this.d;
    const v = this.version;
    const text = this.d.getText();
    const starts = lineStarts(text);
    const nLines = starts.length - 1;
    const base = this.d.base();
    if (model.covers(text.length) && model.valid.length === 1) return;
    // 1. a hole after a few edits and a checkpoint before it: read from the checkpoint (State contract)
    if (host.lines && model.checkpoints.length > 0 && model.valid.length > 0) {
      const done = await this.incremental(text, starts, v);
      if (done || this.version !== v) return;
    }
    // 2. nothing known yet: the visible range first (on a big text), then everything
    const vis = this.d.visibleLines();
    if (model.valid.length === 0 && nLines > this.d.singleShotLines) {
      const from = Math.max(1, vis.from - 20);
      const to = Math.min(nLines - 1, vis.to + 20);
      const res = await this.call(() =>
        host.highlight({
          ...base,
          text,
          range: { fromLine: from, toLine: to },
          checkpointEvery: this.d.checkpointEvery,
        }),
      );
      if (this.drop(v, res)) return;
      this.apply(text, starts, res, true);
    }
    const res = await this.call(() =>
      host.highlight({
        ...base,
        text,
        checkpointEvery: this.d.checkpointEvery,
      }),
    );
    if (this.drop(v, res)) return;
    this.apply(text, starts, res, false);
  }

  private async call(f: () => Promise<WireResult>): Promise<WireResult | null> {
    this.requests++;
    this.inflight++;
    try {
      return await f();
    } catch (e) {
      // a host without the method: stop asking (the local highlighting stands alone)
      const code = (e as { code?: string } | null)?.code;
      if (code === 'unsupported' || code === 'disabled') this.dead = true;
      this.d.onError?.(e);
      return null;
    } finally {
      this.inflight--;
    }
  }

  /** true when the response must not be used: failed, or the document moved on (stale) */
  private drop(v: number, res: WireResult | null): res is null {
    if (this.dead || !res) return true;
    if (this.version !== v) {
      this.stale++;
      return true;
    }
    return false;
  }

  /** Puts a whole-text (or visible range) result into the model. */
  private apply(
    text: string,
    starts: number[],
    res: WireResult,
    rangeOnly: boolean,
  ): void {
    const { model } = this.d;
    const toks = fromWire(res.tokens);
    model.partial = !!res.partial;
    if (rangeOnly) {
      const a = starts[Math.max(0, res.fromLine - 1)];
      const to = Math.min(
        text.length,
        Math.max(a, starts[Math.min(res.toLine, starts.length - 2)]),
      );
      this.compare(
        starts,
        a,
        to,
        toks.filter((t) => t.s >= a && t.e <= to),
      );
      model.replace(
        a,
        to,
        toks.filter((t) => t.s >= a && t.e <= to),
      );
    } else {
      this.compare(starts, 0, text.length, toks);
      model.toks = [];
      model.valid = [];
      model.replace(0, text.length, toks);
      model.checkpoints = (res.checkpoints ?? []).map((c) => ({
        line: c.line,
        state: c.state,
      }));
    }
    this.d.onChange();
  }

  /**
   * Re-reads the holes of the model from the last checkpoint before each, stopping where the state
   * returned equals the stored one. Returns true when the model is complete.
   */
  private async incremental(
    text: string,
    starts: number[],
    v: number,
  ): Promise<boolean> {
    const { model, host } = this.d;
    if (!host.lines) return false;
    const nLines = starts.length - 2; // number of lines (the last may be empty)
    for (let guard = 0; guard < 1000; guard++) {
      // the first hole
      let pos = 0;
      let hole: [number, number] | null = null;
      for (const [a, b] of model.valid) {
        if (a > pos) {
          hole = [pos, a];
          break;
        }
        pos = Math.max(pos, b);
      }
      if (!hole && pos < text.length) hole = [pos, text.length];
      if (!hole) return true;
      const holeLine = lineOfOffset(starts, hole[0]);
      let cp: Checkpoint | undefined;
      for (const c of model.checkpoints)
        if (c.line <= holeLine && (!cp || c.line > cp.line)) cp = c;
      if (!cp || cp.line > nLines + 1) return false;
      const holeEndLine = lineOfOffset(starts, Math.max(hole[0], hole[1] - 1));
      const next = model.checkpoints.find((c) => c.line > holeEndLine);
      const toLine = Math.min(nLines, next ? next.line - 1 : holeEndLine);
      const res = await this.call(() =>
        (host.lines as NonNullable<HighlightHost["lines"]>)({
          ...this.d.base(),
          text,
          fromLine: cp.line,
          toLine,
          state: cp.state,
          checkpointEvery: this.d.checkpointEvery,
        }),
      );
      if (this.drop(v, res) || !res) return true; // stale: the next pass starts again
      const a = starts[cp.line - 1];
      const endLine = Math.min(res.toLine, nLines);
      const b = Math.min(text.length, Math.max(a, starts[endLine]));
      const toks = fromWire(res.tokens).filter((t) => t.s >= a && t.e <= b);
      this.compare(starts, a, b, toks);
      model.replace(a, b, toks);
      // checkpoints inside the re-read range are the new ones
      const fresh = (res.checkpoints ?? []).map((c) => ({
        line: c.line,
        state: c.state,
      }));
      model.checkpoints = model.checkpoints
        .filter((c) => c.line < cp.line || c.line > endLine)
        .concat(fresh.filter((c) => c.line >= cp.line && c.line <= endLine));
      model.checkpoints.sort((x, y) => x.line - y.line);
      // the end state against the checkpoint after the range: equal means everything after is still right
      const after = model.checkpoints.find((c) => c.line === endLine + 1);
      if (after && !wireStateEqual(after.state, res.state)) {
        after.state = res.state;
        model.invalidateFrom(b);
      }
      this.d.onChange();
    }
    return false;
  }

  /** Dev mode: where gmpp and the local tokenizer differ over [from, to), counted. */
  private compare(
    starts: number[],
    from: number,
    to: number,
    gmpp: Tok[],
  ): void {
    if (!this.d.dev || !this.d.localTokens) return;
    highlightDebug.overlays++;
    const local = this.d.localTokens(from, to);
    const byLine = (ts: Tok[]): Map<number, string[]> => {
      const m = new Map<number, string[]>();
      for (const t of ts) {
        const l = lineOfOffset(starts, t.s);
        const a = m.get(l);
        if (a) a.push(sig(t));
        else m.set(l, [sig(t)]);
      }
      return m;
    };
    const L = byLine(local);
    const G = byLine(gmpp);
    const all = new Set([...L.keys(), ...G.keys()]);
    for (const l of all) {
      highlightDebug.lines++;
      const a = (L.get(l) ?? []).join(" ");
      const b = (G.get(l) ?? []).join(" ");
      if (a !== b) {
        highlightDebug.divergences++;
        if (highlightDebug.samples.length < 20)
          highlightDebug.samples.push({ line: l, local: a, gmpp: b });
      }
    }
  }
}
