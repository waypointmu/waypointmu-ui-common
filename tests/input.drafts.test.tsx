// The command input keeps one unsent draft per world: switching tabs and back, a reconnect and a reload restore it (text, caret,
// selection, multi-line); closing the world purges it; a draft never crosses into another world.
import '../packages/wp-screenreader/tests/testHost';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputLine } from '../src/components/input/InputLine';
import { clearDrafts, loadDraft } from '../src/lib/drafts';
import { purgeDraftOfClosed } from '../src/lib/draftPurge';
import { worldKey } from '../src/lib/worldkey';
import { resetStores, useSessions } from '../src/state/stores';
import type { SessionInfo } from '../src/api/types';

const sess = (id: string, worldId: string, name = id): SessionInfo =>
  ({ id, name, worldId, host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1 }) as SessionInfo;

const box = (c: HTMLElement): HTMLTextAreaElement => c.querySelector('textarea') as HTMLTextAreaElement;
const type = (c: HTMLElement, v: string): void => {
  fireEvent.change(box(c), { target: { value: v } });
};

beforeEach(() => {
  localStorage.clear();
  clearDrafts();
  resetStores();
  useSessions.getState().upsert(sess('Home', 'w1', 'Home_World'));
  useSessions.getState().upsert(sess('Trek', 'w2'));
  useSessions.getState().setFg('Home');
});
afterEach(() => cleanup());

describe('input drafts per world', () => {
  it('keeps one-line text across a switch away and back, and does not leak it into the other world', () => {
    const v = render(<InputLine sessionId="Home" remoteEcho={false} />);
    type(v.container, 'say hello there');
    v.rerender(<InputLine sessionId="Trek" remoteEcho={false} />);
    expect(box(v.container).value).toBe(''); // a command typed for one world is not in the other
    type(v.container, 'look');
    v.rerender(<InputLine sessionId="Home" remoteEcho={false} />);
    expect(box(v.container).value).toBe('say hello there');
    v.rerender(<InputLine sessionId="Trek" remoteEcho={false} />);
    expect(box(v.container).value).toBe('look');
  });

  it('restores the caret and the selection', () => {
    const v = render(<InputLine sessionId="Home" remoteEcho={false} />);
    type(v.container, 'say hello there');
    const el = box(v.container);
    el.setSelectionRange(4, 9);
    v.rerender(<InputLine sessionId="Trek" remoteEcho={false} />);
    v.rerender(<InputLine sessionId="Home" remoteEcho={false} />);
    const back = box(v.container);
    expect([back.selectionStart, back.selectionEnd]).toEqual([4, 9]);
    expect(back.value).toBe('say hello there');
  });

  it('keeps multi-line text and survives a reload (the saved draft is read again)', () => {
    const v = render(<InputLine sessionId="Home" remoteEcho={false} />);
    type(v.container, 'one\ntwo');
    v.unmount(); // the window going away saves
    clearDrafts(); // a reload: memory is gone, storage stays
    const w = render(<InputLine sessionId="Home" remoteEcho={false} />);
    expect(box(w.container).value).toBe('one\ntwo');
  });

  it('is keyed by the world, never the display name: the same world after a reconnect (new tab id) gets its draft', () => {
    const v = render(<InputLine sessionId="Home" remoteEcho={false} />);
    type(v.container, 'half typed');
    v.unmount();
    useSessions.getState().remove('Home');
    useSessions.getState().upsert(sess('Home-2', 'w1', 'Home World')); // reconnect: another id and spelling of the name
    const w = render(<InputLine sessionId="Home-2" remoteEcho={false} />);
    expect(box(w.container).value).toBe('half typed');
  });

  it('is purged when the world is closed, even though its input line saves on the way out', () => {
    vi.useFakeTimers();
    const v = render(<InputLine sessionId="Home" remoteEcho={false} />);
    type(v.container, 'secret');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(localStorage.getItem('squat.input.w-w1')).toContain('secret');
    const gone = useSessions.getState().sessions.Home;
    act(() => {
      useSessions.getState().remove('Home');
      purgeDraftOfClosed(gone, Object.values(useSessions.getState().sessions));
    });
    v.rerender(<InputLine sessionId="Trek" remoteEcho={false} />); // the closing tab's input line runs its cleanup
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(localStorage.getItem('squat.input.w-w1')).toBeNull();
    expect(loadDraft('w-w1').text).toBe('');
    vi.useRealTimers();
  });

  it('keeps the draft when another tab of the same world is still open', () => {
    useSessions.getState().upsert(sess('Home-b', 'w1'));
    const v = render(<InputLine sessionId="Home" remoteEcho={false} />);
    type(v.container, 'keep me');
    v.unmount();
    const gone = useSessions.getState().sessions.Home;
    useSessions.getState().remove('Home');
    purgeDraftOfClosed(gone, Object.values(useSessions.getState().sessions));
    expect(loadDraft(worldKey(gone)).text).toBe('keep me');
  });

  it('works in the browser build too: a draft per world, restored on return', () => {
    (window as unknown as { WPMU_HOST?: unknown }).WPMU_HOST = { kind: 'web' };
    try {
      const v = render(<InputLine sessionId="Home" remoteEcho={false} />);
      type(v.container, 'typed in the browser');
      v.rerender(<InputLine sessionId="Trek" remoteEcho={false} />);
      expect(box(v.container).value).toBe('');
      v.rerender(<InputLine sessionId="Home" remoteEcho={false} />);
      expect(box(v.container).value).toBe('typed in the browser');
    } finally {
      delete (window as unknown as { WPMU_HOST?: unknown }).WPMU_HOST;
    }
  });
});
