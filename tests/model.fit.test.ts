import { describe, expect, it } from 'vitest';
import { artScale, isArt, overflowAbove } from '../packages/model-view/src/fitArt';
import { childStyle } from '../packages/model-view/src/layout';
import type { Node } from '../packages/model-view/src/types';

const node = (n: unknown): Node => n as Node;
const line = node({ widget: 'label', props: { style: { css: { 'white-space': 'pre', 'font-size': '31px' } } } });

describe('preformatted art', () => {
  it('is drawn smaller to fit its box, never larger', () => {
    expect(isArt(node({ widget: 'col', children: [line, line, line] }))).toBe(true);
    expect(isArt(node({ widget: 'col', children: [line] }))).toBe(false);
    expect(artScale(400, 200, 200, 190)).toBe(0.5);
    expect(artScale(100, 100, 200, 200)).toBe(1);
    expect(artScale(100, 300, 200, 150)).toBe(0.5);
  });
});

describe('a picture sized by its style', () => {
  it('takes no share of the room left in a row, so an icon stays beside its words', () => {
    const icon = node({ widget: 'image', props: { style: { css: { width: '15px', height: '15px' } } } });
    expect(childStyle(icon, 'row').flex).toBe('0 1 auto');
    expect(childStyle(node({ widget: 'image' }), 'row').flex).toBe('1 1 0px');
  });
});

describe('the room art has', () => {
  it('is measured at the panel, when the boxes between grow with what they hold', () => {
    const size = (el: Element, scroll: number, client: number) => Object.defineProperties(el, { scrollHeight: { value: scroll }, clientHeight: { value: client } });
    const panel = document.createElement('div');
    panel.className = 'ws-content';
    const box = panel.appendChild(document.createElement('div'));
    const art = box.appendChild(document.createElement('div'));
    size(panel, 260, 200);
    size(box, 240, 240);
    expect(overflowAbove(art).over).toBe(60);
  });
});
