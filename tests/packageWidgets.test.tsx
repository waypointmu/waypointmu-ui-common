import { describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ownTitle, PackageMark, packageOf } from '../src/widgets/attribution';
import { defaultArrangement, place, regions, solve, type TreeNode } from '../src/widgets/tree';

describe('a package widget’s title', () => {
  it('shows its own title; the client says whose it is', () => {
    const pkg = packageOf('pkg:converted/aardwolf');
    expect(ownTitle('[package converted/aardwolf] Widgets', pkg)).toBe('Widgets');
    // neither another package nor the client can be claimed in front of it
    expect(ownTitle('[package converted/aardwolf] [package waypointmu/chat] Chat', pkg)).toBe('Chat');
    expect(ownTitle('[package other] ', pkg)).toBe('aardwolf');
    expect(ownTitle('[package x] mine', packageOf('user'))).toBe('[package x] mine');
    render(<PackageMark pkg={pkg} />);
    expect(screen.getByRole('img', { name: 'From package converted/aardwolf' }).getAttribute('title')).toBe('From package converted/aardwolf');
    cleanup();
    expect(render(<PackageMark pkg="c/waypointmu/waypoint-chat" />).container.innerHTML).toBe('');
  });
});

const region = (id: string, ...tabs: string[]): TreeNode => ({ kind: 'region', id, name: id, tabs });
const root: TreeNode = {
  kind: 'split',
  dir: 'row',
  sizes: [0.2, 0.6, 0.2],
  kids: [
    region('left', 'win:map'),
    { kind: 'split', dir: 'col', sizes: [0.8, 0.2], kids: [{ kind: 'text' }, { kind: 'split', dir: 'row', sizes: [0.5, 0.5], kids: [region('below-left', 'win:vitals'), region('below-right', 'win:focus')] }] },
    region('right-top', 'win:quest', 'win:campaign'),
  ],
};
const space = { x: 0, y: 0, w: 1000, h: 540 };

describe('the strip under the input line', () => {
  const at = (input: { h: number; full: boolean }, shown = true) => {
    const s = solve(root, space, (r) => shown || !r.id.startsWith('below'), undefined, input);
    return { input: s.input, box: (id: string) => s.leaves.find((p) => (p.leaf.kind === 'text' ? 'text' : p.leaf.id) === id)?.box };
  };
  it('lies under the input, under the text column only, with the sides running past it', () => {
    // the strip is not given less than BELOW_MIN (tree.ts): the text gives the difference
    const s = at({ h: 40, full: false });
    expect(s.box('text')).toEqual({ x: 200, y: 0, w: 600, h: 330 });
    expect(s.input).toEqual({ x: 200, y: 330, w: 600, h: 40 });
    expect(s.box('below-left')).toEqual({ x: 200, y: 370, w: 300, h: 170 });
    expect(s.box('below-right')).toEqual({ x: 500, y: 370, w: 300, h: 170 });
    expect(s.box('left')!.h).toBe(540);
    expect(s.box('right-top')!.h).toBe(540);
  });
  it('leaves the input at the bottom while it is empty', () => {
    expect(at({ h: 40, full: false }, false).input).toEqual({ x: 200, y: 500, w: 600, h: 40 });
  });
  it('takes no widget the layout did not put there', () => {
    const a = place({ ...defaultArrangement(), root }, ['win:map', 'win:vitals', 'win:focus', 'win:quest', 'win:campaign', 'win:new']);
    const holder = regions(a.root).find((r) => r.tabs.includes('win:new'))!;
    expect(holder.id.startsWith('below')).toBe(false);
  });
});
