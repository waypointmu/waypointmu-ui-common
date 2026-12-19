// The extension points a shell uses for a project of its own kind: type detection for files whose name does not
// say, findings for the gutter, async format actions, a workspace pane for folders, and openFolder. None of them
// is there by default, and then the panel is what it was.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FilesPanel, type FilesPanelProps } from '../../src/files/FilesPanel';
import { registerFilesExtensions, type Finding, type WorkspaceProps } from '../../src/files/extensions';
import { hasKnownType } from '../../src/files/fileTypes';
import { WebLikeBackend, viaMenu, webCaps } from './helpers';

vi.mock('../../src/files/LazyCodeArea', () => ({
  LazyCodeArea: (p: { id: number; value: string; typeId: string; findings?: Finding[]; onChange(id: number, v: string): void }) => (
    <textarea
      data-type={p.typeId}
      data-findings={p.findings?.map((f) => `${f.line}:${f.severity}:${f.message}`).join('|')}
      value={p.value}
      onChange={(e) => p.onChange(p.id, e.target.value)}
    />
  ),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  registerFilesExtensions({});
});

const until = (f: () => void) => vi.waitFor(async () => (await act(async () => new Promise((r) => setTimeout(r, 20))), f()), 4000);
const button = (name: string | RegExp): HTMLButtonElement => {
  const hit = [...host.querySelectorAll('button')].find((b) => {
    const n = b.getAttribute('aria-label') ?? (b.querySelector('.wpf-name') ?? b).textContent ?? '';
    return typeof name === 'string' ? n === name : name.test(n);
  });
  if (!hit) throw new Error(`no button ${name}`);
  return hit;
};
const click = (name: string | RegExp) => act(async () => void button(name).click());
const row = (path: string): HTMLElement => {
  const r = host.querySelector<HTMLElement>(`[data-path="${path}"]`);
  if (!r) throw new Error(`no row ${path}`);
  return r;
};
const dbl = (path: string) => act(async () => void row(path).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
const home = () => act(async () => void [...host.querySelectorAll<HTMLButtonElement>('.wpf-path button')].find((b) => b.textContent === 'Home')!.click());
const editor = (): HTMLTextAreaElement => host.querySelector('textarea')!;
const type = (value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor(), value);
    editor().dispatchEvent(new Event('input', { bubbles: true }));
  });
const mount = async (files: Record<string, string>, extra: Partial<FilesPanelProps> = {}) => {
  const backend = new WebLikeBackend(files);
  const render = (more: Partial<FilesPanelProps> = {}) =>
    act(async () => root.render(<FilesPanel backend={backend} onClose={() => {}} capabilities={webCaps()} {...extra} {...more} />));
  await render();
  return { backend, render };
};

const MUSH = '&ATTR #1=hello\n@set #1=safe\n';

describe('detectType', () => {
  it('knows what a name says, and asks only about the rest', () => {
    expect(hasKnownType('a/b.mush')).toBe(true);
    expect(hasKnownType('notes.txt')).toBe(true);
    expect(hasKnownType('script')).toBe(false);
    expect(hasKnownType('x.umpp')).toBe(false);
  });

  it('sets the type of an unnamed file from its first bytes, and is not asked for a known one', async () => {
    const detect = vi.fn(async ({ head }: { path: string; head: string }) => (head.startsWith('&') ? 'mush' : null));
    registerFilesExtensions({ detectType: detect });
    await mount({ script: MUSH, 'a.txt': MUSH, plain: 'just words\n' });
    await until(() => button('script'));
    await click('script');
    await until(() => expect(editor().dataset.type).toBe('mush'));
    expect(detect).toHaveBeenCalledWith({ path: 'script', head: MUSH });
    await click('a.txt');
    await until(() => expect(editor().value).toBe(MUSH));
    expect(editor().dataset.type).toBe('text');
    expect(detect).toHaveBeenCalledTimes(1);
    await click('plain');
    await until(() => expect(editor().value).toBe('just words\n'));
    await until(() => expect(detect).toHaveBeenCalledTimes(2));
    expect(editor().dataset.type).toBe('text');
  });

  it('leaves the type alone when the extension fails or names no such type', async () => {
    registerFilesExtensions({ detectType: async () => 'nonsense' });
    await mount({ script: MUSH });
    await until(() => button('script'));
    await click('script');
    await until(() => expect(editor().value).toBe(MUSH));
    expect(editor().dataset.type).toBe('text');
    registerFilesExtensions({ detectType: () => Promise.reject(new Error('down')) });
    await click('script');
    expect(editor().dataset.type).toBe('text');
  });
});

describe('findings', () => {
  it('reach the editor a moment after typing stops, and follow the text', async () => {
    const find = vi.fn(async ({ text }: { text: string }): Promise<Finding[] | null> => [{ severity: 'error', message: `has ${text.length} bytes`, line: 2 }]);
    registerFilesExtensions({ findings: find });
    await mount({ 'a.mush': MUSH });
    await until(() => button('a.mush'));
    await click('a.mush');
    await until(() => expect(editor().dataset.findings).toBe(`2:error:has ${MUSH.length} bytes`));
    await type(MUSH + 'x');
    await until(() => expect(editor().dataset.findings).toBe(`2:error:has ${MUSH.length + 1} bytes`));
    expect(find).toHaveBeenCalledWith({ path: 'a.mush', typeId: 'mush', text: MUSH });
  });

  it('are nothing when the extension has none, declines (null) or fails', async () => {
    registerFilesExtensions({ findings: async () => null });
    await mount({ 'a.mush': MUSH });
    await until(() => button('a.mush'));
    await click('a.mush');
    await until(() => expect(editor().value).toBe(MUSH));
    await act(async () => new Promise((r) => setTimeout(r, 450)));
    expect(editor().dataset.findings ?? '').toBe('');
    registerFilesExtensions({ findings: () => Promise.reject(new Error('down')) });
    await type(MUSH + 'y');
    await act(async () => new Promise((r) => setTimeout(r, 450)));
    expect(editor().dataset.findings ?? '').toBe('');
  });
});

describe('format actions that are asynchronous', () => {
  it('apply the answer, and say what the action says', async () => {
    registerFilesExtensions({
      formats: async (id) => (id === 'mush' ? [{ id: 'up', label: 'Shout', run: async (t) => ({ text: t.toUpperCase(), note: 'Shouted.' }) }] : []),
    });
    await mount({ 'a.mush': 'abc\n' });
    await until(() => button('a.mush'));
    await click('a.mush');
    await until(() => button('Editor actions'));
    await viaMenu(host, 'Shout', act, async () => void (await act(async () => new Promise((r) => setTimeout(r, 20)))));
    await until(() => expect(editor().value).toBe('ABC\n'));
    expect(host.textContent).toContain('Shouted.');
  });

  it('keep the text typed meanwhile and discard the stale answer', async () => {
    let release!: () => void;
    registerFilesExtensions({
      formats: async () => [{ id: 'slow', label: 'Slow', run: (t) => new Promise((r) => (release = () => r({ text: t.toUpperCase() }))) }],
    });
    await mount({ 'a.mush': 'abc\n' });
    await until(() => button('a.mush'));
    await click('a.mush');
    await until(() => button('Editor actions'));
    await viaMenu(host, 'Slow', act, async () => void (await act(async () => new Promise((r) => setTimeout(r, 20)))));
    await type('abc typed\n');
    await act(async () => release());
    await until(() => expect(host.textContent).toContain('The text changed while that ran'));
    expect(editor().value).toBe('abc typed\n');
  });
});

describe('the workspace pane', () => {
  const Panel = (p: WorkspaceProps) => (
    <div aria-label="Test workspace">
      <p>
        {String(p.info)} in {p.cwd || 'the root'}; open: {p.openPath ?? 'none'}
      </p>
      <button type="button" onClick={() => p.onOpen('a.mush')}>
        open a
      </button>
      <button type="button" onClick={() => void p.backend.write('made.mush', new TextEncoder().encode('x')).then(p.onFilesChanged)}>
        make a file
      </button>
    </div>
  );

  it('is shown for a folder the extension recognises, and is not there for any other', async () => {
    const probe = vi.fn(async ({ cwd }: { cwd: string }) => (cwd === 'proj' ? 'a project' : null));
    registerFilesExtensions({ workspace: { probe, Panel } });
    await mount({ 'proj/a.mush': MUSH, 'proj/gmpp-project.json': '{}', 'other/x.txt': 'x' });
    await until(() => expect(probe).toHaveBeenCalledWith({ cwd: '' }));
    expect(host.querySelector('[aria-label="Test workspace"]')).toBeNull();
    await dbl('proj');
    await until(() => expect(host.querySelector('[aria-label="Test workspace"]')?.textContent).toContain('a project in proj'));
    await home();
    await until(() => expect(host.querySelector('[aria-label="Test workspace"]')).toBeNull());
  });

  it('opens files through the panel and tells it when files were made', async () => {
    registerFilesExtensions({ workspace: { probe: async () => 'p', Panel } });
    await mount({ 'a.mush': MUSH });
    await until(() => host.querySelector('[aria-label="Test workspace"]'));
    await click('open a');
    await until(() => expect(editor().value).toBe(MUSH));
    await click('make a file');
    await until(() => button('made.mush'));
  });

  it('reloads the open file the pane rewrote, and keeps unsaved edits with the changed-on-disk notice', async () => {
    let n = 0;
    const Rewrite = (p: WorkspaceProps) => (
      <button type="button" onClick={() => void p.backend.write('a.mush', new TextEncoder().encode(`&ATTR #1=swapped${++n}\n`)).then(p.onFilesChanged)}>
        swap a
      </button>
    );
    registerFilesExtensions({ workspace: { probe: async () => 'p', Panel: Rewrite } });
    await mount({ 'a.mush': MUSH });
    await until(() => button('swap a'));
    await dbl('a.mush');
    await until(() => expect(editor().value).toBe(MUSH));
    // nothing unsaved: the new text is shown, and it is said
    await click('swap a');
    await until(() => expect(editor().value).toBe('&ATTR #1=swapped1\n'));
    await until(() => expect(host.textContent).toContain('changed on disk and was loaded again'));
    // unsaved edits are never replaced: the notice offers the choice
    await type('&ATTR #1=mine\n');
    await click('swap a');
    await until(() => expect(host.textContent).toContain('changed on disk while you were away'));
    expect(editor().value).toBe('&ATTR #1=mine\n');
  });

  it('shows nothing, and asks nothing, with no workspace registered', async () => {
    await mount({ 'a.mush': MUSH });
    await until(() => button('a.mush'));
    expect(host.querySelector('[aria-label="Project"]')).toBeNull();
    expect(host.querySelector('.wpf-ctxfill')).toBeNull();
  });
});

describe('openFolder', () => {
  it('shows the folder a shell points at, once per request', async () => {
    const { render } = await mount({ 'proj/a.mush': MUSH, 'b.txt': 'b' });
    await until(() => row('proj'));
    await render({ openFolder: { path: 'proj', n: 1 } });
    await until(() => row('proj/a.mush'));
    await home();
    await until(() => row('b.txt'));
    await render({ openFolder: { path: 'proj', n: 1 } }); // the same request again changes nothing
    expect(() => row('b.txt')).not.toThrow();
    await render({ openFolder: { path: 'proj', n: 2 } });
    await until(() => row('proj/a.mush'));
  });
});
