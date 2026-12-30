import { expect, test } from 'vitest';
import { noteZoom } from '../src/lib/fitNotes';

test('only a line that just misses the screen is scaled to it', () => {
  expect(noteZoom('x'.repeat(40), 450, 10)).toBeUndefined();
  expect(noteZoom('x'.repeat(50), 450, 10)).toBeCloseTo(450 / 510, 2);
  expect(noteZoom('x'.repeat(64), 450, 10)).toBeUndefined();
});
