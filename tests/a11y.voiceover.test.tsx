import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announce, announceAlert, regionTiming, resetAnnouncements, speakGame, useAnnouncements } from '../src/a11y/announce';
import { resetA11y, useA11y } from '../src/a11y/store';
import { setNativeHost, useNativeHost } from '../src/a11y/nativeAnnounce';
import type { NativePriority } from '../src/a11y/nativeAnnounce';
import { useFilters } from '../src/a11y/filter/settings';
import { LiveRegion } from '../src/components/output/LiveRegion';
import { getBuffer, resetStores, useSessions, useUi } from '../src/state/stores';
import type { SessionInfo } from '../src/api/types';
import { MockEngine } from '../src/api/mock';
import { runAction } from '../src/a11y/commands';
import { mkLine } from './helpers';

// the regions forget what was spoken after a while; these tests read them after a long fake time
regionTiming.lingerMs = 2_000_000_000;

const session = (): SessionInfo => ({ id: 's1', name: 'Cairn', host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1_700_000_000_000, unread: 0 }) as SessionInfo;
const game = (): string[] => useAnnouncements.getState().game.map((m) => m.text);

// an invented room look
const LOOK = [
  '-----< (#88RU) >-----',
  'The Copper Landing',
  'Pipes run along the ceiling.',
  '--- < Boiler Deck > ---',
  '',
  'Room Contents:',
  '  Mira (OOC) (Asleep)',
  '  a spanner',
  '  a rusty valve',
  '  a lamp',
  'Possible Routes:',
  '<UP>  Upper Deck     - Upper',
  '<BL>  Boiler     - Boiler Room',
];

function open(): void {
  useSessions.getState().upsert(session());
  useSessions.getState().setFg('s1');
  useUi.setState({ consoleOpen: false });
}
let seq = 100;
function feed(lines: string[], extra: Record<string, unknown> = {}): void {
  act(() => {
    getBuffer('s1').merge(lines.map((t) => ({ ...mkLine('s1', ++seq, t), ...extra })));
    useSessions.getState().bump(['s1']);
  });
}
const advance = (ms: number): void => void act(() => void vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(2_000_000);
  resetStores();
  resetAnnouncements();
  resetA11y();
  useA11y.getState().set({ enabled: true });
  setNativeHost(null);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a burst through the live region', () => {
  it('a room look arriving in chunks is one update: the region gets one batch, never replayed lines', () => {
    open();
    useA11y.getState().set({ paceSeconds: 60 }); // the budget is tested elsewhere: here only the coalescing
    useFilters.getState().setRule('T2-3', false);
    render(<LiveRegion />);
    const updates: number[] = [];
    const unsub = useAnnouncements.subscribe((s, prev) => {
      if (s.game !== prev.game) updates.push(s.game.length - prev.game.length);
    });
    for (let i = 0; i < LOOK.length; i += 4) {
      feed(LOOK.slice(i, i + 4));
      advance(60);
    }
    advance(2000);
    unsub();
    expect(updates.length).toBe(1);
    expect(game()).toContain('The Copper Landing');
    expect(game().filter((l) => l === 'The Copper Landing').length).toBe(1);
  });
  it('with the room summary: a short summary, once; the same room again is "Room unchanged."', () => {
    open();
    render(<LiveRegion />);
    feed(LOOK);
    advance(1500);
    feed(['Mira yawns.']); // ends the first block
    advance(1500);
    expect(game()[0]).toBe('The Copper Landing. Pipes run along the ceiling. Here: Mira, out of character, asleep; 3 objects. Exits, 2: U P, B L.');
    expect(game()).toContain('Mira yawns.');
    feed(LOOK);
    feed(['Mira yawns.']);
    advance(3000);
    expect(game()).toContain('Room unchanged.');
    expect(game().filter((l) => l.startsWith('The Copper Landing')).length).toBe(1);
  });
  it('Enter in the input line drops what is still waiting and says how many lines were skipped', () => {
    open();
    useA11y.getState().set({ paceSeconds: 2 });
    useFilters.getState().setRule('T2-3', false);
    render(
      <div>
        <LiveRegion />
        <div className="inputline">
          <textarea aria-label="Input" />
        </div>
      </div>,
    );
    feed(Array.from({ length: 30 }, (_, i) => `a plain line of text number ${i}`));
    advance(1000); // the first lines are handed over, the rest waits
    const before = game().length;
    expect(before).toBeLessThan(30);
    fireEvent.keyDown(screen.getByLabelText('Input'), { key: 'Enter' });
    feed(['The room is quiet.']);
    advance(20_000);
    expect(game().some((l) => /^\d+ lines? skipped\./.test(l))).toBe(true);
    expect(game()).toContain('The room is quiet.');
    expect(game().length).toBeLessThan(30);
  });
});

describe('speaking through the system (macOS VoiceOver announcements)', () => {
  const calls: { text: string; priority: NativePriority }[] = [];
  const ok = (text: string, priority: NativePriority): Promise<boolean> => (calls.push({ text, priority }), Promise.resolve(true));
  beforeEach(() => void (calls.length = 0));

  it('nothing changes while the host offers nothing, or the setting is off (the default)', () => {
    expect(useA11y.getState().nativeAnnounce).toBe(false);
    announce('Hello.');
    expect(useAnnouncements.getState().polite.map((m) => m.text)).toEqual(['Hello.']);
    setNativeHost(ok);
    expect(useA11y.getState().nativeAvailable).toBe(true);
    announce('Still the region.');
    expect(calls).toEqual([]);
    expect(useAnnouncements.getState().polite.length).toBe(2);
  });
  it('on: the call takes the text and the live region does not (never both); alerts are high, status is normal', () => {
    setNativeHost(ok);
    useA11y.getState().set({ nativeAnnounce: true });
    announce('Connected.');
    announceAlert('Failed.');
    speakGame(['one', 'two'], 'high');
    expect(calls).toEqual([
      { text: 'Connected.', priority: 'normal' },
      { text: 'Failed.', priority: 'high' },
      { text: 'one\ntwo', priority: 'high' },
    ]);
    const s = useAnnouncements.getState();
    expect([s.polite.length, s.assertive.length, s.game.length]).toEqual([0, 0, 0]);
  });
  it('a failed call falls back to the live region, and the path stays off until the setting is switched', async () => {
    setNativeHost(() => Promise.resolve(false));
    useA11y.getState().set({ nativeAnnounce: true });
    announce('First.');
    await vi.waitFor(() => expect(useAnnouncements.getState().polite.map((m) => m.text)).toEqual(['First.']));
    expect(useNativeHost.getState().failed).toBe(true);
    announce('Second.');
    expect(useAnnouncements.getState().polite.map((m) => m.text)).toEqual(['First.', 'Second.']);
    useA11y.getState().set({ nativeAnnounce: false });
    useA11y.getState().set({ nativeAnnounce: true });
    expect(useNativeHost.getState().failed).toBe(false);
  });
  it('a call that throws also falls back', () => {
    setNativeHost(() => {
      throw new Error('no binding');
    });
    useA11y.getState().set({ nativeAnnounce: true });
    announce('Hi.');
    expect(useAnnouncements.getState().polite.map((m) => m.text)).toEqual(['Hi.']);
  });
  it('the first text after a command is "high" on this path, and later batches "normal"', () => {
    setNativeHost(ok);
    useA11y.getState().set({ nativeAnnounce: true });
    open();
    useFilters.getState().setRule('T2-3', false);
    render(<LiveRegion />);
    feed(['first thing']);
    advance(1000);
    feed(['second thing']);
    advance(1000);
    expect(calls.map((c) => c.priority)).toEqual(['high', 'normal']);
  });
  it('the bridge shape: the engine offers it and the host registers it', async () => {
    const e = new MockEngine();
    e.nativeAnnounceAvailable = true;
    expect(await e.announceNativeAvailable()).toBe(true);
    expect(await e.announceNative('x', 'high')).toBe(true);
    expect(e.announced).toEqual([{ text: 'x', priority: 'high' }]);
    e.nativeAnnounceOk = false;
    expect(await e.announceNative('y', 'normal')).toBe(false);
  });
});

describe('reading the room again', () => {
  const polite = (): string[] => useAnnouncements.getState().polite.map((m) => m.text);
  it('Alt+Shift+G and "read last lines" give the whole room, not the summary', () => {
    open();
    render(<LiveRegion />);
    feed(LOOK);
    feed(['Mira yawns.']);
    advance(2000);
    runAction('read-room');
    const all = polite().join('\n');
    expect(all).toContain('Room Contents:');
    expect(all).toContain('Mira (OOC) (Asleep)');
    expect(all).toContain('<BL>');
    expect(all).not.toContain('Here: Mira');
    useAnnouncements.setState({ polite: [] });
    useA11y.getState().set({ readLast: 3 });
    runAction('read-last');
    expect(polite().join('\n')).toContain('Possible Routes:'); // the newest block is read whole, past the 3 lines asked for
    expect(polite().join('\n')).toContain('Mira yawns.');
  });
  it('says so when there is no room to read', () => {
    open();
    render(<LiveRegion />);
    runAction('read-room');
    expect(polite()).toContain('There is no room description to read.');
  });
});
