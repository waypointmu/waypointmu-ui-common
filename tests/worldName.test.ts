import { describe, expect, it } from 'vitest';
import { displayWorldName } from '../src/lib/worldName';

describe('displayWorldName', () => {
  it('turns underscores into spaces', () => {
    expect(displayWorldName('Typhon_Accords')).toBe('Typhon Accords');
    expect(displayWorldName('A_B_C')).toBe('A B C');
  });
  it('collapses repeated spaces and trims', () => {
    expect(displayWorldName('__Typhon__Accords_')).toBe('Typhon Accords');
    expect(displayWorldName('  Two   Spaces ')).toBe('Two Spaces');
  });
  it('leaves other names alone and tolerates missing ones', () => {
    expect(displayWorldName('Plain')).toBe('Plain');
    expect(displayWorldName('Name#2')).toBe('Name#2');
    expect(displayWorldName(undefined)).toBe('');
    expect(displayWorldName(null)).toBe('');
  });
});
