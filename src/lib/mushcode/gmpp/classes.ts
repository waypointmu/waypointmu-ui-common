/**
 * The token vocabulary of gmpp's highlighter (gmpp/docs/highlight.md, Go package `highlight`).
 * The names are the stable contract; the numbers here are an internal detail of this port (they
 * follow the Go order). Keep in step with gmpp/highlight/class.go.
 */
export const CLASS_NAMES = [
  "none",
  "text",
  "comment-block",
  "comment-at",
  "comment-hash",
  "marker",
  "marker-arg",
  "directive",
  "directive-cond",
  "directive-gmpp",
  "pragma",
  "pragma-word",
  "pragma-arg",
  "macro-def",
  "macro-param",
  "macro-use",
  "macro-builtin",
  "include-path",
  "string",
  "number",
  "operator",
  "escape",
  "continuation",
  "command",
  "command-switch",
  "attr-name",
  "object",
  "flag",
  "function",
  "function-effect",
  "bracket",
  "brace",
  "paren",
  "comma",
  "semicolon",
  "equals",
  "sub-arg",
  "sub-reg",
  "sub-var",
  "sub-obj",
  "sub-char",
  "sub-color",
  "sub-iter",
  "trigger",
  "pattern",
  "wildcard",
  "color-name",
  "lock-key",
  "lisp-form",
  "lisp-symbol",
  "lisp-const",
  "lisp-quote",
  "lisp-comment",
] as const;

export type ClassName = (typeof CLASS_NAMES)[number];

/** Every class a token can have (the 51 of the table, plus `text`; not `none`). */
export const TOKEN_CLASSES: readonly ClassName[] = CLASS_NAMES.slice(1);

const idx = (n: ClassName): number => CLASS_NAMES.indexOf(n);

/** Numeric class ids, by name. */
export const C = {
  None: 0,
  Text: idx("text"),
  CommentBlock: idx("comment-block"),
  CommentAt: idx("comment-at"),
  CommentHash: idx("comment-hash"),
  Marker: idx("marker"),
  MarkerArg: idx("marker-arg"),
  Directive: idx("directive"),
  DirectiveCond: idx("directive-cond"),
  DirectiveGmpp: idx("directive-gmpp"),
  Pragma: idx("pragma"),
  PragmaWord: idx("pragma-word"),
  PragmaArg: idx("pragma-arg"),
  MacroDef: idx("macro-def"),
  MacroParam: idx("macro-param"),
  MacroUse: idx("macro-use"),
  MacroBuiltin: idx("macro-builtin"),
  IncludePath: idx("include-path"),
  String: idx("string"),
  Number: idx("number"),
  Operator: idx("operator"),
  Escape: idx("escape"),
  Continuation: idx("continuation"),
  Command: idx("command"),
  CommandSwitch: idx("command-switch"),
  AttrName: idx("attr-name"),
  Object: idx("object"),
  Flag: idx("flag"),
  Function: idx("function"),
  FunctionEffect: idx("function-effect"),
  Bracket: idx("bracket"),
  Brace: idx("brace"),
  Paren: idx("paren"),
  Comma: idx("comma"),
  Semicolon: idx("semicolon"),
  Equals: idx("equals"),
  SubArg: idx("sub-arg"),
  SubReg: idx("sub-reg"),
  SubVar: idx("sub-var"),
  SubObj: idx("sub-obj"),
  SubChar: idx("sub-char"),
  SubColor: idx("sub-color"),
  SubIter: idx("sub-iter"),
  Trigger: idx("trigger"),
  Pattern: idx("pattern"),
  Wildcard: idx("wildcard"),
  ColorName: idx("color-name"),
  LockKey: idx("lock-key"),
  LispForm: idx("lisp-form"),
  LispSymbol: idx("lisp-symbol"),
  LispConst: idx("lisp-const"),
  LispQuote: idx("lisp-quote"),
  LispComment: idx("lisp-comment"),
} as const;

/** Token flag bits (same order as the Go package). */
export const F = {
  Unknown: 1,
  Deprecated: 2,
  Dynamic: 4,
  Off: 8,
  Lazy: 16,
  Broken: 32,
  Dropped: 64,
} as const;

export const FLAG_NAMES = [
  "unknown",
  "deprecated",
  "dynamic",
  "off",
  "lazy",
  "broken",
  "dropped",
] as const;
export type FlagName = (typeof FLAG_NAMES)[number];

/** The names of the flags set in `f`. */
export function flagNames(f: number): FlagName[] {
  const out: FlagName[] = [];
  FLAG_NAMES.forEach((n, i) => {
    if (f & (1 << i)) out.push(n);
  });
  return out;
}

export function flagsFromNames(names: readonly string[] | undefined): number {
  let f = 0;
  for (const n of names ?? []) {
    const i = (FLAG_NAMES as readonly string[]).indexOf(n);
    if (i >= 0) f |= 1 << i;
  }
  return f;
}

export function classByName(name: string): number {
  return CLASS_NAMES.indexOf(name as ClassName);
}

/** One highlighted span. Offsets are UTF-16 code units of the text (a CodeMirror position). */
export interface Tok {
  s: number;
  e: number;
  /** class id (index of CLASS_NAMES) */
  c: number;
  /** flag bits (F) */
  f: number;
  /** bracket nesting depth at the token */
  d: number;
  /** what the token names (function index, command index, macro-def offset), -1 for none */
  r: number;
}
