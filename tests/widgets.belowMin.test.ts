import { describe, expect, it } from 'vitest';
import { BELOW_MIN, solve, type TreeNode } from '../src/widgets/tree';

// A package's bottom strip given as a share of a taller window came out too low to read its panels.
describe('the strip below the input', () => {
  const tree = {
    kind: 'split',
    dir: 'col',
    sizes: [0.85, 0.15],
    kids: [{ kind: 'text' }, { kind: 'region', id: 'below', name: 'Below', tabs: ['a'] }],
  } as unknown as TreeNode;
  const at = (h: number) => solve(tree, { x: 0, y: 0, w: 800, h }, () => true).leaves.map((l) => l.box.h);

  it('keeps a readable height, taken from the text', () => {
    const [text, strip] = at(700);
    expect(strip).toBe(BELOW_MIN);
    expect(text + strip).toBe(700);
  });
  it('keeps its share where that is more, and never takes the larger part', () => {
    expect(at(2000)[1]).toBe(300);
    expect(at(200)[1]).toBe(80);
  });
});
