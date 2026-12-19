// The files panel against the in-memory backend. CodeMirror is replaced by a textarea: its own
// behaviour is tested in fileTypes.test.tsx.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { vi } from 'vitest';
import { safePath, shown } from '../../src/files/backend';
import { FilesPanel } from '../../src/files/FilesPanel';
import { fromDrop, fromList } from '../../src/files/incoming';
import { fakeZip } from '../../src/files/memoryBackend';
import { WebLikeBackend, viaMenu, webCaps } from './helpers';

vi.mock('../../src/files/LazyCodeArea', () => ({
  LazyCodeArea: (p: { id: number; value: string; onChange(id: number, v: string): void }) => (
    <textarea aria-label="editor" value={p.value} onChange={(e) => p.onChange(p.id, e.target.value)} />
  ),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let downloads: { name: string; blob: Blob }[];

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  downloads = [];
  sessionStorage.clear();
  let blob: Blob;
  URL.createObjectURL = (b: Blob) => ((blob = b), 'blob:x');
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ name: this.download, blob });
  });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 1))));
};

async function mount(backend: WebLikeBackend, props: { onClose?: () => void; load?: (p: string) => void } = {}) {
  const caps = webCaps({ uploadToWorld: props.load ? { loadFile: props.load } : undefined });
  act(() =>
    root.render(<FilesPanel backend={backend} onClose={props.onClose ?? (() => {})} title="Waypoint Workbench" capabilities={caps} />),
  );
  await settle();
}

const buttons = (): HTMLButtonElement[] => [...host.querySelectorAll('button')];
const button = (label: string): HTMLButtonElement => {
  // a question's buttons come last in the document: they are the ones meant when both exist
  const found = buttons()
    .reverse()
    .find((b) => (b.querySelector('.wpf-name') ?? b).textContent === label);
  if (!found) throw new Error(`no button ${label}: ${buttons().map((b) => b.textContent)}`);
  return found;
};
const click = async (label: string): Promise<void> => {
  // a button of the panel, or else an item of its More / Editor actions menu
  if (!buttons().some((b) => (b.querySelector('.wpf-name') ?? b).textContent === label) && (await viaMenu(host, label, act, settle))) return;
  act(() => button(label).click());
  await settle();
};
const setValue = async (el: Element, value: string): Promise<void> => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
};
const editor = (): HTMLTextAreaElement => host.querySelector('textarea')!;
const tabs = (): string[] => [...host.querySelectorAll('[role=tab]')].map((t) => t.textContent!);
const shut = async (path: string): Promise<void> => {
  act(() => host.querySelector<HTMLButtonElement>(`[aria-label="Close ${path}"]`)!.click());
  await settle();
};
const question = (): string => host.querySelector('[role=alertdialog]')?.textContent ?? '';
const read = async (b: WebLikeBackend, p: string): Promise<string> => new TextDecoder().decode(await b.read(p));
const choose = async (testid: string, files: File[]): Promise<void> => {
  const input = host.querySelector<HTMLInputElement>(`[data-testid=${testid}]`)!;
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  act(() => void input.dispatchEvent(new Event('change', { bubbles: true })));
  await settle();
};

describe('paths', () => {
  it('accepts only plain paths below home', () => {
    for (const ok of ['a', 'tiny.world', 'tf/rome.tf', '.tfrc', 'a..b']) expect(safePath(ok)).toBe(true);
    for (const bad of ['', '/etc/passwd', '..', 'a/../b', './a', 'a//b', 'a/', 'a\\b', 'a\u0000b', 'x'.repeat(256)])
      expect(safePath(bad)).toBe(false);
  });
  it('the backend refuses the same ones, also from a zip', async () => {
    const b = new WebLikeBackend({ a: '1' });
    await expect(b.read('../a')).rejects.toThrow();
    await expect(b.write('/a', new Uint8Array())).rejects.toThrow();
    const r = await b.importZip(fakeZip([['../evil', 'x'], ['a/under-a-file', 'x'], ['ok/new', 'y']]), 'overwrite');
    expect(r.rejected).toEqual(['../evil', 'a/under-a-file']);
    expect(r.written).toEqual(['ok/new']);
  });
  it('the memory backend rejects app data on import unless asked, and never the device file', async () => {
    const b = new WebLikeBackend({});
    const zip = fakeZip([['.wpmu/a', '1'], ['.wpmu/device', 'd'], ['.WPMU/b', '2'], ['x', '3']]);
    const r = await b.importZip(zip, 'overwrite');
    expect(r.written).toEqual(['x']);
    expect(r.rejected).toEqual(['.wpmu/a', '.wpmu/device', '.WPMU/b']);
    expect(r.reasons!['.wpmu/a']).toBeTruthy();
    const r2 = await b.importZip(zip, 'overwrite', { appData: true });
    expect(r2.written).toEqual(['.wpmu/a', 'x']);
    expect(r2.rejected).toEqual(['.wpmu/device', '.WPMU/b']);
  });
  it('makes disguising characters visible', () => expect(shown('a\u202etxt')).toBe('a\ufffdtxt'));
  it('leaves unusable incoming names out', async () => {
    expect(fromList([new File(['x'], '..'), new File(['x'], 'ok')]).skipped).toEqual(['..']);
    const file = (name: string) => ({ name, isFile: true, isDirectory: false, file: (f: (x: File) => void) => f(new File(['x'], name)) });
    const batches = [[file('in.tf'), file('../out')], []];
    const dir = { name: 'd', isFile: false, isDirectory: true, createReader: () => ({ readEntries: (f: (e: unknown[]) => void) => f(batches.shift()!) }) };
    const got = await fromDrop({ items: [{ kind: 'file', webkitGetAsEntry: () => dir }], files: [] } as unknown as DataTransfer);
    expect(got.files.map((f) => f.path)).toEqual(['d/in.tf']);
    expect(got.skipped).toEqual(['d/../out']);
  });
});

describe('the files panel', () => {
  it('is titled Waypoint Workbench', async () => {
    await mount(new WebLikeBackend({}));
    expect(host.querySelector('[role=dialog]')!.getAttribute('aria-label')).toBe('Waypoint Workbench');
    expect(host.querySelector('h2')!.textContent).toBe('Waypoint Workbench');
    expect(host.textContent).not.toContain('File Manager');
  });

  it('shows names and contents as text only', async () => {
    const name = '<img src=x onerror=alert(1)>.tf';
    await mount(new WebLikeBackend({ [name]: '<script>bad()</script>' }));
    await click(name);
    expect(host.querySelector('img, script')).toBeNull();
    expect(editor().value).toBe('<script>bad()</script>');
  });

  it('saves edits and keeps CRLF line ends', async () => {
    const b = new WebLikeBackend({ 'a.tf': 'one\r\ntwo\r\n' });
    await mount(b);
    await click('a.tf');
    expect(button('Save').disabled).toBe(true);
    await setValue(editor(), 'one\nthree\n');
    await click('Save');
    expect(await read(b, 'a.tf')).toBe('one\r\nthree\r\n');
    expect(button('Save').disabled).toBe(true);
  });

  it('keeps several files open with their own unsaved marks, and guards closing them', async () => {
    const b = new WebLikeBackend({ 'a.tf': 'A', 'b.tf': 'B' });
    const onClose = vi.fn();
    await mount(b, { onClose });
    await click('a.tf');
    await setValue(editor(), 'mine');
    await click('b.tf');
    expect(question()).toBe('');
    expect(editor().value).toBe('B');
    expect(tabs()).toEqual(['a.tf *', 'b.tf']);
    await act(async () => void host.querySelector<HTMLButtonElement>('[role=tab]')!.click());
    await settle();
    expect(editor().value).toBe('mine');
    await click('Close');
    await click('Cancel');
    expect(onClose).not.toHaveBeenCalled();
    await shut('a.tf');
    expect(question()).toContain('a.tf has changes');
    await click('Cancel');
    expect(tabs()).toEqual(['a.tf *', 'b.tf']);
    await setValue(editor(), 'kept');
    await shut('a.tf');
    await click('Discard');
    expect(tabs()).toEqual(['b.tf']);
    expect(editor().value).toBe('B');
    expect(await read(b, 'a.tf')).toBe('A');
    await setValue(editor(), 'B2');
    await click('a.tf');
    await setValue(editor(), 'A2');
    await click('Close');
    await click('Save all');
    expect(await read(b, 'a.tf')).toBe('A2');
    expect(await read(b, 'b.tf')).toBe('B2');
    expect(onClose).toHaveBeenCalled();
  });

  it('takes the type from the name and remembers another choice', async () => {
    localStorage.clear();
    await mount(new WebLikeBackend({ 'x.c': 'int a;' }));
    await click('x.c');
    // the language is shown in the status bar; its button opens the list
    const language = (): string => host.querySelector('button[aria-label^="Language:"]')!.getAttribute('aria-label')!;
    expect(language()).toBe('Language: LPC');
    act(() => void (host.querySelector('button[aria-label^="Language:"]') as HTMLElement).click());
    await settle();
    act(() => void [...document.body.querySelectorAll<HTMLElement>('[role^=menuitem]')].find((e) => e.textContent === 'Plain text')!.click());
    await settle();
    await shut('x.c');
    await click('x.c');
    expect(language()).toBe('Language: Plain text');
  });

  it('formats JSON, and leaves a file that does not parse alone', async () => {
    await mount(new WebLikeBackend({ 'a.json': '{"n":12345678901234567890}', 'bad.json': '{oops' }));
    await click('a.json');
    await click('Format');
    expect(editor().value).toBe('{\n  "n": 12345678901234567890\n}');
    await click('bad.json');
    await click('Compact');
    expect(editor().value).toBe('{oops');
    expect(host.querySelector('[role=alert]')!.textContent).toContain('not valid JSON');
  });

  it('does not silently replace a file that changed on disk', async () => {
    const b = new WebLikeBackend({ 'tiny.world': 'old' });
    await mount(b);
    await click('tiny.world');
    await setValue(editor(), 'mine');
    await b.write('tiny.world', new TextEncoder().encode('theirs'));
    await click('Save');
    expect(question()).toContain('changed since you opened it');
    await click('Cancel');
    expect(await read(b, 'tiny.world')).toBe('theirs');
    await click('Save');
    await click('Replace');
    expect(await read(b, 'tiny.world')).toBe('mine');
  });

  it('does not open binary files in the editor', async () => {
    await mount(new WebLikeBackend({ 'x.bin': new Uint8Array([1, 0, 2]) }));
    await click('x.bin');
    expect(editor()).toBeNull();
    expect(host.textContent).toContain('not a text file');
  });

  it('creates, renames and deletes, with a confirm and no path escape', async () => {
    const b = new WebLikeBackend({ 'keep.tf': 'k' });
    await mount(b);
    await click('New');
    await setValue(host.querySelector('[aria-label=Name]')!, '../out');
    await click('Create');
    expect(host.querySelector('[role=alert]')!.textContent).toContain('cannot be used');
    await click('New');
    await setValue(host.querySelector('[aria-label=Name]')!, 'keep.tf');
    await click('Create');
    expect(host.querySelector('[role=alert]')!.textContent).toContain('already exists');
    expect(await read(b, 'keep.tf')).toBe('k');
    await click('New');
    await setValue(host.querySelector('[aria-label=Name]')!, 'tf/new.tf');
    await click('Create');
    expect(await b.stat('tf/new.tf')).not.toBeNull();
    await click('Rename');
    await setValue(host.querySelector('[aria-label=Name]')!, 'moved/n.tf');
    await click('Rename');
    expect(await b.stat('moved/n.tf')).not.toBeNull();
    expect(host.querySelector('.wpf-tab.selected')!.textContent).toContain('n.tf');
    await click('Delete');
    await click('Cancel');
    expect(await b.stat('moved/n.tf')).not.toBeNull();
    await click('Delete');
    await click('Delete');
    expect(await b.stat('moved/n.tf')).toBeNull();
    expect(editor()).toBeNull();
  });

  it('asks before an upload replaces a file', async () => {
    const b = new WebLikeBackend({ 'a.tf': 'mine' });
    await mount(b);
    await choose('wpf-upload', [new File(['theirs'], 'a.tf'), new File(['n'], 'new.tf')]);
    await click('Skip');
    expect(await read(b, 'a.tf')).toBe('mine');
    expect(await read(b, 'new.tf')).toBe('n');
    await choose('wpf-upload', [new File(['third'], 'a.tf')]);
    await click('Keep both');
    expect(await read(b, 'a.tf')).toBe('mine');
    expect(await read(b, 'a 2.tf')).toBe('third');
    await choose('wpf-upload', [new File(['theirs'], 'a.tf')]);
    await click('Replace');
    expect(await read(b, 'a.tf')).toBe('theirs');
  });

  it('asks before an import overwrites, and reloads the open file', async () => {
    const b = new WebLikeBackend({ 'a.tf': 'mine' });
    await mount(b);
    await click('a.tf');
    const zip = new File([fakeZip([['a.tf', 'zipped'], ['z.tf', 'z']]) as BlobPart], 'h.zip');
    await choose('wpf-import', [zip]);
    await click('Cancel');
    expect(await b.stat('z.tf')).toBeNull();
    await choose('wpf-import', [zip]);
    await click('Skip');
    expect(await read(b, 'a.tf')).toBe('mine');
    expect(await read(b, 'z.tf')).toBe('z');
    await choose('wpf-import', [zip]);
    await click('Replace all');
    expect(await read(b, 'a.tf')).toBe('zipped');
    expect(editor().value).toBe('zipped');
  });

  it('holds back app data from an import unless the user chooses to restore it', async () => {
    const b = new WebLikeBackend({ '.wpmu/store.json': 'mine' });
    await mount(b);
    const zip = new File(
      [fakeZip([['.wpmu/store.json', 'theirs'], ['.wpmu/device', 'id'], ['ok.tf', 'ok']]) as BlobPart],
      'h.zip',
    );
    await choose('wpf-import', [zip]);
    expect(question()).toContain('Only restore a backup you made yourself');
    expect(document.activeElement!.textContent).toBe('Cancel');
    await click('Cancel');
    expect(await b.stat('ok.tf')).toBeNull();
    await choose('wpf-import', [zip]);
    await click('Leave app data out');
    expect(await read(b, '.wpmu/store.json')).toBe('mine');
    expect(await read(b, 'ok.tf')).toBe('ok');
    await choose('wpf-import', [zip]);
    await click('Restore app data');
    await click('Replace all');
    expect(await read(b, '.wpmu/store.json')).toBe('theirs');
    expect(await b.stat('.wpmu/device')).toBeNull();
  });

  it('exports and downloads as opaque bytes, and warns about passwords', async () => {
    await mount(new WebLikeBackend({ 'page.html': '<b>x</b>' }));
    // the warning lives in the Import / export menu, not in a permanent paragraph
    expect(host.textContent).not.toContain('game passwords');
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="File actions"]')!.click());
    expect(document.body.querySelector('[role=menu]')!.textContent).toContain('game passwords');
    act(() => [...document.body.querySelectorAll<HTMLElement>('[role=menuitem]')].find((m) => m.textContent === 'Export all (zip)')!.click());
    await settle();
    expect(downloads[0].name).toMatch(/^waypointmu-home-\d{4}-\d\d-\d\d\.zip$/);
    await click('page.html');
    await click('Download');
    expect(downloads[1].name).toBe('page.html');
    expect(downloads[1].blob.type).toBe('application/octet-stream');
  });

  it('saves before loading a TF file into the world', async () => {
    const b = new WebLikeBackend({ 'a.tf': 'x', 'notes.txt': 'n' });
    const load = vi.fn();
    await mount(b, { load });
    await click('notes.txt');
    expect(buttons().some((x) => x.textContent === 'Load into this world')).toBe(false);
    await click('a.tf');
    await setValue(editor(), 'y');
    await click('Load into this world');
    await click('Save and load');
    expect(await read(b, 'a.tf')).toBe('y');
    expect(load).toHaveBeenCalledWith('a.tf');
  });

  describe('moving around', () => {
    const crumbs = (): string[] => [...host.querySelectorAll('.wpf-path button')].map((b) => b.textContent!);
    const names = (): string[] => [...host.querySelectorAll('.wpf-list .wpf-name')].map((n) => n.textContent!);
    const dbl = async (label: string): Promise<void> => {
      act(() => void button(label).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
      await settle();
    };
    const key = async (target: Element, k: string, init: KeyboardEventInit = {}): Promise<void> => {
      act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })));
      await settle();
    };

    it('lists one folder at a time, folders first, under a path bar', async () => {
      await mount(new WebLikeBackend({ 'z.tf': '1', 'projects/x/a.tf': '2', 'projects/b.tf': '3' }));
      expect(crumbs()).toEqual(['Home']);
      expect(host.querySelector<HTMLElement>('.wpf-path button')!.getAttribute('aria-label')).toContain('/home/waypoint');
      expect(names()).toEqual(['projects/', 'z.tf']);
      await dbl('projects/');
      expect(crumbs()).toEqual(['Home', 'projects']);
      expect(names()).toEqual(['x/', 'b.tf']);
      expect(host.textContent).toContain('New files go into Home / projects');
      await dbl('x/');
      expect(crumbs()).toEqual(['Home', 'projects', 'x']);
      expect(names()).toEqual(['a.tf']);
      await click('projects');
      expect(crumbs()).toEqual(['Home', 'projects']);
      await click('Up');
      expect(crumbs()).toEqual(['Home']);
      expect(button('Up').disabled).toBe(true);
    });

    it('enters a folder with Enter and leaves with Backspace or Alt-Up', async () => {
      await mount(new WebLikeBackend({ 'd/e/f.tf': '1' }));
      await click('d/');
      await key(button('d/'), 'Enter');
      expect(crumbs()).toEqual(['Home', 'd']);
      await key(button('e/'), 'Backspace');
      expect(crumbs()).toEqual(['Home']);
      await click('d/');
      await click('Open folder');
      await key(button('e/'), 'ArrowUp', { altKey: true });
      expect(crumbs()).toEqual(['Home']);
    });

    it('puts new files and uploads into the current folder', async () => {
      const b = new WebLikeBackend({ 'p/old.tf': 'o' });
      await mount(b);
      await dbl('p/');
      await click('New');
      await setValue(host.querySelector('[aria-label=Name]')!, 'n.tf');
      await click('Create');
      expect(await b.stat('p/n.tf')).not.toBeNull();
      await click('New folder');
      await setValue(host.querySelector('[aria-label=Name]')!, 'sub');
      await click('Create');
      expect((await b.stat('p/sub'))?.dir).toBe(true);
      await choose('wpf-upload', [new File(['u'], 'up.tf')]);
      expect(await read(b, 'p/up.tf')).toBe('u');
    });

    it('remembers the folder for the session and falls back to the nearest parent', async () => {
      const b = new WebLikeBackend({ 'a/b/c.tf': '1' });
      await mount(b);
      await dbl('a/');
      await dbl('b/');
      act(() => root.unmount());
      root = createRoot(host);
      await mount(b);
      expect(crumbs()).toEqual(['Home', 'a', 'b']);
      act(() => root.unmount());
      await b.remove('a/b');
      root = createRoot(host);
      await mount(b);
      expect(crumbs()).toEqual(['Home', 'a']);
      expect(host.querySelector('.wpf-status')!.textContent).toContain('is gone');
    });
  });

  describe('the app\'s own data', () => {
    const names = (): string[] => [...host.querySelectorAll('.wpf-list .wpf-name')].map((n) => n.textContent!);
    // "Show hidden files" is a checkable item of the More menu
    const hideSwitch = (): { checked: boolean } => {
      act(() => host.querySelector<HTMLButtonElement>('button[aria-label="View"]')!.click());
      const it = document.body.querySelector<HTMLElement>('[role=menuitemcheckbox]')!;
      const checked = [...document.body.querySelectorAll<HTMLElement>('[role=menuitemcheckbox]')].find((e) => e.textContent === 'Show hidden files')!.getAttribute('aria-checked') === 'true';
      it.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return { checked };
    };
    const flip = async (): Promise<void> => {
      await click('Show hidden files');
    };
    const files = { 'tiny.world': 'w', '.wpmu/help-0.2.3.mudcpk': 'pkg', '.wpmu/state/x': 's', '.other/o': '1' };

    it('shows .wpmu by default, hides other dot folders until asked, and marks the app data', async () => {
      await mount(new WebLikeBackend(files));
      expect(names()).toEqual(['.wpmu/', 'tiny.world']);
      expect(hideSwitch().checked).toBe(false);
      expect(host.querySelectorAll('.wpf-badge').length).toBe(1);
      await click('.wpmu/');
      await click('Open folder');
      expect(host.querySelector('.wpf-private')).not.toBeNull();
      expect(host.querySelectorAll('.wpf-badge').length).toBe(2);
      expect(hideSwitch().checked).toBe(false);
      await click('Home');
      await flip();
      expect(names()).toEqual(['.other/', '.wpmu/', 'tiny.world']);
      await flip();
      expect(names()).toEqual(['.wpmu/', 'tiny.world']);
    });

    it('asks first, with Cancel as the default, before deleting there', async () => {
      const b = new WebLikeBackend(files);
      await mount(b);
      await click('.wpmu/');
      await click('Open folder');
      await click('help-0.2.3.mudcpk');
      await click('Delete');
      expect(question()).toContain('Changing it can break them');
      expect(document.activeElement!.textContent).toBe('Cancel');
      await click('Cancel');
      expect(await b.stat('.wpmu/help-0.2.3.mudcpk')).not.toBeNull();
      await click('Delete');
      await click('Delete anyway');
      await click('Delete');
      expect(await b.stat('.wpmu/help-0.2.3.mudcpk')).toBeNull();
    });

    it('asks before saving, renaming and uploading over it, but not for the user\'s files', async () => {
      const b = new WebLikeBackend(files);
      await mount(b);
      await click('tiny.world');
      await setValue(editor(), 'mine');
      await click('Save');
      expect(question()).toBe('');
      expect(await read(b, 'tiny.world')).toBe('mine');
      await click('.wpmu/');
      await click('Open folder');
      await click('help-0.2.3.mudcpk');
      await click('Rename');
      await setValue(host.querySelector('[aria-label=Name]')!, '.wpmu/h.mudcpk');
      await click('Rename');
      expect(question()).toContain('Changing it can break them');
      await click('Cancel');
      expect(await b.stat('.wpmu/h.mudcpk')).toBeNull();
      await choose('wpf-upload', [new File(['x'], 'help-0.2.3.mudcpk')]);
      await click('Replace');
      expect(question()).toContain('Changing it can break them');
      await click('Cancel');
      expect(await read(b, '.wpmu/help-0.2.3.mudcpk')).toBe('pkg');
    });
  });
});
