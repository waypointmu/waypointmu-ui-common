import { describe, expect, it } from 'vitest';
import { crowded } from '../src/widgets/headFit';

describe('a title bar', () => {
  it('drops the spare buttons when a tab name would be cut', () => {
    expect(crowded(320, [60, 90, 70], 5)).toBe(true);
    expect(crowded(360, [60, 90, 70], 5)).toBe(false);
    expect(crowded(300, [80], 5)).toBe(false);
    expect(crowded(0, [80], 5)).toBe(false);
  });
});
