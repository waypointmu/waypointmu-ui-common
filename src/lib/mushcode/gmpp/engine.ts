/**
 * A synchronous TypeScript port of gmpp's highlighter (gmpp/highlight, docs/highlight.md): umpp and
 * MUSH source text in, one sorted list of non-overlapping tokens out. Works with no bridge. The class
 * names, flags and rules are the Go package's; offsets are UTF-16 code units (CodeMirror positions).
 *
 * Not ported (documented differences): `Options.Range*` (the editor only paints the viewport, and
 * the engine is fast enough to read everything), the full Perl evaluator behind `#if` (see perl.ts),
 * `Token.ref` of a macro use is the offset the macro had when the text was read (stale after an
 * incremental edit above it), and `Deprecated` takes plain sets.
 */
import { C, F, type Tok } from "./classes";
import { evalCondition, isWordCode, perlNum } from "./perl";
import {
  FF,
  K,
  PH,
  cloneState,
  initialState,
  newBase,
  newFrame,
} from "./state";
import type { Checkpoint, Frame, State } from "./state";
import {
  CD,
  FUNCS,
  R,
  cmdLookup,
  COMMAND_NAMES,
  kindAt,
  lispKind,
  lookupFn,
  roleOfKind,
  shapeOf,
} from "./tables";
import type { FnInfo } from "./tables";

export type Dialect = "auto" | "mush" | "lisp" | "umpp";

export interface Options {
  dialect?: Dialect;
  /** macros defined before the text starts; #if, #ifdef and #ifndef see them */
  defines?: { name: string; value?: string; params?: boolean }[];
  /** Defines are every macro there is: an unknown name in a condition is flagged */
  closedDefines?: boolean;
  /** Adam Dray's unformat mode (umpp -uf) */
  strict?: boolean;
  /** read the gmpp tier 1 words as directives from the start */
  tier1?: boolean;
  /** evaluate the conditionals and set `off` on every token of a branch not taken */
  withOff?: boolean;
  /** lines that are off (1-based, inclusive); replaces the evaluation */
  off?: { from: number; to: number }[];
  /** a text longer than this is read coarsely (umpp layer only); 0 = 1 MiB, negative = no limit */
  maxBytes?: number;
  deprecated?: ReadonlySet<string>;
  /**
   * false: plain MUSH text, no preprocessor layer (an attribute value, the object editor): no
   * comment forms, directives, continuation lines or macros; every non-blank line is a command.
   * (An extension of this port: gmpp's reader always reads umpp.) Default true.
   */
  umpp?: boolean;
}

export const DEFAULT_MAX_BYTES = 1 << 20;

export interface Result {
  tokens: Tok[];
  partial: boolean;
  fromLine: number;
  toLine: number;
  /** the state at the start of the line after the last one read */
  end: State;
  checkpoints: Checkpoint[];
  /** the offset after the last line read */
  endOffset: number;
}

interface DefInfo {
  value: string;
  params: boolean;
  off: number;
}
interface Seg {
  w0: number;
  f0: number;
  n: number;
}
interface Span {
  a: number;
  b: number;
}

// ---- small helpers

const isWSc = (c: number): boolean =>
  c === 32 || c === 9 || c === 10 || c === 13 || c === 12 || c === 11;
const isDigitc = (c: number): boolean => c >= 48 && c <= 57;
const isLetterc = (c: number): boolean =>
  (c >= 97 && c <= 122) || (c >= 65 && c <= 90);

function skipWS(b: string, i: number): number {
  while (i < b.length && isWSc(b.charCodeAt(i))) i++;
  return i;
}
const allWS = (b: string): boolean => skipWS(b, 0) === b.length;
function wordEnd(b: string, from = 0, to = b.length): number {
  for (let i = from; i < to; i++) if (isWSc(b.charCodeAt(i))) return i;
  return to;
}
function skipSpaceTab(w: string, i: number): number {
  while (i < w.length && (w.charCodeAt(i) === 32 || w.charCodeAt(i) === 9)) i++;
  return i;
}
/** the length of w without trailing blanks of the set " \t\r\n" */
function trimEnd(w: string): number {
  let e = w.length;
  while (e > 0) {
    const c = w.charCodeAt(e - 1);
    if (c === 32 || c === 9 || c === 13 || c === 10) e--;
    else break;
  }
  return e;
}
const isIdentStart = (c: number): boolean =>
  c === 95 || (c >= 97 && c <= 122) || (c >= 65 && c <= 90);
function isIdent(s: string): boolean {
  if (s === "" || !isIdentStart(s.charCodeAt(0))) return false;
  for (let i = 1; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (!(
      c === 95 ||
      (c >= 48 && c <= 57) ||
      (c >= 97 && c <= 122) ||
      (c >= 65 && c <= 90)
    ))
      return false;
  }
  return true;
}
function isNumber(s: string): boolean {
  let i = 0;
  if (i < s.length && (s[i] === "-" || s[i] === "+")) i++;
  let d = 0;
  while (i < s.length && isDigitc(s.charCodeAt(i))) {
    i++;
    d++;
  }
  if (i < s.length && s[i] === ".") {
    i++;
    while (i < s.length && isDigitc(s.charCodeAt(i))) {
      i++;
      d++;
    }
  }
  return d > 0 && i === s.length;
}
/** the length (in code units) of the character at w[i] */
function runeLen(w: string, i: number): number {
  const c = w.charCodeAt(i);
  if (c >= 0xd800 && c < 0xdc00 && i + 1 < w.length) {
    const d = w.charCodeAt(i + 1);
    if (d >= 0xdc00 && d < 0xe000) return 2;
  }
  return 1;
}
function dbrefLen(w: string, i: number): number {
  let j = i + 1;
  if (j < w.length && w[j] === "-") j++;
  let k = j;
  while (k < w.length && isDigitc(w.charCodeAt(k))) k++;
  return k === j ? 0 : k - i;
}
const BUILTIN_MACROS = new Set([
  "__BASE_FILE__",
  "__DATE__",
  "__INPUT__",
  "__FILE__",
  "__INCLUDE_LEVEL__",
  "__ISO_DATE__",
  "__LINE__",
  "__NEWLINE__",
  "__NULL__",
  "__TAB__",
  "__TIME__",
  "__VERSION__",
  "__TARGET__",
  "__TARGET_VERSION__",
]);
const builtinMacro = (s: string): boolean => BUILTIN_MACROS.has(s);

const STD_KEYWORDS = new Set([
  "comment",
  "define",
  "echo",
  "elif",
  "else",
  "endif",
  "error",
  "if",
  "ifdef",
  "ifndef",
  "include",
  "pragma",
  "undef",
  "warning",
]);
const TIER1_KEYWORDS = new Set([
  "obj",
  "end",
  "prefix",
  "text",
  "endtext",
  "as",
  "game",
  "endgame",
  "needs",
  "after",
  "once",
  "endonce",
  "check",
  "test",
  "create",
]);
function keywordOf(b: string, tier1: boolean): string {
  if (STD_KEYWORDS.has(b)) return b;
  if (tier1 && TIER1_KEYWORDS.has(b)) return b;
  return "";
}
const isIf = (kw: string): boolean =>
  kw === "if" || kw === "ifdef" || kw === "ifndef";
const isElse = (kw: string): boolean => kw === "else" || kw === "elif";

// the bytes that end a word
const SPECIAL = new Uint8Array(128);
for (const ch of " \t\r\n%\\[]{}(),;=") SPECIAL[ch.charCodeAt(0)] = 1;
const specialRun = (c: number): boolean => c < 128 && SPECIAL[c] === 1;

const HEAD_STOP = new Uint8Array(128);
for (const ch of ' \t\r\n;{}[]()=,%\\/"&') HEAD_STOP[ch.charCodeAt(0)] = 1;
const isHeadStop = (c: number): boolean => c < 128 && HEAD_STOP[c] === 1;

function subst(w: string, i: number): [number, number] {
  const n = w.length;
  if (i + 1 >= n) return [C.None, 1];
  const c = w[i + 1];
  const cc = w.charCodeAt(i + 1);
  if ((cc >= 48 && cc <= 57) || c === "+") return [C.SubArg, 2];
  switch (c) {
    case "q":
    case "Q": {
      if (i + 2 < n) {
        const d = w.charCodeAt(i + 2);
        if (isDigitc(d) || isLetterc(d)) return [C.SubReg, 3];
        if (w[i + 2] === "<") {
          const k = w.indexOf(">", i + 3);
          if (k >= 0) return [C.SubReg, k - i + 1];
        }
      }
      return [C.SubReg, 2];
    }
    case "v":
    case "V":
      if (i + 2 < n && isLetterc(w.charCodeAt(i + 2))) return [C.SubVar, 3];
      return [C.SubVar, 2];
    case "r":
    case "R":
    case "b":
    case "B":
    case "t":
    case "T":
    case "%":
    case " ":
      return [C.SubChar, 2];
    case "x":
    case "X":
    case "c":
    case "C": {
      if (i + 2 < n) {
        const d = w.charCodeAt(i + 2);
        if (w[i + 2] === "<") {
          const k = w.indexOf(">", i + 3);
          if (k >= 0) return [C.SubColor, k - i + 1];
        }
        if ((c === "x" || c === "X") && isLetterc(d)) return [C.SubColor, 3];
      }
      if (c === "x" || c === "X") return [C.SubColor, 2];
      return [C.SubObj, 2];
    }
    case "i":
    case "I":
      if (i + 2 < n && isDigitc(w.charCodeAt(i + 2))) return [C.SubIter, 3];
      return [C.SubIter, 2];
  }
  if ("#!@:lLnNsSoOpPaAuUwWkKzZ?~".indexOf(c) >= 0) return [C.SubObj, 2];
  if (cc >= 0x80) return [C.None, 1];
  return [C.SubObj, 2];
}

interface Pragma {
  word: string;
  args: string;
  err: string;
  unknown: boolean;
}
const PRAGMA_WORDS = new Set([
  "begin",
  "end",
  "target",
  "format",
  "renamed-from",
  "refs",
  "doc",
  "deprecated",
  "readonly",
  "lint",
  "require",
]);
function unquote(s: string): boolean {
  if (s.length < 2 || s[0] !== '"' || s[s.length - 1] !== '"') return false;
  const body = s.slice(1, -1);
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (
      c === "\\" &&
      i + 1 < body.length &&
      (body[i + 1] === '"' || body[i + 1] === "\\")
    )
      i++;
    else if (c === '"') return false;
  }
  return true;
}
/** gmpp/pragma ParseArg: the text after `pragma`; null for a pragma that is not gmpp's. */
function parseGmppPragma(arg: string): Pragma | null {
  if (arg.length < 4 || !arg.startsWith("gmpp")) return null;
  if (
    arg.length > 4 &&
    arg[4] !== " " &&
    arg[4] !== "\t" &&
    arg[4] !== "\r" &&
    arg[4] !== "\n"
  )
    return null;
  let rest = arg.slice(4).replace(/^[ \t]+/, "");
  rest = rest.replace(/[ \t\r\n]+$/, "");
  let i = 0;
  while (i < rest.length && rest[i] !== " " && rest[i] !== "\t") i++;
  const p: Pragma = {
    word: rest.slice(0, i),
    args: rest.slice(i).replace(/^[ \t]+/, ""),
    err: "",
    unknown: false,
  };
  const hasWS = (s: string): boolean => /[ \t]/.test(s);
  const fail = (m: string): void => {
    p.err = m;
  };
  switch (p.word) {
    case "":
      fail("`#pragma gmpp` needs a word");
      p.unknown = true;
      break;
    case "begin":
    case "end":
      if (p.args === "" || hasWS(p.args)) fail("needs one dialect name");
      break;
    case "target": {
      const f = p.args.split(/[ \t]+/).filter(Boolean);
      if (f.length < 1 || f.length > 2)
        fail("target needs a server and an optional version");
      break;
    }
    case "format":
      if (p.args !== "off" && p.args !== "on") fail("format needs off or on");
      break;
    case "renamed-from":
      if (p.args === "" || hasWS(p.args))
        fail("renamed-from needs one old attribute name");
      break;
    case "refs":
      if (p.args !== "strict") fail("refs needs strict");
      break;
    case "doc":
    case "deprecated":
      if (!unquote(p.args)) fail('needs a "quoted text"');
      break;
    case "readonly":
      if (p.args !== "" && !p.args.startsWith("sha="))
        fail("readonly takes no argument but sha=<hex>");
      break;
    case "lint": {
      const f = p.args.split(/[ \t]+/).filter(Boolean);
      if (f.length !== 2 || f[0] !== "ignore")
        fail("lint needs `ignore <rule>`");
      break;
    }
    case "require":
      if (p.args === "" || hasWS(p.args)) fail("require needs a tier number");
      break;
    default:
      p.unknown = !PRAGMA_WORDS.has(p.word);
  }
  return p;
}

function sepLen(s: string, i: number): number {
  const c = s.charCodeAt(i);
  if (isWSc(c) || c === 44 || c === 33 || c === 40 || c === 41) return 1;
  if (
    i + 1 < s.length &&
    ((c === 38 && s[i + 1] === "&") || (c === 124 && s[i + 1] === "|"))
  )
    return 2;
  return 0;
}
function hasSep(s: string): boolean {
  for (let i = 0; i < s.length; i++) if (sepLen(s, i) > 0) return true;
  return false;
}
function splitCaptured(s: string): string[] {
  const out: string[] = [];
  let last = 0;
  for (let i = 0; i < s.length;) {
    const n = sepLen(s, i);
    if (n > 0) {
      out.push(s.slice(last, i), s.slice(i, i + n));
      i += n;
      last = i;
      continue;
    }
    i++;
  }
  out.push(s.slice(last));
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out;
}

/** A cached forward search: indexOf from a position that only moves forward costs O(n) per file, not per line. */
class Finder {
  private at = -2;
  private from = 0;
  constructor(private pat: string) {}
  reset(): void {
    this.at = -2;
    this.from = 0;
  }
  /** the first index >= p, or -1 */
  find(src: string, p: number): number {
    if (this.at === -1 && p >= this.from) return -1;
    if (this.at >= p && this.from <= p) return this.at;
    this.at = src.indexOf(this.pat, p);
    this.from = p;
    return this.at;
  }
}

/** Reads text into tokens. Not safe for concurrent use; reuse it between runs. */
export class Highlighter {
  /** when > 0 a run records the state at every Nth logical line start */
  checkpointEvery = 0;
  /** called before each logical line (offset, line, state); returning true ends the run there */
  stopAt: ((offset: number, line: number, st: State) => boolean) | null = null;

  private src = "";
  private opts: Options = {};
  private toks: Tok[] = [];
  private st: State = initialState();
  private defs = new Map<string, DefInfo>();

  private w = "";
  private segs: Seg[] = [];
  private cm: Span[] = [];
  private ct: Span[] = [];
  private cmOpen = false;
  private single = true;
  private wbase = 0;

  private baseFlags = 0;
  private line = 1;
  private coarse = false;
  private params: string[] = [];
  private saved: Frame[][] = [];
  private checks: Checkpoint[] = [];
  private fOpen = new Finder("/@@");
  private fClose = new Finder("@@/");
  private fEsc = new Finder("\\/@@");
  private dialect: Dialect = "auto";
  private plain = false;

  /** Highlights the whole text. */
  run(text: string, opts: Options = {}): Result {
    return this.runFrom(text, 0, 1, 1 << 30, this.initial(opts), opts);
  }

  /**
   * Highlights the logical lines that hold the lines fromLine..toLine (1-based), from `st`, the
   * state at the start of fromLine (a line a previous run's checkpoints or end state describe).
   * The tokens are those of a full run for the logical lines it covers.
   */
  runLines(
    text: string,
    fromLine: number,
    toLine: number,
    st: State,
    opts: Options = {},
  ): Result {
    if (fromLine < 1) fromLine = 1;
    let off = 0;
    for (let l = 1; l < fromLine; l++) {
      const i = text.indexOf("\n", off);
      if (i < 0)
        return {
          tokens: [],
          partial: false,
          fromLine,
          toLine: fromLine - 1,
          end: cloneState(st),
          checkpoints: [],
          endOffset: text.length,
        };
      off = i + 1;
    }
    return this.runFrom(text, off, fromLine, toLine, cloneState(st), opts);
  }

  /** Continues from a known offset and line (what incremental re-highlighting uses). */
  runAt(
    text: string,
    offset: number,
    line: number,
    st: State,
    opts: Options = {},
    toLine = 1 << 30,
  ): Result {
    return this.runFrom(text, offset, line, toLine, cloneState(st), opts);
  }

  private initial(opts: Options): State {
    return initialState({ strict: opts.strict, tier1: opts.tier1 });
  }

  private runFrom(
    text: string,
    off: number,
    line: number,
    toLine: number,
    st: State,
    opts: Options,
  ): Result {
    this.src = text;
    this.opts = opts;
    this.st = st;
    this.toks = [];
    this.checks = [];
    this.dialect = opts.dialect ?? "auto";
    this.plain = opts.umpp === false;
    const mb = opts.maxBytes ?? 0;
    this.coarse =
      (mb === 0 ? DEFAULT_MAX_BYTES : mb) > 0 &&
      text.length > (mb === 0 ? DEFAULT_MAX_BYTES : mb);
    this.fOpen.reset();
    this.fClose.reset();
    this.fEsc.reset();
    if (st.ifs.length === 0) st.ifs.push(1);
    if (st.stack.length === 0) st.stack.push(newBase());
    this.defs.clear();
    for (const d of opts.defines ?? [])
      this.defs.set(d.name, {
        value: d.value ?? "",
        params: !!d.params,
        off: -1,
      });
    for (const d of st.defs) {
      if (d.undef) this.defs.delete(d.name);
      else
        this.defs.set(d.name, { value: d.value, params: d.params, off: d.off });
    }
    const n = text.length;
    let pos = off;
    const from = line;
    let count = 0;
    while (pos < n && line <= toLine) {
      if (this.stopAt && this.stopAt(pos, line, this.st)) break;
      if (this.checkpointEvery > 0 && count % this.checkpointEvery === 0) {
        this.checks.push({ line, offset: pos, state: cloneState(this.st) });
      }
      count++;
      this.line = line;
      const g = this.gather(pos);
      this.logical();
      pos = g.next;
      line += g.nl;
    }
    return {
      tokens: this.toks,
      partial: this.coarse,
      fromLine: from,
      toLine: line - 1,
      end: cloneState(this.st),
      checkpoints: this.checks,
      endOffset: pos,
    };
  }

  // ---- reading one logical line

  private gather(pos: number): { next: number; nl: number } {
    const src = this.src;
    const n = src.length;
    this.segs = [];
    this.cm = [];
    this.ct = [];
    this.cmOpen = false;
    let inBlock = false;
    let noBlock = false;
    let first = true;
    let nl = 0;
    const wlen = { v: 0 };
    let i = pos;
    for (;;) {
      let le = n;
      let hasNL = false;
      const k = src.indexOf("\n", i);
      if (k >= 0) {
        le = k;
        hasNL = true;
      }
      nl++;
      let p = i;
      if (!first && !inBlock) {
        while (p < le) {
          const c = src.charCodeAt(p);
          if (c === 32 || c === 9 || c === 13 || c === 12 || c === 11) p++;
          else break;
        }
      }
      if (this.plain) noBlock = true;
      if (!inBlock && !noBlock) {
        const e = this.fEsc.find(src, p);
        if (e >= 0 && e < le) noBlock = true;
      }
      let cs = p;
      while (p < le) {
        if (inBlock) {
          const e = this.fClose.find(src, p);
          if (e < 0 || e >= le) {
            this.cm.push({ a: cs, b: le });
            p = le;
            break;
          }
          this.cm.push({ a: cs, b: e + 3 });
          p = e + 3;
          inBlock = false;
          continue;
        }
        let j = -1;
        if (!noBlock) {
          const o = this.fOpen.find(src, p);
          if (o >= 0 && o < le) j = o - p;
        }
        if (j < 0) {
          this.addSeg(p, le, wlen);
          p = le;
          break;
        }
        this.addSeg(p, p + j, wlen);
        cs = p + j;
        p = cs + 1;
        inBlock = true;
      }
      if (
        inBlock &&
        p >= le &&
        this.cm.length > 0 &&
        this.cm[this.cm.length - 1].b === le &&
        cs > le
      )
        cs = le;
      if (inBlock) {
        if (!hasNL) {
          this.cmOpen = true;
          return { next: n, nl };
        }
        if (this.cm.length === 0 || this.cm[this.cm.length - 1].b !== le)
          this.cm.push({ a: cs, b: le });
        i = le + 1;
        first = false;
        if (i >= n) {
          this.cmOpen = true;
          return { next: n, nl };
        }
        continue;
      }
      if (!this.plain && hasNL && le > i && src.charCodeAt(le - 1) === 92) {
        const sl = this.segs.length;
        if (sl > 0 && this.segs[sl - 1].f0 + this.segs[sl - 1].n === le) {
          this.segs[sl - 1].n--;
          wlen.v--;
        }
        this.ct.push({ a: le - 1, b: le });
        i = le + 1;
        first = false;
        if (i >= n) return { next: n, nl };
        continue;
      }
      if (hasNL) return { next: le + 1, nl };
      return { next: n, nl };
    }
  }

  private addSeg(a: number, b: number, wlen: { v: number }): void {
    if (b <= a) return;
    const k = this.segs.length;
    if (k > 0 && this.segs[k - 1].f0 + this.segs[k - 1].n === a)
      this.segs[k - 1].n += b - a;
    else this.segs.push({ w0: wlen.v, f0: a, n: b - a });
    wlen.v += b - a;
  }

  // ---- tokens out

  private top(): Frame {
    return this.st.stack[this.st.stack.length - 1];
  }
  private depth(): number {
    return Math.min(this.st.stack.length - 1, 255);
  }
  private put(
    c: number,
    a: number,
    b: number,
    fl: number,
    depth: number,
    ref: number,
  ): void {
    if (b <= a) return;
    this.toks.push({ s: a, e: b, c, f: fl | this.baseFlags, d: depth, r: ref });
  }
  private addW(
    c: number,
    a: number,
    b: number,
    fl: number,
    depth: number,
    ref: number,
  ): void {
    if (b <= a) return;
    if (this.single) {
      this.put(c, this.wbase + a, this.wbase + b, fl, depth, ref);
      return;
    }
    for (const s of this.segs) {
      const sa = s.w0;
      const sb = s.w0 + s.n;
      if (sb <= a) continue;
      if (sa >= b) break;
      const x = Math.max(a, sa);
      const y = Math.min(b, sb);
      this.put(c, s.f0 + (x - sa), s.f0 + (y - sa), fl, depth, ref);
    }
  }
  private add(c: number, a: number, b: number, fl = 0): void {
    this.addW(c, a, b, fl, this.depth(), -1);
  }
  private addM(c: number, a: number, b: number, fl = 0): void {
    if (this.top().flags & FF.Lazy) fl |= F.Lazy;
    this.addW(c, a, b, fl, this.depth(), -1);
  }
  private fileOff(wpos: number): number {
    if (this.single) return this.wbase + wpos;
    for (const s of this.segs) if (wpos < s.w0 + s.n) return s.f0 + wpos - s.w0;
    return -1;
  }

  // ---- the logical line

  private logical(): void {
    switch (this.segs.length) {
      case 0:
        this.w = "";
        this.single = true;
        this.wbase = 0;
        break;
      case 1: {
        const s = this.segs[0];
        this.w = this.src.slice(s.f0, s.f0 + s.n);
        this.single = true;
        this.wbase = s.f0;
        break;
      }
      default: {
        let w = "";
        for (const s of this.segs) w += this.src.slice(s.f0, s.f0 + s.n);
        this.w = w;
        this.single = false;
      }
    }
    const k0 = this.toks.length;
    this.baseFlags = 0;
    for (const c of this.cm) this.put(C.CommentBlock, c.a, c.b, 0, 0, -1);
    if (this.cmOpen && this.toks.length > k0)
      this.toks[this.toks.length - 1].f |= F.Broken;
    for (const c of this.ct) this.put(C.Continuation, c.a, c.b, 0, 0, -1);
    const hadCmt = this.cm.length > 0;
    this.baseFlags = 0;
    this.classify(hadCmt);
    if (this.baseFlags & F.Off) this.fillOff(k0);
    this.baseFlags = 0;
    // sort the line's tokens (they come in a few runs)
    const t = this.toks;
    for (let i = k0 + 1; i < t.length; i++) {
      const x = t[i];
      let j = i;
      while (j > k0 && t[j - 1].s > x.s) {
        t[j] = t[j - 1];
        j--;
      }
      t[j] = x;
    }
  }

  private writing(): boolean {
    return (this.st.ifs[this.st.ifs.length - 1] & 1) !== 0;
  }

  private classify(_hadCmt: boolean): void {
    void _hadCmt;
    const w = this.w;
    const st = this.st;
    if (this.plain) {
      if (!allWS(w)) {
        this.baseFlags = 0;
        if (st.pending === 0 || st.stack.length <= 1) {
          st.pending = 1;
          this.newCommand();
        }
        this.command(w);
      }
      return;
    }
    const i = skipWS(w, 0);
    let isDirectiveLine = true;
    if (st.inText) {
      let isEnd = false;
      if (i < w.length && w[i] === "#") {
        let j = i + 1;
        if (!st.strict) j = skipWS(w, j);
        let k = j;
        while (k < w.length && isWordCode(w.charCodeAt(k))) k++;
        if (w.slice(j, k) === "endtext") isEnd = true;
      }
      if (!isEnd) {
        if (!allWS(w)) this.add(C.String, i, trimEnd(w));
        isDirectiveLine = false;
      }
    }
    if (!isDirectiveLine) return;
    if (i < w.length && w[i] === "#") {
      let j = i + 1;
      if (!st.strict) j = skipWS(w, j);
      let k = j;
      while (k < w.length && isWordCode(w.charCodeAt(k))) k++;
      const kw = keywordOf(w.slice(j, k), st.tier1);
      if (kw !== "" && k > j) {
        this.directive(kw, i, k);
        return;
      }
    }
    const skipped = !this.writing();
    this.baseFlags = 0;
    if (skipped && this.opts.withOff) this.baseFlags = F.Off;
    this.applyOffRanges();
    // handleHashComments
    let hs = 0;
    if (!st.strict)
      while (hs < w.length && (w[hs] === " " || w[hs] === "\t")) hs++;
    if (
      hs < w.length &&
      w[hs] === "#" &&
      (st.strict || !(hs + 1 < w.length && isDigitc(w.charCodeAt(hs + 1))))
    ) {
      const fl = !st.strict && hs > 0 ? F.Dropped : 0;
      this.add(C.CommentHash, hs, w.length, fl);
      return;
    }
    if (skipped && this.opts.withOff) {
      this.offLine();
      return;
    }
    if (w.length === 0 || (w.length === 1 && w[0] === "\n")) return;
    if (w === "-") {
      st.advance = true;
      this.add(C.Operator, 0, 1);
      return;
    }
    if (isWSc(w.charCodeAt(0)) || (st.strict && !st.advance)) {
      if (allWS(w)) return;
      if (st.pending === 0) {
        st.pending = 1;
        this.newCommand();
        this.command(w);
        return;
      }
      if (st.pending === 2) {
        this.add(C.CommentAt, skipWS(w, 0), trimEnd(w));
        return;
      }
      this.command(w);
      return;
    }
    st.pending = 1;
    st.advance = false;
    if (w.length >= 2 && w[0] === "@" && w[1] === "@") {
      st.pending = 2;
      let e = w.length;
      while (e > 0 && w.charCodeAt(e - 1) === 13) e--;
      this.add(C.CommentAt, 0, e);
      return;
    }
    this.newCommand();
    this.command(w);
  }

  private applyOffRanges(): void {
    const off = this.opts.off;
    if (!off) return;
    for (const r of off) {
      if (this.line >= r.from && this.line <= r.to) {
        this.baseFlags |= F.Off;
        return;
      }
    }
  }

  private offLine(): void {
    this.scratchBegin(false);
    this.command(this.w);
    this.scratchEnd();
  }

  private newCommand(): void {
    if (this.st.region === 1 || this.dialect === "lisp") return;
    this.st.stack = [newBase()];
  }

  private scratchBegin(body: boolean): void {
    this.saved.push(this.st.stack.map((f) => ({ ...f })));
    const b = newBase();
    if (body) {
      b.flags &= ~FF.Act;
      b.phase = PH.Text;
    }
    this.st.stack = [b];
  }
  private scratchEnd(): void {
    this.st.stack = this.saved.pop() as Frame[];
  }

  private command(w: string): void {
    if (this.coarse) return;
    if (this.st.region === 2) return;
    if (this.dialect === "umpp") return;
    if (this.st.region === 1 || this.dialect === "lisp") {
      this.lexLisp(w);
      return;
    }
    const i = skipWS(w, 0);
    if (i < w.length && w[i] === "\\") {
      if (w.startsWith("\\COBRALAUNCH_USER:", i)) {
        this.marker(i, "\\COBRALAUNCH_USER:".length);
        return;
      }
      if (w.startsWith("\\GMPP:", i)) {
        this.marker(i, "\\GMPP:".length);
        return;
      }
    }
    this.lexRange(w, 0);
  }

  private marker(i: number, n: number): void {
    const w = this.w;
    this.add(C.Marker, i, i + n);
    const a = skipWS(w, i + n);
    const e = trimEnd(w);
    if (e > a) this.add(C.MarkerArg, a, e);
  }

  // ---- directives

  private directive(kw: string, hash: number, kwEnd: number): void {
    const w = this.w;
    const st = this.st;
    const end = w.length;
    const argS = skipWS(w.slice(0, end), kwEnd);
    const outer = st.ifs.length - 1;
    let skipped = !this.writing();
    let run = false;
    const evalOn = !!this.opts.withOff;
    const arg = w.slice(argS, end);
    if (isIf(kw)) {
      const prev = st.ifs[outer];
      st.ifs.push(prev & 1 ? 1 : 2);
      const lvl = st.ifs.length - 1;
      if ((st.ifs[lvl] & 2) === 0) {
        st.ifs[lvl] = !evalOn || this.evalCond(kw, arg) ? 3 : 0;
      } else st.ifs[lvl] = 2;
      if (!evalOn && (st.ifs[lvl] & 1) === 0) st.ifs[lvl] = 3;
    } else if ((isElse(kw) || kw === "endif") && st.ifs.length <= 1) {
      skipped = true;
    } else if (isElse(kw) || kw === "endif") {
      skipped = (st.ifs[outer - 1] & 1) === 0;
      const lvl = outer;
      if (kw === "endif") st.ifs.length = lvl;
      else if ((st.ifs[lvl] & 2) === 0) {
        st.ifs[lvl] = !evalOn || this.evalCond(kw, arg) ? 3 : 0;
      } else st.ifs[lvl] = 2;
    } else if (st.ifs[outer] & 1) {
      skipped = false;
      run = true;
    } else {
      skipped = true;
    }
    this.baseFlags = 0;
    if (skipped && evalOn) this.baseFlags = F.Off;
    this.applyOffRanges();
    let cls = C.Directive;
    if (isIf(kw) || isElse(kw) || kw === "endif") cls = C.DirectiveCond;
    else if (kw === "pragma") cls = C.Directive;
    else if (!STD_KEYWORDS.has(kw)) cls = C.DirectiveGmpp;
    this.add(cls, hash, kwEnd);
    let tail = trimEnd(w);
    if (tail < argS) tail = argS;
    switch (kw) {
      case "define":
        this.defineTokens(argS, tail, run);
        break;
      case "undef": {
        const e = argS + wordEnd(w.slice(argS));
        if (e > argS) {
          this.macroRef(argS, e, false);
          if (run) {
            const name = w.slice(argS, e);
            if (st.strict && name === "USE_ADAMS_UNFORMAT") st.strict = false;
            this.undef(name);
          }
        }
        break;
      }
      case "ifdef":
      case "ifndef": {
        const e = argS + wordEnd(w.slice(argS));
        if (e > argS) this.macroRef(argS, e, false);
        this.trailComment(e, tail);
        break;
      }
      case "if":
      case "elif":
        this.condTokens(argS, tail);
        break;
      case "else":
      case "endif":
        this.trailComment(argS, tail);
        break;
      case "include":
        this.includeTokens(argS, tail);
        break;
      case "pragma":
        this.pragmaTokens(argS, tail, run);
        break;
      case "error":
      case "warning":
      case "echo":
        if (tail > argS) this.add(C.String, argS, tail);
        if (kw === "warning" && run) st.pending = 0;
        break;
      case "comment":
        if (tail > argS) this.add(C.CommentHash, argS, tail);
        break;
      default:
        this.gmppTokens(kw, argS, tail, run);
    }
  }

  private trailComment(a: number, b: number): void {
    a = skipWS(this.w.slice(0, b), a);
    if (b > a) this.add(C.CommentHash, a, b);
  }

  private macroRef(a: number, b: number, flagUnknown: boolean): void {
    const name = this.w.slice(a, b);
    let fl = 0;
    let ref = -1;
    const d = this.defs.get(name);
    if (d) ref = d.off;
    else if (flagUnknown && this.opts.closedDefines && !builtinMacro(name))
      fl = F.Unknown;
    if (this.opts.deprecated?.has(name)) fl |= F.Deprecated;
    this.addW(C.MacroUse, a, b, fl, this.depth(), ref);
  }

  private setDef(
    name: string,
    value: string,
    params: boolean,
    off: number,
  ): void {
    this.defs.set(name, { value, params, off });
    this.st.defs.push({ name, value, params, undef: false, off });
  }
  private undef(name: string): void {
    this.defs.delete(name);
    this.st.defs.push({ name, value: "", params: false, undef: true, off: -1 });
  }

  private defineTokens(argS: number, tail: number, run: boolean): void {
    const w = this.w;
    if (argS >= tail) return;
    const e = argS + wordEnd(w, argS, tail) - argS;
    const name = w.slice(argS, e);
    const paren = name.indexOf("(");
    if (paren < 0) {
      this.addW(C.MacroDef, argS, e, 0, this.depth(), -1);
      const bodyS = skipSpaceTab(w, e);
      let body = "";
      if (bodyS < tail) {
        body = w.slice(bodyS, tail);
        if (body === "0") body = "";
      }
      if (run) {
        if (name === "USE_ADAMS_UNFORMAT")
          this.st.strict = body === "" || perlNum(body) !== 0;
        this.setDef(name, body, false, this.fileOff(argS));
      }
      this.params = [];
      this.bodyTokens(bodyS, tail);
      return;
    }
    // function-like: name( p1, p2 ) body
    const ne = argS + paren;
    this.addW(C.MacroDef, argS, ne, 0, this.depth(), -1);
    let i = ne;
    this.params = [];
    let closed = false;
    while (i < tail && !closed) {
      const c = w[i];
      if (c === "(") {
        this.addW(C.Paren, i, i + 1, 0, 0, -1);
        i++;
      } else if (c === ")") {
        this.addW(C.Paren, i, i + 1, 0, 0, -1);
        i++;
        closed = true;
      } else if (c === ",") {
        this.addW(C.Comma, i, i + 1, 0, 0, -1);
        i++;
      } else if (isWSc(w.charCodeAt(i))) i++;
      else {
        let j = i;
        while (
          j < tail &&
          !isWSc(w.charCodeAt(j)) &&
          w[j] !== "," &&
          w[j] !== "(" &&
          w[j] !== ")"
        )
          j++;
        this.addW(C.MacroParam, i, j, 0, 0, -1);
        this.params.push(w.slice(i, j));
        i = j;
      }
    }
    const bodyS = skipSpaceTab(w, i);
    if (run) {
      const body = bodyS < tail ? w.slice(bodyS, tail) : "";
      this.setDef(w.slice(argS, ne), body, true, this.fileOff(argS));
    }
    this.bodyTokens(bodyS, tail);
    this.params = [];
  }

  private bodyTokens(a: number, b: number): void {
    if (
      b <= a ||
      this.coarse ||
      this.dialect === "umpp" ||
      this.st.region !== 0
    )
      return;
    this.scratchBegin(true);
    if (a < this.w.length && (this.w[a] === "@" || this.w[a] === "&")) {
      const f = this.top();
      f.flags |= FF.Act;
      f.phase = PH.Head;
    }
    this.lexRange(this.w.slice(0, b), a);
    this.scratchEnd();
  }

  private includeTokens(a: number, b: number): void {
    if (b <= a) return;
    const w = this.w;
    let e = b;
    switch (w[a]) {
      case '"': {
        const k = w.indexOf('"', a + 1);
        if (k >= 0 && k < b) e = k + 1;
        break;
      }
      case "<": {
        const k = w.indexOf(">", a + 1);
        if (k >= 0 && k < b) e = k + 1;
        break;
      }
      default:
        e = a + wordEnd(w, a, b) - a;
    }
    this.add(C.IncludePath, a, e);
    this.trailComment(e, b);
  }

  private pragmaTokens(a: number, b: number, run: boolean): void {
    const w = this.w;
    if (b <= a) return;
    const pr = parseGmppPragma(w.slice(a, b));
    if (pr && w.startsWith("gmpp", a)) {
      this.add(C.Pragma, a, a + 4);
      const ws = skipSpaceTab(w, a + 4);
      let we = ws;
      while (we < b && w[we] !== " " && w[we] !== "\t") we++;
      let fl = 0;
      if (pr.unknown) fl |= F.Unknown;
      if (pr.err !== "") fl |= F.Broken;
      this.add(C.PragmaWord, ws, we, fl);
      this.pragmaArgs(pr.word, we, b);
      if (run && pr.err === "" && !pr.unknown) {
        switch (pr.word) {
          case "begin":
            this.st.region = pr.args === "lisp" ? 1 : 2;
            this.st.stack = [newBase()];
            this.st.pending = 0;
            break;
          case "end":
            this.st.region = 0;
            this.st.stack = [newBase()];
            this.st.pending = 0;
            break;
          case "require":
            if (pr.args === "1") this.st.tier1 = true;
        }
      }
      return;
    }
    if (
      w.startsWith("filepp", a) &&
      a + 6 <= b &&
      (b - a === 6 || !isWordCode(w.charCodeAt(a + 6)))
    ) {
      this.add(C.Pragma, a, a + 6);
      const fs = skipSpaceTab(w, a + 6);
      let fe = fs;
      while (fe < b && isWordCode(w.charCodeAt(fe))) fe++;
      if (fe > fs) {
        this.add(C.PragmaWord, fs, fe);
        const rs = skipSpaceTab(w, fe);
        if (rs < b) this.add(C.PragmaArg, rs, b);
        if (run) {
          switch (w.slice(fs, fe)) {
            case "Define":
              if (rs < b) {
                const e = rs + wordEnd(w, rs, b) - rs;
                this.setDef(w.slice(rs, e), "", false, this.fileOff(rs));
              }
              break;
            case "Warning":
            case "FlushOutput":
              this.st.pending = 0;
          }
        }
      }
      return;
    }
    this.add(C.PragmaArg, a, b);
  }

  private pragmaArgs(word: string, a: number, b: number): void {
    const w = this.w;
    let i = a;
    while (i < b) {
      const c = w[i];
      if (c === " " || c === "\t") i++;
      else if (c === '"') {
        let j = i + 1;
        while (j < b && w[j] !== '"') {
          if (w[j] === "\\" && j + 1 < b) j++;
          j++;
        }
        if (j < b) j++;
        this.add(C.String, i, j);
        i = j;
      } else {
        let j = i;
        while (j < b && w[j] !== " " && w[j] !== "\t") j++;
        this.add(word === "renamed-from" ? C.AttrName : C.PragmaArg, i, j);
        i = j;
      }
    }
  }

  private gmppTokens(kw: string, a: number, b: number, run: boolean): void {
    const w = this.w;
    if (kw === "text" && run) this.st.inText = true;
    else if (kw === "endtext" && run) this.st.inText = false;
    if (b <= a) return;
    switch (kw) {
      case "text":
        this.add(C.String, a, b);
        break;
      case "endtext":
        break;
      case "check":
      case "test":
      case "prefix":
        this.bodyTokens(a, b);
        break;
      case "create": {
        const e = a + wordEnd(w, a, b) - a;
        this.addW(C.MacroDef, a, e, 0, this.depth(), -1);
        const r = skipWS(w.slice(0, b), e);
        if (r < b) this.add(C.PragmaArg, r, b);
        break;
      }
      case "needs":
      case "after":
        this.add(C.IncludePath, a, b);
        break;
      case "as":
        this.add(C.MarkerArg, a, b);
        break;
      case "obj": {
        const e = a + wordEnd(w, a, b) - a;
        this.add(C.Object, a, e);
        this.trailComment(e, b);
        break;
      }
      default:
        this.add(C.String, a, b);
    }
  }

  // ---- conditions

  private expandIdents(src: string): string {
    let out = "";
    let last = 0;
    for (let i = 0; i < src.length;) {
      if (!isIdentStart(src.charCodeAt(i))) {
        i++;
        continue;
      }
      let j = i + 1;
      while (j < src.length && isWordCode(src.charCodeAt(j))) j++;
      const v = this.defs.get(src.slice(i, j));
      if (v) {
        out += src.slice(last, i) + v.value;
        last = j;
      }
      i = j;
    }
    if (last === 0) return src;
    return out + src.slice(last);
  }

  private evalCond(kw: string, arg: string): boolean {
    switch (kw) {
      case "else":
        return true;
      case "ifdef":
        return this.defs.has(arg.slice(0, wordEnd(arg)));
      case "ifndef":
        return !this.defs.has(arg.slice(0, wordEnd(arg)));
    }
    let expr = arg;
    if (expr.includes("defined")) {
      let indefined = false;
      const parts = splitCaptured(expr);
      for (let k = 0; k < parts.length; k++) {
        const e = parts[k];
        if (indefined) {
          if (e !== "" && e !== "0" && !hasSep(e)) {
            parts[k] = this.defs.has(e) ? "1" : "0";
            indefined = false;
          }
        } else if (e === "defined") {
          parts[k] = "";
          indefined = true;
        }
      }
      expr = parts.join("");
    }
    for (let round = 0; round < 10; round++) {
      const before = expr;
      expr = this.expandIdents(expr);
      if (expr === before) break;
    }
    const v = evalCondition(expr);
    return v === undefined ? true : v;
  }

  private condTokens(a: number, b: number): void {
    const w = this.w;
    let i = a;
    let afterDefined = 0;
    const OPCH = "=!<>&|+-*/%^~?:";
    while (i < b) {
      const c = w.charCodeAt(i);
      if (isWSc(c)) i++;
      else if (isIdentStart(c)) {
        let j = i + 1;
        while (j < b && isWordCode(w.charCodeAt(j))) j++;
        if (w.slice(i, j) === "defined") {
          this.add(C.Operator, i, j);
          afterDefined = 1;
        } else {
          this.macroRef(i, j, afterDefined === 0);
          if (afterDefined === 1) afterDefined = 0;
        }
        i = j;
      } else if (isDigitc(c)) {
        let j = i + 1;
        while (j < b && (isWordCode(w.charCodeAt(j)) || w[j] === ".")) j++;
        this.add(C.Number, i, j);
        i = j;
      } else if (c === 34 || c === 39) {
        let j = i + 1;
        while (j < b && w.charCodeAt(j) !== c) {
          if (w[j] === "\\" && j + 1 < b) j++;
          j++;
        }
        if (j < b) j++;
        this.add(C.String, i, j);
        i = j;
      } else if (c === 40 || c === 41) {
        this.add(C.Paren, i, i + 1);
        if (c === 41) afterDefined = 0;
        i++;
      } else {
        let j = i + runeLen(w.slice(0, b), i);
        while (
          j < b &&
          c < 0x80 &&
          OPCH.indexOf(w[j]) >= 0 &&
          OPCH.indexOf(w[i]) >= 0
        )
          j++;
        this.add(C.Operator, i, j);
        i = j;
      }
    }
  }

  private fillOff(k0: number): void {
    const w = this.w;
    const cover = this.toks.slice(k0);
    for (const s of this.segs) {
      const a = s.w0;
      const b = s.w0 + s.n;
      let i = a;
      while (i < b) {
        while (i < b && isWSc(w.charCodeAt(i))) i++;
        if (i >= b) break;
        let j = i;
        while (j < b && !isWSc(w.charCodeAt(j))) j++;
        this.gapPieces(cover, s.f0 + (i - a), s.f0 + (j - a));
        i = j;
      }
    }
  }

  private gapPieces(cover: Tok[], a: number, b: number): void {
    while (a < b) {
      let best = -1;
      let bt: Tok | null = null;
      for (const t of cover) {
        if (t.e <= a || t.s >= b) continue;
        if (best < 0 || t.s < best) {
          best = t.s;
          bt = t;
        }
      }
      if (bt === null) {
        this.put(C.Text, a, b, 0, 0, -1);
        return;
      }
      if (bt.s > a) this.put(C.Text, a, bt.s, 0, 0, -1);
      a = bt.e;
    }
  }

  // ---- the MUSH layer

  private push(f: Frame): void {
    if (this.st.stack.length >= 200) return;
    this.st.stack.push(f);
  }

  private closeTo(i: number, kinds: number[], cls: number): void {
    const st = this.st.stack;
    for (let k = st.length - 1; k > 0; k--) {
      if (kinds.includes(st[k].kind)) {
        st.length = k;
        this.addW(cls, i, i + 1, 0, this.depth(), -1);
        return;
      }
      if (
        cls === C.Paren &&
        (st[k].kind === K.Bracket || st[k].kind === K.Brace)
      )
        break;
    }
    this.addM(cls, i, i + 1, F.Broken);
  }

  private setArgState(fr: Frame): void {
    const f: FnInfo | undefined = fr.fn > 0 ? FUNCS[fr.fn - 1] : undefined;
    fr.role = R.None;
    let lazy = false;
    const k = this.st.stack.length;
    if (k >= 2 && this.st.stack[k - 2].flags & FF.Lazy) lazy = true;
    if (f) {
      fr.role = roleOfKind(kindAt(f, fr.arg));
      if (f.color && fr.arg === 0) fr.role = R.Color;
      if (f.lazyFrom >= 0 && fr.arg >= f.lazyFrom) lazy = true;
    }
    if (lazy) fr.flags |= FF.Lazy;
    else fr.flags &= ~FF.Lazy;
    fr.flags |= FF.First;
  }

  private lexRange(w: string, i: number): void {
    const n = w.length;
    while (i < n) {
      const fr = this.top();
      const c = w.charCodeAt(i);
      if (c === 32 || c === 9 || c === 13 || c === 10) {
        i++;
        continue;
      }
      if (fr.flags & FF.Act) {
        i = this.head(w, i);
        continue;
      }
      const first = (fr.flags & FF.First) !== 0;
      fr.flags &= ~FF.First;
      const role = fr.role;
      let dyn = 0;
      if (role !== R.None) {
        if (c === 37 || c === 91) dyn = F.Dynamic;
        if (specialRun(c) || !(role === R.Flag && fr.cmd & CD.Set))
          fr.role = R.None;
      }
      const lockMode = fr.phase === PH.Lock;
      switch (c) {
        case 37: {
          // %
          const [cls, k] = subst(w, i);
          if (cls === C.None) {
            i += k;
            continue;
          }
          this.addM(cls, i, i + k, dyn);
          i += k;
          if (role === R.ObjAttr && i < n && w[i] === "/")
            this.top().role = R.Slash;
          break;
        }
        case 92: {
          // backslash
          let k = 1 + runeLen(w, Math.min(i + 1, n - 1));
          if (i + 1 >= n) k = 1;
          this.addM(C.Escape, i, i + k, 0);
          i += k;
          break;
        }
        case 91:
          this.addM(C.Bracket, i, i + 1, dyn);
          this.push(newFrame(K.Bracket, PH.Text, this.top().flags & FF.Lazy));
          i++;
          break;
        case 93:
          this.closeTo(i, [K.Bracket], C.Bracket);
          i++;
          break;
        case 123:
          this.addM(C.Brace, i, i + 1, 0);
          this.push(newFrame(K.Brace, PH.Text, FF.Lazy));
          i++;
          break;
        case 125:
          this.closeTo(i, [K.Brace], C.Brace);
          i++;
          break;
        case 40:
          this.addM(C.Paren, i, i + 1, 0);
          this.push(newFrame(K.Paren, PH.Text, fr.flags & FF.Lazy));
          i++;
          break;
        case 41:
          this.closeTo(i, [K.Paren, K.Call], C.Paren);
          i++;
          break;
        case 44:
          if (fr.kind === K.Call) {
            fr.arg++;
            this.setArgState(fr);
            this.addW(C.Comma, i, i + 1, 0, this.depth() - 1, -1);
          } else if (fr.flags & FF.Arms) {
            fr.arm++;
            if (fr.arm % 2 === 1) {
              fr.flags |= FF.Act;
              fr.phase = PH.Head;
            } else {
              if (fr.arm >= 2 && this.looksLikeAction(w, i + 1))
                fr.flags |= FF.Act;
              else fr.flags &= ~FF.Act;
              fr.phase = PH.Val;
              if (fr.flags & FF.Act) fr.phase = PH.Head;
            }
            this.addM(C.Comma, i, i + 1, 0);
          }
          i++;
          break;
        case 59:
          if (
            fr.flags & FF.Cmds &&
            !(fr.phase === PH.Val && fr.cmd & CD.AttrSet)
          ) {
            this.addM(C.Semicolon, i, i + 1, 0);
            fr.flags |= FF.Act;
            fr.flags &= ~FF.Arms;
            fr.phase = PH.Head;
            fr.cmd = 0;
            fr.role = R.None;
          }
          i++;
          break;
        case 61:
          if (fr.flags & FF.Cmds && fr.phase === PH.Obj) {
            this.addM(C.Equals, i, i + 1, 0);
            fr.role = R.None;
            fr.phase = PH.Val;
            fr.flags |= FF.First;
            if (fr.cmd & CD.Act) {
              fr.flags |= FF.Act;
              fr.phase = PH.Head;
            } else if (fr.cmd & CD.Arms) {
              fr.flags |= FF.Arms;
              fr.arm = 0;
            } else if (fr.cmd & CD.Lock) fr.phase = PH.Lock;
            else if (fr.cmd & CD.Set) fr.role = R.Flag;
          }
          i++;
          break;
        case 35: {
          // #
          const k = dbrefLen(w, i);
          if (k > 0) {
            if (role === R.None && !lockMode) {
              this.addM(C.Object, i, i + k, 0);
              i += k;
              continue;
            }
          } else if (
            i + 1 < n &&
            (w[i + 1] === "#" ||
              w[i + 1] === "@" ||
              w[i + 1] === "$" ||
              w[i + 1] === "+")
          ) {
            this.addM(C.SubIter, i, i + 2, 0);
            i += 2;
            continue;
          }
          i = this.word(w, i, role, first, lockMode);
          break;
        }
        case 36:
        case 94:
          if (first && fr.phase === PH.Val && fr.cmd & CD.AttrSet) {
            i = this.pattern(w, i);
            continue;
          }
          i = this.word(w, i, role, first, lockMode);
          break;
        case 64:
          if (
            first &&
            fr.phase === PH.Val &&
            fr.cmd & CD.AttrSet &&
            i + 1 < n &&
            isLetterc(w.charCodeAt(i + 1))
          ) {
            fr.flags |= FF.Act;
            fr.phase = PH.Head;
            continue;
          }
          i = this.word(w, i, role, first, lockMode);
          break;
        default:
          if (lockMode && (c === 38 || c === 124 || c === 33)) {
            this.addM(C.Operator, i, i + 1, 0);
            i++;
            continue;
          }
          i = this.word(w, i, role, first, lockMode);
      }
    }
  }

  private head(w: string, i: number): number {
    const n = w.length;
    let fr = this.top();
    const c = w[i];
    if (c === ";") {
      this.addM(C.Semicolon, i, i + 1, 0);
      return i + 1;
    }
    if (c === "{") {
      fr.flags &= ~FF.Act;
      fr.phase = PH.Text;
      this.addM(C.Brace, i, i + 1, 0);
      this.push(newFrame(K.Brace, PH.Head, FF.Lazy | FF.Cmds | FF.Act));
      return i + 1;
    }
    if (c === "&") return this.attrSet(w, i);
    if (c === '"' || c === ":") {
      fr.flags &= ~FF.Act;
      fr.phase = PH.Text;
      fr.cmd = CD.Text;
      this.addM(C.Command, i, i + 1, 0);
      return i + 1;
    }
    let j = i;
    while (j < n && !isHeadStop(w.charCodeAt(j))) j++;
    const c0 = w.charCodeAt(i);
    if (j === i || isDigitc(c0) || c === "#" || c === "$" || c === "^") {
      fr.flags &= ~FF.Act;
      fr.phase = PH.Text;
      return i;
    }
    const name = w.slice(i, j);
    if (name === "@@") {
      let e = n;
      const k = w.indexOf(";", j);
      if (k >= 0) e = k;
      this.addM(C.CommentAt, i, e, 0);
      fr.flags &= ~FF.Act;
      fr.phase = PH.Text;
      return e;
    }
    const idx = cmdLookup(name);
    let fl = 0;
    let canon = "";
    if (idx < 0) fl = F.Unknown;
    else canon = COMMAND_NAMES[idx];
    if (this.top().flags & FF.Lazy) fl |= F.Lazy;
    this.addW(C.Command, i, j, fl, this.depth(), idx);
    i = j;
    while (
      i + 1 < n &&
      w[i] === "/" &&
      (isLetterc(w.charCodeAt(i + 1)) || w[i + 1] === "_")
    ) {
      let k = i + 1;
      while (
        k < n &&
        (isLetterc(w.charCodeAt(k)) ||
          isDigitc(w.charCodeAt(k)) ||
          w[k] === "_" ||
          w[k] === "|")
      )
        k++;
      this.addM(C.CommandSwitch, i, k, 0);
      i = k;
    }
    fr = this.top();
    fr.flags &= ~FF.Act;
    const d = shapeOf(canon);
    fr.cmd = d;
    if (d & CD.Text) fr.phase = PH.Text;
    else {
      fr.phase = PH.Obj;
      if (d & CD.Obj) {
        fr.role = R.ObjAttr;
        fr.flags |= FF.First;
      }
    }
    return i;
  }

  private attrSet(w: string, i: number): number {
    const n = w.length;
    this.addM(C.Command, i, i + 1, 0);
    i++;
    let j = i;
    while (j < n && !isWSc(w.charCodeAt(j)) && w[j] !== "=") j++;
    if (j > i) {
      const s = w.slice(i, j);
      this.addM(
        C.AttrName,
        i,
        j,
        s.includes("%") || s.includes("[") ? F.Dynamic : 0,
      );
    }
    i = skipSpaceTab(w, j);
    let k = i;
    while (k < n && w[k] !== "=") k++;
    let e = k;
    while (e > i && isWSc(w.charCodeAt(e - 1))) e--;
    if (e > i) this.objWord(w, i, e, 0);
    if (k < n) {
      this.addM(C.Equals, k, k + 1, 0);
      k++;
    }
    const fr = this.top();
    fr.cmd = CD.AttrSet;
    fr.phase = PH.Val;
    fr.flags &= ~FF.Act;
    fr.flags |= FF.First;
    fr.role = R.None;
    return k;
  }

  private objWord(w: string, a: number, b: number, fl: number): void {
    const d = this.defs.get(w.slice(a, b));
    if (d) {
      this.addW(C.MacroUse, a, b, fl, this.depth(), d.off);
      return;
    }
    const s = w.slice(a, b);
    if (s.includes("%") || s.includes("[")) fl |= F.Dynamic;
    this.addM(C.Object, a, b, fl);
  }

  private pattern(w: string, i: number): number {
    const n = w.length;
    this.addM(C.Trigger, i, i + 1, 0);
    let j = i + 1;
    while (j < n && w[j] !== ":") {
      if (w[j] === "\\" && j + 1 < n) j++;
      j++;
    }
    if (j > n) j = n;
    let k = i + 1;
    while (k < j) {
      if (w[k] === "*" || w[k] === "?") {
        this.addM(C.Wildcard, k, k + 1, 0);
        k++;
        continue;
      }
      let e = k;
      while (e < j && w[e] !== "*" && w[e] !== "?") e++;
      this.addM(C.Pattern, k, e, 0);
      k = e;
    }
    const fr = this.top();
    if (j < n) {
      this.addM(C.Trigger, j, j + 1, 0);
      fr.flags |= FF.Act;
      fr.phase = PH.Head;
      fr.cmd = 0;
      return j + 1;
    }
    return n;
  }

  private word(
    w: string,
    i: number,
    role: number,
    _first: boolean,
    lock: boolean,
  ): number {
    void _first;
    const n = w.length;
    let j = i;
    const c0 = w[i];
    if (
      c0 === "#" ||
      c0 === "$" ||
      c0 === "^" ||
      c0 === "@" ||
      c0 === "&" ||
      c0 === "|" ||
      c0 === "!"
    )
      j++;
    while (j < n && !specialRun(w.charCodeAt(j))) {
      if (lock && (w[j] === "&" || w[j] === "|" || w[j] === "!")) break;
      j++;
    }
    if (j === i) j = i + 1;
    if (j < n && w[j] === "(" && !lock) {
      const k = this.call(w, i, j);
      if (k > 0) return k;
    }
    const run = w.slice(i, j);
    if (lock) {
      this.lockWord(w, i, j);
      return j;
    } else if (role === R.Slash) {
      if (w[i] === "/" && j > i + 1 && this.roleOK(w, j)) {
        this.addM(C.AttrName, i + 1, j, 0);
        return j;
      }
    } else if (role === R.Flag && this.top().cmd & CD.Set) {
      this.roleWord(w, i, j, role);
      if (this.top().cmd & CD.Set) this.top().role = R.Flag;
      return j;
    } else if (role !== R.None && this.roleOK(w, j)) {
      this.roleWord(w, i, j, role);
      return j;
    }
    if (this.params.length > 0) {
      for (const p of this.params) {
        if (p === run) {
          this.addM(C.MacroParam, i, j, 0);
          return j;
        }
      }
    }
    if (
      run.length > 2 &&
      run[0] === "_" &&
      run[1] === "_" &&
      builtinMacro(run)
    ) {
      this.addM(C.MacroBuiltin, i, j, 0);
      return j;
    }
    if (this.defs.size > 0) {
      const d = this.defs.get(run);
      if (d) {
        const fl = this.opts.deprecated?.has(run) ? F.Deprecated : 0;
        this.addW(C.MacroUse, i, j, fl, this.depth(), d.off);
        return j;
      }
      let k = -1;
      for (let x = 0; x < run.length; x++) {
        if (run[x] === "/" || run[x] === ":") {
          k = x;
          break;
        }
      }
      if (k > 0) {
        const d2 = this.defs.get(run.slice(0, k));
        if (d2) {
          this.addW(C.MacroUse, i, i + k, 0, this.depth(), d2.off);
          return j;
        }
      }
    }
    if (isNumber(run)) {
      this.addM(C.Number, i, j, 0);
      return j;
    }
    if (this.top().flags & FF.Lazy) this.addM(C.Text, i, j, 0);
    return j;
  }

  private roleOK(w: string, j: number): boolean {
    j = skipWS(w, j);
    if (j >= w.length) return true;
    switch (w[j]) {
      case ",":
      case ")":
      case "=":
      case ";":
      case "}":
      case "]":
        return true;
    }
    return false;
  }

  private roleWord(w: string, i: number, j: number, role: number): void {
    switch (role) {
      case R.Obj:
        this.objWord(w, i, j, 0);
        break;
      case R.Attr:
        this.addM(C.AttrName, i, j, 0);
        break;
      case R.ObjAttr: {
        const k = w.slice(i, j).indexOf("/");
        if (k > 0) {
          this.objWord(w, i, i + k, 0);
          const a = i + k + 1;
          if (a < j) {
            if (j - a === 2 && w[a] === "#" && w[a + 1] === "#")
              this.addM(C.SubIter, a, j, 0);
            else this.addM(C.AttrName, a, j, 0);
          }
        } else this.objWord(w, i, j, 0);
        break;
      }
      case R.Flag: {
        if (w.slice(i, j).indexOf(":") >= 0) {
          if (this.top().flags & FF.Lazy) this.addM(C.Text, i, j, 0);
          return;
        }
        let a = i;
        if (w[a] === "!") {
          this.addM(C.Operator, a, a + 1, 0);
          a++;
        }
        this.addM(C.Flag, a, j, 0);
        break;
      }
      case R.Color:
        this.addM(C.ColorName, i, j, 0);
    }
  }

  private lockWord(w: string, i: number, j: number): void {
    let a = i;
    const c = w[a];
    if (
      (c === "@" || c === "=" || c === "+" || c === "$" || c === "?") &&
      a + 1 < j
    ) {
      this.addM(C.Operator, a, a + 1, 0);
      a++;
    }
    const run = w.slice(a, j);
    let k = -1;
    for (let x = 0; x < run.length; x++) {
      if (run[x] === "^" || run[x] === ":") {
        k = x;
        break;
      }
    }
    if (k > 0) {
      this.addM(C.LockKey, a, a + k, 0);
      this.addM(C.Operator, a + k, a + k + 1, 0);
      if (a + k + 1 < j) this.objWord(w, a + k + 1, j, 0);
      return;
    }
    this.objWord(w, a, j, 0);
  }

  private call(w: string, i: number, j: number): number {
    const name = w.slice(i, j);
    if (!isIdent(name)) return 0;
    const d = this.defs.get(name);
    if (d && d.params) {
      this.addW(C.MacroUse, i, j, 0, this.depth(), d.off);
      this.addM(C.Paren, j, j + 1, 0);
      this.push(newFrame(K.Call, PH.Text, this.top().flags & FF.Lazy));
      return j + 1;
    }
    const f = lookupFn(name);
    const inExpr = this.st.stack.length > 1;
    if (!f && !inExpr) return 0;
    let fl = 0;
    let cls = C.Function;
    let ref = -1;
    if (!f) fl = F.Unknown;
    else {
      ref = f.idx;
      if (f.effect) cls = C.FunctionEffect;
      if (this.opts.deprecated?.has(name.toLowerCase())) fl |= F.Deprecated;
    }
    if (this.top().flags & FF.Lazy) fl |= F.Lazy;
    this.addW(cls, i, j, fl, this.depth(), ref);
    this.addM(C.Paren, j, j + 1, 0);
    const fr = newFrame(K.Call, PH.Text, 0);
    if (f) fr.fn = f.idx + 1;
    this.push(fr);
    if (this.st.stack.length > 0 && this.top().kind === K.Call)
      this.setArgState(this.top());
    return j + 1;
  }

  private looksLikeAction(w: string, i: number): boolean {
    i = skipWS(w, i);
    let j = i;
    while (j < w.length && isLetterc(w.charCodeAt(j))) j++;
    if (i < w.length && w[i] === "@")
      return i + 1 < w.length && isLetterc(w.charCodeAt(i + 1));
    switch (w.slice(i, j).toLowerCase()) {
      case "think":
      case "say":
      case "pose":
      case "semipose":
        return j < w.length && w[j] === " ";
    }
    return false;
  }

  // ---- Lisp

  private lexLisp(w: string): void {
    const n = w.length;
    let head = false;
    const isDelim = (c: string): boolean =>
      c === " " ||
      c === "\t" ||
      c === "\r" ||
      c === "\n" ||
      c === "(" ||
      c === ")" ||
      c === '"' ||
      c === ";" ||
      c === "'" ||
      c === "`" ||
      c === ",";
    for (let i = 0; i < n;) {
      const ch = w[i];
      const c = w.charCodeAt(i);
      if (isWSc(c)) i++;
      else if (ch === ";") {
        let e = w.length;
        while (e > i && isWSc(w.charCodeAt(e - 1))) e--;
        this.addW(C.LispComment, i, e, 0, this.depth(), -1);
        return;
      } else if (ch === '"') {
        let j = i + 1;
        while (j < n && w[j] !== '"') {
          if (w[j] === "\\" && j + 1 < n) j++;
          j++;
        }
        let fl = 0;
        if (j < n) j++;
        else fl = F.Broken;
        const e = Math.min(j, n);
        this.addW(C.String, i, e, fl, this.depth(), -1);
        i = e;
        head = false;
      } else if (ch === "(") {
        this.addW(C.Paren, i, i + 1, 0, this.depth(), -1);
        this.push(newFrame(K.Paren, PH.Text, 0));
        i++;
        head = true;
      } else if (ch === ")") {
        const k = this.st.stack.length;
        if (k > 1) {
          this.st.stack.length = k - 1;
          this.addW(C.Paren, i, i + 1, 0, this.depth(), -1);
        } else this.addW(C.Paren, i, i + 1, F.Broken, 0, -1);
        i++;
        head = false;
      } else if (ch === "'" || ch === "`" || ch === ",") {
        let j = i + 1;
        if (ch === "," && j < n && w[j] === "@") j++;
        this.addW(C.LispQuote, i, j, 0, this.depth(), -1);
        i = j;
      } else {
        let j = i;
        while (j < n && !isDelim(w[j])) j++;
        const run = w.slice(i, j);
        if (head) {
          switch (lispKind(run)) {
            case 2:
              this.addW(C.LispForm, i, j, 0, this.depth(), -1);
              break;
            case 1:
            case 3:
              this.addW(C.Function, i, j, 0, this.depth(), -1);
              break;
            default:
              this.addW(C.LispSymbol, i, j, 0, this.depth(), -1);
          }
        } else if (isNumber(run))
          this.addW(C.Number, i, j, 0, this.depth(), -1);
        else if (
          run[0] === ":" ||
          run === "nil" ||
          run === "t" ||
          run === "#t" ||
          run === "#f"
        )
          this.addW(C.LispConst, i, j, 0, this.depth(), -1);
        head = false;
        i = j;
      }
    }
  }
}

/** Highlights text once (a shared Highlighter; the result is the caller's). */
const shared = new Highlighter();
export function highlight(text: string, opts: Options = {}): Tok[] {
  return shared.run(text, opts).tokens;
}

export type { Checkpoint, State } from "./state";
