// Select-all and the keyboard styles of the input line: PC (Windows, Linux), Mac, Classic TinyFugue, and the browser.
import '../packages/wp-screenreader/tests/testHost';
import { act, cleanup, createEvent, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputLine } from '../src/components/input/InputLine';
import { PasswordInput } from '../src/components/input/PasswordInput';
import { clearDrafts } from '../src/lib/drafts';
import { setKeyboardPref, styleOf, useKeyboard } from '../src/lib/keyboardStyle';
import { DEFAULT_KEYMAP, handleKey, initialEdit, keymapFor, keyName, resolveStyle } from '../src/lib/keymap';
import { setTfBindings } from '../src/lib/tfkeys';
import { resetStores, useSessions, useUi } from '../src/state/stores';
import type { SessionInfo } from '../src/api/types';

const sess = { id: 'Home', name: 'Home', worldId: 'w1', host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1 } as SessionInfo;
const box = (c: HTMLElement): HTMLTextAreaElement => c.querySelector('textarea') as HTMLTextAreaElement;

/** keydown that reports whether anybody called preventDefault. */
function press(el: HTMLElement, init: KeyboardEventInit): boolean {
  const ev = createEvent.keyDown(el, init);
  fireEvent(el, ev);
  return ev.defaultPrevented;
}

const w = window as unknown as { WPMU_HOST?: unknown };

/** An engine that answers every call with an empty page; the given methods are real. */
const fakeEngine = (own: Record<string, unknown>): never =>
  new Proxy(own, {
    get: (t, p) => (p in t ? t[p as string] : p === 'on' ? () => () => undefined : () => Promise.resolve({ entries: [], total: 0 })),
  }) as never;

beforeEach(() => {
  localStorage.clear();
  clearDrafts();
  resetStores();
  setTfBindings([]);
  useKeyboard.setState({ pref: 'auto', tf: '', profile: false });
  useSessions.getState().upsert(sess);
  useSessions.getState().setFg('Home');
});
afterEach(() => {
  cleanup();
  delete w.WPMU_HOST;
});

/** jsdom reports a moved selection as a `select` event a tick later: wait it out, as the browser has long done. */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

async function typed(text: string): Promise<{ c: HTMLElement; el: HTMLTextAreaElement }> {
  const v = render(<InputLine sessionId="Home" remoteEcho={false} />);
  fireEvent.change(box(v.container), { target: { value: text } });
  const el = box(v.container);
  el.focus();
  el.setSelectionRange(3, 3);
  await settle();
  return { c: v.container, el };
}

describe('the platform key table', () => {
  it('Auto is PC on Windows and Linux and Mac on macOS; a browser is always web', () => {
    expect(resolveStyle('auto', 'windows', false)).toBe('pc');
    expect(resolveStyle('auto', 'linux', false)).toBe('pc');
    expect(resolveStyle('auto', 'mac', false)).toBe('mac');
    expect(resolveStyle('tf', 'windows', false)).toBe('tf');
    expect(resolveStyle('pc', 'mac', true)).toBe('web');
    expect(styleOf({ pref: 'auto', tf: 'tf' }, 'windows', false)).toBe('tf'); // /set keyboard_style=tf
    expect(styleOf({ pref: 'mac', tf: 'tf' }, 'windows', false)).toBe('mac'); // Preferences wins
  });

  it('PC: Ctrl+A selects all and Ctrl+F, Ctrl+Y leave the line; the other TinyFugue keys stay; Home/End', () => {
    const k = keymapFor('pc');
    expect(k['C-a']).toBe('select-all');
    expect(k['C-f']).toBeUndefined();
    expect(k['C-y']).toBeUndefined();
    expect(k['C-e']).toBe('end');
    expect(k['C-k']).toBe('kill-to-end');
    expect(k.Home).toBe('home');
    expect(k.End).toBe('end');
    expect(k['M-Left']).toBe('word-left');
  });

  it('Mac: Cmd+A selects all, Ctrl+A is the start of the line; Classic TF has no select-all; web takes no Ctrl letter', () => {
    expect(keymapFor('mac')['D-a']).toBe('select-all');
    expect(keymapFor('mac')['C-a']).toBe('home');
    expect(Object.values(keymapFor('tf'))).not.toContain('select-all');
    expect(keymapFor('tf')['C-a']).toBe('home');
    const web = keymapFor('web');
    expect(Object.keys(web).filter((x) => /^C-[a-z]$/.test(x))).toEqual([]);
    expect(web.Home).toBe('home');
  });
});

describe('layouts: shortcuts follow the letter on the key, not its place', () => {
  it('AZERTY: the key labelled A (physical Q) is Ctrl+A, the physical A key (types q) is not', () => {
    expect(keyName({ key: 'a', code: 'KeyQ', ctrlKey: true })).toBe('C-a');
    expect(keyName({ key: 'q', code: 'KeyA', ctrlKey: true })).toBe('C-q');
  });
  it('Dvorak: the key that types a is Ctrl+A wherever it sits', () => {
    expect(keyName({ key: 'a', code: 'KeyA', ctrlKey: true })).toBe('C-a');
    expect(keyName({ key: 'a', code: 'KeyS', ctrlKey: true })).toBe('C-a');
  });
  it('QWERTZ: Ctrl+Z is the key labelled Z (physical Y)', () => {
    expect(keyName({ key: 'z', code: 'KeyY', ctrlKey: true })).toBe('C-z');
  });
  it('AltGr (reported as Ctrl+Alt) types a character and is no shortcut', () => {
    const altGr = (k: string): boolean => k === 'AltGraph';
    expect(keyName({ key: '@', code: 'KeyQ', ctrlKey: true, altKey: true, getModifierState: altGr })).toBe('@');
    expect(keyName({ key: 'a', code: 'KeyA', ctrlKey: true, altKey: true, getModifierState: altGr })).toBe('a');
  });
  it('macOS Option still names the physical key (Option-B types a symbol)', () => {
    expect(keyName({ key: '\u222b', code: 'KeyB', altKey: true })).toBe('M-b');
  });
  it('the select-all key of the AZERTY keyboard works in the input line', async () => {
    useKeyboard.setState({ pref: 'pc' });
    const { el } = await typed('say hello');
    expect(press(el, { key: 'a', code: 'KeyQ', ctrlKey: true })).toBe(true);
    expect([el.selectionStart, el.selectionEnd]).toEqual([0, 9]);
  });
});

describe('the input line', () => {
  it('PC (Windows): Ctrl+A selects all, also with a multi-line text', async () => {
    setKeyboardPref('pc');
    const { el } = await typed('one\ntwo\nthree');
    expect(press(el, { key: 'a', ctrlKey: true })).toBe(true);
    expect([el.selectionStart, el.selectionEnd]).toEqual([0, 13]);
  });

  it('PC: Ctrl+C, V, X, Z are left to the platform', async () => {
    setKeyboardPref('pc');
    const { el } = await typed('abc');
    for (const key of ['c', 'v', 'x', 'z']) expect(press(el, { key, ctrlKey: true })).toBe(false);
  });

  it('PC: Home and End still move the caret', async () => {
    setKeyboardPref('pc');
    const { el } = await typed('hello world');
    expect(press(el, { key: 'Home' })).toBe(true);
    expect(press(el, { key: 'End' })).toBe(true);
    const at = (key: string): number => handleKey({ ...initialEdit('hello world'), cursor: 4 }, key, [], keymapFor('pc'))!.state.cursor;
    expect(at('Home')).toBe(0);
    expect(at('End')).toBe(11);
  });

  it('PC: the stock TinyFugue ^A binding does not take Ctrl+A from the line until the keyboard profile has cleared it', async () => {
    setKeyboardPref('pc');
    const tfKey = vi.fn(() => Promise.resolve({ handled: true, text: 'abc', cursor: 0 }));
    useUi.setState({ engine: fakeEngine({ tfKey }) });
    setTfBindings(['^A']);
    const { el } = await typed('abc');
    expect(press(el, { key: 'a', ctrlKey: true })).toBe(true);
    expect(tfKey).not.toHaveBeenCalled();
    expect(el.selectionEnd).toBe(3);
    // profile loaded: what TinyFugue still binds to ^A is the player's own, and wins
    act(() => useKeyboard.setState({ profile: true }));
    press(el, { key: 'a', ctrlKey: true });
    expect(tfKey).toHaveBeenCalled();
  });

  it('Mac: Cmd+A selects all and Ctrl+A is the start of the line', async () => {
    setKeyboardPref('mac');
    const { el } = await typed('hello world');
    expect(press(el, { key: 'a', metaKey: true })).toBe(true);
    expect([el.selectionStart, el.selectionEnd]).toEqual([0, 11]);
    expect(press(el, { key: 'a', ctrlKey: true })).toBe(true); // handled as start of line, not select all
    expect(handleKey({ ...initialEdit('hello world'), cursor: 5 }, 'C-a', [], keymapFor('mac'))!.state.cursor).toBe(0);
  });

  it('Classic TinyFugue: Ctrl+A is the start of the line, nothing is selected', async () => {
    setKeyboardPref('tf');
    const { el } = await typed('hello world');
    expect(press(el, { key: 'a', ctrlKey: true })).toBe(true);
    expect(el.selectionEnd - el.selectionStart).toBeLessThanOrEqual(0);
    expect(handleKey({ ...initialEdit('hello world'), cursor: 5 }, 'C-a', [], keymapFor('tf'))!.state.cursor).toBe(0);
  });

  it('a password prompt selects all too', () => {
    const v = render(<PasswordInput keymap={keymapFor('pc')} onSubmit={() => undefined} />);
    const el = v.container.querySelector('input') as HTMLInputElement;
    fireEvent.change(el, { target: { value: 'hunter2' } });
    expect(press(el, { key: 'a', ctrlKey: true })).toBe(true);
    expect([el.selectionStart, el.selectionEnd]).toEqual([0, 7]);
  });
});

describe('the browser build', () => {
  beforeEach(() => {
    w.WPMU_HOST = { kind: 'web' };
  });

  it('never intercepts Ctrl/Cmd + A, C, V, X, Z, Y, F, L, T, W, R or a number', async () => {
    const { el } = await typed('hello world');
    for (const key of ['a', 'c', 'v', 'x', 'z', 'y', 'f', 'l', 't', 'w', 'r', '1'])
      for (const mod of [{ ctrlKey: true }, { metaKey: true }])
        expect(press(el, { key, ...mod }), `${key} ${JSON.stringify(mod)}`).toBe(false);
  });

  it('does not forward a browser shortcut to a TinyFugue binding (the stock ^A, ^V ...)', async () => {
    const tfKey = vi.fn(() => Promise.resolve({ handled: true, text: '', cursor: 0 }));
    useUi.setState({ engine: fakeEngine({ tfKey }) });
    setTfBindings(['^A', '^V']);
    const { el } = await typed('hello');
    expect(press(el, { key: 'a', ctrlKey: true })).toBe(false);
    expect(press(el, { key: 'v', ctrlKey: true })).toBe(false);
    expect(tfKey).not.toHaveBeenCalled();
  });

  it('keeps Home and End', async () => {
    const { el } = await typed('hello world');
    expect(press(el, { key: 'Home' })).toBe(true);
    expect(handleKey(initialEdit('hello'), 'Home', [], keymapFor('web'))!.state.cursor).toBe(0);
  });
});

describe('select-all elsewhere', () => {
  it('the default keymap keeps Ctrl+A as the start of the line (the TUI-style table is untouched)', () => {
    expect(DEFAULT_KEYMAP['C-a']).toBe('home');
  });

  it('Ctrl+A / Cmd+A in a dialog text field is left to the field', async () => {
    const { useGlobalKeys } = await import('../src/global-keys');
    const Host = (): null => {
      useGlobalKeys(null, () => null);
      return null;
    };
    const v = render(
      <>
        <Host />
        <input id="f" defaultValue="abc" />
      </>,
    );
    const f = v.container.querySelector('input') as HTMLInputElement;
    expect(press(f, { key: 'a', ctrlKey: true })).toBe(false);
    expect(press(f, { key: 'a', metaKey: true })).toBe(false);
  });
});
