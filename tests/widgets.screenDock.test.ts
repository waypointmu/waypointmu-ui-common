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
  it('never docks a float-only window, whatever was chosen', () => {
    const s = screenDrop(none, 'win:pad', { block: 'systems' });
    const p = screenPlace(s, [{ id: 'win:pad', floatOnly: true }], blocks, 'a/b');
    expect(p.docked).toEqual({});
    expect(p.floats['win:pad']).toBeDefined();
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
