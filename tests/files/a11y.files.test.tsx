// axe over the web File Manager (the shared panel on the in-memory backend): the list, a question dialog, a row's context
// menu and a toolbar dropdown. CodeMirror is replaced by a textarea here, as in the other panel tests.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import * as axeMatchers from 'vitest-axe/matchers';
import { mounter } from './harness';
import { WebLikeBackend, webCaps } from './helpers';

vi.mock('../../src/files/LazyCodeArea', () => ({
  LazyCodeArea: (p: { id: number; value: string; onChange(id: number, v: string): void }) => (
    <textarea aria-label="editor" value={p.value} onChange={(e) => p.onChange(p.id, e.target.value)} />
  ),
}));

expect.extend(axeMatchers);
declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}

const AXE = { rules: { 'color-contrast': { enabled: false }, 'landmark-one-main': { enabled: false }, region: { enabled: false }, 'page-has-heading-one': { enabled: false } } };
const m = mounter();
beforeEach(() => m.start());
afterEach(() => m.stop());
const files = () => new WebLikeBackend({ 'a.txt': 'hello', 'notes/b.mush': '&A #1=x', 'notes/c.txt': 'c', 'big.bin': new Uint8Array(3000) });
const check = async (): Promise<void> => {
  expect(await axe(document.body, AXE)).toHaveNoViolations();
};

describe('axe: the web File Manager', () => {
  it('the list', async () => {
    await m.mount({ backend: files(), onClose: () => {}, title: 'Waypoint Workbench', capabilities: webCaps() });
    await check();
  });
  it('a file open in the editor', async () => {
    await m.mount({ backend: files(), onClose: () => {}, title: 'Waypoint Workbench', capabilities: webCaps() });
    await m.click('a.txt');
    act(() => void m.row('a.txt').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    await check();
  });
  it('a dropdown, a context menu and a question', async () => {
    await m.mount({ backend: files(), onClose: () => {}, title: 'Waypoint Workbench', capabilities: webCaps() });
    await m.openMenu('File actions');
    await check();
    act(() => void document.body.querySelector<HTMLElement>('.wpf-menu')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await m.rightClick(m.row('a.txt'));
    expect(m.menu().length).toBeGreaterThan(0);
    await check();
    await m.pick('Delete');
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    await check();
  });
});
