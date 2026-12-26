import { describe, expect, it } from 'vitest';
import { chordOf, scriptChord, setScriptKeys } from '../src/lib/scriptkeys';

const key = (k: string, code = '', mods: Partial<Record<'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey', boolean>> = {}) => ({
  key: k,
  code,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  shiftKey: false,
  ...mods,
});

describe('script key chords', () => {
  it('spells a keystroke as the engine does', () => {
    expect(chordOf(key('F5', 'F5', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+F5');
    expect(chordOf(key('˚', 'KeyK', { altKey: true }))).toBe('Alt+k');
    expect(chordOf(key('?', 'Slash', { shiftKey: true }))).toBe('?');
    expect(chordOf(key('ArrowUp', 'ArrowUp', { metaKey: true }))).toBe('Meta+Up');
    expect(chordOf(key('Shift', 'ShiftLeft', { shiftKey: true }))).toBeNull();
  });

  it('names a number pad key whatever Num Lock says', () => {
    expect(chordOf(key('7', 'Numpad7'))).toBe('Num7');
    expect(chordOf(key('Home', 'Numpad7'))).toBe('Num7');
    expect(chordOf(key('Enter', 'NumpadEnter', { ctrlKey: true }))).toBe('Ctrl+NumEnter');
    expect(chordOf(key('+', 'NumpadAdd'))).toBe('NumAdd');
  });

  it('takes only what the session has bound', () => {
    setScriptKeys('a', ['Num7']);
    expect(scriptChord('a', key('7', 'Numpad7'))).toBe('Num7');
    expect(scriptChord('a', key('7', 'Digit7'))).toBeNull();
    expect(scriptChord('b', key('7', 'Numpad7'))).toBeNull();
    setScriptKeys('a', []);
    expect(scriptChord('a', key('7', 'Numpad7'))).toBeNull();
  });
});
