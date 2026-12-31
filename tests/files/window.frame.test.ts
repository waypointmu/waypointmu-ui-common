import { describe, expect, it } from 'vitest';
import { fitFrame } from '../../src/files/useWindowFrame';

describe('the File Manager window', () => {
  const size = { w: 900, h: 620 };
  it('sits in the middle of a large app window', () => {
    expect(fitFrame(size, null, 1600, 1000)).toEqual({ w: 900, h: 620, x: 350, y: 190 });
  });
  it('takes nearly all of a small one', () => {
    expect(fitFrame(size, null, 700, 480)).toEqual({ w: 676, h: 456, x: 12, y: 12 });
  });
  it('stays inside wherever it was left', () => {
    expect(fitFrame(size, { x: -400, y: 900 }, 1200, 800)).toEqual({ w: 900, h: 620, x: 0, y: 180 });
  });
});
