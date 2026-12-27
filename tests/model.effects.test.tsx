// A package's node styles: hover, animation, containment, clickable containers and checkboxes.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NodeView, type Node } from '../packages/model-view/src';
import { qssStyle } from '../packages/model-view/src/qss';
import { nodeStyle } from '../packages/model-view/src/theme';

afterEach(cleanup);

function draw(node: Node) {
  const activate = vi.fn();
  const view = render(<NodeView node={node} tree="t" window="w" session="s" activate={activate} />);
  const sent = (): [string, string][] => activate.mock.calls.map((c) => [c[1].node, c[1].event]);
  return { ...view, activate, sent };
}
const node = (id: string, widget: string, props: Node['props'] = {}, extra: Partial<Node> = {}): Node => ({
  id,
  widget,
  props,
  ...extra,
});
const at = (c: Element, id: string): HTMLElement => c.querySelector<HTMLElement>(`[data-node="${id}"]`)!;

describe('what a style may not do', () => {
  it('fetches nothing', () => {
    for (const bad of [
      'u\\72l(http://x/a.png)',
      'image-set("http://x/a.png" 1x)',
      'url("http://x/a.png"',
      'url (x) url(http://x',
      'image("http://x/a.png")',
    ])
      expect(qssStyle({ css: { 'background-image': bad } }), bad).toEqual({});
    expect(qssStyle({ gradient: [{ at: 0, color: 'red), url(http://x' }, { at: 1, color: '#000000' }] })).toEqual({});
    expect(qssStyle({ css: { 'background-image': 'url("data:image/png;base64,AA==")' } })).toEqual({
      backgroundImage: 'url("data:image/png;base64,AA==")',
    });
  });

  it('leaves its box', () => {
    const st = nodeStyle(
      node('n', 'label', {
        style: {
          css: {
            position: 'fixed',
            'z-index': '9',
            top: '-50px',
            inset: '0',
            'margin-top': '-40px',
            margin: '0 0 0 calc(0px - 9px)',
            'margin-bottom': '4px',
            overflow: 'visible',
            animation: 'x 1ms infinite',
            transition: 'color 0.2s',
          },
        },
      }),
    );
    expect(st).toEqual({ marginBottom: '4px', transition: 'color 0.2s' });
  });
});

describe('hover and animation', () => {
  it('applies the hover value while the pointer is on the node', () => {
    const { container } = draw(
      node('n', 'col', { style: { css: { color: 'red' }, hover: { css: { color: 'blue', position: 'fixed' } } } }),
    );
    const el = at(container, 'n');
    expect(el.hasAttribute('data-fx')).toBe(true);
    expect(el.style.color).toBe('red');
    fireEvent.pointerEnter(el);
    expect(el.style.color).toBe('blue');
    expect(el.style.position).toBe('');
    fireEvent.pointerLeave(el);
    expect(el.style.color).toBe('red');
  });

  it('writes keyframes from data, clamps the pace and drops what is not a plain value', () => {
    const { container } = draw(
      node('n', 'label', {
        text: 'x',
        style: {
          animate: {
            ms: 5,
            iterations: 'infinite',
            direction: 'alternate',
            frames: [
              { at: 0, css: { opacity: '1', position: 'fixed', color: 'red} body{color:blue' } },
              { at: 1, css: { opacity: '0.4', 'background-position': 'url(http://x)' } },
            ],
          },
        },
      }),
    );
    const anim = at(container, 'n').style.animation;
    expect(anim).toContain('334ms');
    expect(anim).toContain('infinite');
    const css = document.head.querySelector('style[data-mw-motion]')!.textContent!;
    expect(css).toMatch(/@keyframes mwk-\w+\{0%\{opacity:1\}100%\{opacity:0\.4\}\}/);
    expect(css).not.toContain('body');
    expect(css).not.toContain('url');
  });
});

describe('art under reduced motion', () => {
  it('loses its own animations', () => {
    const was = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce') })) as unknown as typeof window.matchMedia;
    try {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"><animate attributeName="opacity" values="0;1" dur="1s"/></rect></svg>';
      const { container } = draw(node('a', 'canvas', { alt: 'x', viewBox: [0, 0, 1, 1], layers: [{ key: 'a', x: 0, y: 0, w: 1, h: 1, svg }] }));
      const root = container.querySelector('[data-layer="a"]')!.shadowRoot!;
      expect(root.querySelector('rect')).not.toBeNull();
      expect(root.querySelector('animate')).toBeNull();
    } finally {
      window.matchMedia = was;
    }
  });
});

describe('clickable containers', () => {
  const card = node(
    'card',
    'col',
    {},
    {
      on: { click: { callback: 'c' } },
      children: [node('t', 'label', { text: 'title' }), node('b', 'button', { text: 'go' }, { on: { click: { callback: 'b' } } })],
    },
  );

  it('keeps its layout, fires for its content and not for a control inside it', () => {
    const { container, sent } = draw(card);
    fireEvent.click(screen.getByText('title'));
    fireEvent.click(screen.getByText('go'));
    fireEvent.keyDown(at(container, 'card'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByText('go'), { key: 'Enter' });
    expect(sent()).toEqual([
      ['card', 'click'],
      ['b', 'click'],
      ['card', 'click'],
    ]);
    expect(at(container, 'card').getAttribute('role')).toBe('group');
    expect(at(container, 't')).not.toBeNull();
  });

  it('is a button when it holds no control, and works as a box too', () => {
    const { container, sent } = draw(
      node('x', 'box', {}, { on: { click: { callback: 'c' } }, children: [node('t', 'label', { text: 'only' })] }),
    );
    expect(at(container, 'x').getAttribute('role')).toBe('button');
    fireEvent.click(screen.getByText('only'));
    expect(sent()).toEqual([['x', 'click']]);
  });
});

describe('controls and placed children', () => {
  it('draws a checkbox', () => {
    draw(node('c', 'toggle', { text: 'Auto', value: true, look: 'check' }));
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('places children by x and y inside a clipped container', () => {
    const { container } = draw(
      node('s', 'col', {}, { layout: { dir: 'abs', h: '80px' }, children: [node('k', 'label', { text: 'k' }, { layout: { x: '10px', y: '4px', w: '20px', h: '8px' } })] }),
    );
    expect(at(container, 's').style.overflow).toBe('clip');
    expect(at(container, 'k').style.left).toBe('10px');
  });
});
