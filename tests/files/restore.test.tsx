// Close the File Manager to look at the game and open it again: it is where it was (docs/files-ux.md).
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilesPanel, forgetFilesState } from '../../src/files/FilesPanel';
import { MemoryBackend } from '../../src/files/memoryBackend';
import { settle } from './harness';

vi.mock('../../src/files/LazyCodeArea', () => ({
  LazyCodeArea: (p: { id: number; value: string; onChange(id: number, v: string): void }) => (
    <textarea aria-label="editor" value={p.value} onChange={(e) => p.onChange(p.id, e.target.value)} />
  ),
}));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  sessionStorage.clear();
  forgetFilesState();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const files = { 'a.txt': 'one', 'sub/b.txt': 'two', 'sub/c.txt': 'three' };
const show = async (backend: MemoryBackend, onClose = () => {}) => {
  act(() => root.render(<FilesPanel backend={backend} onClose={onClose} stateKey="r" capabilities={{}} />));
  await settle();
};
const row = (p: string) => host.querySelector<HTMLElement>(`[data-path="${p}"]`)!;
const type = async (value: string) => {
  const ta = host.querySelector('textarea')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(ta, value);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
};
/** Closes the panel (the dialog goes away) and opens a new one for the same backend key. */
const reopen = async (backend: MemoryBackend) => {
  act(() => root.unmount());
  host.remove();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await show(backend);
};

describe('close and open again', () => {
  it('comes back with the folder, the selection, the search, the tabs, the active one and the unsaved edits', async () => {
    const b = new MemoryBackend(files);
    await show(b);
    act(() => row('sub').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    await settle();
    act(() => row('sub/b.txt').click());
    await settle();
    act(() => row('sub/c.txt').click());
    await settle();
    await type('three, edited');
    const search = host.querySelector<HTMLInputElement>('input[type=search]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'c');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
    const before = host.querySelector('.wpf-tabrow')!.textContent;
    expect(host.querySelector('[aria-label="unsaved changes"]')).not.toBeNull();

    await reopen(b);
    expect(host.querySelector('nav[aria-label="Current folder"]')!.textContent).toContain('sub');
    expect(host.querySelector('.wpf-tabrow')!.textContent).toBe(before);
    expect([...host.querySelectorAll('[role=tab]')].map((t) => t.textContent!.trim())).toEqual(['b.txt', 'c.txt *']);
    expect(host.querySelector('[role=tab][aria-selected=true]')!.textContent).toContain('c.txt');
    expect(host.querySelector('textarea')!.value).toBe('three, edited');
    expect(host.querySelector('[aria-label="unsaved changes"]')).not.toBeNull();
    expect(host.querySelector<HTMLInputElement>('input[type=search]')!.value).toBe('c');
    expect(host.querySelector('[data-path="sub/c.txt"]')!.getAttribute('aria-pressed')).toBe('true');
    // the edit was never written
    expect(new TextDecoder().decode(await b.read('sub/c.txt'))).toBe('three');
  });

  it('closing with unsaved edits does not ask: the edits are kept', async () => {
    const b = new MemoryBackend(files);
    const onClose = vi.fn();
    await show(b, onClose);
    act(() => row('a.txt').click());
    await settle();
    await type('changed');
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label=Close]')!.click());
    await settle();
    expect(onClose).toHaveBeenCalled();
    expect(document.querySelector('[role=alertdialog]')).toBeNull();
  });

  it('says so when a file changed on disk meanwhile: reload or keep mine', async () => {
    const b = new MemoryBackend(files);
    await show(b);
    act(() => row('a.txt').click());
    await settle();
    await type('mine');
    act(() => root.unmount());
    await b.write('a.txt', new TextEncoder().encode('theirs'));
    host.remove();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await show(b);
    const note = host.querySelector('.wpf-changed')!;
    expect(note.textContent).toContain('changed on disk');
    expect(host.querySelector('textarea')!.value).toBe('mine');
    act(() => [...note.querySelectorAll('button')].find((x) => x.textContent === 'Reload from disk')!.click());
    await settle();
    expect(host.querySelector('textarea')!.value).toBe('theirs');
    expect(host.querySelector('.wpf-changed')).toBeNull();
  });

  it('loads an unedited file again, quietly but said, when it changed meanwhile', async () => {
    const b = new MemoryBackend(files);
    await show(b);
    act(() => row('a.txt').click());
    await settle();
    act(() => root.unmount());
    await b.write('a.txt', new TextEncoder().encode('newer'));
    host.remove();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await show(b);
    expect(host.querySelector('textarea')!.value).toBe('newer');
    expect(host.querySelector('.wpf-status')!.textContent).toContain('changed on disk');
  });

  it('a panel with no key keeps nothing', async () => {
    const b = new MemoryBackend(files);
    act(() => root.render(<FilesPanel backend={b} onClose={() => {}} capabilities={{}} />));
    await settle();
    act(() => row('a.txt').click());
    await settle();
    act(() => root.unmount());
    host.remove();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<FilesPanel backend={b} onClose={() => {}} capabilities={{}} />));
    await settle();
    expect(host.querySelectorAll('[role=tab]').length).toBe(0);
  });
});
