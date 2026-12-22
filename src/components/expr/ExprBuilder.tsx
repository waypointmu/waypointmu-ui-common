// A graphical boolean expression builder, in the manner of Excel's conditional-formatting rules
// manager: conditions are rows (NOT, kind, operator, value), joined by clickable AND / OR, grouped
// in nested, indented groups with their own ALL/ANY header; move, duplicate and remove each part. A
// Simple view shows a flat expression as one sentence of chips (click a chip to edit it) with a
// Recipes picker; Advanced shows the tree. Both edit the same tree. Text labels, not colour alone;
// every control is a button, select or input, so it works from the keyboard.
//
// Reusable: the kinds of condition, their value providers, recipes and the test facts come in as props.
import { useId, useState } from 'react';
import type { ConditionKind, ExprCondition, ExprGroup, ExprNode, ExprRecipe, Tri } from './types';
import { MAX_DEPTH, MAX_NODES } from './types';
import {
  addAlternative,
  appendAt,
  asGroup,
  countNodes,
  describe,
  duplicateAt,
  fromSimple,
  getAt,
  isCond,
  isGroup,
  isSimple,
  moveAt,
  newCond,
  newGroup,
  simpleParts,
  updateAt,
  type Path,
} from './tree';
import './expr.css';

export interface ExprBuilderProps<F = unknown> {
  /** names the editor: "Suggest when" */
  label: string;
  /** what the sentence is about in Simple view: "Suggest [Map] when ..." */
  subject?: string;
  value: ExprNode | null;
  onChange(n: ExprNode | null): void;
  kinds: ConditionKind<F>[];
  recipes?: ExprRecipe[];
  /** results of a test, shown as text ("matched") beside each part */
  marks?: Map<ExprNode, Tri>;
  /** shown in the editor when there is nothing yet */
  emptyNote?: string;
}

const TRI_TEXT: Record<Tri, string> = { yes: 'matched', no: 'did not match', unknown: 'cannot tell yet' };

function Mark({ marks, node }: { marks?: Map<ExprNode, Tri>; node: ExprNode }) {
  const t = marks?.get(node);
  return t ? <span className="expr-mark" data-result={t}>{TRI_TEXT[t]}</span> : null;
}

const parse = (raw: string, lines: boolean): string[] =>
  (lines ? raw.split('\n') : raw.split(/[,\s]+/)).map((s) => s.trim()).filter(Boolean);

function ValueEditor<F>({ cond, kind, onChange }: { cond: ExprCondition; kind: ConditionKind<F>; onChange(c: ExprCondition): void }) {
  const uid = useId();
  const [raw, setRaw] = useState(kind.editor === 'lines' ? cond.values.join('\n') : cond.values.join(', '));
  const [other, setOther] = useState('');
  if (kind.editor === 'multi') {
    const opts = kind.options ?? [];
    const known = new Set(opts.map((o) => o.value));
    const custom = cond.values.filter((v) => !known.has(v));
    const toggle = (v: string, on: boolean): void => onChange({ ...cond, values: on ? [...cond.values, v] : cond.values.filter((x) => x !== v) });
    const addOther = (): void => {
      const v = other.trim().toLowerCase();
      if (v && !cond.values.includes(v)) onChange({ ...cond, values: [...cond.values, v] });
      setOther('');
    };
    const groups = [...new Set(opts.map((o) => o.group ?? ''))];
    return (
      <fieldset className="expr-values">
        <legend>Any of</legend>
        {groups.map((g) => (
          <div key={g} className="expr-optgroup" role="group" aria-label={g || 'Choices'}>
            {g && <span className="expr-optgroup-name">{g}</span>}
            {opts
              .filter((o) => (o.group ?? '') === g)
              .map((o) => (
                <label key={o.value} className="expr-opt">
                  <input type="checkbox" checked={cond.values.includes(o.value)} onChange={(e) => toggle(o.value, e.target.checked)} /> {o.short ?? o.label}
                </label>
              ))}
          </div>
        ))}
        {custom.map((v) => (
          <label key={v} className="expr-opt">
            <input type="checkbox" checked onChange={() => toggle(v, false)} /> {v}
          </label>
        ))}
        {kind.allowCustom && (
          <span className="expr-other">
            <label htmlFor={`${uid}-other`}>Other</label>
            <input
              id={`${uid}-other`}
              type="text"
              value={other}
              placeholder={kind.placeholder}
              onChange={(e) => setOther(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                addOther();
              }}
            />
            <button type="button" onClick={addOther}>
              Add
            </button>
          </span>
        )}
      </fieldset>
    );
  }
  const lines = kind.editor === 'lines';
  const set = (r: string): void => {
    setRaw(r);
    onChange({ ...cond, values: parse(r, lines) });
  };
  return lines ? (
    <textarea aria-label="Values, one per line (any of)" rows={2} value={raw} placeholder={kind.placeholder} onChange={(e) => set(e.target.value)} />
  ) : (
    <input type="text" aria-label="Values, separated by commas (any of)" value={raw} placeholder={kind.placeholder} onChange={(e) => set(e.target.value)} />
  );
}

interface RowProps<F> {
  cond: ExprCondition;
  kinds: ConditionKind<F>[];
  marks?: Map<ExprNode, Tri>;
  onChange(c: ExprCondition): void;
  tools?: React.ReactNode;
}

function ConditionRow<F>({ cond, kinds, marks, onChange, tools }: RowProps<F>) {
  const kind = kinds.find((k) => k.kind === cond.kind) ?? kinds[0]!;
  const problem = kind.problem?.(cond) ?? '';
  return (
    <div className="expr-row" role="group" aria-label={`Condition: ${kind.phrase(cond) || kind.label}`}>
      <label className="expr-not">
        <input type="checkbox" checked={!!cond.not} disabled={kind.noNot} onChange={(e) => onChange({ ...cond, not: e.target.checked || undefined })} /> NOT
      </label>
      <select
        aria-label="Kind of condition"
        value={cond.kind}
        onChange={(e) => {
          const next = kinds.find((k) => k.kind === e.target.value);
          onChange({ kind: e.target.value, values: [], ...(cond.not && !next?.noNot ? { not: true } : {}) });
        }}
      >
        {kinds.map((k) => (
          <option key={k.kind} value={k.kind}>
            {k.label}
          </option>
        ))}
      </select>
      {kind.operators && kind.operators.length > 1 && (
        <select aria-label="Operator" value={cond.regex ? 'regex' : 'is'} onChange={(e) => onChange({ ...cond, regex: e.target.value === 'regex' || undefined })}>
          {kind.operators.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      )}
      <ValueEditor key={cond.kind} cond={cond} kind={kind} onChange={onChange} />
      {problem && (
        <span className="expr-problem" role="alert">
          {problem}
        </span>
      )}
      <Mark marks={marks} node={cond} />
      {tools}
    </div>
  );
}

function Tools({ phrase, path, root, set, can }: { phrase: string; path: Path; root: ExprNode; set(n: ExprNode | null): void; can?: { up: boolean; down: boolean } }) {
  const move = (d: -1 | 1) => (): void => set(moveAt(root, path, d));
  return (
    <span className="expr-tools">
      <button type="button" aria-label={`Move up: ${phrase}`} disabled={!can?.up} onClick={move(-1)}>
        Up
      </button>
      <button type="button" aria-label={`Move down: ${phrase}`} disabled={!can?.down} onClick={move(1)}>
        Down
      </button>
      <button type="button" aria-label={`Duplicate: ${phrase}`} onClick={() => set(duplicateAt(root, path))}>
        Duplicate
      </button>
      <button type="button" aria-label={`Remove: ${phrase}`} onClick={() => set(updateAt(root, path, () => null))}>
        Remove
      </button>
    </span>
  );
}

function GroupView<F>({ node, path, root, set, kinds, marks, depth }: { node: ExprGroup; path: Path; root: ExprNode; set(n: ExprNode | null): void; kinds: ConditionKind<F>[]; marks?: Map<ExprNode, Tri>; depth: number }) {
  const nested = path.length > 0;
  const idx = path[path.length - 1] ?? 0;
  const parent = nested ? (getAt(root, path.slice(0, -1)) as ExprGroup) : undefined;
  const can = { up: idx > 0, down: !!parent && idx < parent.items.length - 1 };
  const phrase = describe(node, kinds) || 'group';
  const total = countNodes(root);
  const room = depth < MAX_DEPTH && total < MAX_NODES;
  const upd = (fn: (g: ExprGroup) => ExprGroup): void => set(updateAt(root, path, (n) => (isGroup(n) ? fn(n) : n)));
  const opWord = node.op === 'all' ? 'AND' : 'OR';
  return (
    <div className={`expr-group${nested ? ' expr-nested' : ''}`} role="group" aria-label={`${node.not ? 'NOT ' : ''}${node.op === 'all' ? 'ALL' : 'ANY'} of these`}>
      <div className="expr-head">
        <label>
          Match{' '}
          <select aria-label="Match mode" value={node.op} onChange={(e) => upd((g) => ({ ...g, op: e.target.value as 'all' | 'any' }))}>
            <option value="all">ALL of these (AND)</option>
            <option value="any">ANY of these (OR)</option>
          </select>
        </label>
        <label className="expr-not">
          <input type="checkbox" checked={!!node.not} onChange={(e) => upd((g) => ({ ...g, not: e.target.checked || undefined }))} /> NOT (the whole group)
        </label>
        <Mark marks={marks} node={node} />
        {nested && <Tools phrase={phrase} path={path} root={root} set={set} can={can} />}
      </div>
      <div className="expr-items">
        {node.items.map((it, i) => {
          const p = [...path, i];
          const sib = { up: i > 0, down: i < node.items.length - 1 };
          return (
            <div key={i} className="expr-item">
              {i > 0 && (
                <button
                  type="button"
                  className="expr-joiner"
                  aria-label={`${opWord}: click to match ${node.op === 'all' ? 'ANY (OR)' : 'ALL (AND)'} instead`}
                  onClick={() => upd((g) => ({ ...g, op: g.op === 'all' ? 'any' : 'all' }))}
                >
                  {opWord}
                </button>
              )}
              {isGroup(it) ? (
                <GroupView node={it} path={p} root={root} set={set} kinds={kinds} marks={marks} depth={depth + 1} />
              ) : (
                <ConditionRow cond={it} kinds={kinds} marks={marks} onChange={(c) => set(updateAt(root, p, () => c))} tools={<Tools phrase={describe(it, kinds)} path={p} root={root} set={set} can={sib} />} />
              )}
            </div>
          );
        })}
      </div>
      <div className="expr-add">
        <button type="button" disabled={total >= MAX_NODES} onClick={() => set(appendAt(root, path, newCond(kinds[0]!.kind)))}>
          Add condition
        </button>
        <button type="button" disabled={!room} title={room ? undefined : `Groups nest up to ${MAX_DEPTH} levels`} onClick={() => set(appendAt(root, path, newGroup('all', [newCond(kinds[0]!.kind)])))}>
          Add group
        </button>
      </div>
    </div>
  );
}

export function ExprBuilder<F = unknown>({ label, subject, value, onChange, kinds, recipes, marks, emptyNote }: ExprBuilderProps<F>) {
  const uid = useId();
  const [view, setView] = useState<'simple' | 'advanced'>(isSimple(value) ? 'simple' : 'advanced');
  const [editing, setEditing] = useState<number | null>(null);
  const simple = isSimple(value);
  const shown = view === 'simple' && simple ? 'simple' : 'advanced';
  const { op, conds } = simpleParts(value);
  const setConds = (next: ExprCondition[], o = op): void => onChange(fromSimple(o, next));
  const applyRecipe = (id: string): void => {
    const r = recipes?.find((x) => x.id === id);
    if (!r) return;
    const node = r.build();
    onChange(addAlternative(value, node));
    if (shown === 'simple' && isCond(node)) setEditing(conds.length);
  };
  const empty = value === null || (isGroup(value) && value.items.length === 0);
  return (
    <div className="expr-builder" role="group" aria-label={label}>
      <div className="expr-bar">
        <strong className="expr-label">{label}</strong>
        {recipes && (
          <span className="expr-recipes">
            <label htmlFor={`${uid}-recipes`}>Recipes</label>
            <select id={`${uid}-recipes`} value="" onChange={(e) => applyRecipe(e.target.value)}>
              <option value="">Add an example...</option>
              {recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </span>
        )}
        {shown === 'simple' ? (
          <button type="button" onClick={() => setView('advanced')}>
            Switch to advanced
          </button>
        ) : (
          <button type="button" disabled={!simple} title={simple ? undefined : 'This rule needs the advanced editor'} onClick={() => setView('simple')}>
            Switch to simple
          </button>
        )}
      </div>
      {view === 'simple' && !simple && <p className="expr-note">This rule needs the advanced editor: it has groups inside groups, or a NOT on a group.</p>}
      {shown === 'simple' ? (
        <div className="expr-simple">
          {conds.length === 0 ? (
            <p className="expr-note">{emptyNote ?? 'No conditions.'}</p>
          ) : (
            <p className="expr-sentence">
              {subject ?? label}{' '}
              {conds.map((c, i) => (
                <span key={i} className="expr-chiprow">
                  {i > 0 && (
                    <button type="button" className="expr-chip expr-joiner" aria-label={`${op === 'all' ? 'and' : 'or'}: click to switch to ${op === 'all' ? 'or' : 'and'}`} onClick={() => setConds(conds, op === 'all' ? 'any' : 'all')}>
                      {op === 'all' ? 'and' : 'or'}
                    </button>
                  )}
                  <button type="button" className="expr-chip" aria-expanded={editing === i} aria-label={`Edit: ${describe(c, kinds) || 'new condition'}`} onClick={() => setEditing(editing === i ? null : i)}>
                    {describe(c, kinds) || 'choose...'}
                  </button>
                  <Mark marks={marks} node={c} />
                </span>
              ))}
            </p>
          )}
          {editing !== null && conds[editing] && (
            <ConditionRow
              key={editing}
              cond={conds[editing]!}
              kinds={kinds}
              marks={marks}
              onChange={(c) => setConds(conds.map((x, j) => (j === editing ? c : x)))}
              tools={
                <button
                  type="button"
                  onClick={() => {
                    setConds(conds.filter((_, j) => j !== editing));
                    setEditing(null);
                  }}
                >
                  Remove condition
                </button>
              }
            />
          )}
          <div className="expr-add">
            <button
              type="button"
              disabled={conds.length >= MAX_NODES - 1}
              onClick={() => {
                setConds([...conds, newCond(kinds[0]!.kind)]);
                setEditing(conds.length);
              }}
            >
              Add condition
            </button>
          </div>
        </div>
      ) : empty ? (
        <div className="expr-empty">
          <p className="expr-note">{emptyNote ?? 'No conditions.'}</p>
          <div className="expr-add">
            <button type="button" onClick={() => onChange(newGroup('all', [newCond(kinds[0]!.kind)]))}>
              Add condition
            </button>
          </div>
        </div>
      ) : (
        <GroupView node={asGroup(value)} path={[]} root={asGroup(value)} set={onChange} kinds={kinds} marks={marks} depth={1} />
      )}
    </div>
  );
}
