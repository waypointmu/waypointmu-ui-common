// Flex keys of a node's layout as CSS (waypointmu docs/design/41 section 4).
import { describe, expect, it } from 'vitest';
import { childStyle, containerStyle } from '../packages/model-view/src/layout';
import { convert, newIndex } from '../packages/model-view/src/gplus/convert';
import type { Node, NodeLayout } from '../packages/model-view/src/types';

const node = (widget: string, layout: NodeLayout): Node => ({ id: 'n', widget, layout });

describe('flex layout', () => {
  it('places a child by grow, shrink and basis', () => {
    expect(childStyle(node('label', { grow: 2 }), 'row').flex).toBe('2 1 auto');
    expect(childStyle(node('label', { basis: '8c', shrink: 3 }), 'row').flex).toBe('0 3 64px');
    expect(childStyle(node('label', { shrink: 0, w: '40px' }), 'row').flex).toBe('0 0 40px');
    expect(childStyle(node('gauge', { grow: 1, weight: 2 }), 'col').flex).toBe('1 1 0px');
    expect(childStyle(node('label', { align_self: 'end' }), 'row').alignSelf).toBe('flex-end');
  });
  it('arranges a container by justify, align and wrap', () => {
    const st = containerStyle(
      node('row', { dir: 'row', justify: 'space-between', align: 'center', wrap: true }),
    );
    expect(st).toMatchObject({
      justifyContent: 'space-between',
      alignItems: 'center',
      flexWrap: 'wrap',
      alignContent: 'flex-start',
    });
  });
  it('leaves a layout without flex keys as it was', () => {
    expect(childStyle(node('label', { weight: 2 }), 'row').flex).toBe('2 1 0px');
    expect(containerStyle(node('row', { dir: 'row' })).justifyContent).toBeUndefined();
  });
});

describe('flex in a GMCP+ screen', () => {
  it('takes the flex properties into the layout', () => {
    const out = convert(
      {
        id: 'r',
        widget: 'hbox',
        props: { justify: 'center', wrap: true },
        children: [{ id: 'a', widget: 'label', props: { grow: 2, basis: '8c', 'align-self': 'end' } }],
      },
      { frames: {}, scale: 1 },
      newIndex(),
    );
    expect(out.layout).toMatchObject({ justify: 'center', wrap: true });
    expect(out.children?.[0]?.layout).toEqual({ grow: 2, basis: '8c', align_self: 'end' });
  });
});
