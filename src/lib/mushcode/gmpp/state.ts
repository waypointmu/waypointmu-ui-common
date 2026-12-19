/**
 * The reader's state at the start of a logical line (gmpp/highlight/state.go). Small, plain data:
 * the state at the start of a logical line plus the text from there give the same tokens as a
 * full run, which is what incremental re-highlighting relies on.
 */

/** Lexer phases of a command. */
export const PH = { Head: 1, Text: 2, Obj: 3, Val: 4, Lock: 5 } as const;

/** Frame flag bits. */
export const FF = { Lazy: 1, Cmds: 2, Act: 4, Arms: 8, First: 16 } as const;

/** Frame kinds: 0 base, the character code of `[`, `{`, `(`, or `c` (a function call). */
export const K = {
  Base: 0,
  Bracket: 91,
  Brace: 123,
  Paren: 40,
  Call: 99,
} as const;

/** A macro the text defined (or undefined). */
export interface Def {
  name: string;
  value: string;
  params: boolean;
  undef: boolean;
  /** offset of the macro name where it was defined (the `r` of a macro use) */
  off: number;
}

/** One level of the MUSH lexer's nesting stack. */
export interface Frame {
  kind: number;
  phase: number;
  cmd: number;
  role: number;
  arg: number;
  arm: number;
  /** function index + 1, 0 for none */
  fn: number;
  flags: number;
}

export interface State {
  strict: boolean;
  tier1: boolean;
  advance: boolean;
  inText: boolean;
  /** 0 no command is open, 1 a command is open, 2 an `@@` comment is open */
  pending: number;
  /** 0 MUSH, 1 Lisp, 2 another dialect (not highlighted) */
  region: number;
  /** open #if blocks: bit 0 the branch is written, bit 1 a branch was taken */
  ifs: number[];
  defs: Def[];
  stack: Frame[];
}

export function newBase(): Frame {
  return {
    kind: K.Base,
    phase: PH.Head,
    cmd: 0,
    role: 0,
    arg: 0,
    arm: 0,
    fn: 0,
    flags: FF.Cmds | FF.Act,
  };
}

export function newFrame(kind: number, phase: number, flags: number): Frame {
  return { kind, phase, cmd: 0, role: 0, arg: 0, arm: 0, fn: 0, flags };
}

export function initialState(
  o: { strict?: boolean; tier1?: boolean } = {},
): State {
  return {
    strict: !!o.strict,
    tier1: !!o.tier1,
    advance: false,
    inText: false,
    pending: 0,
    region: 0,
    ifs: [],
    defs: [],
    stack: [],
  };
}

export function cloneState(s: State): State {
  return {
    ...s,
    ifs: s.ifs.slice(),
    defs: s.defs.slice(),
    stack: s.stack.map((f) => ({ ...f })),
  };
}

const frameEq = (a: Frame, b: Frame): boolean =>
  a.kind === b.kind &&
  a.phase === b.phase &&
  a.cmd === b.cmd &&
  a.role === b.role &&
  a.arg === b.arg &&
  a.arm === b.arm &&
  a.fn === b.fn &&
  a.flags === b.flags;

/**
 * Whether two states are the same. The macro log is compared by name, value, params and undef
 * (not by the `off` offsets, which move when text is edited above them): a caller that
 * re-highlights from a changed line can stop at the first logical line whose end state equals the
 * state it saved before the change.
 */
export function stateEqual(a: State, b: State): boolean {
  if (
    a.strict !== b.strict ||
    a.tier1 !== b.tier1 ||
    a.advance !== b.advance ||
    a.inText !== b.inText ||
    a.pending !== b.pending ||
    a.region !== b.region ||
    a.ifs.length !== b.ifs.length ||
    a.defs.length !== b.defs.length ||
    a.stack.length !== b.stack.length
  )
    return false;
  for (let i = 0; i < a.ifs.length; i++)
    if (a.ifs[i] !== b.ifs[i]) return false;
  for (let i = 0; i < a.defs.length; i++) {
    const x = a.defs[i];
    const y = b.defs[i];
    if (
      x !== y &&
      (x.name !== y.name ||
        x.value !== y.value ||
        x.params !== y.params ||
        x.undef !== y.undef)
    )
      return false;
  }
  for (let i = 0; i < a.stack.length; i++)
    if (!frameEq(a.stack[i], b.stack[i])) return false;
  return true;
}

/** A state at the start of a logical line. */
export interface Checkpoint {
  line: number;
  offset: number;
  state: State;
}
