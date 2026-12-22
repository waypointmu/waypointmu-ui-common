import { beforeEach, describe, expect, it } from 'vitest';
import { containedWindows } from '../src/widgets/sources';
import { defaultArrangement, place, regions } from '../src/widgets/tree';
import { useModel } from '../src/model/store';
import type { Layout } from '../src/model/types';

// The layout the engine posts for a relay-attached world's tab: the console plus two package windows
// docked right. The shell offers each as "win:<id>" and places it in a right region.
const TAB = '@home/s1';
const layout = {
  session: TAB,
  arrange: {
    windows: [
      { window: 'console', surface: 'tile', hidden: false, layer: 0, z: 0, box: { X: 0, Y: 0, W: 1, H: 1 } },
      { window: 'waypoint-room', surface: 'dock', edge: 'right', hidden: false, layer: 0, z: 0, box: { X: 0, Y: 0, W: 1, H: 1 } },
      { window: 'waypoint-chat', surface: 'dock', edge: 'right', hidden: false, layer: 0, z: 0, box: { X: 0, Y: 0, W: 1, H: 1 } },
    ],
  },
  trees: { console: 't0', 'waypoint-room': 't1', 'waypoint-chat': 't2' },
  titles: { 'waypoint-room': 'Room', 'waypoint-chat': 'Chat' },
} as unknown as Layout;

describe('package windows of a relay-attached world', () => {
  beforeEach(() => useModel.setState({ popped: [] } as never));

  it('are the windows the container offers (not the console)', () => {
    expect(containedWindows(layout, undefined).map((p) => p.window).sort()).toEqual(['waypoint-chat', 'waypoint-room']);
  });

  it('are each placed in a region, and the regions that hold none stay empty (they take no room)', () => {
    const a = place(defaultArrangement(), ['win:waypoint-room', 'win:waypoint-chat']);
    const held = regions(a.root).flatMap((r) => r.tabs);
    expect(held).toContain('win:waypoint-room');
    expect(held).toContain('win:waypoint-chat');
    // a window the layout does not hold (the stray empty layout) leaves the arrangement without it
    expect(regions(place(defaultArrangement(), []).root).flatMap((r) => r.tabs)).toEqual([]);
  });
});
