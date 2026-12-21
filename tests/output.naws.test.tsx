import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockEngine } from '../src/api/mock';
import { useUi } from '../src/state/stores';
import { OutputPane } from '../src/components/output/OutputPane';

const observers: (() => void)[] = [];
let width = 800;
let pad = '8px';
let engine: MockEngine;

beforeEach(() => {
  vi.useFakeTimers();
  observers.length = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        observers.push(cb);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => width });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 400 });
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
    const s = real(el);
    return new Proxy(s, { get: (t, k) => (k === 'paddingLeft' || k === 'paddingRight' ? pad : Reflect.get(t, k)) });
  });
  engine = new MockEngine();
  useUi.setState({ engine });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  useUi.setState({ engine: null });
});

describe('telling the game the text pane size', () => {
  it('sends the columns of the text (without the pane padding) again after each resize', () => {
    const resize = vi.spyOn(engine, 'resize').mockResolvedValue();
    render(<OutputPane sessionId="s1" />);
    const fire = (): void => {
      act(() => {
        observers.forEach((cb) => cb());
        vi.advanceTimersByTime(300);
      });
    };
    fire();
    const first = resize.mock.calls.at(-1)![1];
    width = 400;
    fire();
    const second = resize.mock.calls.at(-1)![1];
    expect(second).toBeLessThan(first);
    // 800px with 8px padding each side has the text room of a 784px pane without padding
    width = 800;
    fire();
    const padded = resize.mock.calls.at(-1)![1];
    pad = '0px';
    width = 784;
    fire();
    expect(padded).toBe(resize.mock.calls.at(-1)![1]);
  });
});
