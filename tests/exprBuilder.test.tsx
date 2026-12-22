import { describe as suite, expect, it } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { ExprBuilder } from '../src/components/expr/ExprBuilder';
import { addAlternative, describe, evalTree, isSimple, moveAt, treeProblem } from '../src/components/expr/tree';
import type { ConditionKind, ExprNode, ExprRecipe } from '../src/components/expr/types';

interface Facts {
  sends: string[];
  family: string;
}
const kinds: ConditionKind<Facts>[] = [
  {
    kind: 'oob',
    label: 'The game sends a message',
    editor: 'tags',
    phrase: (c) => `the game ${c.not ? 'does not send' : 'sends'} ${c.values.join(' or ')}`,
    test: (c, f) => (c.values.some((v) => f.sends.includes(v)) ? 'yes' : 'no'),
  },
  {
    kind: 'game',
    label: 'The game is',
    editor: 'multi',
    options: [
      { value: 'diku', label: 'Diku-style', group: 'Families' },
      { value: 'mush', label: 'MUSH-type', group: 'Families' },
      { value: 'lp', label: 'LPmud-type', group: 'Families' },
    ],
    phrase: (c) => `the game is ${c.not ? 'not ' : ''}${c.values.length > 1 ? 'any of ' : ''}${c.values.join(', ')}`,
    test: (c, f) => (c.values.includes(f.family) ? 'yes' : 'no'),
  },
  {
    kind: 'text',
    label: 'A line of text',
    editor: 'lines',
    noNot: true,
    phrase: (c) => `a line of text contains ${c.values.join(', ')}`,
  },
];
const recipes: ExprRecipe[] = [
  { id: 'room', label: 'Games that send room data', build: () => ({ kind: 'oob', values: ['Room.Info'] }) },
  { id: 'combat', label: 'Combat games', build: () => ({ kind: 'game', values: ['diku', 'lp'] }) },
];

function Host({ start, onTree }: { start: ExprNode | null; onTree?(n: ExprNode | null): void }) {
  const [v, setV] = useState<ExprNode | null>(start);
  return (
    <>
      <ExprBuilder<Facts>
        label="Suggest when"
        subject="Suggest [Map] when"
        value={v}
        onChange={(n) => {
          setV(n);
          onTree?.(n);
        }}
        kinds={kinds}
        recipes={recipes}
      />
      <output aria-label="tree">{JSON.stringify(v)}</output>
    </>
  );
}
const tree = (): ExprNode | null => JSON.parse(screen.getByLabelText('tree').textContent ?? 'null');

suite('tree helpers', () => {
  const t: ExprNode = {
    op: 'any',
    items: [
      { op: 'all', items: [{ kind: 'game', values: ['diku'] }, { kind: 'oob', values: ['Room.Info'] }] },
      { kind: 'game', values: ['mush'], not: true },
    ],
  };
  it('describes, evaluates and moves', () => {
    expect(describe(t, kinds)).toBe('(the game is diku and the game sends Room.Info) or the game is not mush');
    expect(evalTree(t, kinds, { sends: ['Room.Info'], family: 'diku' }).t).toBe('yes');
    expect(evalTree(t, kinds, { sends: [], family: 'diku' }).t).toBe('yes'); // the other branch: not mush
    expect(evalTree(t, kinds, { sends: [], family: 'mush' }).t).toBe('no');
    const moved = moveAt(t, [0], 1) as { items: ExprNode[] };
    expect('kind' in moved.items[0]!).toBe(true);
    expect(isSimple(t)).toBe(false);
    expect(isSimple({ op: 'any', items: [{ kind: 'oob', values: ['a'] }] })).toBe(true);
    expect(addAlternative({ kind: 'oob', values: ['a'] }, { kind: 'oob', values: ['b'] })).toMatchObject({ op: 'any' });
  });
  it('finds what cannot be saved', () => {
    expect(treeProblem({ kind: 'oob', values: [] }, kinds)).toMatch(/no value/);
    expect(treeProblem({ op: 'all', items: [] }, kinds)).toMatch(/empty/);
    expect(treeProblem({ op: 'all', not: true, items: [{ kind: 'text', values: ['x'] }] }, kinds)).toMatch(/negated/);
    let deep: ExprNode = { kind: 'oob', values: ['x'] };
    for (let i = 0; i < 7; i++) deep = { op: 'all', items: [deep] };
    expect(treeProblem(deep, kinds)).toMatch(/levels/);
  });
});

suite('ExprBuilder', () => {
  it('Simple view: sentence chips, recipes append OR options, the joiner toggles', () => {
    cleanup();
    render(<Host start={null} />);
    expect(screen.getByText('No conditions.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Recipes'), { target: { value: 'room' } });
    fireEvent.change(screen.getByLabelText('Recipes'), { target: { value: 'combat' } });
    expect(tree()).toEqual({ op: 'any', items: [{ kind: 'oob', values: ['Room.Info'] }, { kind: 'game', values: ['diku', 'lp'] }] });
    expect(screen.getByRole('button', { name: 'Edit: the game sends Room.Info' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^or: click to switch to and/ }));
    expect((tree() as { op: string }).op).toBe('all');
  });

  it('round-trips Simple and Advanced on the same tree', () => {
    cleanup();
    render(<Host start={{ op: 'any', items: [{ kind: 'game', values: ['diku'] }, { kind: 'oob', values: ['Room.Info'] }] }} />);
    const before = screen.getByLabelText('tree').textContent;
    fireEvent.click(screen.getByRole('button', { name: 'Switch to advanced' }));
    expect(screen.getByRole('group', { name: 'ANY of these' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Switch to simple' }));
    expect(screen.getByRole('button', { name: 'Edit: the game is diku' })).toBeTruthy();
    expect(screen.getByLabelText('tree').textContent).toBe(before);
  });

  it('says a nested rule needs the advanced editor', () => {
    cleanup();
    render(<Host start={{ op: 'any', items: [{ op: 'all', items: [{ kind: 'oob', values: ['a'] }, { kind: 'oob', values: ['b'] }] }, { kind: 'oob', values: ['c'] }] }} />);
    expect(screen.getByRole('group', { name: 'ANY of these' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Switch to simple' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('Advanced: add, nest, toggle AND/OR and NOT, move, duplicate, remove', () => {
    cleanup();
    render(<Host start={{ op: 'all', items: [{ kind: 'game', values: ['diku'] }, { kind: 'oob', values: ['Room.Info'] }] }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Switch to advanced' }));
    const root = screen.getByRole('group', { name: 'ALL of these' });
    // toggle AND -> OR by clicking the joiner
    fireEvent.click(within(root).getByRole('button', { name: /^AND: click to match ANY/ }));
    expect((tree() as { op: string }).op).toBe('any');
    // NOT on the first condition
    fireEvent.click(within(screen.getByRole('group', { name: 'Condition: the game is diku' })).getByLabelText('NOT'));
    expect((tree() as { items: { not?: boolean }[] }).items[0]!.not).toBe(true);
    // a nested group
    fireEvent.click(screen.getAllByRole('button', { name: 'Add group' })[0]!);
    const t = tree() as { items: ExprNode[] };
    expect(t.items).toHaveLength(3);
    expect('items' in t.items[2]!).toBe(true);
    expect(screen.getAllByRole('group', { name: /ALL of these/ })).toHaveLength(1);
    // move the sends condition up, then duplicate and remove it
    fireEvent.click(screen.getByRole('button', { name: 'Move up: the game sends Room.Info' }));
    expect(((tree() as { items: { kind?: string }[] }).items[0]!).kind).toBe('oob');
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate: the game sends Room.Info' }));
    expect((tree() as { items: unknown[] }).items).toHaveLength(4);
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove: the game sends Room.Info' })[0]!);
    expect((tree() as { items: unknown[] }).items).toHaveLength(3);
    // multi-value editor: any-of
    const row = screen.getByRole('group', { name: 'Condition: the game is not diku' });
    fireEvent.click(within(row).getByLabelText('LPmud-type'));
    expect(JSON.stringify(tree())).toContain('"values":["diku","lp"]');
  });

  it('shows test marks as text', () => {
    cleanup();
    const start: ExprNode = { op: 'all', items: [{ kind: 'oob', values: ['Room.Info'] }] };
    const r = evalTree(start, kinds, { sends: [], family: 'mush' });
    render(<ExprBuilder<Facts> label="Suggest when" value={start} onChange={() => undefined} kinds={kinds} marks={r.marks} />);
    expect(screen.getAllByText('did not match').length).toBeGreaterThan(0);
  });
});
