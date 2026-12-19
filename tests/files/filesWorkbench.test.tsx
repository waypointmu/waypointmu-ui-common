// The Workbench's expanded view, icon buttons and tips, context menus, multi-select and folder import.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { vi } from 'vitest';
import { FilesPanel } from '../../src/files/FilesPanel';
import { sortEntries } from '../../src/files/FileList';
import { WebLikeBackend, webCaps } from './helpers';
import { fromDirectoryHandle, fromFolderList, planFolderImport, writePlan, type DirHandle } from '../../src/files/importFolder';

vi.mock('../../src/files/LazyCodeArea', () => ({
  LazyCodeArea: (p: { id: number; value: string; command?: { name: string; n: number }; onChange(id: number, v: string): void }) => (
    <textarea aria-label="editor" data-command={p.command?.name ?? ''} value={p.value} onChange={(e) => p.onChange(p.id, e.target.value)} />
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
  localStorage.clear();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 1))));
};
async function mount(b: WebLikeBackend) {
  act(() => root.render(<FilesPanel backend={b} onClose={() => {}} title="Waypoint Workbench" capabilities={webCaps({ uploadToWorld: { loadFile: () => {} } })} />));
  await settle();
}
const q = <T extends Element = HTMLElement>(sel: string): T => host.querySelector<T>(sel)!;
const byLabel = (l: string): HTMLButtonElement => q<HTMLButtonElement>(`[aria-label="${l}"]`);
const row = (path: string): HTMLButtonElement => q<HTMLButtonElement>(`[data-path="${path}"]`);
const names = (): string[] => [...host.querySelectorAll('.wpf-list .wpf-name')].map((n) => n.textContent!);
const click = async (el: Element, init: MouseEventInit = {}): Promise<void> => {
  act(() => void el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init })));
  await settle();
};
const menu = (): HTMLElement | null => document.body.querySelector('[role=menu]');
const items = (): string[] => [...document.body.querySelectorAll('[role^=menuitem] .wpf-menu-label')].map((m) => m.textContent!);
const pick = async (label: string): Promise<void> => {
  const m = [...document.body.querySelectorAll<HTMLElement>('[role^=menuitem]')].find((x) => x.querySelector('.wpf-menu-label')!.textContent === label);
  if (!m) throw new Error(`no menu item ${label}: ${items()}`);
  await click(m);
};
const rightClick = async (el: Element): Promise<void> => {
  act(() => void el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 })));
  await settle();
};
const key = async (el: Element, k: string, init: KeyboardEventInit = {}): Promise<void> => {
  act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })));
  await settle();
};
/** The Expand / Collapse icon of the file list. */
const toggleExpand = async (): Promise<void> => {
  const sel = 'button[aria-label="Expand the file browser"], button[aria-label="Collapse the file browser"]';
  // nothing open: the list already has the whole window and there is no Expand; opening a file brings it
  if (!host.querySelector(sel)) {
    act(() => void row('a.txt').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })));
    await settle();
  }
  await click(q<HTMLButtonElement>(sel));
};
const files = { 'b.tf': 'bb', 'a.txt': 'a', 'c.json': '{}', 'd/x.tf': 'x', 'e/y.tf': 'y' };

describe('expanded view', () => {
  it('toggles by button and Ctrl+Shift+E, remembers it, and shows details columns', async () => {
    await mount(new WebLikeBackend(files));
    expect(q('.wpf').classList.contains('wpf-expanded')).toBe(false);
    // nothing is open, so the list already has the whole window and its details columns
    expect(host.querySelector('.wpf-heads')).not.toBeNull();
    await toggleExpand();
    expect(q('.wpf').classList.contains('wpf-expanded')).toBe(true);
    expect(q('.wpa').classList.contains('wpa-expanded')).toBe(true);
    expect([...host.querySelectorAll('.wpf-col')].map((c) => c.textContent)).toEqual(['Name', 'Size', 'Modified', 'Type']);
    expect(q('.wpf-statusline').textContent).toMatch(/^5 items/);
    expect(sessionStorage.getItem('wpf-expanded')).toBe('1');
    await key(q('.wpf'), 'E', { ctrlKey: true, shiftKey: true });
    expect(q('.wpf').classList.contains('wpf-expanded')).toBe(false);
    await key(q('.wpf'), 'e', { metaKey: true, shiftKey: true });
    expect(q('.wpf').classList.contains('wpf-expanded')).toBe(true);
  });

  it('starts expanded when the session was, and animates only without reduced motion', async () => {
    sessionStorage.setItem('wpf-expanded', '1');
    await mount(new WebLikeBackend(files));
    expect(q('.wpf').classList.contains('wpf-expanded')).toBe(true);
    expect(q('.wpf').classList.contains('wpf-anim')).toBe(true);
    await toggleExpand();
    expect(q('.wpa').classList.contains('wpa-anim')).toBe(true);
  });

  it('does not animate with prefers-reduced-motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
    try {
      await mount(new WebLikeBackend(files));
      await toggleExpand();
      expect(q('.wpf').classList.contains('wpf-anim')).toBe(false);
      expect(q('.wpa').classList.contains('wpa-anim')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('sorts by column, folders first, and remembers the sort', async () => {
    await mount(new WebLikeBackend(files));
    await toggleExpand();
    expect(names()).toEqual(['d/', 'e/', 'a.txt', 'b.tf', 'c.json']);
    await click([...host.querySelectorAll('.wpf-col')].find((c) => c.textContent === 'Size')!);
    expect(names().slice(2)).toEqual(['a.txt', 'b.tf', 'c.json']);
    await click([...host.querySelectorAll('.wpf-col')].find((c) => c.textContent === 'Size')!);
    expect(names()).toEqual(['d/', 'e/', 'b.tf', 'c.json', 'a.txt']);
    expect(JSON.parse(sessionStorage.getItem('wpf-sort')!)).toEqual({ key: 'size', desc: true });
    expect(q('[aria-label="Sort by Size, sorted descending"]').textContent).toBe('Size');
    const e = (name: string, size: number) => ({ path: name, name, dir: false, size });
    expect(sortEntries([e('b', 1), e('a', 2)], { key: 'type', desc: false }, () => false).map((x) => x.name)).toEqual(['a', 'b']);
  });

  it('selects with click, Ctrl-click, Shift-click, Ctrl+A and Shift+arrows, and counts them', async () => {
    await mount(new WebLikeBackend(files));
    await toggleExpand();
    await click(row('a.txt'));
    expect(q('.wpf-statusline').textContent).toBe('5 items, 1 selected, 1 B');
    await click(row('c.json'), { ctrlKey: true });
    expect(q('.wpf-statusline').textContent).toContain('2 selected');
    await click(row('d'), { shiftKey: false });
    await click(row('c.json'), { shiftKey: true });
    expect(q('.wpf-statusline').textContent).toContain('5 selected');
    await click(row('a.txt'));
    await key(row('a.txt'), 'ArrowDown', { shiftKey: true });
    expect(q('.wpf-statusline').textContent).toContain('2 selected');
    await key(row('a.txt'), 'a', { ctrlKey: true });
    expect(q('.wpf-statusline').textContent).toContain('5 selected');
  });

  it('moves a selection by dropping it on a folder row and on a crumb', async () => {
    const b = new WebLikeBackend(files);
    await mount(b);
    await toggleExpand();
    await click(row('a.txt'));
    await click(row('b.tf'), { ctrlKey: true });
    const drag = (el: Element, type: string) => act(() => void el.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: { setData() {}, types: [] } })));
    drag(row('b.tf'), 'dragstart');
    drag(row('d'), 'dragover');
    drag(row('d'), 'drop');
    await settle();
    expect((await b.stat('d/a.txt'))?.dir).toBe(false);
    expect(await b.stat('d/b.tf')).not.toBeNull();
    expect(await b.stat('a.txt')).toBeNull();
    // back to home by a crumb
    await click(row('d'));
    await key(row('d'), 'Enter');
    await click(row('d/a.txt'));
    drag(row('d/a.txt'), 'dragstart');
    drag(q('.wpf-path button'), 'dragover');
    drag(q('.wpf-path button'), 'drop');
    await settle();
    expect(await b.stat('a.txt')).not.toBeNull();
  });

  it('opening a file from the expanded view collapses back, unless the setting is off; tabs stay', async () => {
    await mount(new WebLikeBackend(files));
    await toggleExpand();
    await click(row('a.txt'));
    expect(q('.wpf').classList.contains('wpf-expanded')).toBe(true);
    await key(row('a.txt'), 'Enter');
    expect(q('.wpf').classList.contains('wpf-expanded')).toBe(false);
    expect(host.querySelectorAll('[role=tab]').length).toBe(1);
    await toggleExpand();
    await click(byLabel('View'));
    await pick('Return to the editor after opening a file');
    await click(row('b.tf'));
    await key(row('b.tf'), 'Enter');
    expect(q('.wpf').classList.contains('wpf-expanded')).toBe(true);
    expect(host.querySelectorAll('[role=tab]').length).toBe(2);
  });
});

describe('icon buttons and tips', () => {
  it('every button without text has an accessible name, and a tip on hover and focus', async () => {
    await mount(new WebLikeBackend(files));
    const all = [...host.querySelectorAll<HTMLButtonElement>('button.wpf-ib')];
    expect(all.length).toBeGreaterThan(3);
    for (const b of all) expect(b.getAttribute('aria-label')).toBeTruthy();
    for (const b of all) expect(b.querySelector('svg[aria-hidden=true]')).not.toBeNull();
    vi.useFakeTimers();
    for (const b of all.filter((x) => !x.disabled)) {
      // React listens to mouseover for onMouseEnter
      act(() => void b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
      act(() => void vi.advanceTimersByTime(600));
      const tip = document.body.querySelector('[role=tooltip]');
      expect(tip?.textContent, b.getAttribute('aria-label')!).toContain(b.getAttribute('aria-label')!.split(' ')[0]);
      expect(b.getAttribute('aria-describedby')).toBe(tip!.id);
      act(() => void b.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })));
      expect(document.body.querySelector('[role=tooltip]')).toBeNull();
    }
    vi.useRealTimers();
  });

  it('names the shortcut, and Escape closes the tip', async () => {
    await mount(new WebLikeBackend(files));
    vi.useFakeTimers();
    const b = byLabel('New file');
    act(() => void b.focus());
    act(() => void vi.advanceTimersByTime(10));
    expect(document.body.querySelector('[role=tooltip]')!.textContent).toBe('New file in Home (Alt+N)');
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(document.body.querySelector('[role=tooltip]')).toBeNull();
    vi.useRealTimers();
  });
});

describe('context menus', () => {
  it('a row: single, several, and the app-data warning still applies', async () => {
    const b = new WebLikeBackend({ ...files, '.wpmu/s.json': '{}' });
    await mount(b);
    await rightClick(row('a.txt'));
    expect(items()).toEqual(['Open', 'Open in new tab', 'Rename', 'Duplicate', 'Move to…', 'Download', 'Export…', 'Copy path', 'Properties', 'Delete']);
    expect(document.body.querySelector('[role=menuitem] .wpf-menu-icon svg')).not.toBeNull();
    await pick('Duplicate');
    expect(await b.stat('a copy.txt')).not.toBeNull();
    await click(row('a.txt'));
    await click(row('b.tf'), { ctrlKey: true });
    await rightClick(row('b.tf'));
    expect(items()).toEqual(['Download as zip', 'Export…', 'Move to…', 'Copy paths', 'Delete']);
    await key(menu()!, 'Escape');
    expect(menu()).toBeNull();
    // the app data folder asks first
    await key(q('.wpf'), 'x');
    await click(byLabel('View'));
    await pick('Show hidden files');
    await rightClick(row('.wpmu'));
    await pick('Delete');
    expect(document.body.querySelector('[role=alertdialog]')!.textContent).toContain('Delete app data?');
  });

  it('keyboard: Shift+F10 opens, arrows move, Enter chooses, Escape closes and gives the focus back', async () => {
    await mount(new WebLikeBackend(files));
    const r = row('b.tf');
    act(() => void r.focus());
    await key(r, 'F10', { shiftKey: true });
    expect(menu()).not.toBeNull();
    expect(document.activeElement!.textContent).toContain('Open');
    await key(menu()!, 'ArrowDown');
    expect(document.activeElement!.textContent).toContain('Open in new tab');
    await key(menu()!, 'End');
    expect(document.activeElement!.textContent).toContain('Delete');
    await key(menu()!, 'Escape');
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(r);
    await key(r, 'ContextMenu');
    expect(menu()).not.toBeNull();
  });

  it('empty space, crumbs, tab strip, tabs and the editor have menus', async () => {
    const b = new WebLikeBackend(files);
    await mount(b);
    await rightClick(q('.wpf-list'));
    expect(items().slice(0, 4)).toEqual(['New file', 'New folder', 'Upload files…', 'Import folder…']);
    expect(items()).toContain('Sort by Size');
    expect(items()).toContain('Icon view');
    await key(menu()!, 'Escape');
    await rightClick(q('.wpf-path button'));
    expect(items()).toEqual(['Open', 'Copy path', 'Export…']);
    await key(menu()!, 'Escape');
    await click(row('a.txt'));
    await click(row('b.tf'));
    await click(row('c.json'));
    expect(host.querySelectorAll('[role=tab]').length).toBe(3);
    const tab = host.querySelectorAll<HTMLElement>('.wpf-tab')[0];
    await rightClick(tab);
    expect(items()).toEqual(['Close', 'Close others', 'Close to the right', 'Close saved', 'Reveal in file list', 'Copy path', 'Rename']);
    await pick('Close others');
    expect([...host.querySelectorAll('[role=tab]')].map((t) => t.textContent)).toEqual(['a.txt']);
    await rightClick(q('.wpf-tabs'));
    expect(items()).toEqual(['Close all', 'Reopen closed tab']);
    await pick('Close all');
    expect(host.querySelectorAll('[role=tab]').length).toBe(0);
    await click(row('d'));
    await rightClick(q('.wpf-list'));
    await key(menu()!, 'Escape');
    // reopen the last closed one
    await click(row('b.tf'));
    await rightClick(q('.wpf-tabs'));
    await pick('Close all');
    await rightClick(q('.wpf-list'));
    await key(menu()!, 'Escape');
    await click(row('b.tf'));
    await rightClick(q('.wpf-tabs'));
    await pick('Close all');
    expect(host.querySelector('[role=tab]')).toBeNull();
  });

  it('the editor menu replaces the browser menu and runs commands; Paste falls back with a message', async () => {
    await mount(new WebLikeBackend({ 'a.tf': 'x', 'j.json': '{"a":1}' }));
    await click(row('a.tf'));
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 });
    act(() => void q('textarea').dispatchEvent(ev));
    await settle();
    expect(ev.defaultPrevented).toBe(true);
    expect(items()).toEqual(['Undo', 'Redo', 'Cut', 'Copy', 'Paste', 'Select all', 'Find', 'Go to line', 'Load into this world']);
    await pick('Find');
    expect(q('textarea').getAttribute('data-command')).toBe('find');
    act(() => void q('textarea').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 })));
    await settle();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: () => Promise.reject(new Error('no')) } });
    await pick('Paste');
    expect(q('.wpf-status').textContent).toContain('would not let the editor read the clipboard');
    await click(row('j.json'));
    act(() => void q('textarea').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    await settle();
    expect(items()).toEqual(expect.arrayContaining(['Format', 'Compact']));
  });

  it('a tab menu closes saved tabs and keeps unsaved ones', async () => {
    await mount(new WebLikeBackend(files));
    await click(row('a.txt'));
    act(() => {
      const t = q<HTMLTextAreaElement>('textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(t, 'changed');
      t.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(row('b.tf'));
    expect(host.querySelectorAll('[role=tab]').length).toBe(2);
    await rightClick(host.querySelector('.wpf-tab')!);
    await pick('Close saved');
    expect([...host.querySelectorAll('[role=tab]')].map((t) => t.textContent)).toEqual(['a.txt *']);
  });
});

// ---- importing a folder

const file = (name: string, text: string, path?: string): File => {
  const f = new File([text], name);
  if (path) Object.defineProperty(f, 'webkitRelativePath', { value: path });
  return f;
};
const fakeList = (entries: [string, string][]): File[] => entries.map(([p, t]) => file(p.split('/').pop()!, t, p));

describe('import folder', () => {
  it('plans relative paths into the current folder, with conflicts, limits and refused names', async () => {
    const b = new WebLikeBackend({ 'in/proj/a.tf': 'old', 'in/other': 'x' });
    const got = fromFolderList(fakeList([['proj/a.tf', 'new'], ['proj/sub/b.tf', 'b'], ['proj/..x/ok', 'k'], ['proj/c\\d', 'bad']]));
    const plan = await planFolderImport(b, 'in', got);
    expect(plan.files.map((f) => f.path)).toEqual(['in/proj/a.tf', 'in/proj/sub/b.tf', 'in/proj/..x/ok']);
    expect(plan.conflicts).toEqual(['in/proj/a.tf']);
    expect(plan.refused.map((r) => r.path)).toEqual(['in/proj/c\\d']);
    expect(plan.appData).toBe(false);
    expect(plan.bytes).toBe(5);
  });

  it('refuses too big files, too many, the device file, and flags .wpmu as app data', async () => {
    const b = new WebLikeBackend({});
    const big = file('big', 'x', 'f/big');
    Object.defineProperty(big, 'size', { value: 17 << 20 });
    const many = Array.from({ length: 2002 }, (_, i) => file(`f${i}`, '', `f/f${i}`));
    const plan = await planFolderImport(b, '', fromFolderList([big, file('device', 'd', '.wpmu/device'), file('s', 's', '.wpmu/s'), ...many]));
    expect(plan.refused.find((r) => r.path === 'f/big')!.reason).toContain('16 MB');
    expect(plan.refused.find((r) => r.path === '.wpmu/device')!.reason).toContain('identity');
    expect(plan.refused.some((r) => r.reason.includes('2000'))).toBe(true);
    expect(plan.files.length).toBe(2000);
    expect(plan.appData).toBe(true);
    // without the app data answer nothing under .wpmu is written
    const out = await writePlan(b, plan, 'skip', async () => new Uint8Array(), () => {}, () => false, false);
    expect(out.written).not.toContain('.wpmu/s');
    expect(await b.stat('.wpmu/s')).toBeNull();
  });

  it('writes with progress, can be cancelled, and skips or overwrites', async () => {
    const b = new WebLikeBackend({ 'p/a': 'old' });
    const got = fromFolderList(fakeList([['p/a', 'new'], ['p/b', 'b'], ['p/c', 'c']]));
    const plan = await planFolderImport(b, '', got);
    const seen: number[] = [];
    const rd = async (_x: Blob) => new Uint8Array([1]);
    let n = 0;
    const r = await writePlan(b, plan, 'skip', rd, (p) => seen.push(p.done), () => n++ >= 1, false);
    expect(r.stopped).toBe(true);
    expect(r.written).toEqual(['p/b']);
    expect(seen[0]).toBe(0);
    const r2 = await writePlan(b, plan, 'overwrite', rd, () => {}, () => false, false);
    expect(r2.written).toEqual(['p/a', 'p/b', 'p/c']);
  });

  it('walks a directory handle, keeping the folder name first', async () => {
    const f = (name: string): { kind: 'file'; name: string; getFile(): Promise<File> } => ({ kind: 'file', name, getFile: async () => file(name, 'x') });
    const sub = { kind: 'directory', name: 'sub', entries: async function* () { yield ['z.tf', f('z.tf')] as const; } } as unknown as DirHandle;
    const top = { kind: 'directory', name: 'proj', entries: async function* () { yield ['a.tf', f('a.tf')] as const; yield ['sub', sub] as const; } } as unknown as DirHandle;
    const got = await fromDirectoryHandle(top);
    expect(got.files.map((x) => x.path)).toEqual(['proj/a.tf', 'proj/sub/z.tf']);
  });

  it('in the panel: confirms with Cancel first, then asks about each name that is taken, into the current folder', async () => {
    const b = new WebLikeBackend({ 'd/proj/a.tf': 'old' });
    await mount(b);
    await click(row('d'));
    await key(row('d'), 'Enter');
    const input = q<HTMLInputElement>('[data-testid=wpf-folder]');
    Object.defineProperty(input, 'files', { configurable: true, value: fakeList([['proj/a.tf', 'new'], ['proj/b.tf', 'b']]) });
    act(() => void input.dispatchEvent(new Event('change', { bubbles: true })));
    await settle();
    const ask = document.body.querySelector('[role=alertdialog]')!;
    expect([...ask.querySelectorAll('button')].map((x) => x.textContent)).toEqual(['Cancel', 'Import']);
    expect(ask.textContent).toContain('1 file already there');
    await click([...ask.querySelectorAll('button')].find((x) => x.textContent === 'Import')!);
    const clash = document.body.querySelector('[role=alertdialog]')!;
    expect([...clash.querySelectorAll('button')].map((x) => x.textContent)).toEqual(['Cancel', 'Keep both', 'Skip', 'Replace']);
    await click([...clash.querySelectorAll('button')].find((x) => x.textContent === 'Skip')!);
    expect(new TextDecoder().decode(await b.read('d/proj/a.tf'))).toBe('old');
    expect(new TextDecoder().decode(await b.read('d/proj/b.tf'))).toBe('b');
  });
});
