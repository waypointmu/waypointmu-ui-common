// The accessibility debug log: the ring, every source and channel, the pacer fields, focus (user against programmatic), marks, filters,
// the saved formats, silence while off, the caption, and that everything installed is taken away again.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Announcer } from '../src/a11y/Announcer';
import { announce, announceAlert, resetAnnouncements, silence, speakGame, useAnnouncements } from '../src/a11y/announce';
import { SpeechBatcher } from '../src/a11y/batch';
import { DEFAULT_PACE, SpeechPacer } from '../src/a11y/pacer';
import { setNativeHost } from '../src/a11y/nativeAnnounce';
import { markLog, parseAccessibilityCommand, runAccessibilityCommand, runAction } from '../src/a11y/commands';
import { onA11yEvent } from '../src/a11y/annotation';
import {
  clearLog, clock, estimateSeconds, filterEntries, getEntries, handedColumn, logDrop, logEvent, logFilter, logMark, resetDebugLog, setCapacity, setClock, setLogOn,
  setCaption, setPacerProvider, stamp, timeline, toJSON, toText, useDebugLog, withSource, worldsOf,
} from '../src/a11y/debuglog';
import { logFilterOutput } from '../src/a11y/debugfilter';
import { logFileName, saveLog } from '../src/a11y/debuglogio';
import { DebugLog, describeFocus, installTaps, roleOf, stackTag } from '../src/a11y/DebugTaps';
import { a11yKeyAction } from '../src/a11y/keys';
import { resetA11y, useA11y } from '../src/a11y/store';
import { resetStores, useSessions, useUi } from '../src/state/stores';
import type { Ready } from '../src/a11y/filter/pipeline';
import type { SessionInfo } from '../src/api/types';

let mono = 0;
const tick = (ms: number): void => void (mono += ms);

beforeEach(() => {
  resetStores();
  resetAnnouncements();
  resetA11y();
  resetDebugLog();
  window.localStorage.clear();
  useA11y.getState().set({ enabled: true, nativeNotify: false });
  mono = 1000;
  setClock(() => mono, () => 1_700_000_000_000 + mono);
});
afterEach(() => {
  cleanup();
  setLogOn(false);
  resetDebugLog();
  vi.restoreAllMocks();
  delete (document as unknown as Record<string, unknown>).ariaNotify;
});

describe('recording', () => {
  it('records nothing while it is off, whatever is announced', () => {
    announce('hello');
    announceAlert('boom');
    speakGame(['a line']);
    logMark('x');
    logDrop('stale');
    logEvent('dialog', 'dialog opened: x');
    silence();
    expect(getEntries()).toEqual([]);
    expect(useDebugLog.getState().rev).toBe(0);
  });

  it('is off at the start and is not remembered across starts', () => {
    expect(useDebugLog.getState().enabled).toBe(false);
    setLogOn(true);
    expect(window.localStorage.getItem('wpmu.a11y.debuglog.v1')).toBeNull(); // only caption and size are stored, and only when set
    setCaption(true);
    expect(JSON.parse(window.localStorage.getItem('wpmu.a11y.debuglog.v1') ?? '{}')).not.toHaveProperty('enabled');
  });

  it('is a ring: the oldest go first, the numbers never repeat, the clock is monotonic', () => {
    setCapacity(100);
    setLogOn(true);
    for (let i = 0; i < 150; i++) {
      tick(10);
      announce(`m${i}`);
    }
    const e = getEntries();
    expect(e).toHaveLength(100);
    expect(e[e.length - 1].text).toBe('m149');
    expect(e[0].text).toBe('m50');
    for (let i = 1; i < e.length; i++) {
      expect(e[i].n).toBeGreaterThan(e[i - 1].n);
      expect(e[i].t).toBeGreaterThanOrEqual(e[i - 1].t);
    }
    expect(e[1].wall - e[0].wall).toBe(10);
    // a smaller size trims at once
    setCapacity(100);
    clearLog();
    expect(getEntries()).toHaveLength(0);
    const n = ((): number => {
      announce('after');
      return getEntries()[0].n;
    })();
    expect(n).toBeGreaterThan(150); // clearing does not reuse numbers
  });

  it('the size is limited and remembered', () => {
    setCapacity(5);
    expect(useDebugLog.getState().capacity).toBe(100);
    setCapacity(10_000_000);
    expect(useDebugLog.getState().capacity).toBe(50000);
    setCapacity(2000);
    expect(JSON.parse(window.localStorage.getItem('wpmu.a11y.debuglog.v1') ?? '{}').capacity).toBe(2000);
  });
});

describe('what is handed to the reader', () => {
  beforeEach(() => setLogOn(true));
  const last = () => getEntries()[getEntries().length - 1];

  it('status, alert and game text each with channel, text, priority and source', () => {
    announce('Connected to Trek.');
    expect(last()).toMatchObject({ kind: 'announce', channel: 'polite', priority: 'polite', source: 'status', text: 'Connected to Trek.', handed: true });
    announceAlert('Connection lost');
    expect(last()).toMatchObject({ channel: 'alert', priority: 'assertive', text: 'Connection lost' });
    speakGame(['You see a door.', 'It is open.']);
    const g = getEntries().slice(-2);
    expect(g.map((x) => [x.channel, x.source, x.text])).toEqual([
      ['game', 'game line', 'You see a door.'],
      ['game', 'game line', 'It is open.'],
    ]);
    expect(last().heard).toBe('It is open.');
  });

  it('ariaNotify when the browser has it', () => {
    const notify = vi.fn();
    (document as unknown as Record<string, unknown>).ariaNotify = notify;
    useA11y.getState().set({ nativeNotify: true });
    announce('Said by notify');
    expect(notify).toHaveBeenCalled();
    expect(last()).toMatchObject({ channel: 'ariaNotify', text: 'Said by notify', handed: true });
    // not in a live region, so the page can never show it
    expect(handedColumn(last())).toBe('handed over (ariaNotify)');
  });

  it('the source: a command, a status transition, a TinyFugue say, whatever the caller names', () => {
    useSessions.getState().upsert({ id: 's1', name: 'Trek', host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1, unread: 0 } as SessionInfo);
    useSessions.getState().setFg('s1');
    runAction('read-last'); // nothing to read: it still says so
    expect(last().source).toBe('command: read last lines');
    runAction('time');
    expect(last().source).toBe('command: say the time');
    withSource('status transition', () => announce('Trek disconnected.'));
    expect(last().source).toBe('status transition');
    withSource('outer', () => withSource('inner', () => announce('x')));
    expect(last().source).toBe('inner');
    announce('after');
    expect(last().source).toBe('status');
    onA11yEvent({ session: 's1', a11y: { say: 'Tell from Kirk' } } as never);
    expect(last()).toMatchObject({ source: 'TF /a11y say', text: 'Tell from Kirk' });
  });

  it('the world is the one in front', () => {
    const off = installTaps();
    useSessions.getState().upsert({ id: 's1', name: 'Trek', host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1, unread: 0 } as SessionInfo);
    useSessions.getState().setFg('s1');
    announce('here');
    expect(last().world).toBe('Trek');
    expect(worldsOf()).toContain('Trek');
    off();
  });

  it('pacer fields: queue, estimated seconds waiting, seconds handed over, drops', () => {
    announce('one two three four five six');
    const a = last();
    expect(a.pacer).toMatchObject({ queue: 0, queuedSeconds: 0, dropped: 0 });
    tick(100);
    announce('seven eight');
    const b = last();
    expect(b.pacer?.queue).toBe(1);
    expect(b.pacer?.queuedSeconds).toBeGreaterThan(1.5); // about 2.15 s minus the 0.1 s that went by
    expect(b.pacer?.handedSeconds).toBeCloseTo(estimateSeconds('one two three four five six'), 2);
    // later the model has caught up with the reader
    tick(60_000);
    announce('late');
    expect(last().pacer).toMatchObject({ queue: 0, queuedSeconds: 0 });
    // an alert cuts what waits
    announce('a b c d e f g h i j');
    announceAlert('stop');
    expect(last().pacer?.queue).toBe(0);
    for (const e of getEntries().filter((x) => x.kind === 'announce')) expect(e.pacer).toBeDefined();
  });

  it('drops say why: flood cap, quiet command, cleared batch, rate limit; the counts are in the pacer state', () => {
    const emitted: string[][] = [];
    const b = new SpeechBatcher({ intervalMs: () => 0, maxLines: () => 2, reviewKey: 'Alt+Shift+R', emit: (l) => emitted.push(l) });
    b.push(['1', '2', '3', '4', '5']);
    b.flush();
    const flood = getEntries().find((e) => e.kind === 'drop');
    expect(flood).toMatchObject({ reason: 'flood cap', handed: false, detail: { count: 3 } });
    b.push(['x', 'y']);
    b.clear();
    expect(getEntries().filter((e) => e.kind === 'drop').map((e) => e.reason)).toEqual(['flood cap', 'batch cleared']);
    announce('waiting');
    silence();
    expect(getEntries().filter((e) => e.kind === 'drop').map((e) => e.reason)).toContain('quiet command');
    announce('after the drops');
    const p = last().pacer;
    expect(p?.dropped).toBe(3 + 2 + 1);
    expect(p?.droppedBy).toMatchObject({ 'flood cap': 3, 'batch cleared': 2, 'quiet command': 1 });
    // the other pacer (the announcer's own, when it has one) adds its fields
    setPacerProvider(() => ({ epoch: 4, budget: 12 }));
    announce('with pacer');
    expect(last().pacer?.extra).toEqual({ epoch: 4, budget: 12 });
    expect(toText()).toContain('epoch=4');
  });

  it('filter decisions: raw against spoken, the rules, the explanation, silenced lines', () => {
    const out = (o: object) => ({ seq: 0, speech: 'Health 50 percent', review: 'x', raw: 'HP [#####-----]', changes: [{ rule: 'T1-3', reason: 'A bar became a percentage.', before: '[#####-----]', after: '50 percent' }], confidence: 0.8, ...o });
    const line = (a11y?: object) => ({ seq: 1, kind: 'game', spans: [], ts: 0, a11y }) as never;
    logFilterOutput({ line: line(), out: out({}) } as unknown as Ready, ['Health 50 percent']);
    expect(last()).toMatchObject({ kind: 'filter', source: 'speech filter', handed: true, heard: 'Health 50 percent' });
    expect(last().detail).toMatchObject({ raw: 'HP [#####-----]', spoken: 'Health 50 percent', rules: ['T1-3'] });
    expect(String(last().detail?.explain)).toContain('T1-3');
    logFilterOutput({ line: line(), out: out({ speech: null, raw: '=====' , changes: [{ rule: 'T0-2', reason: 'Decoration.', before: '=====', after: '' }] }) } as unknown as Ready, []);
    expect(last()).toMatchObject({ kind: 'filter', handed: false, reason: 'filter muted', heard: '(silent)' });
    // a line nothing touched is not a row; a blank line either
    const n = getEntries().length;
    logFilterOutput({ line: line(), out: out({ changes: [], raw: 'plain' }) } as unknown as Ready, ['plain']);
    logFilterOutput({ line: line(), out: out({ changes: [], raw: '  ' }) } as unknown as Ready, []);
    expect(getEntries()).toHaveLength(n);
    logFilter({ raw: 'r', spoken: 's', rules: [], explain: 'e', silenced: false, world: 'Elsewhere' });
    expect(last().world).toBe('Elsewhere');
  });

  it('dialogs, world switches and connection changes (with the taps running)', () => {
    const off = installTaps();
    useSessions.getState().upsert({ id: 's1', name: 'Trek', host: 'h', port: 1, tls: false, state: 'connecting', startedAt: 1, unread: 0 } as SessionInfo);
    useSessions.getState().upsert({ id: 's2', name: 'Home', host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1, unread: 0 } as SessionInfo);
    useSessions.getState().setFg('s1');
    useSessions.getState().setFg('s2');
    useSessions.getState().upsert({ id: 's1', name: 'Trek', host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1, unread: 0 } as SessionInfo);
    useUi.getState().openDialog('worlds');
    useUi.getState().openDialog(null);
    const texts = getEntries().map((e) => e.text);
    expect(texts).toContain('Trek: connecting');
    expect(texts).toContain('world switched: Trek -> Home');
    expect(texts.some((t) => /Trek: connecting.*-> connected/.test(t))).toBe(true);
    expect(texts).toContain('dialog opened: worlds');
    expect(texts).toContain('dialog closed: worlds');
    off();
  });
});

describe('the announcer pacer and the native path', () => {
  it('drops by the pacer say why (flood cap, epoch change, quiet command) and its own state is in each entry', () => {
    setLogOn(true);
    vi.useFakeTimers();
    const out: string[][] = [];
    const p = new SpeechPacer({ settings: () => ({ ...DEFAULT_PACE, maxLines: 2, staleSec: 0, interruptOnSend: true }), emit: (l) => out.push(l) });
    setPacerProvider(() => p.logState());
    p.push(['a', 'b', 'c', 'd', 'e'].map((text) => ({ text, important: false })));
    p.flush();
    expect(getEntries().find((e) => e.reason === 'flood cap')?.detail).toMatchObject({ count: 3 });
    p.push([{ text: 'x', important: false }]);
    p.flush();
    p.newEpoch();
    p.clear();
    const reasons = getEntries().filter((e) => e.kind === 'drop').map((e) => e.reason);
    expect(reasons[0]).toBe('flood cap');
    announce('now');
    const e = getEntries().at(-1);
    expect(e?.pacer?.extra).toHaveProperty('waitingLines');
    expect(e?.pacer?.extra).toHaveProperty('pacerDropped');
    vi.useRealTimers();
    p.dispose();
  });

  it('a native announcement is its own channel, and the live region does not also get it', () => {
    setLogOn(true);
    const send = vi.fn().mockResolvedValue(true);
    setNativeHost(send);
    useA11y.setState({ nativeAnnounce: true });
    announce('Spoken natively');
    expect(send).toHaveBeenCalled();
    expect(getEntries().at(-1)).toMatchObject({ channel: 'native', text: 'Spoken natively', handed: true });
    expect(handedColumn(getEntries().at(-1) as never)).toBe('handed over (native announcement)');
    expect(useAnnouncements.getState().polite).toHaveLength(0);
    setNativeHost(null);
  });
});

describe('marks and keys', () => {
  it('a mark is a timestamped line, with and without a note', () => {
    setLogOn(true);
    tick(500);
    const e = logMark('VoiceOver said the wrong room');
    expect(e).toMatchObject({ kind: 'mark', text: 'MARK: VoiceOver said the wrong room' });
    expect(logMark()?.text).toBe('MARK:');
    expect(stamp(e as never)).toMatch(/^\+\d+\.\d{3}s$/);
    expect(clock(e?.wall ?? 0)).toMatch(/^\d\d:\d\d:\d\d\.\d{3}$/);
  });

  it('the Mark key is Alt+Shift+J, works in every screen and says so when the log is off', () => {
    const e = { key: 'J', code: 'KeyJ', altKey: true, shiftKey: true };
    expect(a11yKeyAction(e, true)).toBe('mark');
    expect(a11yKeyAction(e, false)).toBe('mark');
    runAction('mark');
    expect(getEntries()).toEqual([]);
    expect(useAnnouncements.getState().polite.map((m) => m.text).join()).toContain('log is off');
    resetAnnouncements();
    setLogOn(true);
    runAction('mark');
    expect(getEntries().filter((x) => x.kind === 'mark')).toHaveLength(1);
    expect(useAnnouncements.getState().polite.map((m) => m.text).join()).toMatch(/^Marked, number \d+\.$/);
    markLog('again');
    expect(getEntries().filter((x) => x.kind === 'mark').map((x) => x.text)).toEqual(['MARK:', 'MARK: again']);
  });

  it('a shortcut that is handled is in the log', () => {
    setLogOn(true);
    runAction('time');
    expect(getEntries().find((e) => e.kind === 'key')?.text).toContain('Alt+Shift+T');
  });

  it('/accessibility log ...', () => {
    expect(parseAccessibilityCommand('/accessibility log on')).toBe('log on');
    expect(parseAccessibilityCommand('/accessibility log mark the room twice')).toBe('log mark the room twice');
    expect(parseAccessibilityCommand('/accessibility log')).toBe('log');
    expect(parseAccessibilityCommand('/accessibility on now')).toBeNull();
    runAccessibilityCommand('log on');
    expect(useDebugLog.getState().enabled).toBe(true);
    runAccessibilityCommand('log mark the room twice');
    expect(getEntries().at(-2)?.text).toBe('MARK: the room twice');
    runAccessibilityCommand('log clear');
    expect(getEntries().filter((e) => e.kind === 'mark')).toHaveLength(0);
    runAccessibilityCommand('log off');
    expect(useDebugLog.getState().enabled).toBe(false);
    runAccessibilityCommand('log show');
    expect(useUi.getState().dialog).toBe('a11y-manager');
    expect(useDebugLog.getState().showRequested).toBe(true);
  });
});

describe('searching and reading', () => {
  it('filters by channel, world, dropped, focus and text', () => {
    setLogOn(true);
    announce('alpha');
    announceAlert('beta');
    speakGame(['gamma line']);
    logDrop('stale', 2, 'two stale lines');
    logEvent('world', 'x');
    expect(filterEntries(getEntries(), { channel: 'alert' }).map((e) => e.text)).toEqual(['beta']);
    expect(filterEntries(getEntries(), { onlyDropped: true }).map((e) => e.reason)).toEqual(['stale']);
    expect(filterEntries(getEntries(), { query: 'GAMMA' })).toHaveLength(1);
    expect(filterEntries(getEntries(), { onlyFocus: true })).toHaveLength(0);
    expect(filterEntries(getEntries(), { world: 'nowhere' })).toHaveLength(0);
  });

  it('the timeline counts items and the speech waiting per second', () => {
    setLogOn(true);
    for (let i = 0; i < 5; i++) announce('one two three four five six seven eight nine ten');
    tick(2000);
    announce('quiet');
    logDrop('flood cap', 4);
    const t = timeline();
    expect(t[0]).toMatchObject({ second: 0, items: 5 });
    expect(t[0].waiting).toBeGreaterThan(10);
    expect(t.at(-1)).toMatchObject({ items: 1, dropped: 4 });
  });

  it('saves as text and as JSON, with the privacy note and every field', async () => {
    setLogOn(true);
    withSource('command: read last lines', () => announce('Line one. Line two.'));
    logMark('here');
    logDrop('stale', 1, 'old room');
    const text = toText();
    expect(text).toContain('contains text from the games you played');
    expect(text).toMatch(/#\d+ \+\d+\.\d{3}s \d\d:\d\d:\d\d\.\d{3} ANNOUNCE polite source=command: read last lines/);
    expect(text).toContain('would hear: Line one. Line two.');
    expect(text).toContain('pacer: queue=0');
    expect(text).toContain('MARK: here');
    expect(text).toContain('not handed over: stale');
    const j = JSON.parse(toJSON());
    expect(j).toMatchObject({ format: 'waypointmu-a11y-log', version: 1 });
    expect(j.entries.map((e: { kind: string }) => e.kind)).toEqual(['log', 'announce', 'mark', 'drop']);
    expect(JSON.stringify(j)).not.toMatch(/voiceover|nvda|jaws|narrator/i); // the reader's identity is never recorded
    // through the host's save dialog
    const save = vi.fn().mockResolvedValue('/tmp/x.txt');
    useUi.setState({ engine: { saveTextFile: save } as never });
    expect(await saveLog('text')).toBe('/tmp/x.txt');
    expect(save.mock.calls[0][0]).toMatch(/^waypointmu-a11y-log-\d{4}-\d\d-\d\d-\d\d-\d\d\.txt$/);
    expect(save.mock.calls[0][1]).toContain('MARK: here');
    await saveLog('json');
    expect(save.mock.calls[1][0]).toMatch(/\.json$/);
    expect(JSON.parse(save.mock.calls[1][1]).entries.length).toBeGreaterThan(3);
    expect(logFileName('text', new Date('2026-12-19T18:30:00Z'))).toBe('waypointmu-a11y-log-2026-12-19-18-30.txt');
  });
});

describe('focus', () => {
  function Page() {
    return (
      <div>
        <button type="button">Outside</button>
        <div role="dialog" aria-label="Accessibility manager">
          <section aria-label="Debug log">
            <label>
              Marker note <input type="text" />
            </label>
            <button type="button">Mark</button>
          </section>
        </div>
        <DebugLog />
      </div>
    );
  }
  const focusRows = () => getEntries().filter((e) => e.kind === 'focus');

  it('names role, accessible name and landmark path, and says who moved the focus', () => {
    render(<Page />);
    act(() => setLogOn(true));
    const field = screen.getByLabelText('Marker note');
    // the app moved it
    const goInput = (): void => field.focus();
    act(() => goInput());
    const p = focusRows().at(-1);
    expect(p?.detail).toMatchObject({ role: 'text field', name: 'Marker note', path: 'dialog "Accessibility manager" > region "Debug log"' });
    expect(String(p?.detail?.cause)).toMatch(/^programmatic focus\(\) from /);
    expect(p?.heard).toBe('Marker note, text field');
    // the user pressed Tab
    const mark = screen.getByRole('button', { name: 'Mark' });
    act(() => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      mark.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); // what a Tab press does, without the wrapped focus()
    });
    expect(focusRows().at(-1)?.detail).toMatchObject({ role: 'button', name: 'Mark', cause: 'user key: Tab' });
    // a click
    const outside = screen.getByRole('button', { name: 'Outside' });
    tick(10);
    act(() => {
      fireEvent.pointerDown(outside);
      outside.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(focusRows().at(-1)?.detail?.cause).toBe('user pointer');
    // nobody: the reader or the system
    tick(5000);
    act(() => {
      field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    });
    expect(String(focusRows().at(-1)?.detail?.cause)).toMatch(/^unknown/);
    expect(focusRows().length).toBe(4);
  });

  it('describes roles and names the way a reader would', () => {
    document.body.innerHTML = '<h2>Title</h2><input type="checkbox" aria-label="Loud"><a href="#x">Go</a><textarea aria-label="Input line"></textarea><div tabindex="0" role="log" aria-label="Output"></div>';
    const q = (s: string): Element => document.querySelector(s) as Element;
    expect(describeFocus(q('h2'), 'c')).toMatchObject({ role: 'heading', name: 'Title' });
    expect(describeFocus(q('input'), 'c')).toMatchObject({ role: 'checkbox', name: 'Loud' });
    expect(roleOf(q('a'))).toBe('link');
    expect(roleOf(q('textarea'))).toBe('text area');
    expect(describeFocus(q('[role=log]'), 'c')).toMatchObject({ role: 'log', name: 'Output' });
    document.body.innerHTML = '';
  });

  it('a stack tag names the caller, not the log', () => {
    const tag = stackTag('Error\n    at focusIt (/src/a11y/DebugTaps.tsx:10:5)\n    at goToInput (/src/a11y/forward.ts:33:9)\n    at x (/other.ts:1:1)');
    expect(tag).toBe('goToInput forward.ts:33');
    expect(stackTag('Error')).toBe('unknown caller');
  });

  it('a focus inside the viewer or the caption is never recorded', () => {
    render(
      <div>
        <div data-debuglog-ignore="">
          <button type="button">In the viewer</button>
        </div>
        <DebugLog />
      </div>,
    );
    act(() => setLogOn(true));
    act(() => screen.getByRole('button', { name: 'In the viewer' }).focus());
    expect(getEntries().filter((e) => e.kind === 'focus')).toHaveLength(0);
  });
});

describe('what is really in the page', () => {
  it('a live region node that was added is logged, and marks its announcement as seen', async () => {
    render(
      <>
        <Announcer />
        <DebugLog />
      </>,
    );
    act(() => setLogOn(true));
    await act(async () => {
      announce('Seen in the page');
      await Promise.resolve();
    });
    const a = getEntries().find((e) => e.kind === 'announce');
    const d = getEntries().find((e) => e.kind === 'dom');
    expect(d?.text).toBe('live region (polite) "announcer-polite": added "Seen in the page"');
    expect(a?.inDom).toBe(true);
    expect(handedColumn(a as never)).toBe('handed over (live region), seen in the page');
  });

  it('the viewer and the caption are not recorded', async () => {
    render(
      <>
        <div data-debuglog-ignore="" role="status">
          <p id="p" />
        </div>
        <DebugLog />
      </>,
    );
    act(() => setLogOn(true));
    await act(async () => {
      document.getElementById('p')?.append('changed');
      await Promise.resolve();
    });
    expect(getEntries().filter((e) => e.kind === 'dom')).toHaveLength(0);
  });
});

describe('everything installed is taken away', () => {
  it('stopping removes the observer, the listeners and the focus wrapper, however often it is turned on', () => {
    const original = HTMLElement.prototype.focus;
    const disconnects = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const observes = vi.spyOn(MutationObserver.prototype, 'observe');
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    render(<DebugLog />);
    for (let i = 0; i < 3; i++) {
      act(() => setLogOn(true));
      expect(HTMLElement.prototype.focus).not.toBe(original);
      act(() => setLogOn(false));
      expect(HTMLElement.prototype.focus).toBe(original);
    }
    expect(observes).toHaveBeenCalledTimes(3);
    expect(disconnects).toHaveBeenCalledTimes(3);
    const added = add.mock.calls.filter(([t]) => ['keydown', 'pointerdown', 'focusin'].includes(String(t))).length;
    const removed = remove.mock.calls.filter(([t]) => ['keydown', 'pointerdown', 'focusin'].includes(String(t))).length;
    expect(removed).toBe(added);
    // unmounting while recording cleans up too
    const { unmount } = render(<DebugLog />);
    act(() => setLogOn(true));
    unmount();
    cleanup();
    expect(HTMLElement.prototype.focus).toBe(original);
    // nothing is recorded by an element focus after it
    const before = getEntries().length;
    const b = document.createElement('button');
    document.body.append(b);
    b.focus();
    b.remove();
    expect(getEntries().length).toBe(before);
  });
});

describe('the caption strip', () => {
  it('shows the last announcement, is hidden from the accessibility tree and inert, and never doubles speech', () => {
    render(<DebugLog />);
    expect(screen.queryByTestId('a11y-caption')).toBeNull();
    act(() => setCaption(true));
    const cap = screen.getByTestId('a11y-caption');
    expect(cap).toHaveAttribute('aria-hidden', 'true');
    expect(cap).toHaveAttribute('inert');
    expect(cap.querySelector('[aria-live],[role]')).toBeNull();
    expect(cap).toHaveTextContent('(nothing announced yet)');
    act(() => announce('Caption me'));
    expect(cap).toHaveTextContent('Caption me');
    expect(screen.queryByRole('status')).toBeNull();
    // the caption alone does not record
    expect(getEntries()).toEqual([]);
    // and it adds nothing to the announcements
    expect(useAnnouncements.getState().polite.map((m) => m.text)).toEqual(['Caption me']);
    act(() => setLogOn(true));
    act(() => announce('Both'));
    expect(cap).toHaveTextContent('Both');
    expect(getEntries().filter((e) => e.kind === 'announce')).toHaveLength(1);
  });
});
