import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAnnouncements, useAnnouncements } from '../src/a11y/announce';
import { resetA11y, useA11y } from '../src/a11y/store';
import { useFilters } from '../src/a11y/filter/settings';
import { LiveRegion } from '../src/components/output/LiveRegion';
import { getBuffer, resetStores, useSessions, useUi } from '../src/state/stores';
import type { SessionInfo } from '../src/api/types';
import { mkLine } from './helpers';

const sess = (id: string, name: string, over: Partial<SessionInfo> = {}): SessionInfo =>
  ({ id, name, host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1_700_000_000_000, unread: 0, ...over }) as SessionInfo;
const game = (): string[] => useAnnouncements.getState().game.map((m) => m.text);
let seq = 1;
function lines(id: string, texts: string[]): void {
  getBuffer(id).merge(texts.map((t) => mkLine(id, ++seq, t)));
}
const bump = (...ids: string[]): void => useSessions.getState().bump(ids);
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));
const banner = (n: number): string[] => Array.from({ length: n }, (_, i) => `Welcome text line number ${i}`);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(3_000_000);
  resetStores();
  resetAnnouncements();
  resetA11y();
  useA11y.getState().set({ enabled: true, paceSeconds: 600 }); // the budget has its own tests
  useFilters.getState().setRule('T1-4', false);
  useUi.setState({ consoleOpen: false });
  act(() => {
    useSessions.getState().upsert(sess('a', 'Alpha'));
    useSessions.getState().setFg('a');
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the first lines of a world are spoken', () => {
  it('a new world that becomes the front one in the same moment its first lines arrive', () => {
    render(<LiveRegion />);
    act(() => {
      useSessions.getState().upsert(sess('b', 'Beta', { state: 'connecting' }));
      lines('b', ['% Trying to connect...', ...banner(5)]);
      useSessions.getState().setFg('b');
      bump('b');
    });
    advance(1500);
    expect(game()).toContain('Welcome text line number 0');
    expect(game()).toContain('Welcome text line number 4');
  });
  it('a new world that sends 40 lines: the first lines, then a count and where to hear the rest', () => {
    useA11y.getState().set({ maxLines: 25 });
    render(<LiveRegion />);
    act(() => {
      useSessions.getState().upsert(sess('b', 'Beta'));
      useSessions.getState().setFg('b');
    });
    for (let i = 0; i < 4; i++) {
      act(() => {
        lines('b', banner(40).slice(i * 10, i * 10 + 10).map((t, k) => `${t} ${i}${k}`));
        bump('b');
      });
      advance(50);
    }
    advance(2000);
    const said = game();
    expect(said[0]).toMatch(/^Welcome text line number 0/);
    expect(said.filter((l) => l.startsWith('Welcome')).length).toBe(25);
    expect(said).toContain('15 more lines. Alt+Shift+B reads the last lines.');
  });
  it('lines that arrived while the world was still in the background are spoken when it comes to the front', () => {
    render(<LiveRegion />);
    act(() => {
      useSessions.getState().upsert(sess('b', 'Beta', { state: 'connecting' }));
      lines('b', banner(4));
      bump('b');
    });
    advance(1000);
    expect(game()).toEqual([]); // not the front world: the watchers say "activity", not these lines
    act(() => useSessions.getState().setFg('b'));
    advance(1500);
    expect(game().filter((l) => l.startsWith('Welcome')).length).toBe(4);
  });
  it('a reconnect (a new session replaces the ended one) speaks the new login text', () => {
    render(<LiveRegion />);
    act(() => {
      lines('a', ['hello']);
      bump('a');
    });
    advance(1000);
    act(() => {
      useSessions.getState().upsert(sess('a2', 'Alpha', { state: 'connecting' }));
      lines('a2', ['% Connected to Alpha.', ...banner(6)]);
      useSessions.getState().setFg('a2');
      bump('a2');
    });
    advance(1500);
    expect(game()).toContain('Welcome text line number 5');
  });
  it('two worlds receiving lines at once: only the front one is spoken', () => {
    act(() => useSessions.getState().upsert(sess('b', 'Beta')));
    render(<LiveRegion />);
    act(() => {
      lines('a', ['alpha says hello']);
      lines('b', ['beta says hello']);
      bump('a', 'b');
    });
    advance(1000);
    expect(game()).toEqual(['alpha says hello']);
  });
});

describe('switching to a world already visited', () => {
  it('does not replay what it said before or what arrived while you were away', () => {
    act(() => useSessions.getState().upsert(sess('b', 'Beta')));
    render(<LiveRegion />);
    act(() => {
      lines('a', ['alpha one']);
      bump('a');
    });
    advance(1000);
    act(() => useSessions.getState().setFg('b'));
    act(() => {
      lines('b', ['beta one']);
      bump('b');
    });
    advance(1000);
    act(() => {
      lines('a', ['alpha while away']);
      bump('a');
    });
    act(() => useSessions.getState().setFg('a'));
    advance(1000);
    expect(game()).toEqual(['alpha one', 'beta one']);
    act(() => {
      lines('a', ['alpha live']);
      bump('a');
    });
    advance(1000);
    expect(game()).toContain('alpha live');
  });
  it('a command (Enter) is an epoch; connecting is not: startup text is not dropped as the previous epoch', () => {
    render(<LiveRegion />);
    act(() => {
      useSessions.getState().upsert(sess('b', 'Beta'));
      useSessions.getState().setFg('b');
      lines('b', banner(3));
      bump('b');
    });
    advance(1000);
    expect(game().filter((l) => l.startsWith('Welcome')).length).toBe(3);
    expect(game().some((l) => /skipped/.test(l))).toBe(false);
  });
});

describe('a reconnect with a focus move in between (VoiceOver drops queued speech when the focus changes)', () => {
  const ART = [
    '        ___           ___           ___      ',
    '       /\\__\\         /\\  \\         /\\__\\     ',
    '      /::|  |       /::\\  \\       /:/  /     ',
    '     /:|:|  |      /:/\\:\\  \\     /:/__/      ',
    '    /:/|:|__|__   /::\\~\\:\\  \\   /::\\  \\ ___  ',
    '   /:/ |::::\\__\\ /:/\\:\\ \\:\\__\\ /:/\\:\\  /\\__\\ ',
    '   \\/__/~~/:/  / \\/_|::\\/:/  / \\/__\\:\\/:/  / ',
    '         /:/  /     |:|::/  /       \\::/  /  ',
    '        /:/  /      |:|\\/__/        /:/  /   ',
    '       /:/  /       |:|  |         /:/  /    ',
    '       \\/__/         \\|__|         \\/__/     ',
  ];
  it('says "Reconnected" first, then the game text: art summarised, decoration removed, nothing lost to the focus move', async () => {
    const { focusInput } = await import('../src/a11y/forward');
    const { announce } = await import('../src/a11y/announce');
    useFilters.getState().setRule('T2-2', true);
    render(
      <div>
        <LiveRegion />
        <div className="inputline">
          <textarea aria-label="Command input" />
        </div>
      </div>,
    );
    const order: string[] = [];
    useAnnouncements.subscribe((s, prev) => {
      for (const c of ['polite', 'game'] as const) for (const m of s[c].slice(prev[c].length)) order.push(m.text);
    });
    act(() => {
      useSessions.getState().upsert(sess('a2', 'Alpha', { state: 'connecting' }));
      lines('a2', ['% Connected to Alpha.', 'Welcome to a game.', ...ART, 'Running version 1.8.7', '-----------------------------------', 'Use create <name> <password> to make a character.']);
      useSessions.getState().setFg('a2');
      bump('a2');
      focusInput(); // the shell focuses the input of the new session
      announce('Reconnected to Alpha.');
    });
    advance(300);
    expect(order).toEqual([]); // held while the focus announcement is spoken
    advance(3000);
    expect(order[0]).toBe('Reconnected to Alpha.');
    const rest = order.slice(1);
    expect(rest).toContain('Welcome to a game.');
    expect(rest.some((l) => /^art, 11 lines/.test(l))).toBe(true);
    expect(rest).toContain('Use create <name> <password> to make a character.');
    expect(rest.some((l) => /----/.test(l))).toBe(false);
    // focusing the input again, when it already has the focus, holds nothing
    const before = order.length;
    act(() => {
      focusInput();
      announce('Again.');
    });
    expect(order.length).toBe(before + 1);
  });
});
