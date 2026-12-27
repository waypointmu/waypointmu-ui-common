import { afterEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { MockEngine } from '../src/api/mock';
import type { SessionInfo } from '../src/api/types';
import { getBuffer, resetBuffers } from '../src/state/stores';
import { mkLine } from './helpers';

// A completely covered window gets no animation frames (WKWebView). The text area used to stay at
// whatever was drawn before the window was covered: "% Trying to connect..." and nothing after it,
// while the status said Connected.
describe('a window that gets no animation frames', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('still takes in the game\'s lines', async () => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const { startController } = await import('../src/state/controller');
    resetBuffers();
    const engine = new MockEngine({ scenario: 'empty' });
    const ctl = await startController(engine);
    const emit = (e: string, p: unknown) => (engine as unknown as { emit: (e: string, p: unknown) => void }).emit(e, p);
    vi.spyOn(engine, 'scrollback').mockResolvedValue([]);
    emit('session', { id: 'w', name: 'w', state: 'connected' } as unknown as SessionInfo);
    await new Promise((r) => setTimeout(r, 20));
    const texts = () => getBuffer('w').lines.map((l) => l.spans.map((s) => s.s).join(''));
    emit('line', mkLine('w', 1, 'Connected'));
    await waitFor(() => expect(texts()).toEqual(['Connected']));
    emit('line', mkLine('w', 2, 'banner'));
    await waitFor(() => expect(texts()).toEqual(['Connected', 'banner']));
    ctl.dispose();
  });
});
