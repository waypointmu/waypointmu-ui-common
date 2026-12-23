import { describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { MockEngine } from '../src/api/mock';
import type { SessionInfo } from '../src/api/types';
import { getBuffer, resetBuffers } from '../src/state/stores';
import { mkLine } from './helpers';

const info = (id: string): SessionInfo => ({ id, name: 'trek', state: 'connected' }) as unknown as SessionInfo;
const texts = (id: string): string[] => getBuffer(id).lines.map((l) => l.spans.map((s) => s.s).join(''));

// A relay's session is first heard of after the window started (its link comes up later). Its
// text area used to show only the live lines that came afterwards: empty when none had, and
// without the lines this computer kept of the tab from earlier runs.
describe('a session that appears after the window started', () => {
  it('shows the engine\'s scrollback of it, earlier history first, once', async () => {
    const { startController } = await import('../src/state/controller');
    resetBuffers();
    const engine = new MockEngine({ scenario: 'empty' });
    const ctl = await startController(engine);
    const emit = (e: string, p: unknown) => (engine as unknown as { emit: (e: string, p: unknown) => void }).emit(e, p);
    const earlier = [mkLine('@q/g2', 0, 'kept from last run'), mkLine('@q/g2', 0, '--- history restored from this computer (1 lines) ---')];
    vi.spyOn(engine, 'scrollback').mockResolvedValue([...earlier, mkLine('@q/g2', 1, 'replayed one')]);
    emit('session', info('@q/g2'));
    // a live line (the replay of the relay's backlog) arrives as well
    emit('line', mkLine('@q/g2', 1, 'replayed one'));
    await waitFor(() => expect(texts('@q/g2')).toContain('kept from last run'));
    await new Promise((r) => setTimeout(r, 60)); // the batched flush has run by now
    expect(texts('@q/g2')).toEqual(['kept from last run', '--- history restored from this computer (1 lines) ---', 'replayed one']);
    expect(getBuffer('@q/g2').exhausted).toBe(true); // nothing older to page in
    ctl.dispose();
  });

  it('with no lines at all the tab shows the kept history alone', async () => {
    const { startController } = await import('../src/state/controller');
    resetBuffers();
    const engine = new MockEngine({ scenario: 'empty' });
    const ctl = await startController(engine);
    const emit = (e: string, p: unknown) => (engine as unknown as { emit: (e: string, p: unknown) => void }).emit(e, p);
    vi.spyOn(engine, 'scrollback').mockResolvedValue([mkLine('@q/g3', 0, 'kept')]);
    emit('session', info('@q/g3'));
    await waitFor(() => expect(texts('@q/g3')).toEqual(['kept']));
    ctl.dispose();
  });

  it('a session already known is not loaded again by its state changes', async () => {
    const { startController } = await import('../src/state/controller');
    resetBuffers();
    const engine = new MockEngine({ scenario: 'empty' });
    const ctl = await startController(engine);
    const emit = (e: string, p: unknown) => (engine as unknown as { emit: (e: string, p: unknown) => void }).emit(e, p);
    const scroll = vi.spyOn(engine, 'scrollback').mockResolvedValue([]);
    emit('session', info('@q/g4'));
    emit('session', { ...info('@q/g4'), state: 'ended' });
    await new Promise((r) => setTimeout(r, 30));
    expect(scroll).toHaveBeenCalledTimes(1);
    ctl.dispose();
  });
});
