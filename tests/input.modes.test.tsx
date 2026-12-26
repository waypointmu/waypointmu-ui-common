// The chip in the input line: CMD until the player picks a mode; then the line goes through the
// engine's mode send with what is shown, a password prompt never does, and Esc returns to CMD.
import '../packages/wp-screenreader/tests/testHost';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputLine } from '../src/components/input/InputLine';
import { useInputModeStore } from '../src/components/input/inputModes';
import { resetStores, useSessions, useUi } from '../src/state/stores';
import type { EngineAPI, SessionInfo } from '../src/api/types';

const send = vi.fn(() => Promise.resolve());
const sets = [{ package: 'me/p', modes: [{ id: 'say', label: 'SAY', prefix: 'say ' }] }];
const engine = new Proxy(
  { inputModeSend: send, inputModes: () => Promise.resolve(sets), on: () => () => undefined, input: vi.fn(() => Promise.resolve()) } as Record<string, unknown>,
  { get: (t, k: string) => t[k] ?? (k === 'then' ? undefined : () => Promise.resolve(k === 'history' ? { entries: [], total: 0 } : undefined)) },
) as unknown as EngineAPI;

beforeEach(() => {
  localStorage.clear();
  resetStores();
  useInputModeStore.setState({ sets: {}, chosen: {}, names: {}, off: [] });
  send.mockClear();
  useUi.setState({ engine });
  useSessions.getState().upsert({ id: 's', name: 'w', worldId: 'w', host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1 } as SessionInfo);
  useSessions.getState().setFg('s');
});
afterEach(() => cleanup());

describe('input modes in the input line', () => {
  it('sends through the mode only once the player picks it, and Esc leaves it', async () => {
    const v = render(<InputLine sessionId="s" remoteEcho={false} />);
    const box = v.container.querySelector('textarea') as HTMLTextAreaElement;
    const enter = (text: string): void => {
      fireEvent.change(box, { target: { value: text } });
      fireEvent.keyDown(box, { key: 'Enter', code: 'Enter' });
    };
    fireEvent.click(await screen.findByRole('button', { name: 'Input mode: command' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: /SAY/ }));
    fireEvent.change(box, { target: { value: 'hello' } });
    expect(screen.getByTestId('imode-preview').textContent).toBe('sends: say hello');
    enter('hello');
    expect(send).toHaveBeenCalledWith('s', 'hello', { package: 'me/p', mode: 'say', prefix: 'say ', name: '' }, expect.any(Boolean));
    fireEvent.change(box, { target: { value: '' } });
    fireEvent.keyDown(box, { key: 'Escape', code: 'Escape' });
    expect(screen.queryByTestId('imode-preview')).toBeNull();
    send.mockClear();
    enter('look');
    expect(send).not.toHaveBeenCalled();
  });
});
