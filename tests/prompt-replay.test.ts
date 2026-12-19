import { describe, expect, it } from 'vitest';
import { useSessions } from '../src/state/stores';
import type { SessionInfo } from '../src/api/types';

const info = (id: string, prompt?: string): SessionInfo =>
  ({ id, name: id, host: 'h', port: 1, tls: false, state: 'connected', startedAt: 0, firstSeq: 0, lastSeq: 0, unread: 0, attached: 1, remoteEcho: false, via: 'direct', prompt }) as unknown as SessionInfo;

describe('a prompt the game sent before the window loaded', () => {
  it('is read from the session list', () => {
    useSessions.setState({ prompts: {} });
    useSessions.getState().setAll([info('a', 'HP 100> '), info('b')]);
    expect(useSessions.getState().prompts).toEqual({ a: 'HP 100> ' });
  });
  it('does not overwrite a newer prompt when a session is upserted again', () => {
    useSessions.setState({ prompts: { a: 'Next> ' } });
    useSessions.getState().upsert(info('a', 'old> '));
    expect(useSessions.getState().prompts.a).toBe('Next> ');
  });
  it('keeps the game\'s colours for the input bar', () => {
    const spans = [{ s: 'CobraNet', fg: 6, b: true as const }, { s: '> ' }];
    useSessions.setState({ prompts: {}, promptSpans: {} });
    useSessions.getState().setPrompt('a', 'CobraNet> ', spans);
    expect(useSessions.getState().promptSpans.a).toEqual(spans);
    useSessions.getState().setAll([{ ...info('a', 'CobraNet> '), promptSpans: spans }]);
    expect(useSessions.getState().promptSpans.a).toEqual(spans);
  });
});
