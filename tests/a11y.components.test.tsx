import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Announcer } from '../src/a11y/Announcer';
import { announce, announceAlert, REGION_CAP, resetAnnouncements, useAnnouncements } from '../src/a11y/announce';
import { ReviewPane } from '../src/a11y/ReviewPane';
import { forwardKeyToInput, insertIntoField } from '../src/a11y/forward';
import { resetA11y, useA11y } from '../src/a11y/store';
import { useFilters } from '../src/a11y/filter/settings';
import { LiveRegion } from '../src/components/output/LiveRegion';
import { StatusBar } from '../src/components/statusbar/StatusBar';
import { getBuffer, resetStores, useSessions, useUi } from '../src/state/stores';
import type { SessionInfo } from '../src/api/types';
import { mkLine } from './helpers';

const session = (over: Partial<SessionInfo> = {}): SessionInfo =>
  ({ id: 's1', name: 'Cairn', host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1_700_000_000_000, unread: 0, ...over }) as SessionInfo;

function open(n = 0): void {
  useSessions.getState().upsert(session());
  useSessions.getState().setFg('s1');
  useUi.setState({ consoleOpen: false });
  if (n) feed(1, n);
}
function feed(from: number, to: number, text = (i: number) => `line ${i}`): void {
  act(() => {
    getBuffer('s1').merge(Array.from({ length: to - from + 1 }, (_, k) => mkLine('s1', from + k, text(from + k))));
    useSessions.getState().bump(['s1']);
  });
}

beforeEach(() => {
  resetStores();
  resetAnnouncements();
  resetA11y();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (document as unknown as Record<string, unknown>).ariaNotify;
});

describe('the announcer', () => {
  it('appends: every message is its own node, a repeat is a new node, nothing is replaced', () => {
    render(<Announcer />);
    act(() => {
      announce('Connected.');
      announce('Connected.');
    });
    const region = screen.getByTestId('announcer-polite');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveAttribute('aria-atomic', 'false');
    expect(region.children).toHaveLength(2);
    const first = region.children[0];
    act(() => announce('More.'));
    expect(region.children[0]).toBe(first); // the earlier node is untouched
  });
  it('is assertive only for alerts, and its DOM stays bounded', () => {
    render(<Announcer />);
    act(() => {
      for (let i = 0; i < 100; i++) announce(`m${i}`);
      announceAlert('Failed');
    });
    expect(screen.getByTestId('announcer-polite').children.length).toBeLessThanOrEqual(REGION_CAP.polite);
    expect(screen.getByTestId('announcer-assertive')).toHaveTextContent('Failed');
    expect(screen.getByTestId('announcer-polite')).not.toHaveTextContent('Failed');
  });
  it('uses ariaNotify when the browser has it (and then does not write the region: it would be said twice)', () => {
    const calls: [string, unknown][] = [];
    (document as unknown as { ariaNotify: unknown }).ariaNotify = (t: string, o: unknown) => calls.push([t, o]);
    render(<Announcer />);
    act(() => {
      announce('Hello');
      announceAlert('Bad');
    });
    expect(calls).toEqual([
      ['Hello', { priority: 'normal' }],
      ['Bad', { priority: 'high' }],
    ]);
    expect(screen.getByTestId('announcer-polite').children).toHaveLength(0);
  });
  it('falls back to the live region when ariaNotify is off in the preferences or throws', () => {
    (document as unknown as { ariaNotify: unknown }).ariaNotify = () => {
      throw new Error('no');
    };
    render(<Announcer />);
    act(() => announce('One'));
    expect(screen.getByTestId('announcer-polite')).toHaveTextContent('One');
    useA11y.getState().set({ nativeNotify: false });
    (document as unknown as { ariaNotify: unknown }).ariaNotify = vi.fn();
    act(() => announce('Two'));
    expect(screen.getByTestId('announcer-polite')).toHaveTextContent('Two');
  });
});

describe('the game text live region', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useA11y.getState().set({ enabled: true });
  });
  const speak = (): string[] => useAnnouncements.getState().game.map((m) => m.text);

  it('speaks new lines of the front world, batched, never the backlog, never assertive', async () => {
    open(5);
    render(<LiveRegion />);
    const region = screen.getByTestId('live-region');
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toHaveAttribute('aria-atomic', 'false');
    feed(6, 8);
    expect(speak()).toEqual([]);
    act(() => void vi.advanceTimersByTime(200));
    expect(speak()).toEqual(['line 6', 'line 7', 'line 8']); // line 1-5 (the backlog) not read
  });
  it('speaks a repeated line each time (with the repeat summary off)', () => {
    useFilters.getState().setRule('T1-4', false);
    open(1);
    render(<LiveRegion />);
    for (let i = 0; i < 3; i++) {
      feed(10 + i, 10 + i, () => 'You are hungry.');
      act(() => void vi.advanceTimersByTime(200));
    }
    expect(speak()).toEqual(['You are hungry.', 'You are hungry.', 'You are hungry.']);
  });
  it('leaves out own commands, decoration and muted lines (preferences)', () => {
    open(1);
    render(<LiveRegion />);
    useFilters.getState().addUserRule({ id: 'q', match: { regex: 'secret', flags: 'i' }, action: 'ignore' });
    act(() => {
      getBuffer('s1').merge([
        { ...mkLine('s1', 2, 'look'), kind: 'echo' },
        mkLine('s1', 3, '+--------+'),
        mkLine('s1', 4, 'a secret passage'),
        mkLine('s1', 5, 'A dark room.'),
      ]);
      useSessions.getState().bump(['s1']);
    });
    act(() => void vi.advanceTimersByTime(200));
    expect(speak()).toEqual(['A dark room.']);
    useA11y.getState().set({ speakEcho: true });
    feed(6, 6);
    act(() => {
      getBuffer('s1').merge([{ ...mkLine('s1', 7, 'look'), kind: 'echo' }]);
      useSessions.getState().bump(['s1']);
    });
    act(() => void vi.advanceTimersByTime(200));
    expect(speak()).toContain('look');
  });
  it('only the front world speaks', () => {
    open(1);
    useSessions.getState().upsert(session({ id: 's2', name: 'Other' }));
    render(<LiveRegion />);
    act(() => {
      getBuffer('s2').merge([mkLine('s2', 1, 'elsewhere')]);
      useSessions.getState().bump(['s2']);
    });
    act(() => void vi.advanceTimersByTime(300));
    expect(speak()).toEqual([]);
  });
  it('is not mounted when the mode is off', () => {
    useA11y.getState().set({ enabled: false });
    open(1);
    render(<LiveRegion />);
    expect(screen.queryByTestId('live-region')).toBeNull();
  });

  it('flood: 5000 lines in 2 s keep the live region bounded and lose nothing from the review buffer', () => {
    useA11y.getState().set({ reviewLines: 6000 });
    open(1);
    render(
      <>
        <LiveRegion />
      </>,
    );
    let peak = 0;
    for (let t = 0, n = 2; t < 2000; t += 20) {
      feed(n, n + 49); // 2500 lines a second
      n += 50;
      act(() => void vi.advanceTimersByTime(20));
      peak = Math.max(peak, screen.getByTestId('live-region').children.length);
    }
    act(() => void vi.advanceTimersByTime(1000));
    peak = Math.max(peak, screen.getByTestId('live-region').children.length);
    expect(peak).toBeLessThanOrEqual(REGION_CAP.game);
    expect(getBuffer('s1').lines).toHaveLength(5001);
    // the review pane shows every one of them, in order
    cleanup();
    render(<ReviewPane sessionId="s1" />);
    const rows = screen.getByTestId('review-list').querySelectorAll('li');
    expect(rows).toHaveLength(5001);
    expect(rows[0]).toHaveTextContent('line 1');
    expect(rows[5000]).toHaveTextContent('line 5001');
  });
});

describe('the status bar', () => {
  it('is not a live region and does not change when the clock ticks', () => {
    vi.useFakeTimers();
    open();
    useUi.setState({ consoleOpen: false });
    const { container } = render(<StatusBar />);
    const bar = screen.getByRole('contentinfo', { name: 'Status' });
    expect(container.querySelector('[role="status"],[role="alert"],[role="log"],[aria-live]')).toBeNull();
    // the ticking parts are out of the accessibility tree
    expect(bar.querySelector('.clock')).toHaveAttribute('aria-hidden', 'true');
    const seen: string[] = [];
    const obs = new MutationObserver((m) => m.forEach((r) => seen.push(r.type)));
    obs.observe(bar, { subtree: true, childList: true, characterData: true });
    act(() => {
      for (let i = 0; i < 5; i++) {
        vi.advanceTimersByTime(1000);
        useUi.getState().tick();
      }
    });
    // only the aria-hidden clock text may change
    const live = [...bar.querySelectorAll('*')].filter((e) => !e.closest('[aria-hidden="true"]'));
    expect(live.map((e) => e.textContent).join(' ')).not.toMatch(/\d\d:\d\d/);
    obs.disconnect();
  });
  it('in Accessibility mode is one line with no clock', () => {
    open();
    useA11y.getState().set({ enabled: true });
    render(<StatusBar />);
    const bar = screen.getByRole('contentinfo', { name: 'Status' });
    expect(bar.textContent).toBe('Cairn. Connected');
    expect(bar.querySelector('.clock')).toBeNull();
    act(() => void useUi.getState().tick());
    expect(bar.textContent).toBe('Cairn. Connected');
  });
});

describe('typing across panes', () => {
  function Page({ review }: { review?: boolean }) {
    return (
      <div>
        {review ? <ReviewPane sessionId="s1" /> : <div className="output" tabIndex={-1} data-testid="out" />}
        <div className="inputline">
          <textarea aria-label="Command input" />
        </div>
      </div>
    );
  }
  it('inserts at the caret, as typed', () => {
    render(<Page />);
    const ta = screen.getByLabelText('Command input') as HTMLTextAreaElement;
    ta.value = 'ab';
    ta.setSelectionRange(1, 1);
    insertIntoField(ta, 'X');
    expect(ta.value).toBe('aXb');
    expect(ta.selectionStart).toBe(2);
  });
  it('a printable key in the output moves focus to the input and types it; keys that navigate are left alone', () => {
    render(<Page />);
    const out = screen.getByTestId('out');
    out.addEventListener('keydown', (e) => forwardKeyToInput(e));
    out.focus();
    const ta = screen.getByLabelText('Command input') as HTMLTextAreaElement;
    const down = (init: KeyboardEventInit): boolean => fireEvent.keyDown(out, init);
    for (const k of ['ArrowUp', 'PageDown', 'Tab', 'Escape', 'F6', 'Insert', 'CapsLock', 'Shift']) down({ key: k });
    expect(ta.value).toBe('');
    expect(document.activeElement).toBe(out);
    down({ key: 'l', ctrlKey: true }); // chords are not typing
    down({ key: 'l', altKey: true, shiftKey: true });
    expect(ta.value).toBe('');
    const notCancelled = down({ key: 'l' });
    expect(notCancelled).toBe(false); // preventDefault: the key was taken
    expect(document.activeElement).toBe(ta);
    expect(ta.value).toBe('l');
  });
});

describe('the review pane', () => {
  beforeEach(() => {
    useA11y.getState().set({ enabled: true });
    open(30);
  });
  const list = (): HTMLElement => screen.getByTestId('review-list');
  const current = (): HTMLElement => list().querySelector('[data-review-current]') as HTMLElement;
  const key = (k: string, init: KeyboardEventInit = {}): void => void fireEvent.keyDown(current(), { key: k, ...init });

  it('is a labelled region with a plain, complete list of lines', () => {
    render(<ReviewPane sessionId="s1" />);
    expect(screen.getByRole('region', { name: 'Output review' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Lines' }).querySelectorAll('li')).toHaveLength(30);
    expect(list().querySelectorAll('[contenteditable],textarea,input')).toHaveLength(0); // read-only
    expect(list().querySelectorAll('[tabindex="0"]')).toHaveLength(1); // one tab stop
  });
  it('opens on the newest line, with the focus on it', () => {
    render(<ReviewPane sessionId="s1" />);
    expect(current()).toHaveTextContent('line 30');
    expect(document.activeElement).toBe(current());
  });
  it('moves by line, to the ends and by pages, with the focus following', () => {
    render(<ReviewPane sessionId="s1" />);
    key('ArrowUp');
    expect(document.activeElement).toHaveTextContent('line 29');
    key('ArrowUp');
    key('ArrowDown');
    expect(document.activeElement).toHaveTextContent('line 29');
    key('Home');
    expect(document.activeElement).toHaveTextContent('line 1');
    key('ArrowUp'); // stays at the first
    expect(document.activeElement).toHaveTextContent('line 1');
    key('PageDown');
    expect(document.activeElement).toHaveTextContent('line 11');
    key('End');
    expect(document.activeElement).toHaveTextContent('line 30');
  });
  it('does not scroll or take the focus when new lines arrive while reviewing', () => {
    render(<ReviewPane sessionId="s1" />);
    key('ArrowUp');
    key('ArrowUp'); // line 28
    const scrolls = vi.fn();
    Element.prototype.scrollIntoView = scrolls;
    feed(31, 60);
    expect(list().querySelectorAll('li')).toHaveLength(60);
    expect(current()).toHaveTextContent('line 28');
    expect(document.activeElement).toBe(current());
    expect(scrolls).not.toHaveBeenCalled();
    // and the focus stays where the player had put it even if it was in the input
    const ta = document.createElement('textarea');
    document.body.append(ta);
    ta.focus();
    feed(61, 70);
    expect(document.activeElement).toBe(ta);
    ta.remove();
  });
  it('is capped at the number of lines in the preference', () => {
    useA11y.getState().set({ reviewLines: 100 });
    feed(31, 250);
    render(<ReviewPane sessionId="s1" />);
    const rows = list().querySelectorAll('li');
    expect(rows).toHaveLength(100);
    expect(rows[0]).toHaveTextContent('line 151');
  });
  it('typing goes to the input line; Escape closes the pane and returns there', () => {
    const ta = document.createElement('textarea');
    ta.setAttribute('aria-label', 'Command input');
    const wrap = document.createElement('div');
    wrap.className = 'inputline';
    wrap.append(ta);
    document.body.append(wrap);
    useA11y.getState().setReview(true);
    render(<ReviewPane sessionId="s1" />);
    key('s');
    expect(document.activeElement).toBe(ta);
    expect(ta.value).toBe('s');
    current().focus();
    key('Escape');
    expect(useA11y.getState().reviewOpen).toBe(false);
    expect(document.activeElement).toBe(ta);
    wrap.remove();
  });
  it('searches the lines and moves to the match', () => {
    render(<ReviewPane sessionId="s1" />);
    key('f', { ctrlKey: true });
    const box = screen.getByLabelText('Search the review') as HTMLInputElement;
    fireEvent.change(box, { target: { value: 'line 12' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(document.activeElement).toHaveTextContent('line 12');
    key('Escape'); // closes the search first, not the pane
    expect(screen.queryByLabelText('Search the review')).toBeNull();
    expect(screen.getByTestId('review-pane')).toBeInTheDocument();
  });
  it('copies the line the cursor is on when nothing is selected', () => {
    render(<ReviewPane sessionId="s1" />);
    key('ArrowUp');
    const data = new Map<string, string>();
    const ev = new Event('copy', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
    ev.clipboardData = { setData: (t: string, v: string) => data.set(t, v) };
    current().dispatchEvent(ev);
    expect(data.get('text/plain')).toBe('line 29');
  });
  it('hides decoration lines from a screen reader (but not from the eye)', () => {
    feed(31, 31, () => '+--------+');
    render(<ReviewPane sessionId="s1" />);
    const rows = list().querySelectorAll('li');
    expect(rows[30]).toHaveAttribute('aria-hidden', 'true');
    expect(rows[29]).not.toHaveAttribute('aria-hidden');
    expect(rows[30]).toHaveTextContent('+--------+');
  });
});
