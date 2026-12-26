// A window the window manager found no room for is still the widget container's to place; and a
// package panel's scrolling part has a height.
import { describe, expect, it } from 'vitest';
import { containedWindows } from '../src/widgets/sources';
import { fillsDown } from '../src/widgets/WidgetBody';
import { labelledWidth } from '../src/slots/RichRow';
import type { Layout } from '../src/model/types';

const win = (window: string, hidden?: boolean, reason?: string) => ({ window, surface: 'dock', edge: 'bottom', hidden, reason, box: { X: 0, Y: 0, W: 1, H: 1 } });

describe('package panels in the widget container', () => {
  it('keeps windows hidden only for room, so the text size cannot make them come and go', () => {
    const wins = [win('shown'), win('low', true, 'below-min'), win('small', true, 'small'), win('drawer', true, 'drawer'), win('user', true, 'user'), win('tab', true, 'tab')];
    const layout = { session: 's', arrange: { windows: wins }, trees: Object.fromEntries(wins.map((w) => [w.window, `t-${w.window}`])) } as unknown as Layout;
    expect(containedWindows(layout, []).map((p) => p.window).sort()).toEqual(['drawer', 'low', 'shown', 'small']);
  });

  it('gives a column with a growing part the height of the panel', () => {
    const stack = { id: 's', widget: 'stack', layout: { weight: 1, overflow: 'scroll' } };
    expect(fillsDown({ id: 'r', widget: 'col', children: [stack] } as never)).toBe(true);
    expect(fillsDown({ id: 'r', widget: 'col', children: [{ id: 'x', widget: 'col', children: [stack] }] } as never)).toBe(true);
    expect(fillsDown({ id: 'r', widget: 'col', children: [{ id: 't', widget: 'text' }] } as never)).toBe(false);
    expect(fillsDown({ id: 'r', widget: 'row', children: [stack] } as never)).toBe(false);
  });

  it('knows the usual quick buttons fit a narrow row with their labels', () => {
    const items = ['Look', 'Inventory', 'Who'].map((label) => ({ id: label, label, icon: 'x' }));
    expect(labelledWidth(items)).toBeLessThan(360);
  });
});
