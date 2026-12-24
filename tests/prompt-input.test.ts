import { describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { MockEngine } from '../src/api/mock';
import type { Line, SessionInfo } from '../src/api/types';
import { getBuffer, resetBuffers, useSessions, useSettings } from '../src/state/stores';

const info = (id: string): SessionInfo => ({ id, name: id, state: 'connected' }) as unknown as SessionInfo;
const texts = (id: string): string[] => getBuffer(id).lines.map((l) => l.spans.map((s) => s.s).join(''));
const game = (session: string, seq: number, s: string, prompt = false): Line =>
  ({ session, seq, ts: 1, kind: 'game', spans: [{ s }], ...(prompt ? { prompt: true as const } : {}) }) as Line;

async function boot() {
  const { startController } = await import('../src/state/controller');
  resetBuffers();
  useSessions.setState({ prompts: {}, promptSpans: {} });
  const engine = new MockEngine({ scenario: 'empty' });
  const ctl = await startController(engine);
  const emit = (e: string, p: unknown) => (engine as unknown as { emit: (e: string, p: unknown) => void }).emit(e, p);
  return { ctl, emit };
}

// A relay-attached world sends its prompt as a line flagged prompt; a direct session sends a "prompt"
// event. Either way it is the input line's, the newest replaces the one before, and none is output.
describe('the game prompt lands in the input line', () => {
  it('an attached world: prompt lines are not output, the newest replaces the previous', async () => {
    const { ctl, emit } = await boot();
    emit('session', info('@r/g'));
    emit('line', game('@r/g', 1, 'You are in a room.'));
    emit('line', game('@r/g', 2, '>', true));
    expect(useSessions.getState().prompts['@r/g']).toBe('>');
    emit('line', game('@r/g', 3, 'CobraNet>', true));
    ctl.flush();
    expect(useSessions.getState().prompts['@r/g']).toBe('CobraNet>');
    expect(texts('@r/g')).toEqual(['You are in a room.']);
    ctl.dispose();
  });

  it('no leakage between worlds', async () => {
    const { ctl, emit } = await boot();
    emit('session', info('@r/a'));
    emit('session', info('@r/b'));
    emit('line', game('@r/a', 1, 'A> ', true));
    expect(useSessions.getState().prompts['@r/a']).toBe('A> ');
    expect(useSessions.getState().prompts['@r/b']).toBeUndefined();
    ctl.dispose();
  });

  it('a direct session: the prompt event sets it, an empty one clears it', async () => {
    const { ctl, emit } = await boot();
    emit('session', info('d1'));
    emit('prompt', { session: 'd1', text: 'HP 10> ' });
    expect(useSessions.getState().prompts.d1).toBe('HP 10> ');
    emit('prompt', { session: 'd1', text: '' });
    expect(useSessions.getState().prompts.d1).toBe('');
    ctl.dispose();
  });

  it('setting off: prompts are lines of output again and the input line has none', async () => {
    const { ctl, emit } = await boot();
    useSettings.setState((s) => ({ settings: { ...s.settings, promptInInput: false } }));
    emit('session', info('@r/c'));
    emit('line', game('@r/c', 1, 'CobraNet>', true));
    emit('prompt', { session: 'd2', text: 'HP> ' });
    ctl.flush();
    await new Promise((r) => setTimeout(r, 40));
    expect(texts('@r/c')).toEqual(['CobraNet>']);
    expect(texts('d2')).toEqual(['HP> ']);
    useSettings.setState((s) => ({ settings: { ...s.settings, promptInInput: true } }));
    ctl.dispose();
  });

  it('prompts in a loaded page are not output; the newest is the prompt', async () => {
    const { startController } = await import('../src/state/controller');
    resetBuffers();
    useSessions.setState({ prompts: {}, promptSpans: {} });
    const engine = new MockEngine({ scenario: 'empty' });
    const ctl = await startController(engine);
    const emit = (e: string, p: unknown) => (engine as unknown as { emit: (e: string, p: unknown) => void }).emit(e, p);
    vi.spyOn(engine, 'scrollback').mockResolvedValue([
      game('@r/p', 1, 'hello'),
      game('@r/p', 2, '>', true),
      game('@r/p', 3, 'CobraNet>', true),
    ]);
    emit('session', info('@r/p'));
    await waitFor(() => expect(texts('@r/p')).toEqual(['hello']));
    expect(useSessions.getState().prompts['@r/p']).toBe('CobraNet>');
    ctl.dispose();
  });
});
