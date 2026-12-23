// What makes a package Failed / a Problem: only a real error in an open world (or broken files). A saved world that is not
// connected is neutral information, and a world still starting (waiting) is not a failure.
import { describe, expect, it } from 'vitest';
import type { LibWorld, LibraryItem } from '../src/api/mudlet';
import { pkgProblem, worldLine } from '../src/lib/pkgState';
import { libraryChips } from '../src/components/dialogs/PackageDialogs';
import { buildModel } from '../src/components/dialogs/PackageDetailPane';

const w = (world: string, state: string, over: Partial<LibWorld> = {}): LibWorld => ({ world, state, ...over });
const pkg = (worlds: LibWorld[], over: Partial<LibraryItem> = {}): LibraryItem =>
  ({ id: 'me/mapper', title: 'Mapper', kind: 'wpk', version: '1.0.0', state: 'active', stateText: 'Running', where: 'LocalTrek', worlds, ...over }) as LibraryItem;
const failedChip = (p: LibraryItem): boolean => libraryChips(p).some((c) => c.text === 'Failed');

describe('Package Manager state', () => {
  it('an open running world with a closed saved world waiting is not a problem', () => {
    const p = pkg([w('LocalTrek', 'running', { open: true }), w('GMCPTest', 'waiting', { why: 'not loaded yet', open: false })]);
    expect(pkgProblem(p)).toBe(false);
    expect(failedChip(p)).toBe(false);
    expect(buildModel('me/mapper', [p], [])?.failed).toBe(false);
    expect(worldLine(p.worlds[1])).toEqual({ state: 'not open', tone: 'neutral' });
    expect(worldLine(p.worlds[0]).tone).toBe('ok');
  });
  it('a world that is still connecting (waiting, open) is starting, not failed', () => {
    const p = pkg([w('LocalTrek', 'waiting', { why: 'not loaded yet', open: true })]);
    expect(pkgProblem(p)).toBe(false);
    expect(failedChip(p)).toBe(false);
    expect(worldLine(p.worlds[0])).toEqual({ state: 'starting', tone: 'neutral' });
  });
  it('a real error in an open world is a problem', () => {
    const p = pkg([w('LocalTrek', 'failed', { why: 'boom: bad script', open: true })]);
    expect(pkgProblem(p)).toBe(true);
    expect(failedChip(p)).toBe(true);
    expect(buildModel('me/mapper', [p], [])?.failed).toBe(true);
    expect(worldLine(p.worlds[0]).tone).toBe('bad');
    expect(pkgProblem(pkg([w('A', 'breached', { open: true })]))).toBe(true);
  });
  it('an error remembered for a world that is not open does not count', () => {
    expect(pkgProblem(pkg([w('GMCPTest', 'failed', { why: 'old', open: false })]))).toBe(false);
  });
  it('broken files are a problem; an engine that does not send open is read as open', () => {
    expect(pkgProblem(pkg([], { state: 'broken' }))).toBe(true);
    expect(pkgProblem(pkg([w('X', 'failed')]))).toBe(true);
  });
  it('a package switched off or on by default with only waiting worlds is not Failed', () => {
    expect(failedChip(pkg([w('GMCPTest', 'waiting', { open: false })], { state: 'active', stateText: 'On by default' }))).toBe(false);
  });
});
