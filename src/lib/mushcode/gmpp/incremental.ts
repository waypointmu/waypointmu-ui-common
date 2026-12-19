/**
 * Incremental highlighting by blocks. The text is cut at logical-line starts into blocks of about
 * BLOCK_LINES logical lines; each block keeps the reader's State at its start and its tokens
 * (offsets relative to the block start, so a block that moves because of an edit above it is not
 * touched). After an edit the reader restarts at the block that holds the change and stops at the
 * first logical line where it is back on an old block start with an equal State; the blocks after
 * that are reused, only shifted. This is gmpp's State contract (docs/highlight.md) applied locally.
 */
import { Highlighter, type Options } from "./engine";
import type { Tok } from "./classes";
import { stateEqual, type State } from "./state";

export const BLOCK_LINES = 24;

export interface Block<S = State> {
  /** offset of the first character of the block */
  off: number;
  /** 1-based line number of the block's first line */
  line: number;
  /** the state at the block start */
  state: S;
  /** tokens, offsets relative to `off` */
  toks: Tok[];
}

export interface TokenCache {
  blocks: Block[];
  length: number;
  lines: number;
}

const countLines = (t: string): number => {
  let n = 1;
  for (let i = t.indexOf("\n"); i >= 0; i = t.indexOf("\n", i + 1)) n++;
  return n;
};

const hl = new Highlighter();

function toBlocks(
  res: ReturnType<Highlighter["run"]>,
  endOff: number,
): Block[] {
  const cps = res.checkpoints;
  const out: Block[] = [];
  let t = 0;
  const toks = res.tokens;
  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i];
    const next = i + 1 < cps.length ? cps[i + 1].offset : endOff;
    const rel: Tok[] = [];
    while (t < toks.length && toks[t].s < next) {
      const k = toks[t++];
      rel.push({
        s: k.s - cp.offset,
        e: k.e - cp.offset,
        c: k.c,
        f: k.f,
        d: k.d,
        r: k.r,
      });
    }
    out.push({ off: cp.offset, line: cp.line, state: cp.state, toks: rel });
  }
  return out;
}

/** Reads the whole text into blocks. */
export function buildCache(text: string, opts: Options): TokenCache {
  hl.checkpointEvery = BLOCK_LINES;
  hl.stopAt = null;
  const res = hl.run(text, opts);
  return {
    blocks: toBlocks(res, res.endOffset),
    length: text.length,
    lines: countLines(text),
  };
}

/** The tokens of a cache over [from, to), as absolute Toks. */
export function eachToken(
  cache: TokenCache,
  from: number,
  to: number,
  cb: (t: Tok) => void,
): void {
  const bs = cache.blocks;
  // last block whose start is <= from
  let lo = 0;
  let hi = bs.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >>> 1;
    if (bs[m].off <= from) lo = m;
    else hi = m - 1;
  }
  for (let i = Math.max(lo, 0); i < bs.length; i++) {
    const b = bs[i];
    if (b.off >= to) break;
    for (const t of b.toks) {
      const s = t.s + b.off;
      const e = t.e + b.off;
      if (e <= from) continue;
      if (s >= to) break;
      cb({ s, e, c: t.c, f: t.f, d: t.d, r: t.r });
    }
  }
}

/** All tokens of the cache (a copy), for tests and for the overlay's comparison. */
export function allTokens(cache: TokenCache): Tok[] {
  const out: Tok[] = [];
  eachToken(cache, 0, cache.length + 1, (t) => out.push(t));
  return out;
}

export interface EditSpan {
  /** the change replaces [from, toOld) of the old text by [from, toNew) of the new text */
  from: number;
  toOld: number;
  toNew: number;
}

/**
 * Updates a cache after an edit. `text` is the new text. Equal to buildCache(text) in tokens
 * (the property test checks it); `reused` tells how many old blocks were kept.
 */
export function applyEdit(
  cache: TokenCache,
  text: string,
  edit: EditSpan,
  opts: Options,
): { cache: TokenCache; reused: number } {
  const bs = cache.blocks;
  const delta = edit.toNew - edit.toOld;
  const lines = countLines(text);
  const dLines = lines - cache.lines;
  // blocks get too fragmented after many edits: start again
  if (bs.length === 0 || bs.length > 4 * (lines / BLOCK_LINES + 2))
    return { cache: buildCache(text, opts), reused: 0 };
  // the block to restart at: the last one that starts before the edit
  let k = 0;
  for (let i = 0; i < bs.length; i++) {
    if (bs[i].off < edit.from) k = i;
    else break;
  }
  const oldStarts = new Map<number, number>();
  for (let j = k + 1; j < bs.length; j++) oldStarts.set(bs[j].off, j);
  let stopIdx = -1;
  hl.checkpointEvery = BLOCK_LINES;
  hl.stopAt = (p, _line, st) => {
    if (p < edit.toNew) return false;
    const j = oldStarts.get(p - delta);
    if (j === undefined || !stateEqual(st, bs[j].state)) return false;
    stopIdx = j;
    return true;
  };
  const start = bs[k];
  const res = hl.runAt(text, start.off, start.line, start.state, opts);
  hl.stopAt = null;
  const fresh = toBlocks(res, res.endOffset);
  const out: Block[] = bs.slice(0, k);
  out.push(...fresh);
  let reused = k;
  if (stopIdx >= 0) {
    for (let j = stopIdx; j < bs.length; j++) {
      const b = bs[j];
      out.push({
        off: b.off + delta,
        line: b.line + dLines,
        state: b.state,
        toks: b.toks,
      });
      reused++;
    }
  }
  return { cache: { blocks: out, length: text.length, lines }, reused };
}
