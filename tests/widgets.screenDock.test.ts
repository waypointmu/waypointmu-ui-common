import { describe, expect, it } from 'vitest';
import { fromScreenView, parseBlock, screenDrop, screenOf, screenPlace, screenView } from '../src/widgets/screenDock';
import { defaultArrangement, parse, undock } from '../src/widgets/tree';

const blocks = [parseBlock('systems'), parseBlock('target * opponent')];
const none = { docks: {}, front: {}, floats: {}, closed: [] };

describe('widgets on a whole-console screen', () => {
  it('keeps a named window in its block, puts leftovers behind, and leaves strangers away', () => {
    const p = screenPlace(none, [{ id: 'win:lotj-opponent', pkg: 'a/b' }, { id: 'gp:chat' }, { id: 'win:other', pkg: 'c/d' }], blocks, 'a/b');
    expect(p.docked).toEqual({ target: ['win:lotj-opponent', 'gp:chat'] });
    expect(p.front).toEqual({ target: 'win:lotj-opponent' });
    expect(p.floats).toEqual({});
  });
  it('floats a window over the screen only when the window manager floats it', () => {
    const at = { x: 0.2, y: 0.2, w: 0.3, h: 0.3 };
    expect(screenPlace(none, [{ id: 'win:pad', floatOnly: true, float: at }], blocks, 'a/b').floats['win:pad']).toEqual(at);
    expect(screenPlace(none, [{ id: 'win:pad', floatOnly: true }], blocks, 'a/b').floats).toEqual({});
  });
  it('saves the screen apart from the usual arrangement, and reads it back', () => {
    const base = defaultArrangement();
    const view = screenView(base, 'a/b/deck', {});
    const next = fromScreenView(base, { ...view, screens: { 'a/b/deck': screenDrop(screenOf(view, 'a/b/deck'), 'gp:chat', { block: 'systems' }) } }, 'a/b/deck');
    expect(next.root).toEqual(base.root);
    expect(parse(JSON.stringify(next)).screens?.['a/b/deck']?.docks).toEqual({ 'gp:chat': 'systems' });
  });
  it('takes a float-only window out of a usual region', () => {
    const a = undock({ ...defaultArrangement(), root: { kind: 'split', dir: 'row', sizes: [0.3, 0.7], kids: [{ kind: 'region', id: 'l', name: 'Left', tabs: ['win:pad'], active: 'win:pad' }, { kind: 'text' }] } } as never, { 'win:pad': { x: 0, y: 0, w: 0.3, h: 0.3 } });
    expect(a.floats['win:pad']).toBeDefined();
    expect(JSON.stringify(a.root)).not.toContain('win:pad');
  });
});

describe('the client\'s own widgets on a whole-console screen', () => {
  it('are placed under their c/waypointmu ids, once; another package\'s stay away', () => {
    const got = screenPlace(
      { docks: {}, front: {}, floats: {}, closed: [] },
      [{ id: 'win:waypoint-chat', pkg: 'c/waypointmu/waypoint-chat' }, { id: 'win:theirs', pkg: 'dev/someone/thing' }],
      [{ name: 'side', takes: ['*'] }],
      'mu/typhon/core',
    );
    expect(got.docked).toEqual({ side: ['win:waypoint-chat'] });
  });
});
