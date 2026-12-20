import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { chunkLines, planBatch, skippedNote, SpeechBatcher } from '../src/a11y/batch';
import { compileMute, isDecoration, spokenDuration, speakable } from '../src/a11y/speech-text';
import { findNext, indexOfSeq, moveIndex, reviewWindow } from '../src/a11y/review';
import { A11Y_KEYS, a11yKeyAction } from '../src/a11y/keys';
import { transitions } from '../src/a11y/transitions';
import type { Snap } from '../src/a11y/transitions';
import { DEFAULT_A11Y, resetA11y, sanitize, STORAGE_KEY, useA11y } from '../src/a11y/store';
import { parseAccessibilityCommand } from '../src/a11y/commands';
import { actionUnavailable, UNAVAILABLE_TEXT, unavailableName } from '../src/a11y/gate';
import { windowTitle } from '../src/a11y/title';
import { mkLine } from './helpers';

describe('batching and flood control', () => {
  it('speaks everything under the cap, in order', () => {
    expect(planBatch(['a', 'b', 'c'], 5)).toEqual({ speak: ['a', 'b', 'c'], skipped: 0 });
  });
  it('over the cap: the first lines are spoken and the rest are counted', () => {
    const lines = Array.from({ length: 40 }, (_, i) => `l${i}`);
    const p = planBatch(lines, 25);
    expect(p.speak).toHaveLength(25);
    expect(p.speak[0]).toBe('l0');
    expect(p.skipped).toBe(15);
    expect(skippedNote(15, 'Alt+Shift+R')).toBe('15 more lines, review with Alt+Shift+R');
    expect(skippedNote(1, 'x')).toBe('1 more line, review with x');
  });
  it('splits a long burst into announcements of bounded size', () => {
    const lines = Array.from({ length: 50 }, () => 'x'.repeat(100));
    const chunks = chunkLines(lines, 1000);
    expect(chunks.length).toBeGreaterThan(4);
    expect(chunks.flat()).toHaveLength(50);
    for (const c of chunks) expect(c.join('\n').length).toBeLessThanOrEqual(1100);
  });

  describe('SpeechBatcher', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    const make = (max = 25, ms = 150) => {
      const out: string[][] = [];
      const b = new SpeechBatcher({ intervalMs: () => ms, maxLines: () => max, reviewKey: 'K', emit: (l) => out.push(l) });
      return { b, out };
    };
    it('holds lines for the interval and emits them together', () => {
      const { b, out } = make();
      b.push(['one']);
      vi.advanceTimersByTime(100);
      b.push(['two']);
      expect(out).toHaveLength(0);
      vi.advanceTimersByTime(60);
      expect(out).toEqual([['one', 'two']]);
    });
    it('a repeated line is spoken every time', () => {
      const { b, out } = make();
      for (let i = 0; i < 20; i++) {
        b.push(['You are hungry.']);
        vi.advanceTimersByTime(200);
      }
      expect(out.flat()).toHaveLength(20);
    });
    it('flood: 5000 lines over 2 s are bounded per batch and the overflow is announced', () => {
      const { b, out } = make(25, 150);
      let sent = 0;
      for (let t = 0; t < 2000; t += 10) {
        b.push(Array.from({ length: 25 }, () => `line ${sent++}`)); // 2500 per second
        vi.advanceTimersByTime(10);
      }
      vi.advanceTimersByTime(500);
      expect(sent).toBe(5000);
      const spoken = out.flat();
      const batches = Math.ceil(2000 / 150) + 1;
      // never more than the cap plus its "N more lines" note per batch
      expect(spoken.length).toBeLessThanOrEqual(batches * 26);
      expect(spoken.some((l) => /^\d+ more lines, review with K$/.test(l))).toBe(true);
      expect(b.totalSkipped + spoken.filter((l) => l.startsWith('line ')).length).toBe(5000);
    });
    it('clear throws away what has not been spoken', () => {
      const { b, out } = make();
      b.push(['x']);
      b.clear();
      vi.advanceTimersByTime(1000);
      expect(out).toEqual([]);
    });
  });
});

describe('what is worth speaking', () => {
  it('drops box drawing, rules and punctuation runs', () => {
    expect(speakable('+------------+', true)).toBe('');
    expect(speakable('\u250c\u2500\u2500\u2500\u2500\u2510', true)).toBe('');
    expect(speakable('==== Inventory ====', true)).toBe('Inventory');
    expect(speakable('\u2502 Sword of Dawn \u2502', true)).toBe('Sword of Dawn');
    expect(speakable('?', true)).toBe('?');
    expect(speakable('+------------+', false)).toBe('+------------+');
    expect(isDecoration('*****')).toBe(true);
    expect(isDecoration('You hit the orc.')).toBe(false);
  });
  it('mutes text and /regex/ rows', () => {
    const m = compileMute('spam\n/^\\[OOC\\]/\n/(bad/');
    expect(m('some SPAM here')).toBe(true);
    expect(m('[ooc] hello')).toBe(true);
    expect(m('(bad')).toBe(false); // an invalid expression is matched as text, and this is not it... of /(bad/
    expect(m('You hit the orc.')).toBe(false);
  });
  it('says durations in words', () => {
    expect(spokenDuration(5_000)).toBe('5 seconds');
    expect(spokenDuration(3_700_000)).toBe('1 hour 1 minute');
  });
});

describe('review navigation', () => {
  const lines = Array.from({ length: 100 }, (_, i) => mkLine('s', i + 1));
  it('windows the newest lines', () => {
    expect(reviewWindow(lines, 10)).toHaveLength(10);
    expect(reviewWindow(lines, 10)[9].seq).toBe(100);
    expect(reviewWindow(lines, 500)).toHaveLength(100);
  });
  it('moves within bounds', () => {
    expect(moveIndex(0, 100, 'up')).toBe(0);
    expect(moveIndex(99, 100, 'down')).toBe(99);
    expect(moveIndex(50, 100, 'first')).toBe(0);
    expect(moveIndex(50, 100, 'last')).toBe(99);
    expect(moveIndex(50, 100, 'page-up')).toBe(40);
    expect(moveIndex(95, 100, 'page-down')).toBe(99);
    expect(moveIndex(0, 0, 'down')).toBe(0);
  });
  it('finds a line by number, or the one before it', () => {
    expect(indexOfSeq(lines, 42)).toBe(41);
    expect(indexOfSeq(lines, 1000)).toBe(99);
    expect(indexOfSeq(lines, -5)).toBe(0);
  });
  it('searches both ways and wraps', () => {
    const t = ['a cat', 'a dog', 'the cat again', 'bird'];
    expect(findNext(t, 0, 'cat', 1)).toBe(2);
    expect(findNext(t, 2, 'CAT', 1)).toBe(0);
    expect(findNext(t, 0, 'cat', -1)).toBe(2);
    expect(findNext(t, 0, 'zebra', 1)).toBe(-1);
    expect(findNext(t, 0, '', 1)).toBe(-1);
  });
});

describe('shortcuts', () => {
  it('never use a screen reader key or Ctrl+Alt (AltGr), and all are Alt+Shift+letter', () => {
    for (const [code, k] of Object.entries(A11Y_KEYS)) {
      expect(code).toMatch(/^Key[A-Z]$/);
      expect(k.label).toBe(`Alt+Shift+${code.slice(3)}`);
    }
    const codes = Object.keys(A11Y_KEYS);
    expect(new Set(codes).size).toBe(codes.length); // no two actions share a key
    expect(codes).not.toContain('KeyM'); // Alt+Shift+M already mutes sound
    // Reconnect is pinned to K, a letter the browsers (A, B, I, N, T) and Explorer (P) do not use for Alt+Shift
    expect(A11Y_KEYS.KeyK).toMatchObject({ action: 'reconnect', label: 'Alt+Shift+K' });
    // the table key is D: not one of the browser letters (A, B, I, N, T), not Explorer's P, and none of the keys above
    expect(A11Y_KEYS.KeyD).toMatchObject({ action: 'table', label: 'Alt+Shift+D' });
    for (const taken of ['KeyA', 'KeyB', 'KeyI', 'KeyN', 'KeyT', 'KeyP']) expect(A11Y_KEYS[taken].action).not.toBe('table');
    // Mark (the accessibility log) is pinned to J, a free letter: none of the browser (A, B, I, N, T), Explorer (P) or the keys above
    expect(A11Y_KEYS.KeyJ).toMatchObject({ action: 'mark', label: 'Alt+Shift+J' });
    // Switch world (V), the Menu (H) and Dismiss message (X) are free letters: none of the browser letters (A, B, I, N, T), Explorer's P, Alt+Shift+M (mute sound) or the keys above
    expect(A11Y_KEYS.KeyV).toMatchObject({ action: 'worlds', label: 'Alt+Shift+V' });
    expect(A11Y_KEYS.KeyH).toMatchObject({ action: 'menu', label: 'Alt+Shift+H' });
    expect(A11Y_KEYS.KeyX).toMatchObject({ action: 'dismiss-toast', label: 'Alt+Shift+X' });
    expect(Object.keys(A11Y_KEYS).sort().join('')).toBe('KeyAKeyBKeyCKeyDKeyEKeyFKeyGKeyHKeyIKeyJKeyKKeyLKeyNKeyOKeyPKeyQKeyRKeySKeyTKeyUKeyVKeyWKeyXKeyY'); // the whole pinned set: a new key is a decision, not an accident
  });
  it('matches the physical key, only with Alt and Shift', () => {
    const e = (o: object) => ({ key: 'x', altKey: true, shiftKey: true, ...o });
    expect(a11yKeyAction(e({ code: 'KeyA' }), false)).toBe('toggle-mode');
    expect(a11yKeyAction(e({ code: 'KeyR' }), false)).toBeNull(); // the rest only in the mode
    expect(a11yKeyAction(e({ code: 'KeyR' }), true)).toBe('review');
    expect(a11yKeyAction(e({ code: 'KeyR', ctrlKey: true }), true)).toBeNull(); // Ctrl+Alt is AltGr
    expect(a11yKeyAction(e({ code: 'KeyR', metaKey: true }), true)).toBeNull();
    expect(a11yKeyAction({ key: 'r', altKey: true, shiftKey: false, code: 'KeyR' }, true)).toBeNull();
    expect(a11yKeyAction(e({ code: 'Insert' }), true)).toBeNull();
  });
});

describe('transitions', () => {
  const base = (): Snap => ({
    fg: 'a',
    sessions: {
      a: { name: 'Cairn', state: 'connected', link: 'attached', unread: 0 },
      b: { name: 'Nexus', state: 'connected', link: 'attached', unread: 0 },
    },
    paused: { paused: false, unread: 0 },
  });
  const all = { announceConnection: true, announcePause: true, speakOtherWorlds: true };
  it('says connection loss and restore, once', () => {
    const next = base();
    next.sessions.a.state = 'ended';
    expect(transitions(base(), next, all, { at: {} }, 0)).toEqual(['Disconnected from Cairn. Alt+Shift+K reconnects.']);
    const lost = base();
    lost.sessions.b.link = 'detached';
    expect(transitions(base(), lost, all, { at: {} }, 0)).toEqual(['Link to Nexus lost.']);
    expect(transitions(lost, base(), all, { at: {} }, 0)).toEqual(['Link to Nexus restored.']);
    expect(transitions(base(), base(), all, { at: {} }, 0)).toEqual([]); // nothing changed, nothing said
  });
  it('says pause and resume, and holds back repeats of the waiting count', () => {
    const p = base();
    p.paused = { paused: true, unread: 3 };
    const mem = { at: {} };
    expect(transitions(base(), p, all, mem, 1000)).toEqual(['Paused, 3 new.']);
    const q = base();
    q.paused = { paused: true, unread: 9 };
    expect(transitions(p, q, all, mem, 2000)).toEqual([]); // too soon
    expect(transitions(p, q, all, mem, 20_000)).toEqual(['9 new waiting.']);
    expect(transitions(q, base(), all, mem, 21_000)).toEqual(['Resumed.']);
    const m = base();
    m.paused = { paused: true, more: true, unread: 12 };
    expect(transitions(base(), m, all, { at: {} }, 0)).toEqual(['Held, 12 waiting.']);
  });
  it('names the world switched to', () => {
    const n = base();
    n.fg = 'b';
    expect(transitions(base(), n, all, { at: {} }, 0)).toEqual(['Nexus.']);
  });
});

describe('the setting', () => {
  beforeEach(() => resetA11y());
  it('is off by default and keeps what is stored', () => {
    expect(useA11y.getState().enabled).toBe(false);
    expect(useA11y.getState().detect).toBe('ask');
    useA11y.getState().set({ batchMs: 300, maxLines: 10 });
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) as string)).toMatchObject({ batchMs: 300, maxLines: 10, enabled: false });
  });
  it('makes a bad stored value safe', () => {
    const p = sanitize({ batchMs: 'x', maxLines: 99999, detect: 'maybe', enabled: 'yes', reviewLines: 5 });
    expect(p.batchMs).toBe(DEFAULT_A11Y.batchMs);
    expect(p.maxLines).toBe(200);
    expect(p.detect).toBe('ask');
    expect(p.enabled).toBe(false);
    expect(p.reviewLines).toBe(100);
  });
  it('adopts the old Screen-reader mode setting once, and only on a fresh profile', () => {
    useA11y.getState().adoptLegacy(false);
    expect(useA11y.getState().enabled).toBe(false);
    useA11y.getState().adoptLegacy(true);
    expect(useA11y.getState().enabled).toBe(true);
    useA11y.getState().setEnabled(false);
    useA11y.getState().adoptLegacy(true); // the player turned it off: not turned on again
    expect(useA11y.getState().enabled).toBe(false);
  });
  it('mirrors a change of the mode to the host', () => {
    const seen: boolean[] = [];
    useA11y.setState({ mirror: (on) => seen.push(on) });
    useA11y.getState().setEnabled(true);
    useA11y.getState().setEnabled(true);
    useA11y.getState().setEnabled(false);
    expect(seen).toEqual([true, false]);
    useA11y.setState({ mirror: null });
  });
  it('parses /accessibility', () => {
    expect(parseAccessibilityCommand('/accessibility on')).toBe('on');
    expect(parseAccessibilityCommand('/accessibility STATUS')).toBe('status');
    expect(parseAccessibilityCommand('/accessibility rules')).toBe('rules');
    // /a11y belongs to the engine (TinyFugue scripts): it is typed through to it, never taken by the window
    for (const t of ['/a11y status', '/a11y on', '/a11y off', '/a11y mute', '/a11y say hi']) expect(parseAccessibilityCommand(t)).toBeNull();
    expect(parseAccessibilityCommand('/accessibility')).toBe('');
    expect(parseAccessibilityCommand('/accessibility sideways')).toBe('bad');
    expect(parseAccessibilityCommand('/accessible')).toBeNull();
    expect(parseAccessibilityCommand('say /accessibility on')).toBeNull();
  });
});

describe('the gate and the title', () => {
  beforeEach(() => resetA11y());
  it('knows what the mode does not have, only while it is on; the one line says so plainly', () => {
    expect(actionUnavailable('files')).toBe(false);
    useA11y.getState().set({ enabled: true });
    expect(actionUnavailable('files')).toBe(true);
    expect(actionUnavailable('editor')).toBe(true);
    expect(actionUnavailable('packages')).toBe(true);
    expect(actionUnavailable('settings')).toBe(false);
    expect(actionUnavailable('worlds')).toBe(false);
    expect(UNAVAILABLE_TEXT(unavailableName('files'))).toBe('The File Manager is not part of Accessibility mode.');
  });
  it('titles the window with the world in front and its state', () => {
    expect(windowTitle({ name: 'Cairn', state: 'connected' }, 0)).toBe('Cairn (connected) - WaypointMU');
    expect(windowTitle({ name: 'Cairn', state: 'ended' }, 2)).toBe('(2) Cairn (disconnected) - WaypointMU');
    expect(windowTitle(undefined, 0)).toBe('WaypointMU');
  });
});
