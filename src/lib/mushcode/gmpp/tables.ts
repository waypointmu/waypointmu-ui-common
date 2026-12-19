import data from "./tables.generated.json";

/** Roles an argument position can have (Go: role*). */
export const R = {
  None: 0,
  Obj: 1,
  Attr: 2,
  ObjAttr: 3,
  Flag: 4,
  Color: 5,
  Slash: 6,
} as const;

/** Command shapes (Go: cd*). */
export const CD = {
  Text: 1,
  Obj: 2,
  Act: 4,
  Arms: 8,
  Lock: 16,
  Set: 32,
  AttrSet: 64,
} as const;

// argument kinds of the function table (gmpp dialect/mush ArgKind)
const K_OBJECT = 1;
const K_ATTRNAME = 2;
const K_OBJATTR = 3;
const K_FLAG = 9;

export interface FnInfo {
  idx: number;
  name: string;
  /** first lazy (unevaluated) argument, -1 for none */
  lazyFrom: number;
  /** changes the game */
  effect: boolean;
  /** argument 0 is a colour */
  color: boolean;
  /** argument kinds (ArgKind numbers), the last repeats when `repeat` */
  kinds: number[];
  repeat: boolean;
}

type FnRow = [string, number, number, string, number];

const rows = data.funcs as unknown as FnRow[];
export const FUNCS: FnInfo[] = rows.map((r, i) => ({
  idx: i,
  name: r[0],
  lazyFrom: r[1],
  effect: (r[2] & 1) !== 0,
  color: (r[2] & 2) !== 0,
  kinds: [...r[3]].map((ch) => parseInt(ch, 16)),
  repeat: r[4] === 1,
}));
const byName = new Map<string, FnInfo>();
for (const f of FUNCS) byName.set(f.name, f);

/** Case-insensitive function lookup (MUSH function names are case-insensitive). */
export function lookupFn(name: string): FnInfo | undefined {
  return byName.get(name) ?? byName.get(name.toLowerCase());
}

export function kindAt(f: FnInfo, i: number): number {
  if (i < 0 || f.kinds.length === 0) return 0;
  if (i < f.kinds.length) return f.kinds[i];
  if (f.repeat) return f.kinds[f.kinds.length - 1];
  return 0;
}

export function roleOfKind(k: number): number {
  switch (k) {
    case K_OBJECT:
      return R.Obj;
    case K_ATTRNAME:
      return R.Attr;
    case K_OBJATTR:
      return R.ObjAttr;
    case K_FLAG:
      return R.Flag;
  }
  return R.None;
}

/** The command names of the game's command table (lower case, sorted); Tok.r of a command indexes it. */
export const COMMAND_NAMES: readonly string[] = data.commands;

/** Index of the exact command name, else of the first name that starts with `head` (2+ characters), -1 for none. */
export function cmdLookup(head: string): number {
  if (head.length === 0 || head.length > 32) return -1;
  const l = head.toLowerCase();
  let lo = 0;
  let hi = COMMAND_NAMES.length;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (COMMAND_NAMES[m] < l) lo = m + 1;
    else hi = m;
  }
  if (lo < COMMAND_NAMES.length && COMMAND_NAMES[lo] === l) return lo;
  if (
    lo < COMMAND_NAMES.length &&
    COMMAND_NAMES[lo].startsWith(l) &&
    l.length >= 2
  )
    return lo;
  return -1;
}

/** How the arguments of a command are laid out. */
export function shapeOf(name: string): number {
  switch (name) {
    case "think":
    case "say":
    case "pose":
    case "semipose":
    case "@emit":
    case "@nsemit":
    case "@wall":
    case "@log":
    case "@oob":
    case "@gmcp":
    case "@sql":
      return CD.Text;
    case "@dolist":
    case "@wait":
    case "@break":
    case "@assert":
    case "@halt_":
      return CD.Act;
    case "@force":
      return CD.Obj | CD.Act;
    case "@switch":
    case "@select":
      return CD.Arms;
    case "@lock":
    case "@clock":
      return CD.Obj | CD.Lock;
    case "@set":
      return CD.Obj | CD.Set;
    case "":
      return 0;
  }
  return CD.Obj;
}

/** ALisp names: 1 procedure, 2 special form, 3 macro. Case-sensitive. */
const lispMap = new Map<string, number>(
  (data.lisp as unknown as [string, number][]).map(([n, k]) => [n, k]),
);
export function lispKind(name: string): number {
  return lispMap.get(name) ?? 0;
}
