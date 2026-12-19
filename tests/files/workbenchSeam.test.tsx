// The seams the umpp workbench uses in the shared module: AdaptiveWorkbench's Output part, bottom dock, toolbar and
// status rows; ProjectSidebar's project pane; CodeArea's keys, hover and cursor; and FilesExtensions.workbench.
// None of them changes anything for a shell that does not use it.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CodeArea from '../../src/files/CodeArea';
import { FilesPanel } from '../../src/files/FilesPanel';
import { registerFilesExtensions, type Finding, type WorkbenchHost, type WorkbenchParts } from '../../src/files/extensions';
import { AdaptiveWorkbench, ProjectSidebar } from '../../src/files/project';
import { WebLikeBackend, webCaps } from './helpers';

vi.mock('../../src/files/LazyCodeArea', () => ({
  LazyCodeArea: (p: { id: number; value: string; offLines?: number[]; findings?: Finding[]; hooks?: unknown; onCursor?: unknown }) => (
    <textarea data-off={p.offLines?.join(',')} data-findings={p.findings?.length} data-hooks={p.hooks ? 'yes' : ''} data-cursor={p.onCursor ? 'yes' : ''} value={p.value} readOnly />
  ),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// the parts start closed in the app; these tests look at them, so they start open
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('wpmu.files.layout.v2', JSON.stringify({ desktop: { files: true, results: true, output: true } }));
});
afterEach(() => registerFilesExtensions({}));

const wb = (over: Partial<React.ComponentProps<typeof AdaptiveWorkbench>> = {}) => (
  <AdaptiveWorkbench files="FILES" editor="EDITOR" results="RESULTS" output="OUTPUT" toolbar={<div role="toolbar" aria-label="T">TOOLS</div>} statusBar={<div role="status">STATUS</div>} resultsDock="bottom" onInsert={() => {}} {...over} />
);

describe('AdaptiveWorkbench: the Output part', () => {
  it('is not there when no output is given: the workbench is what it was', () => {
    const { container } = render(<AdaptiveWorkbench files="F" editor="E" results="R" onInsert={() => {}} />);
    expect(container.querySelector('.wpa-output')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Output' })).toBeNull();
    expect(container.querySelector('.wpa-dock-bottom')).toBeNull();
    expect(container.querySelector('.wpa-hsplit')).toBeNull();
  });

  it('adds a toggle, a splitter and a part; toolbar and status rows stand around the panes', () => {
    const { container } = render(wb());
    expect(container.querySelector('.wpa-output')!.textContent).toBe('OUTPUT');
    expect(container.querySelector('.wpa')!.className).toContain('wpa-dock-bottom');
    const rows = [...container.querySelector('.wpa')!.children].map((c) => c.className.split(' ')[0] || c.getAttribute('role'));
    expect(rows[rows.length - 1]).toBe('wpa-statusbar');
    expect(screen.getByRole('status').textContent).toBe('STATUS');
    expect(screen.getByRole('toolbar', { name: 'T' })).toBeTruthy();
    const toggle = screen.getByRole('button', { name: 'Output' });
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('.wpa-output')!.classList.contains('wpa-open')).toBe(false);
    expect(JSON.parse(localStorage.getItem('wpmu.files.layout.v2')!).desktop.output).toBe(false);
  });

  it('resizes the output (left/right) and the bottom results (up/down) from the keyboard and remembers it', () => {
    render(wb());
    const out = screen.getByRole('separator', { name: 'Resize the output pane' });
    const res = screen.getByRole('separator', { name: 'Resize the results pane' });
    expect(out.getAttribute('aria-orientation')).toBe('vertical');
    expect(res.getAttribute('aria-orientation')).toBe('horizontal');
    const w = Number(out.getAttribute('aria-valuenow'));
    fireEvent.keyDown(out, { key: 'ArrowLeft' });
    expect(Number(out.getAttribute('aria-valuenow'))).toBe(w + 20);
    const h = Number(res.getAttribute('aria-valuenow'));
    fireEvent.keyDown(res, { key: 'ArrowUp' });
    fireEvent.keyDown(res, { key: 'ArrowDown' });
    fireEvent.keyDown(res, { key: 'ArrowDown' });
    expect(Number(res.getAttribute('aria-valuenow'))).toBe(h - 20);
    const saved = JSON.parse(localStorage.getItem('wpmu.files.layout.v2')!);
    expect(saved).toMatchObject({ output: w + 20, resultsH: h - 20 });
  });

  it('a new toggleOutput number toggles it; the first number seen is not a request', () => {
    const { container, rerender } = render(wb({ toggleOutput: undefined }));
    rerender(wb({ toggleOutput: 0 }));
    expect(container.querySelector('.wpa-output')!.classList.contains('wpa-open')).toBe(true);
    rerender(wb({ toggleOutput: 1 }));
    expect(container.querySelector('.wpa-output')!.classList.contains('wpa-open')).toBe(false);
    rerender(wb({ toggleOutput: 2 }));
    expect(container.querySelector('.wpa-output')!.classList.contains('wpa-open')).toBe(true);
  });

  it('on a phone the Output is a view of its own', () => {
    const old = window.innerWidth;
    window.innerWidth = 400;
    try {
      const { container } = render(wb({ resultsDock: 'right' }));
      const nav = screen.getByRole('navigation', { name: 'Views' });
      expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Files', 'Edit', 'Output', 'Results']);
      fireEvent.click(within(nav).getByRole('button', { name: 'Output' }));
      expect(container.querySelector('.wpa')!.getAttribute('data-view')).toBe('output');
      expect(container.querySelector('.wpa-output')!.classList.contains('wpa-open')).toBe(true);
      expect(container.querySelector('.wpa-dock-bottom')).toBeNull();
    } finally {
      window.innerWidth = old;
    }
  });
});

describe('ProjectSidebar: a shell\'s own project pane', () => {
  it('keeps the Files | Project tabs and the folder tree, and shows the shell\'s content', () => {
    render(<ProjectSidebar projectPane={{ label: 'Includes', content: <p>TREE</p> }} current={null} onOpen={() => {}} folderTree={<p>FOLDER</p>} />);
    // the folder tree is what shows first; the shell's pane is one tab away
    expect(screen.getByRole('tab', { name: 'Files', selected: true })).toBeTruthy();
    expect(screen.queryByText('TREE')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Includes' }));
    expect(screen.getByText('TREE')).toBeTruthy();
    expect(screen.getByText('FOLDER').closest('[hidden]')).not.toBeNull();
  });
  it('is the folder tree alone with no project and no pane', () => {
    render(<ProjectSidebar current={null} onOpen={() => {}} folderTree={<p>FOLDER</p>} />);
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getByText('FOLDER')).toBeTruthy();
  });
});

describe('CodeArea: keys, hover and the cursor of a workbench', () => {
  const show = async (extra: Partial<React.ComponentProps<typeof CodeArea>>) => {
    const host = document.body.appendChild(document.createElement('div'));
    const root: Root = createRoot(host);
    await act(async () => root.render(<CodeArea id={7} open={[7]} value={'one\ntwo three\nfour\n'} typeId="text" ariaLabel="Contents" onChange={() => {}} {...extra} />));
    await vi.waitFor(() => expect(host.querySelector('.cm-content')).not.toBeNull());
    return { host, content: host.querySelector<HTMLElement>('.cm-content')! };
  };

  it('runs a key of the hooks with the cursor\'s line and column, and passes the key on when there is none', async () => {
    const run = vi.fn(() => true);
    const { content } = await show({ hooks: { keys: [{ key: 'F12', run }] } });
    fireEvent.keyDown(content, { key: 'F12', code: 'F12', keyCode: 123 });
    expect(run).toHaveBeenCalledWith({ line: 1, col: 1 });
    const none = await show({});
    fireEvent.keyDown(none.content, { key: 'F12', code: 'F12', keyCode: 123 });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('tells the cursor\'s place when it moves', async () => {
    const seen: { id: number; line: number; col: number }[] = [];
    const { host } = await show({ onCursor: (c) => seen.push(c) });
    const { EditorView } = await import('@codemirror/view');
    const v = EditorView.findFromDOM(host.querySelector<HTMLElement>('.cm-editor')!)!;
    act(() => v.dispatch({ selection: { anchor: 7 } }));
    expect(seen.at(-1)).toEqual({ id: 7, line: 2, col: 4 });
  });
});

describe('CodeArea: the highlighter is told the file, and loaded again when the project\'s options change', () => {
  it('calls mushLanguage with the path, and again for a new syntaxKey', async () => {
    const lang = vi.fn(async () => []);
    registerFilesExtensions({ mushLanguage: lang });
    const host = document.body.appendChild(document.createElement('div'));
    const root: Root = createRoot(host);
    const el = (key: number) => <CodeArea id={3} open={[3]} value={'&A #1=x\n'} typeId="mush" ariaLabel="C" onChange={() => {}} path="proj/a.mush" syntaxKey={key} />;
    await act(async () => root.render(el(1)));
    await vi.waitFor(() => expect(lang).toHaveBeenCalledTimes(1));
    expect(lang).toHaveBeenLastCalledWith({ path: 'proj/a.mush' });
    await act(async () => root.render(el(1)));
    await act(async () => root.render(el(2)));
    await vi.waitFor(() => expect(lang).toHaveBeenCalledTimes(2));
  });
});

describe('FilesExtensions.workbench', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    sessionStorage.clear();
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const until = (f: () => void) => vi.waitFor(async () => (await act(async () => new Promise((r) => setTimeout(r, 20))), f()), 4000);
  const mount = async (files: Record<string, string>) => {
    await act(async () => root.render(<FilesPanel backend={new WebLikeBackend(files)} onClose={() => {}} capabilities={webCaps()} />));
  };
  const open = async (name: string) => {
    await until(() => expect([...host.querySelectorAll('button')].some((b) => b.textContent?.includes(name))).toBe(true));
    await act(async () => void [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(name))!.click());
    await until(() => expect(host.querySelector('textarea')).not.toBeNull());
  };

  it('is called as a hook on every render with what is open, and its parts fill the panel', async () => {
    const hosts: WorkbenchHost[] = [];
    const parts: WorkbenchParts = {
      toolbar: <div role="toolbar" aria-label="WB">bar</div>,
      sidebar: { label: 'Tree', content: <p>mytree</p> },
      output: <p>myoutput</p>,
      results: <p>myresults</p>,
      status: <p role="status">mystatus</p>,
      offLines: [2],
      findings: [{ severity: 'error', message: 'x', line: 1 }],
      editor: { keys: [] },
    };
    registerFilesExtensions({ workbench: { useController: (h) => (hosts.push(h), h.openTypeId === 'mush' ? parts : null) } });
    await mount({ 'a.mush': '&A #1=x\n', 'b.txt': 'plain' });
    await open('b.txt');
    expect(host.querySelector('[role=toolbar][aria-label=WB]')).toBeNull();
    expect(host.querySelector('.wpa-output')).toBeNull();
    await open('a.mush');
    await until(() => expect(host.querySelector('[role=toolbar][aria-label=WB]')).not.toBeNull());
    expect(host.textContent).toContain('myoutput');
    expect(host.textContent).toContain('myresults');
    expect(host.textContent).toContain('mystatus');
    // the file list shows first; the shell's tree is one tab away
    expect(host.textContent).not.toContain('mytree');
    act(() => void [...host.querySelectorAll<HTMLElement>('[role=tab]')].find((t) => t.textContent === 'Tree')!.click());
    expect(host.textContent).toContain('mytree');
    expect([...host.querySelectorAll('[role=tab]')].some((t) => t.textContent === 'Tree')).toBe(true);
    const ta = host.querySelector('textarea')!;
    expect(ta.dataset.off).toBe('2');
    expect(ta.dataset.findings).toBe('1');
    expect(ta.dataset.hooks).toBe('yes');
    expect(ta.dataset.cursor).toBe('yes');
    const last = hosts.at(-1)!;
    expect(last).toMatchObject({ openPath: 'a.mush', openTypeId: 'mush', openText: '&A #1=x\n', cwd: '', readOnly: false });
    expect(last.unsaved.size).toBe(0);
    expect(typeof last.onOpen).toBe('function');
    expect(typeof last.subscribeCursor).toBe('function');
  });

  it('a controller\'s keys reach it from anywhere in the panel; the panel keeps the editor\'s own keys otherwise', async () => {
    const seen: string[] = [];
    registerFilesExtensions({
      workbench: { useController: (h) => (h.openTypeId === 'mush' ? { toolbar: null, sidebar: { content: null }, output: null, results: null, status: null, onKeyDown: (e) => void seen.push(e.key) } : null) },
    });
    await mount({ 'a.mush': '&A #1=x\n' });
    await open('a.mush');
    await act(async () => void fireEvent.keyDown(host.querySelector('.wpf-main')!, { key: 'r', ctrlKey: true }));
    expect(seen).toContain('r');
  });

  it('nothing registered: no toolbar, no output, the panel as before', async () => {
    registerFilesExtensions({});
    await mount({ 'a.mush': '&A #1=x\n' });
    await open('a.mush');
    expect(host.querySelector('.wpa-output')).toBeNull();
    expect(host.querySelector('.wpa-dock-bottom')).toBeNull();
  });
});
