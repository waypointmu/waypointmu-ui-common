import { describe, expect, it } from 'vitest';
import { runStyle } from '../packages/model-view/src/qss';
import { childStyle } from '../packages/model-view/src/layout';
import type { Node } from '../packages/model-view/src/types';

describe('a run of words', () => {
  it('takes letter spacing, a transform and an opacity, and nothing out of range', () => {
    expect(runStyle({ t: 'x', ls: 1, tt: 'uppercase', op: 0.5 })).toEqual({ letterSpacing: '1px', textTransform: 'uppercase', opacity: 0.5 });
    expect(runStyle({ t: 'x', ls: 900, tt: 'url(x)', op: 3 })).toEqual({});
  });
  it('sits on its row on the baseline when asked', () => {
    const n = { widget: 'label', layout: { align_self: 'baseline' } } as unknown as Node;
    expect(childStyle(n, 'row').alignSelf).toBe('baseline');
  });
});
