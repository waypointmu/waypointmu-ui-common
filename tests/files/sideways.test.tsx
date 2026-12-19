// The File Manager never scrolls sideways, and its chrome is not text (docs/files-ux.md, "Never sideways, never selectable chrome").
// jsdom has no layout, so the rules are checked where they live: the stylesheet's text, and the guard that puts a pane back.
import { readFileSync } from 'node:fs';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { HOLD_SIDEWAYS, useHoldSideways } from '../../src/files/holdSideways';

afterEach(cleanup);
const css = (p: string): string => readFileSync(`src/files/${p}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** the declarations of every rule whose selector list contains `sel` */
function rulesFor(text: string, sel: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].split(',').some((s) => s.trim() === sel)) out.push(m[2].replace(/\s+/g, ' ').trim());
  }
  return out;
}
const has = (text: string, sel: string, decl: RegExp): boolean => rulesFor(text, sel).some((d) => decl.test(d));

describe('no sideways scrolling', () => {
  const files = css('files.css');
  it.each(['.wpf', '.wpf-card', '.wpa', '.wpa-editor', '.wpa-results', '.wpp-results', '.wpp-scroll'])('%s is overflow-x: hidden with min-width: 0', (sel) => {
    expect(has(files, sel, /overflow-x: hidden/)).toBe(true);
    expect(has(files, sel, /min-width: 0/)).toBe(true);
  });
  it('the drawer scrolls inside itself and no further', () => {
    expect(has(files, '.wbres-body', /overscroll-behavior: contain/)).toBe(true);
    expect(has(files, '.wpp-scroll', /overscroll-behavior: contain/)).toBe(true);
  });
  it('a wide thing has its own scroll container', () => {
    expect(has(files, '.wpf-xscroll', /overflow-x: auto/)).toBe(true);
  });
});

describe('chrome is not selectable, content is', () => {
  const files = css('files.css');
  it('the roots are user-select: none', () => {
    expect(has(files, '.wpf', /user-select: none/)).toBe(true);
    expect(has(files, '.wpa', /user-select: none/)).toBe(true);
  });
  it('tabs, buttons, labels, titles and the editor gutter are never selected', () => {
    const rule = files.match(/\.wpf :is\(button, summary, label[^)]*\)\s*\{[^}]*\}/)?.[0] ?? '';
    for (const w of ['button', 'summary', 'label', "[role='tab']", 'h4']) expect(rule).toContain(w);
    expect(rule).toMatch(/user-select: none/);
    expect(has(files, '.wpf .cm-gutters', /user-select: none/)).toBe(true);
  });
  it('the editor text, command output, report text and diffs stay selectable', () => {
    const rule = files.match(/\.wpf :is\(input, textarea, pre[^)]*\)[^{]*\{[^}]*\}/)?.[0] ?? '';
    for (const w of ['pre', 'code', 'td', '.cm-content', "[role='status']"]) expect(rule).toContain(w);
    expect(rule).toMatch(/user-select: text/);
  });
});

describe('a pane a dragged selection scrolled sideways is put back', () => {
  function Host({ cls }: { cls: string }) {
    useHoldSideways();
    return <div data-testid="pane" className={cls} />;
  }
  const scrollTo = (el: HTMLElement, left: number): void => {
    let v = left;
    Object.defineProperty(el, 'scrollLeft', { configurable: true, get: () => v, set: (x: number) => void (v = x) });
    el.dispatchEvent(new Event('scroll'));
  };
  it('resets the roots and panes in the list, once the scroll event reaches the document', () => {
    const { getAllByTestId } = render(
      <>
        <Host cls="wpf-card" />
        <Host cls="wpa-results" />
        <Host cls="wpg-game" />
      </>,
    );
    for (const el of getAllByTestId('pane')) {
      // scroll events do not bubble, but the guard listens in the capture phase on the document
      let v = 400;
      Object.defineProperty(el, 'scrollLeft', { configurable: true, get: () => v, set: (x: number) => void (v = x) });
      el.dispatchEvent(new Event('scroll'));
      expect(v).toBe(0);
    }
  });
  it('leaves a container that is allowed to scroll sideways alone, and names the panes it holds', () => {
    const { container } = render(<div className="wpf-xscroll" />);
    const el = container.firstElementChild as HTMLElement;
    scrollTo(el, 300);
    expect(el.scrollLeft).toBe(300);
    for (const c of ['.wpf', '.wpf-card', '.wpa', '.wpa-results', '.wpg-pane', '.wbres-body']) expect(HOLD_SIDEWAYS).toContain(c);
    expect(HOLD_SIDEWAYS).not.toContain('wpf-xscroll');
  });
});
