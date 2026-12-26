import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DockFrame } from '../src/model/ModelWindows';
import { useModel } from '../src/model/store';
import type { Layout, TreeSnapshot } from '../src/model/types';
import { useSessions, useUi } from '../src/state/stores';
import { MockEngine } from '../src/api/mock';

// An owner's main-area layer (wpmu.ui.el elements with no window) is drawn over the output, not as a panel.
const TAB = '@home/s1';

const tree = (id: string, node: string, text: string): TreeSnapshot =>
  ({
    id,
    owner: 'pkg:me/pkg',
    session: TAB,
    surface: { title: text },
    seq: 1,
    root: { id: 'layer', widget: 'layer', layout: { dir: 'abs' }, children: [{ id: node, widget: 'button', props: { text } }] },
  }) as unknown as TreeSnapshot;

const layout = {
  session: TAB,
  head: { id: 'gui', front: 'gui', w: 120, h: 40, screen: 'main' },
  arrange: {
    head: 'gui',
    screen: 'main',
    frame: { X: 0, Y: 0, W: 0, H: 0 },
    content: { X: 0, Y: 0, W: 120, H: 40 },
    windows: [
      { window: 'console', surface: 'tile', box: { X: 0, Y: 0, W: 80, H: 40 }, layer: 0, z: 0 },
      { window: 'dockw', surface: 'dock', edge: 'right', box: { X: 80, Y: 0, W: 40, H: 40 }, layer: 0, z: 1 },
      { window: 'elmain:pkg:me/pkg', surface: 'float', box: { X: 0, Y: 0, W: 120, H: 40 }, layer: 1, z: 2, role: 'layer' },
    ],
  },
  trees: { dockw: 'tree-1', 'elmain:pkg:me/pkg': 'tree-2' },
  titles: { dockw: 'Dock', setwin: 'Settings' },
  owners: { dockw: 'pkg:me/pkg', setwin: 'pkg:me/pkg' },
  theme: {},
  state: 'normal',
} as unknown as Layout;

describe('a main-area layer', () => {
  beforeEach(() => {
    useUi.setState({ engine: new MockEngine() } as never);
    useSessions.setState({ fg: TAB } as never);
    useModel.setState({ layouts: { [TAB]: layout }, trees: [tree('tree-1', 'dockbtn', 'D'), tree('tree-2', 'stylebtn', 'S')], popped: [] } as never);
  });

  it('lies over the main area with no window around it, and its elements still work', async () => {
    const activate = vi.fn();
    render(<DockFrame session={TAB} activate={activate} main={<p>main</p>} />);
    const btn = await screen.findByRole('button', { name: 'S' });
    expect(btn.closest('.model-window')).toBeNull();
    expect(btn.closest('.mw-layer-overlay')?.parentElement?.className).toBe('dock-main');
    expect(screen.queryByText('elmain:pkg:me/pkg')).toBeNull();
    await userEvent.click(btn);
    expect(activate).toHaveBeenLastCalledWith(TAB, expect.objectContaining({ tree: 'tree-2', node: 'stylebtn', window: 'elmain:pkg:me/pkg' }));
  });

  it('keeps reserved room round the text, capped, and the player can take it back', async () => {
    const t2 = { ...tree('tree-2', 'stylebtn', 'S'), root: { ...tree('tree-2', 'stylebtn', 'S').root, props: { inset: { top: 40, right: 5000, bottom: 0, left: 0 } } } };
    useModel.setState({ trees: [tree('tree-1', 'dockbtn', 'D'), t2] } as never);
    render(<DockFrame session={TAB} activate={vi.fn()} main={<p>main</p>} />);
    const wrap = screen.getByText('main').parentElement as HTMLElement;
    expect(wrap.className).toBe('mw-main-kept');
    expect(wrap.getAttribute('style')).toContain('30%');
    await userEvent.click(screen.getByRole('button', { name: 'Hide package overlays' }));
    expect(screen.getByText('main').parentElement?.className).toBe('mw-main-whole');
    expect(screen.queryByRole('button', { name: 'S' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show package overlays' }));
    expect(screen.getByRole('button', { name: 'S' })).toBeTruthy();
  });
});
