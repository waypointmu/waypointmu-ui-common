import { describe, expect, it } from 'vitest';
import { DESKTOP_FROM, layoutOf, PHONE_BELOW, sidePane } from '../../src/files/project';

describe('the workbench layout follows the width it has', () => {
  it('chooses one view, a side pane or three parts by width', () => {
    expect(layoutOf(320)).toBe('phone');
    expect(layoutOf(PHONE_BELOW - 1)).toBe('phone');
    expect(layoutOf(PHONE_BELOW)).toBe('side');
    expect(layoutOf(DESKTOP_FROM - 1)).toBe('side');
    expect(layoutOf(DESKTOP_FROM)).toBe('desktop');
    expect(layoutOf(1920)).toBe('desktop');
  });
  it('gives the side pane 240 to 320px and leaves the editor 360px where it can', () => {
    expect(sidePane(PHONE_BELOW)).toBe(280);
    expect(sidePane(800)).toBe(320);
    for (let w = PHONE_BELOW; w < DESKTOP_FROM; w += 20) {
      expect(sidePane(w)).toBeGreaterThanOrEqual(240);
      expect(sidePane(w)).toBeLessThanOrEqual(320);
      expect(w - sidePane(w)).toBeGreaterThanOrEqual(320);
    }
  });
});
