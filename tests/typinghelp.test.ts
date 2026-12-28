import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flipAutocorrect, setAutocorrectMode, typingHelp } from '../packages/model-view/src/typing';

let coarse = true;
beforeEach(() => {
  coarse = true;
  const store = new Map<string, string>();
  vi.stubGlobal('window', { matchMedia: () => ({ matches: coarse }) });
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
});
afterEach(() => vi.unstubAllGlobals());

describe('autocorrect on a phone', () => {
  it('starts on for talk and chat, off in CMD', () => {
    expect(typingHelp('hello', 'talk').autoCorrect).toBe('on');
    expect(typingHelp('hello', 'chat').autoCorrect).toBe('on');
    expect(typingHelp('hello', 'cmd').autoCorrect).toBe('off');
  });
  it('switches one place at a time', () => {
    flipAutocorrect('cmd');
    flipAutocorrect('talk');
    expect(typingHelp('hello', 'cmd').autoCorrect).toBe('on');
    expect(typingHelp('hello', 'talk').autoCorrect).toBe('off');
    expect(typingHelp('hello', 'chat').autoCorrect).toBe('on');
  });
  it('can be forced on or off everywhere', () => {
    setAutocorrectMode('off');
    expect(typingHelp('hello', 'talk').autoCorrect).toBe('off');
    setAutocorrectMode('on');
    expect(typingHelp('hello', 'cmd').autoCorrect).toBe('on');
  });
  it('never touches logins, code or passwords', () => {
    setAutocorrectMode('on');
    for (const t of ['connect Ari secret', 'co Ari x', 'create Bo pw', '@dig Room', '&CMD me=x', '/help', '+who']) expect(typingHelp(t, 'talk').autoCorrect).toBe('off');
    expect(typingHelp('hunter2', 'chat', true).autoCorrect).toBe('off');
  });
  it('leaves a computer alone', () => {
    coarse = false;
    expect(typingHelp('hello', 'talk').spellCheck).toBe(false);
  });
});
