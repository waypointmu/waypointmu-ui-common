/**
 * The few Perl semantics umpp's `#if` needs. umpp.pl evaluates `#if` expressions with Perl's eval;
 * gmpp has a full evaluator (gmpp/expr.go). This one covers what such conditions use in practice:
 * numbers, strings, the comparison, logical and arithmetic operators with Perl's precedence.
 * Anything it cannot evaluate (a bareword, a function call, a syntax error) returns `undefined`, and
 * the highlighter treats that as true, exactly as gmpp's highlighter does for a failed eval.
 */

export const isWordCode = (c: number): boolean =>
  (c >= 48 && c <= 57) ||
  (c >= 65 && c <= 90) ||
  (c >= 97 && c <= 122) ||
  c === 95;

export function isWordCh(s: string, i: number): boolean {
  return isWordCode(s.charCodeAt(i));
}

const reLeadNum =
  /^[ \t\n\r\f\v]*([+-]?(?:[0-9]+\.?[0-9]*(?:[eE][+-]?[0-9]+)?|\.[0-9]+(?:[eE][+-]?[0-9]+)?))/;

/** Perl's numeric value of a string: its leading number, else 0. */
export function perlNum(s: string): number {
  const m = reLeadNum.exec(s);
  if (m) return parseFloat(m[1]);
  if (/^[ \t\n\r\f\v]*[+-]?inf/i.test(s))
    return /^[ \t\n\r\f\v]*-/.test(s) ? -Infinity : Infinity;
  return /^[ \t\n\r\f\v]*[+-]?nan/i.test(s) ? NaN : 0;
}

type PV = number | string;
type Tk = { k: "num" | "str" | "op" | "word"; v: string };

const OPS = [
  "<=>",
  "**",
  "==",
  "!=",
  "<=",
  ">=",
  "&&",
  "||",
  "<<",
  ">>",
  "+",
  "-",
  "*",
  "/",
  "%",
  "<",
  ">",
  "!",
  "~",
  "&",
  "|",
  "^",
  "?",
  ":",
  "(",
  ")",
];

class Fail extends Error {}

function lex(src: string): Tk[] {
  const out: Tk[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f") {
      i++;
      continue;
    }
    const nm =
      /^(0[xX][0-9a-fA-F_]+|0[bB][01_]+|(?:[0-9][0-9_]*\.?[0-9_]*|\.[0-9][0-9_]*)(?:[eE][+-]?[0-9]+)?)/.exec(
        src.slice(i),
      );
    if (nm) {
      out.push({ k: "num", v: nm[1] });
      i += nm[1].length;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let v = "";
      while (j < src.length && src[j] !== c) {
        if (
          src[j] === "\\" &&
          j + 1 < src.length &&
          (src[j + 1] === c || src[j + 1] === "\\")
        )
          j++;
        v += src[j++];
      }
      if (j >= src.length) throw new Fail("unterminated string");
      out.push({ k: "str", v });
      i = j + 1;
      continue;
    }
    const wm = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (wm) {
      out.push({ k: "word", v: wm[0] });
      i += wm[0].length;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new Fail("bad character");
    out.push({ k: "op", v: op });
    i += op.length;
  }
  return out;
}

const truth = (v: PV): boolean =>
  typeof v === "number" ? v !== 0 : v !== "" && v !== "0";
const numv = (v: PV): number => (typeof v === "number" ? v : perlNum(v));
const strv = (v: PV): string => (typeof v === "number" ? numStr(v) : v);
function numStr(n: number): string {
  if (Number.isNaN(n)) return "NaN";
  if (!Number.isFinite(n)) return n > 0 ? "Inf" : "-Inf";
  return String(+n.toPrecision(15));
}
const bv = (b: boolean): PV => (b ? 1 : "");

function numLit(s: string): number {
  const t = s.replace(/_/g, "");
  if (/^0[xX]/.test(t)) return parseInt(t.slice(2), 16);
  if (/^0[bB]/.test(t)) return parseInt(t.slice(2), 2);
  if (/^0[0-7]+$/.test(t)) return parseInt(t, 8);
  return parseFloat(t);
}

class Parser {
  i = 0;
  depth = 0;
  constructor(private t: Tk[]) {}
  peek(): Tk | undefined {
    return this.t[this.i];
  }
  isOp(...ops: string[]): boolean {
    const t = this.peek();
    return !!t && t.k === "op" && ops.includes(t.v);
  }
  take(): Tk {
    const t = this.t[this.i++];
    if (!t) throw new Fail("unexpected end");
    return t;
  }
  tern(): PV {
    const c = this.oror();
    if (this.isOp("?")) {
      this.take();
      const a = this.tern();
      if (!this.isOp(":")) throw new Fail("expected :");
      this.take();
      const b = this.tern();
      return truth(c) ? a : b;
    }
    return c;
  }
  oror(): PV {
    let v = this.andand();
    while (this.isOp("||")) {
      this.take();
      const r = this.andand();
      v = truth(v) ? v : r;
    }
    return v;
  }
  andand(): PV {
    let v = this.bitor();
    while (this.isOp("&&")) {
      this.take();
      const r = this.bitor();
      v = truth(v) ? r : v;
    }
    return v;
  }
  bitor(): PV {
    let v = this.bitand();
    while (this.isOp("|", "^")) {
      const o = this.take().v;
      const r = this.bitand();
      v =
        o === "|"
          ? Number(
              BigInt.asUintN(
                53,
                BigInt(Math.trunc(numv(v))) | BigInt(Math.trunc(numv(r))),
              ),
            )
          : Number(
              BigInt.asUintN(
                53,
                BigInt(Math.trunc(numv(v))) ^ BigInt(Math.trunc(numv(r))),
              ),
            );
    }
    return v;
  }
  bitand(): PV {
    let v = this.equality();
    while (this.isOp("&")) {
      this.take();
      const r = this.equality();
      v = Number(
        BigInt.asUintN(
          53,
          BigInt(Math.trunc(numv(v))) & BigInt(Math.trunc(numv(r))),
        ),
      );
    }
    return v;
  }
  equality(): PV {
    let v = this.relational();
    while (this.isOp("==", "!=", "<=>") || this.isWord("eq", "ne", "cmp")) {
      const o = this.take().v;
      const r = this.relational();
      switch (o) {
        case "==":
          v = bv(numv(v) === numv(r));
          break;
        case "!=":
          v = bv(numv(v) !== numv(r));
          break;
        case "<=>":
          v = Math.sign(numv(v) - numv(r));
          break;
        case "eq":
          v = bv(strv(v) === strv(r));
          break;
        case "ne":
          v = bv(strv(v) !== strv(r));
          break;
        default:
          v = strv(v) < strv(r) ? -1 : strv(v) > strv(r) ? 1 : 0;
      }
    }
    return v;
  }
  isWord(...ws: string[]): boolean {
    const t = this.peek();
    return !!t && t.k === "word" && ws.includes(t.v);
  }
  relational(): PV {
    let v = this.shift();
    while (
      this.isOp("<", ">", "<=", ">=") ||
      this.isWord("lt", "gt", "le", "ge")
    ) {
      const o = this.take().v;
      const r = this.shift();
      const a = numv(v);
      const b = numv(r);
      const sa = strv(v);
      const sb = strv(r);
      v = bv(
        o === "<"
          ? a < b
          : o === ">"
            ? a > b
            : o === "<="
              ? a <= b
              : o === ">="
                ? a >= b
                : o === "lt"
                  ? sa < sb
                  : o === "gt"
                    ? sa > sb
                    : o === "le"
                      ? sa <= sb
                      : sa >= sb,
      );
    }
    return v;
  }
  shift(): PV {
    let v = this.additive();
    while (this.isOp("<<", ">>")) {
      const o = this.take().v;
      const r = numv(this.additive());
      v =
        o === "<<"
          ? Math.trunc(numv(v)) * 2 ** r
          : Math.floor(numv(v) / 2 ** r);
    }
    return v;
  }
  additive(): PV {
    let v = this.mult();
    while (this.isOp("+", "-")) {
      const o = this.take().v;
      const r = this.mult();
      v = o === "+" ? numv(v) + numv(r) : numv(v) - numv(r);
    }
    return v;
  }
  mult(): PV {
    let v = this.unary();
    while (this.isOp("*", "/", "%")) {
      const o = this.take().v;
      const r = numv(this.unary());
      const a = numv(v);
      if (o === "*") v = a * r;
      else {
        if (r === 0) throw new Fail("division by zero");
        v = o === "/" ? a / r : a - r * Math.floor(a / r);
      }
    }
    return v;
  }
  unary(): PV {
    if (this.isOp("!")) {
      this.take();
      return bv(!truth(this.unary()));
    }
    if (this.isOp("-")) {
      this.take();
      return -numv(this.unary());
    }
    if (this.isOp("+")) {
      this.take();
      return numv(this.unary());
    }
    if (this.isWord("not")) {
      this.take();
      return bv(!truth(this.unary()));
    }
    return this.power();
  }
  power(): PV {
    const v = this.primary();
    if (this.isOp("**")) {
      this.take();
      return numv(v) ** numv(this.unary());
    }
    return v;
  }
  primary(): PV {
    const t = this.take();
    if (t.k === "num") return numLit(t.v);
    if (t.k === "str") return t.v;
    if (t.k === "op" && t.v === "(") {
      if (++this.depth > 100) throw new Fail("too deep");
      const v = this.tern();
      if (!this.isOp(")")) throw new Fail("expected )");
      this.take();
      this.depth--;
      return v;
    }
    throw new Fail("cannot evaluate");
  }
}

/** The truth of a Perl `#if` expression, or undefined when it cannot be evaluated (empty, a bareword, an error). */
export function evalCondition(expr: string): boolean | undefined {
  try {
    const t = lex(expr);
    if (t.length === 0) return undefined;
    const p = new Parser(t);
    const v = p.tern();
    if (p.i < t.length) return undefined;
    return truth(v);
  } catch (e) {
    if (e instanceof Fail || e instanceof RangeError) return undefined;
    return undefined;
  }
}
