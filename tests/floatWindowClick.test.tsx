import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DockFrame } from '../src/model/ModelWindows';
import { useModel } from '../src/model/store';
import type { Layout, TreeSnapshot } from '../src/model/types';
import { useSessions, useUi } from '../src/state/stores';
import { MockEngine } from '../src/api/mock';

// A relay-attached world's tab: the layout is keyed by the tab id; a package's FLOATING window and its
// DOCKED window are drawn by the same frame, and a click on a button of either reaches the engine with
// that session key, the window's tree, the node and the window (Head().Activate in the engine).
const TAB = '@home/s1';

const tree = (id: string, node: string, text: string): TreeSnapshot =>
  ({
    id,
    owner: 'pkg:me/pkg',
    session: TAB,
    surface: { title: text },
    seq: 1,
    root: { id: 'root', widget: 'stack', children: [{ id: node, widget: 'button', props: { text } }] },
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
      { window: 'setwin', surface: 'float', box: { X: 10, Y: 5, W: 40, H: 12 }, layer: 1, z: 2 },
    ],
  },
  trees: { dockw: 'tree-1', setwin: 'tree-2' },
  titles: { dockw: 'Dock', setwin: 'Settings' },
  owners: { dockw: 'pkg:me/pkg', setwin: 'pkg:me/pkg' },
  theme: {},
  state: 'normal',
} as unknown as Layout;

describe('windows of a relay-attached world', () => {
  let engine: MockEngine;
  let activate: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    engine = new MockEngine();
    useUi.setState({ engine } as never);
    useSessions.setState({ fg: TAB } as never);
    useModel.setState({ layouts: { [TAB]: layout }, trees: [tree('tree-1', 'dockbtn', 'D'), tree('tree-2', 'stylebtn', 'S')], popped: [] } as never);
    activate = vi.fn();
  });

  it('forward a click on a floating window and on a docked one with the tab as the session key', async () => {
    render(<DockFrame session={TAB} activate={activate} main={<p>main</p>} />);
    const floatBtn = await screen.findByRole('button', { name: 'S' });
    expect(floatBtn.closest('[data-window="setwin"]')).toBeTruthy();
    expect(floatBtn.closest('.mw-surface-float')).toBeTruthy();
    await userEvent.click(floatBtn);
    expect(activate).toHaveBeenLastCalledWith(TAB, expect.objectContaining({ tree: 'tree-2', node: 'stylebtn', event: 'click', window: 'setwin' }));
    await userEvent.click(screen.getByRole('button', { name: 'D' }));
    expect(activate).toHaveBeenLastCalledWith(TAB, expect.objectContaining({ tree: 'tree-1', node: 'dockbtn', event: 'click', window: 'dockw' }));
  });
});
