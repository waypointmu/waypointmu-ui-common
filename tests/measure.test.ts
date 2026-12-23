import { afterEach, describe, expect, it, vi } from 'vitest';
import { charWidth, measureCells, paneCells } from '../src/lib/measure';

// A canvas whose measureText answers 0.6 em at whatever size it was told, as a monospace font does.
function stubCanvas(): void {
  const ctx = {
    font: '',
    measureText() {
      const px = parseFloat(this.font) || 0;
      return { width: px * 0.6 };
    },
  };
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) =>
    tag === 'canvas' ? { getContext: () => ctx } : Object.getPrototypeOf(document).createElement.call(document, tag)) as never);
}

afterEach(() => vi.restoreAllMocks());

describe('measureCells', () => {
  it('counts the columns of the width it is given', () => {
    stubCanvas();
    expect(charWidth('monospace', 13)).toBeCloseTo(7.8, 5);
    // 1181 px of text at 7.8 px a cell is 151 columns, not the 153 of the padded 1197
    expect(measureCells(1181, 400, 'monospace', 13, 18)?.cols).toBe(151);
    expect(measureCells(1197, 400, 'monospace', 13, 18)?.cols).toBe(153);
  });
  it('does not claim a column that is not there', () => {
    stubCanvas();
    expect(measureCells(7.8 * 100 - 0.01, 400, 'monospace', 10, 14)?.cols).toBe(129); // 6 px cells: 779.99 / 6
    expect(measureCells(0, 400, 'monospace', 10, 14)).toBeNull();
  });
});

describe('paneCells', () => {
  it('takes padding, the timestamp column and its gap off the width, and reads the font the browser applies', () => {
    stubCanvas();
    const el = document.createElement('div');
    el.className = 'output';
    el.innerHTML = '<div class="row" style="column-gap:8px"><span class="ts">12:00:00</span></div>';
    Object.defineProperty(el, 'clientWidth', { value: 1197 });
    Object.defineProperty(el, 'clientHeight', { value: 600 });
    const ts = el.querySelector('.ts') as HTMLElement;
    ts.getBoundingClientRect = () => ({ width: 55 }) as DOMRect;
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation(((e: Element) => {
      if (e === el) return { fontFamily: 'Mono', fontSize: '13px', paddingLeft: '8px', paddingRight: '8px' } as CSSStyleDeclaration;
      if (e === ts.parentElement) return { columnGap: '8px' } as CSSStyleDeclaration;
      return real(e);
    }) as never);
    // (1197 - 16 - 55 - 8) / 7.8 = 143.3
    expect(paneCells(el, 'x', 99, 18)?.cols).toBe(143);
  });
});
