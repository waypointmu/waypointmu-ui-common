// Screens ask what the app can do, not what platform it is.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { appKind, can } from '../src/lib/caps';

const w = window as unknown as { WPMU_HOST?: unknown };
afterEach(() => {
  delete w.WPMU_HOST;
});

describe('capabilities', () => {
  it('the desktop app has a window, files and direct connections', () => {
    expect(appKind()).toBe('desktop');
    expect([can('nativeWindow'), can('localFiles'), can('directConnect'), can('adaptiveLayout')]).toEqual([true, true, true, false]);
  });
  it('the website adapts to its screen and has nothing of the device', () => {
    w.WPMU_HOST = {};
    expect(appKind()).toBe('web');
    expect([can('nativeWindow'), can('localFiles'), can('directConnect'), can('adaptiveLayout')]).toEqual([false, false, false, true]);
  });
  it('a phone app adapts and connects to games itself', () => {
    w.WPMU_HOST = { kind: 'phone' };
    expect([can('nativeWindow'), can('localFiles'), can('directConnect'), can('adaptiveLayout')]).toEqual([false, false, true, true]);
  });
  it('a shell can say exactly what it has', () => {
    w.WPMU_HOST = { kind: 'phone', capabilities: ['localFiles'] };
    expect(can('localFiles')).toBe(true);
    expect(can('directConnect')).toBe(false);
  });
});

it('no screen decides by asking whether it is the website', () => {
  const walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []));
  const bad = walk('src').filter((f) => !f.endsWith('lib/host.ts') && /\bisWebApp\(\)/.test(readFileSync(f, 'utf8')));
  expect(bad).toEqual([]);
});
