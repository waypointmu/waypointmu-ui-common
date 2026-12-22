import type { ConditionKind, ExprCondition, ExprGroup, ExprNode, Tri } from './types';
import { MAX_DEPTH, MAX_NODES } from './types';

export const isGroup = (n: ExprNode): n is ExprGroup => 'items' in n || 'op' in n;
export const isCond = (n: ExprNode): n is ExprCondition => !isGroup(n);
export type Path = number[];

export const clone = <T extends ExprNode | null>(n: T): T => (n ? (JSON.parse(JSON.stringify(n)) as T) : n);

export const newCond = (kind: string): ExprCondition => ({ kind, values: [] });
export const newGroup = (op: 'all' | 'any' = 'all', items: ExprNode[] = []): ExprGroup => ({ op, items });

/** The root as a group (a lone condition becomes the only item of an AND group). */
export function asGroup(n: ExprNode | null): ExprGroup {
  if (!n) return newGroup('all');
  return isGroup(n) ? n : newGroup('all', [n]);
}

export function getAt(root: ExprNode, path: Path): ExprNode | undefined {
  let n: ExprNode | undefined = root;
  for (const i of path) n = n && isGroup(n) ? n.items[i] : undefined;
  return n;
}

/** A new tree with the node at path replaced by fn(node) (null removes it). */
export function updateAt(root: ExprNode, path: Path, fn: (n: ExprNode) => ExprNode | null): ExprNode | null {
  if (path.length === 0) return fn(root);
  if (!isGroup(root)) return root;
  const [i, ...rest] = path;
  const items: ExprNode[] = [];
  root.items.forEach((it, j) => {
    if (j !== i) return void items.push(it);
    const r = updateAt(it, rest, fn);
    if (r) items.push(r);
  });
  return { ...root, items };
}

/** Moves the node at path one place up (-1) or down (+1) among its siblings. */
export function moveAt(root: ExprNode, path: Path, dir: -1 | 1): ExprNode {
  const parent = path.slice(0, -1);
  const at = path[path.length - 1]!;
  const r = updateAt(root, parent, (g) => {
    if (!isGroup(g)) return g;
    const to = at + dir;
    if (to < 0 || to >= g.items.length) return g;
    const items = [...g.items];
    [items[at], items[to]] = [items[to]!, items[at]!];
    return { ...g, items };
  });
  return r ?? root;
}

export function duplicateAt(root: ExprNode, path: Path): ExprNode {
  const parent = path.slice(0, -1);
  const at = path[path.length - 1]!;
  const r = updateAt(root, parent, (g) => {
    if (!isGroup(g)) return g;
    const items = [...g.items];
    items.splice(at + 1, 0, clone(items[at]!));
    return { ...g, items };
  });
  return r ?? root;
}

/** Appends an item to the group at path. */
export function appendAt(root: ExprNode, path: Path, item: ExprNode): ExprNode {
  return updateAt(root, path, (g) => (isGroup(g) ? { ...g, items: [...g.items, item] } : g)) ?? root;
}

/** Adds node as another OR option beside what is there. */
export function addAlternative(root: ExprNode | null, node: ExprNode): ExprNode {
  if (!root) return node;
  if (isGroup(root) && root.op === 'any' && !root.not) return { ...root, items: [...root.items, node] };
  return newGroup('any', [root, node]);
}

export function countNodes(n: ExprNode | null): number {
  if (!n) return 0;
  return 1 + (isGroup(n) ? n.items.reduce((a, c) => a + countNodes(c), 0) : 0);
}
export function depthOf(n: ExprNode | null): number {
  if (!n) return 0;
  return 1 + (isGroup(n) ? Math.max(0, ...n.items.map(depthOf)) : 0);
}

/** Whether the Simple view can show the tree: nothing, one condition, or one level of conditions under one AND or OR. */
export function isSimple(n: ExprNode | null): boolean {
  if (!n || isCond(n)) return true;
  return !n.not && n.items.every(isCond);
}

/** The conditions of a simple tree, and how they are joined. */
export function simpleParts(n: ExprNode | null): { op: 'all' | 'any'; conds: ExprCondition[] } {
  if (!n) return { op: 'any', conds: [] };
  if (isCond(n)) return { op: 'any', conds: [n] };
  return { op: n.op, conds: n.items.filter(isCond) };
}
export function fromSimple(op: 'all' | 'any', conds: ExprCondition[]): ExprNode | null {
  if (conds.length === 0) return null;
  if (conds.length === 1) return conds[0]!;
  return newGroup(op, conds);
}

// ---- words

export const joinAny = (v: string[], word = 'or'): string => (v.length <= 1 ? (v[0] ?? '') : `${v.slice(0, -1).join(', ')} ${word} ${v[v.length - 1]}`);

export function describe<F>(n: ExprNode | null, kinds: ConditionKind<F>[]): string {
  if (!n) return '';
  if (isCond(n)) return kinds.find((k) => k.kind === n.kind)?.phrase(n) ?? n.kind;
  const parts = n.items.map((it) => {
    const d = describe(it, kinds);
    return isGroup(it) && n.items.length > 1 ? `(${d})` : d;
  });
  const word = n.op === 'any' ? 'or' : 'and';
  const out = parts.join(parts.some((x) => x.includes(',')) ? `, ${word} ` : ` ${word} `);
  return n.not ? `not (${out})` : out;
}

// ---- problems

/** The first thing wrong with a tree, '' when it can be saved. */
export function treeProblem<F>(n: ExprNode | null, kinds: ConditionKind<F>[]): string {
  if (!n) return '';
  if (depthOf(n) > MAX_DEPTH) return `Groups nest up to ${MAX_DEPTH} levels.`;
  if (countNodes(n) > MAX_NODES) return `A rule has up to ${MAX_NODES} parts.`;
  const walk = (x: ExprNode, under: boolean): string => {
    if (isGroup(x)) {
      if (x.items.length === 0) return 'A group is empty: add a condition to it or remove it.';
      for (const it of x.items) {
        const p = walk(it, under || !!x.not);
        if (p) return p;
      }
      return '';
    }
    const k = kinds.find((kk) => kk.kind === x.kind);
    if (!k) return `"${x.kind}" is not a kind of condition.`;
    if (x.values.length === 0) return 'A condition has no value: fill it in or remove it.';
    if ((x.not || under) && k.noNot) return 'A line of text cannot be negated: it either matched or has not yet.';
    return k.problem?.(x) ?? '';
  };
  return walk(n, false);
}

// ---- evaluation (for the Test panel; the engine does the same with short-circuiting)

export interface EvalResult {
  t: Tri;
  /** through a positive explicit (exact-world) condition */
  explicit: boolean;
  marks: Map<ExprNode, Tri>;
}

export function evalTree<F>(root: ExprNode | null, kinds: ConditionKind<F>[], facts: F): EvalResult {
  const marks = new Map<ExprNode, Tri>();
  if (!root) return { t: 'no', explicit: false, marks };
  const flip = (t: Tri): Tri => (t === 'yes' ? 'no' : t === 'no' ? 'yes' : 'unknown');
  const go = (n: ExprNode): { t: Tri; explicit: boolean } => {
    let r: { t: Tri; explicit: boolean };
    if (isCond(n)) {
      const k = kinds.find((kk) => kk.kind === n.kind);
      const t = k?.test ? k.test(n, facts) : 'unknown';
      const t2 = n.not ? flip(t) : t;
      r = { t: t2, explicit: !!k?.explicit && !n.not && t2 === 'yes' };
    } else {
      const rs = n.items.map(go);
      let t: Tri;
      if (n.op === 'all') t = rs.some((x) => x.t === 'no') ? 'no' : rs.some((x) => x.t === 'unknown') ? 'unknown' : 'yes';
      else t = rs.some((x) => x.t === 'yes') ? 'yes' : rs.some((x) => x.t === 'unknown') ? 'unknown' : 'no';
      const explicit = rs.some((x) => x.t === 'yes' && x.explicit) && t === 'yes';
      r = { t: n.not ? flip(t) : t, explicit: n.not ? false : explicit };
    }
    marks.set(n, r.t);
    return r;
  };
  const r = go(root);
  return { ...r, marks };
}
