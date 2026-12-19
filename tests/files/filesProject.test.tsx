// The project view joined to the editor: unsaved text is what is preprocessed, jumps open files,
// with a project plugin standing in for the preprocessor. CodeMirror is replaced by a textarea.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, beforeAll, vi } from 'vitest';
import { FilesPanel } from '../../src/files/FilesPanel';
import { WebLikeBackend, webCaps } from './helpers';
import { registerFilesExtensions } from '../../src/files/extensions';
import { fakePlugin } from './fakeEngine';

vi.mock('../../src/files/LazyCodeArea', () => ({
  LazyCodeArea: (p: { id: number; value: string; offLines?: number[]; goto?: { line: number }; onChange(id: number, v: string): void }) => (
    <textarea data-off={p.offLines?.join(',')} data-line={p.goto?.line} value={p.value} onChange={(e) => p.onChange(p.id, e.target.value)} />
  ),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
beforeAll(() => registerFilesExtensions({ projects: fakePlugin() }));
afterAll(() => registerFilesExtensions({}));
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
});

const until = (f: () => void) =>
  vi.waitFor(async () => (await act(async () => new Promise((r) => setTimeout(r, 20))), f()), 4000);
const button = (name: string | RegExp): HTMLButtonElement => {
  const hit = [...host.querySelectorAll('button')].find((b) => {
    const n = b.getAttribute('aria-label') ?? (b.querySelector('.wpf-name') ?? b).textContent ?? '';
    return typeof name === 'string' ? n === name : name.test(n);
  });
  if (!hit) throw new Error(`no button ${name}`);
  return hit;
};
const click = (name: string | RegExp) => act(async () => void button(name).click());
const editor = (): HTMLTextAreaElement => host.querySelector('textarea')!;
const type = (value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor(), value);
    editor().dispatchEvent(new Event('input', { bubbles: true }));
  });

const files = {
  'main.mush': '#include "a.minc"\n#include "new.minc"\n#ifdef DEBUG\nthink debugging\n#endif\nthink one\n',
  'a.minc': 'think from a\n',
};

async function mount(more: Record<string, string> = {}) {
  const backend = new WebLikeBackend({ ...files, ...more });
  await act(async () => root.render(<FilesPanel backend={backend} onClose={() => {}} capabilities={webCaps()} />));
  await until(() => button('main.mush'));
  await click('main.mush');
  await until(() => button(/^Commands \([23]\)/));
  return backend;
}

it('preprocesses unsaved text, greys what is off, jumps to a line and creates a missing include', async () => {
  const backend = await mount();
  expect(editor().dataset.off).toContain('4');
  await type(files['main.mush'] + 'think two\n');
  await until(() => button(/^Commands \(3\)/));
  await click(/^Commands/);
  await click('a.minc:1');
  await until(() => expect(editor().value).toBe('think from a\n'));
  expect(editor().dataset.line).toBe('1');
  // the include is edited, the main file stays what is preprocessed
  await type('think from a\nthink more\n');
  await until(() => button(/^Commands \(4\)/));
  await click('Create new.minc');
  await until(() => expect(editor().value).toBe(''));
  expect(await backend.stat('new.minc')).not.toBeNull();
  await until(() => button(/^Commands \(4\)/));
});

it('with no project plugin registered there is no project: the editor and the tree only', async () => {
  registerFilesExtensions({});
  const backend = new WebLikeBackend(files);
  await act(async () => root.render(<FilesPanel backend={backend} onClose={() => {}} capabilities={webCaps()} />));
  await until(() => button('main.mush'));
  await click('main.mush');
  await until(() => expect(editor().value).toContain('#include'));
  expect(host.textContent).not.toContain('Commands');
  registerFilesExtensions({ projects: fakePlugin() });
});

it('shows the plugin\'s own results beside Commands and Problems', async () => {
  registerFilesExtensions({ projects: fakePlugin({ Results: ({ model }) => <p>plugin sees {model.main}</p> }) });
  await mount();
  await act(async () => void [...host.querySelectorAll<HTMLElement>('[role=tab]')].find((t) => t.textContent === 'More')!.click());
  expect(host.textContent).toContain('plugin sees main.mush');
  registerFilesExtensions({ projects: fakePlugin() });
});
