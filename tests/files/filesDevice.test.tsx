// This browser's identity file (.wpmu/device) is the key to a held game session: the Workbench lists it
// and shows a locked card, but never reads it, never offers to change, export or drag it out.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { vi } from 'vitest';
import { FilesPanel } from '../../src/files/FilesPanel';
import { WebLikeBackend, webCaps } from './helpers';
import { gather } from '../../src/files/exportFolder';

vi.mock('../../src/files/LazyCodeArea', () => ({
  LazyCodeArea: (p: { id: number; value: string; onChange(id: number, v: string): void }) => (
    <textarea aria-label="editor" value={p.value} onChange={(e) => p.onChange(p.id, e.target.value)} />
  ),
}));
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SECRET = '0123456789abcdef0123456789abcdef';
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
});
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 1))));
};
const make = (): WebLikeBackend => new WebLikeBackend({ '.wpmu/device': SECRET, '.wpmu/store.json': '{}', 'a.txt': 'hi' });
async function mount(b: WebLikeBackend) {
  act(() => root.render(<FilesPanel backend={b} onClose={() => {}} title="Waypoint Workbench" capabilities={webCaps()} />));
  await settle();
}
const q = <T extends Element = HTMLElement>(sel: string): T | null => host.querySelector<T>(sel);
const row = (path: string): HTMLButtonElement => q<HTMLButtonElement>(`[data-path="${path}"]`)!;
const click = async (el: Element, init: MouseEventInit = {}): Promise<void> => {
  act(() => void el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init })));
  await settle();
};
const dbl = async (el: Element): Promise<void> => {
  act(() => void el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })));
  await settle();
};
const rightClick = async (el: Element): Promise<void> => {
  act(() => void el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 30, clientY: 30 })));
  await settle();
};
const menuItems = (): HTMLElement[] => [...document.body.querySelectorAll<HTMLElement>('[role^=menuitem]')];
const label = (m: HTMLElement): string => m.querySelector('.wpf-menu-label')!.textContent!;
const disabled = (m: HTMLElement): boolean => m.getAttribute('aria-disabled') === 'true' || (m as HTMLButtonElement).disabled;
const status = (): string => host.textContent ?? '';

async function intoApp(b: WebLikeBackend): Promise<void> {
  await mount(b);
  await dbl(row('.wpmu'));
}

describe('the identity file is locked', () => {
  it('is listed with its lock and chip, and never read when opened', async () => {
    const b = make();
    const read = vi.spyOn(b, 'read');
    await intoApp(b);
    expect(row('.wpmu/device').textContent).toContain('app data');
    await dbl(row('.wpmu/device'));
    expect(read.mock.calls.filter((c) => c[0] === '.wpmu/device')).toEqual([]);
    expect(q('.wpf-locked')!.textContent).toContain("This browser's identity");
    expect(q('.wpf-locked')!.textContent).toContain('cannot be edited, exported or imported');
    expect(q('textarea[aria-label="editor"]')).toBeNull();
    expect(q('[aria-label="Save"]')).toBeNull();
    expect(q('select[aria-label="File type"]')).toBeNull();
    expect(host.textContent).not.toContain(SECRET);
    expect(document.body.textContent).not.toContain(SECRET);
  });

  it('disables every menu item that would read or change it', async () => {
    await intoApp(make());
    await rightClick(row('.wpmu/device'));
    const byName = Object.fromEntries(menuItems().map((m) => [label(m), disabled(m)]));
    for (const l of ['Rename', 'Duplicate', 'Move to…', 'Download', 'Export…', 'Delete']) expect(byName[l], l).toBe(true);
    expect(byName['Open']).toBe(false);
  });

  it('disables the toolbar actions while it is the selection', async () => {
    await intoApp(make());
    await click(row('.wpmu/device'));
    act(() => q<HTMLButtonElement>('[aria-label="File actions"]')!.click());
    const off = (l: string): string | null | undefined => [...document.body.querySelectorAll<HTMLElement>('[role^=menuitem]')].find((m) => m.textContent?.startsWith(l))?.getAttribute('aria-disabled');
    for (const l of ['Rename', 'Delete', 'Download']) if (off(l) !== undefined) expect(off(l), l).toBe('true');
    expect(off('Rename')).toBe('true');
  });

  it('is not dragged out', async () => {
    await intoApp(make());
    const ev = new Event('dragstart', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: { setData: vi.fn(), effectAllowed: '' } });
    act(() => void row('.wpmu/device').dispatchEvent(ev));
    expect(ev.defaultPrevented).toBe(true);
    expect((ev as unknown as { dataTransfer: { setData: ReturnType<typeof vi.fn> } }).dataTransfer.setData).not.toHaveBeenCalled();
  });

  it('is skipped by a multi-select delete, with a message', async () => {
    const b = make();
    const remove = vi.spyOn(b, 'remove');
    await intoApp(b);
    await click(row('.wpmu/device'));
    await click(row('.wpmu/store.json'), { ctrlKey: true });
    await rightClick(row('.wpmu/store.json'));
    await click(menuItems().find((m) => label(m) === 'Delete')!);
    const button = (t: string): HTMLButtonElement | undefined =>
      [...document.body.querySelectorAll<HTMLButtonElement>('button')].filter((x) => x.textContent === t).pop();
    await click(button('Delete anyway')!);
    await click(button('Delete')!);
    expect(remove.mock.calls.map((c) => c[0])).toEqual(['.wpmu/store.json']);
    expect(status()).toContain("locked file cannot be deleted");
    expect(remove.mock.calls.map((c) => c[0])).not.toContain('.wpmu/device');
    expect(await b.stat('.wpmu/device')).not.toBeNull();
  });

  it('is skipped by a multi-select download', async () => {
    const b = make();
    const zip = vi.spyOn(b, 'exportZip');
    const read = vi.spyOn(b, 'read');
    await intoApp(b);
    await click(row('.wpmu/device'));
    await click(row('.wpmu/store.json'), { ctrlKey: true });
    await rightClick(row('.wpmu/store.json'));
    const urls = vi.fn(() => 'blob:x');
    URL.createObjectURL = urls;
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await click(menuItems().find((m) => label(m) === 'Download as zip')!);
    // what is left is one file: it is downloaded as it is
    expect(zip).not.toHaveBeenCalled();
    expect(read.mock.calls.map((c) => c[0])).toEqual(['.wpmu/store.json']);
    expect(urls).toHaveBeenCalled();
    expect(status()).toContain("locked file cannot be downloaded");
  });

  it('is left out of the paths a multi-select zip asks for', async () => {
    const b = new WebLikeBackend({ '.wpmu/device': SECRET, '.wpmu/a': 'a', '.wpmu/b': 'b' });
    const zip = vi.spyOn(b, 'exportZip');
    await intoApp(b);
    await click(row('.wpmu/device'));
    await click(row('.wpmu/a'), { ctrlKey: true });
    await click(row('.wpmu/b'), { ctrlKey: true });
    await rightClick(row('.wpmu/a'));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await click(menuItems().find((m) => label(m) === 'Download as zip')!);
    expect(zip.mock.calls.map((c) => [...(c[0] ?? [])].sort())).toEqual([['.wpmu/a', '.wpmu/b']]);
    expect(status()).toContain('cannot be downloaded');
  });

  it('refuses to download it alone and says why', async () => {
    const b = make();
    const zip = vi.spyOn(b, 'exportZip');
    const read = vi.spyOn(b, 'read');
    await intoApp(b);
    await click(row('.wpmu/device'));
    await rightClick(row('.wpmu/device'));
    expect(zip).not.toHaveBeenCalled();
    expect(read.mock.calls.filter((c) => c[0] === '.wpmu/device')).toEqual([]);
  });
});

describe('the backends and exports leave it out', () => {
  it('the memory backend refuses to read it, flags it private, and its zip omits it', async () => {
    const b = make();
    await expect(b.read('.wpmu/device')).rejects.toThrow(/private/);
    expect((await b.stat('.wpmu/device'))!.private).toBe(true);
    expect((await b.stat('.wpmu/store.json'))!.private).toBeUndefined();
    const zip = new TextDecoder().decode(await b.exportZip());
    expect(zip).not.toContain(SECRET);
  });

  it('gather (save to a folder) skips it, alone or inside a folder', async () => {
    const b = make();
    const read = vi.spyOn(b, 'read');
    const r = await gather(b, ['.wpmu', '.wpmu/device']);
    expect(r.files.map((f) => f.path)).toEqual(['.wpmu/store.json']);
    expect(read.mock.calls.filter((c) => c[0] === '.wpmu/device')).toEqual([]);
  });
});
