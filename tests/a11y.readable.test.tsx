// Readable game colours: on in Accessibility mode, off in the standard window unless asked; stored with the other preferences.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetA11y, useA11y } from '../src/a11y/store';
import { useRenderOptions } from '../src/state/hooks';
import { resetStores } from '../src/state/stores';

beforeEach(() => {
  resetStores();
  resetA11y();
  window.localStorage.clear();
});

describe('readable game colours', () => {
  it('defaults: on while Accessibility mode is on, off in the standard window', () => {
    const { result } = renderHook(() => useRenderOptions());
    expect(result.current.readable).toBe(false);
    act(() => useA11y.getState().set({ enabled: true }));
    expect(result.current.readable).toBe(true);
  });
  it('the switch turns it off in the mode; the standard-window switch turns it on when the mode is off', () => {
    const { result } = renderHook(() => useRenderOptions());
    act(() => useA11y.getState().set({ enabled: true, readableColours: false }));
    expect(result.current.readable).toBe(false);
    act(() => useA11y.getState().set({ enabled: false, readableColoursStandard: true }));
    expect(result.current.readable).toBe(true);
  });
  it('the choices are kept with the other Accessibility preferences', () => {
    useA11y.getState().set({ readableColours: false, readableColoursStandard: true });
    const stored = JSON.parse(window.localStorage.getItem('wpmu.a11y.v1')!);
    expect(stored.readableColours).toBe(false);
    expect(stored.readableColoursStandard).toBe(true);
  });
});
