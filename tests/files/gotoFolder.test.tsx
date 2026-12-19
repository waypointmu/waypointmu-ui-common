// Finder-style navigation: Go to Folder (Cmd+Shift+G), its completion and errors, and back / forward / parent / home.
import { act } from 'react';
import { vi } from 'vitest';
import type { FileEntry } from '../../src/files/backend';
import type { ShellCapabilities } from '../../src/files/capabilities';
import { MemoryBackend } from '../../src/files/memoryBackend';
import { NavHistory, navAction, commonPrefix } from '../../src/files/finderNav';
import { mounter, settle } from './harness';

// the editor is a stand-in with the parts the shortcut rules look at: an editable area and an open search panel
vi.mock('../../src/files/LazyCodeArea', () => ({
  LazyCodeArea: (p: { id: number; value: string; onChange(id: number, v: string): void }) => (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- pointer or key handling delegated to a container whose focusable children carry the semantics; there is a keyboard route (Esc, arrows) for every action here
    <div className="cm-editor" onKeyDown={(e) => ((window as unknown as { editorSaw: string[] }).editorSaw ??= []).push(`${e.key}${e.shiftKey ? '+shift' : ''}`)}>
      <textarea aria-label="editor" value={p.value} onChange={(e) => p.onChange(p.id, e.target.value)} />
      <div className="cm-search">
        <input aria-label="find" />
      </div>
    </div>
  ),
}));

const m = mounter();
const setPlatform = (p: string): void => void Object.defineProperty(navigator, 'platform', { value: p, configurable: true });
beforeEach(() => {
  setPlatform('MacIntel');
  (window as unknown as { editorSaw: string[] }).editorSaw = [];
  m.start();
});
afterEach(() => m.stop());

const files: Record<string, string> = {
  'a.txt': 'top',
  'home/notes.txt': 'n',
  'home/Documents/readme.md': 'r',
  'home/Downloads/x.zip': 'z',
  'home/Dropbox/y': 'y',
  'home/.config/c': 'c',
  'home/deep/er/file.txt': 'f',
  'denied/q': 'q',
  'permission/q': 'q',
  'not-granted/q': 'q',
  'home/Photos2023/a': 'a',
  'home/Photos2024/a': 'a',
  'sub/b.txt': 'b',
};

const norm = (p: string): string | null => {
  const out: string[] = [];
  for (const s of p.split('/')) {
    if (s === '' || s === '.') continue;
    if (s === '..') {
      if (!out.length) return null;
      out.pop();
    } else out.push(s);
  }
  return out.join('/');
};
const caps = (extra: ShellCapabilities = {}): ShellCapabilities => ({
  gotoShortcut: '\u21e7\u2318G',
  navKeys: true,
  gotoPath: {
    resolve: (typed, cwd) => {
      const t = typed.trim();
      if (t === '' || t === '.') return cwd;
      if (t === '~' || t.startsWith('~/')) return norm(`home${t.slice(1)}`);
      if (t.startsWith('/outside')) return null;
      if (t.startsWith('/r')) return norm(t.slice(2));
      return norm(cwd ? `${cwd}/${t}` : t);
    },
    display: (p) => (p === 'home' ? '~' : p.startsWith('home/') ? `~/${p.slice(5)}` : `/r/${p}`),
  },
  ...extra,
});

/** a backend whose stat refuses the folders named like a policy code */
class Policy extends MemoryBackend {
  async stat(path: string): Promise<FileEntry | null> {
    if (['denied', 'permission', 'not-granted'].includes(path)) throw Object.assign(new Error(`The policy says ${path}.`), { code: path });
    return super.stat(path);
  }
}

const mount = async (c: ShellCapabilities | null = caps(), onClose = () => {}) => m.mount({ backend: new Policy(files), onClose, capabilities: c ?? undefined });

const key = (el: Element, k: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  act(() => void el.dispatchEvent(e));
  return e;
};
const cmdShiftG = (el: Element): KeyboardEvent => key(el, 'g', { metaKey: true, shiftKey: true });
const chord = (el: Element): KeyboardEvent => (/Mac/.test(navigator.platform) ? cmdShiftG(el) : key(el, 'g', { ctrlKey: true, shiftKey: true }));
/** opens a folder row, as a double click does */
const enterDir = async (path: string): Promise<void> => {
  act(() => void m.row(path).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await settle();
};
const sheet = (): HTMLElement | null => document.querySelector('.wpf-goto-card[aria-label="Go to Folder"]');
const field = (): HTMLInputElement => document.querySelector<HTMLInputElement>('#wpf-goto-field')!;
const type = async (text: string): Promise<void> => {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), text);
    field().dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
};
const options = (): string[] => [...document.querySelectorAll('.wpf-goto [role=option]')].map((o) => o.textContent ?? '');
const crumb = (): string => m.host.querySelector('.wpf-path [aria-current=location]')?.textContent ?? '';
const listed = (path: string): boolean => !!m.host.querySelector(`[data-path="${path}"]`);
const gotoVia = async (text: string): Promise<void> => {
  chord(m.host.querySelector('.wpf')!);
  await settle();
  await type(text);
  key(field(), 'Enter');
  await settle();
};

describe('the key table', () => {
  it('maps the macOS and the other keys, and nothing else', () => {
    const e = (k: string, o: Partial<KeyboardEvent> = {}) => ({ key: k, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...o });
    expect(navAction(e('g', { metaKey: true, shiftKey: true }), true)).toBe('goto');
    expect(navAction(e('G', { metaKey: true, shiftKey: true }), true)).toBe('goto');
    expect(navAction(e('g', { metaKey: true }), true)).toBeNull(); // find next stays the editor's
    expect(navAction(e('[', { metaKey: true }), true)).toBe('back');
    expect(navAction(e(']', { metaKey: true }), true)).toBe('forward');
    expect(navAction(e('ArrowUp', { metaKey: true }), true)).toBe('parent');
    expect(navAction(e('h', { metaKey: true, shiftKey: true }), true)).toBe('home');
    expect(navAction(e('g', { ctrlKey: true, shiftKey: true }), false)).toBe('goto');
    expect(navAction(e('ArrowLeft', { altKey: true }), false)).toBe('back');
    expect(navAction(e('ArrowRight', { altKey: true }), false)).toBe('forward');
    expect(navAction(e('ArrowUp', { altKey: true }), false)).toBe('parent');
    expect(navAction(e('Home', { altKey: true }), false)).toBe('home');
    expect(navAction(e('g', { metaKey: true, shiftKey: true }), false)).toBeNull();
    expect(navAction(e('?', { shiftKey: true }), true)).toBe('help');
  });

  it('keeps a history that drops what was ahead on a new visit', () => {
    const h = new NavHistory('');
    h.push('a');
    h.push('a/b');
    expect([h.canBack, h.canForward]).toEqual([true, false]);
    expect(h.step(-1)).toBe('a');
    expect(h.canForward).toBe(true);
    h.push('c');
    expect(h.canForward).toBe(false);
    expect(h.step(-1)).toBe('a');
    expect(h.step(-1)).toBe('');
    expect(h.step(-1)).toBeNull();
  });

  it('finds the common start ignoring case', () => {
    expect(commonPrefix(['Documents', 'documentary'])).toBe('Document');
    expect(commonPrefix([])).toBe('');
  });
});

describe('Go to Folder: opening', () => {
  it('opens from the file list, the path bar and the editor, with the current folder selected', async () => {
    await mount();
    const e1 = cmdShiftG(m.row('a.txt'));
    await settle();
    expect(e1.defaultPrevented).toBe(true);
    expect(sheet()).not.toBeNull();
    expect(field().value).toBe('/r/');
    expect(field().selectionStart).toBe(0);
    expect(field().selectionEnd).toBe(field().value.length);
    key(field(), 'Escape');
    await settle();
    expect(sheet()).toBeNull();

    cmdShiftG(m.host.querySelector('.wpf-path')!);
    await settle();
    expect(sheet()).not.toBeNull();
    key(field(), 'Escape');
    await settle();

    await enterDir('sub');
    act(() => void m.row('sub/b.txt').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    await settle();
    const editor = m.host.querySelector('textarea[aria-label="editor"]');
    expect(editor).not.toBeNull();
    (window as unknown as { editorSaw: string[] }).editorSaw = [];
    cmdShiftG(editor!);
    await settle();
    expect(sheet()).not.toBeNull();
    expect((window as unknown as { editorSaw: string[] }).editorSaw).toEqual([]); // the editor never saw the key
  });

  it('opens from the Go to Folder button, whose tip names the shortcut', async () => {
    await mount();
    expect(await m.openMenu('Go to')).toContain('Go to Folder\u2026');
    await m.pick('Go to Folder');
    expect(sheet()).not.toBeNull();
    expect(document.querySelector('.wpf-goto-hint')?.textContent).toContain('\u21e7\u2318G');
  });

  it('uses Ctrl+Shift+G off the Mac, where Cmd+Shift+G does nothing', async () => {
    setPlatform('Win32');
    await mount(caps({ gotoShortcut: 'Ctrl+Shift+G' }));
    cmdShiftG(m.row('a.txt'));
    await settle();
    expect(sheet()).toBeNull();
    key(m.row('a.txt'), 'g', { ctrlKey: true, shiftKey: true });
    await settle();
    expect(sheet()).not.toBeNull();
    expect(document.querySelector('.wpf-goto-hint')?.textContent).toContain('Ctrl+Shift+G');
  });

  it('is absent without the capability: no key, no button; a shell without the label has the button only', async () => {
    await mount(null);
    cmdShiftG(m.row('a.txt'));
    await settle();
    expect(sheet()).toBeNull();
    expect(await m.openMenu('Go to')).not.toContain('Go to Folder\u2026');
    expect(m.has('Back')).toBe(false);
    m.stop();
    m.start();
    await mount(caps({ gotoShortcut: undefined }));
    cmdShiftG(m.row('a.txt'));
    await settle();
    expect(sheet()).toBeNull();
    expect(await m.openMenu('Go to')).toContain('Go to Folder\u2026');
    await m.pick('Go to Folder');
    expect(sheet()).not.toBeNull();
    expect(document.querySelector('.wpf-goto-hint')?.textContent).not.toMatch(/opens this/);
  });

  it('gives the key to the editor\'s own search panel (find previous) and to nothing else there', async () => {
    await mount();
    act(() => void m.row('a.txt').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    await settle();
    (window as unknown as { editorSaw: string[] }).editorSaw = [];
    const find = m.host.querySelector('.cm-search input')!;
    const e = cmdShiftG(find);
    await settle();
    expect(e.defaultPrevented).toBe(false);
    expect(sheet()).toBeNull();
    expect((window as unknown as { editorSaw: string[] }).editorSaw).toEqual(['g+shift']);
    // plain Cmd+G (find next) is never touched
    const g = key(m.host.querySelector('textarea[aria-label="editor"]')!, 'g', { metaKey: true });
    expect(g.defaultPrevented).toBe(false);
    expect(sheet()).toBeNull();
  });

  it('Esc closes the sheet and returns focus to where it was', async () => {
    await mount();
    const row = m.row('a.txt');
    row.focus();
    cmdShiftG(row);
    await settle();
    expect(document.activeElement).toBe(field());
    key(field(), 'Escape');
    await settle();
    expect(document.activeElement).toBe(row);
  });
});

describe('Go to Folder: going', () => {
  it('goes to ~, ~/x, ..  absolute and relative folders', async () => {
    await mount();
    await gotoVia('~');
    expect(listed('home/notes.txt')).toBe(true);
    await gotoVia('Documents');
    expect(listed('home/Documents/readme.md')).toBe(true);
    await gotoVia('..');
    expect(listed('home/notes.txt')).toBe(true);
    await gotoVia('~/deep/er');
    expect(listed('home/deep/er/file.txt')).toBe(true);
    await gotoVia('/r/sub');
    expect(listed('sub/b.txt')).toBe(true);
    expect(sheet()).toBeNull();
  });

  it('a path to a file goes to its folder and opens the file', async () => {
    await mount();
    await gotoVia('~/Documents/readme.md');
    expect(listed('home/Documents/readme.md')).toBe(true);
    expect(m.host.querySelector('textarea[aria-label="editor"]')).not.toBeNull();
    expect((m.host.querySelector('textarea[aria-label="editor"]') as HTMLTextAreaElement).value).toBe('r');
  });

  it('a hidden folder is shown when it is gone to', async () => {
    await mount();
    await gotoVia('~/.config');
    expect(listed('home/.config/c')).toBe(true);
  });

  it('says why a path cannot be gone to, and stays open', async () => {
    await mount();
    const reasons: Record<string, string> = {
      '~/nowhere': 'not-found',
      '/outside/x': 'outside-root',
      denied: 'denied',
      permission: 'permission',
      'not-granted': 'not-granted',
    };
    for (const [typed, code] of Object.entries(reasons)) {
      cmdShiftG(m.host.querySelector('.wpf')!);
      await settle();
      await type(typed);
      key(field(), 'Enter');
      await settle();
      const alert = document.querySelector('.wpf-goto [role=alert]');
      expect(alert?.querySelector('code')?.textContent, typed).toBe(code);
      expect(alert?.textContent).toMatch(/\S{4,}/);
      expect(sheet()).not.toBeNull();
      expect(crumb()).toBe('Home'); // never navigated
      key(field(), 'Escape');
      await settle();
    }
  });

  it('records the folder as a visit and as history', async () => {
    const visited: string[] = [];
    await mount(caps({ quickGoto: { places: () => [], visited: (p) => void visited.push(p) } }));
    await gotoVia('~/Documents');
    expect(visited).toEqual(['home/Documents']);
    key(m.row('home/Documents/readme.md'), '[', { metaKey: true });
    await settle();
    expect(crumb()).toBe('Home');
  });
});

describe('Go to Folder: completion', () => {
  it('suggests sub-folders of the typed prefix, ignoring case, and hides dot folders unless asked', async () => {
    await mount();
    cmdShiftG(m.host.querySelector('.wpf')!);
    await settle();
    expect(options()).toEqual([]); // nothing until the user types
    await type('~/d');
    expect(options()).toEqual(['~/deep/', '~/Documents/', '~/Downloads/', '~/Dropbox/']);
    await type('~/.');
    expect(options()).toEqual(['~/.config/']);
    await type('~/');
    expect(options()).not.toContain('~/.config/');
    expect(options()).toContain('~/Documents/');
    expect(options()).not.toContain('~/notes.txt/'); // files are never suggested
  });

  it('Tab completes the common prefix, then the first match with a slash', async () => {
    await mount();
    cmdShiftG(m.host.querySelector('.wpf')!);
    await settle();
    await type('~/ph');
    const t = key(field(), 'Tab');
    await settle();
    expect(t.defaultPrevented).toBe(true);
    expect(field().value).toBe('~/Photos202'); // the common start of Photos2023 and Photos2024
    key(field(), 'Tab');
    await settle();
    expect(field().value).toBe('~/Photos2023/'); // then the first match
    await type('~/dee');
    key(field(), 'Tab');
    await settle();
    expect(field().value).toBe('~/deep/');
    await type('~/zzz');
    key(field(), 'Tab');
    await settle();
    expect(field().value).toBe('~/zzz'); // nothing to complete
  });

  it('Up and Down move through the suggestions and Enter goes to the one chosen', async () => {
    await mount();
    cmdShiftG(m.host.querySelector('.wpf')!);
    await settle();
    await type('~/Do');
    key(field(), 'ArrowDown');
    key(field(), 'ArrowDown');
    expect(document.querySelector('[role=option][aria-selected=true]')?.textContent).toBe('~/Downloads/');
    key(field(), 'ArrowUp');
    expect(document.querySelector('[role=option][aria-selected=true]')?.textContent).toBe('~/Documents/');
    key(field(), 'Enter');
    await settle();
    expect(listed('home/Documents/readme.md')).toBe(true);
  });

  it('shows Recent and Bookmarks, chosen by click or by arrows and Enter', async () => {
    await mount(
      caps({
        quickGoto: {
          places: () => [
            { path: 'sub', kind: 'bookmark' },
            { path: 'home/Downloads', kind: 'recent' },
          ],
        },
      }),
    );
    cmdShiftG(m.host.querySelector('.wpf')!);
    await settle();
    expect([...document.querySelectorAll('.wpf-goto-group')].map((g) => g.textContent)).toEqual(['Bookmarks', 'Recent']);
    expect(options()).toEqual(['/r/sub', '~/Downloads']);
    key(field(), 'ArrowDown');
    key(field(), 'ArrowDown');
    key(field(), 'Enter');
    await settle();
    expect(listed('home/Downloads/x.zip')).toBe(true);
    cmdShiftG(m.host.querySelector('.wpf')!);
    await settle();
    act(() => void document.querySelector<HTMLElement>('[role=option]')!.click());
    await settle();
    expect(listed('sub/b.txt')).toBe(true);
  });
});

describe('folder history and keys', () => {
  it('Cmd+[ and Cmd+] go back and forward, with the buttons showing the state', async () => {
    await mount();
    const disabled = (l: string): boolean => (m.host.querySelector(`button[aria-label="${l}"]`) as HTMLButtonElement).disabled;
    expect([disabled('Back'), disabled('Forward')]).toEqual([true, true]);
    await enterDir('sub');
    await m.click('Back');
    expect(crumb()).toBe('Home');
    expect([disabled('Back'), disabled('Forward')]).toEqual([true, false]);
    await m.click('Forward');
    expect(crumb()).toBe('sub');
    key(m.row('sub/b.txt'), '[', { metaKey: true });
    await settle();
    expect(crumb()).toBe('Home');
    key(m.row('a.txt'), ']', { metaKey: true });
    await settle();
    expect(crumb()).toBe('sub');
  });

  it('Cmd+Up is the parent folder and Cmd+Shift+H is home', async () => {
    await mount();
    await gotoVia('~/deep/er');
    key(m.row('home/deep/er/file.txt'), 'ArrowUp', { metaKey: true });
    await settle();
    expect(crumb()).toBe('deep');
    key(m.host.querySelector('.wpf')!, 'h', { metaKey: true, shiftKey: true });
    await settle();
    expect(listed('home/notes.txt')).toBe(true);
    expect(crumb()).toBe('home');
  });

  it('uses the Alt keys off the Mac', async () => {
    setPlatform('Linux x86_64');
    await mount(caps({ gotoShortcut: 'Ctrl+Shift+G' }));
    await gotoVia('/r/home/deep/er');
    key(m.row('home/deep/er/file.txt'), 'ArrowUp', { altKey: true });
    await settle();
    expect(crumb()).toBe('deep');
    key(m.host.querySelector('.wpf')!, 'ArrowLeft', { altKey: true });
    await settle();
    expect(crumb()).toBe('er');
    key(m.host.querySelector('.wpf')!, 'ArrowRight', { altKey: true });
    await settle();
    expect(crumb()).toBe('deep');
    key(m.host.querySelector('.wpf')!, 'Home', { altKey: true });
    await settle();
    expect(crumb()).toBe('home');
  });

  it('the folder keys do not fire while typing in the editor, but Go to Folder does', async () => {
    await mount();
    await enterDir('sub');
    act(() => void m.row('sub/b.txt').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    await settle();
    const ed = m.host.querySelector('textarea[aria-label="editor"]')!;
    key(ed, '[', { metaKey: true });
    key(ed, 'ArrowUp', { metaKey: true });
    await settle();
    expect(crumb()).toBe('sub');
    cmdShiftG(ed);
    await settle();
    expect(sheet()).not.toBeNull();
  });

  it('the keys are absent without navKeys', async () => {
    await mount(caps({ navKeys: false }));
    await enterDir('sub');
    key(m.row('sub/b.txt'), '[', { metaKey: true });
    await settle();
    expect(crumb()).toBe('sub');
    expect(m.has('Back')).toBe(false);
  });

  it('lists the shortcuts in a popover opened by ? and the Keys button', async () => {
    await mount();
    key(m.row('a.txt'), '?', { shiftKey: true });
    await settle();
    const dlg = document.querySelector('[role=dialog][aria-label="Keyboard shortcuts"]')!;
    expect(dlg.textContent).toContain('\u2318[');
    expect(dlg.textContent).toContain('\u21e7\u2318G');
    key(dlg, 'Escape');
    await settle();
    expect(document.querySelector('[role=dialog][aria-label="Keyboard shortcuts"]')).toBeNull();
    await m.pick('Keyboard shortcuts');
    expect(document.querySelector('[role=dialog][aria-label="Keyboard shortcuts"]')).not.toBeNull();
  });
});

describe('listeners', () => {
  it('leaves nothing on the document or window after the panel closes', async () => {
    const add = vi.spyOn(document, 'addEventListener');
    const addW = vi.spyOn(window, 'addEventListener');
    const rem = vi.spyOn(document, 'removeEventListener');
    const remW = vi.spyOn(window, 'removeEventListener');
    await mount();
    cmdShiftG(m.host.querySelector('.wpf')!);
    await settle();
    key(field(), 'Escape');
    await settle();
    m.stop();
    const names = (s: { mock: { calls: unknown[][] } }) => s.mock.calls.map((c) => String(c[0]));
    for (const ev of new Set([...names(add), ...names(addW)])) {
      const added = names(add).filter((n) => n === ev).length + names(addW).filter((n) => n === ev).length;
      const removed = names(rem).filter((n) => n === ev).length + names(remW).filter((n) => n === ev).length;
      expect(removed, ev).toBeGreaterThanOrEqual(added);
    }
    m.start(); // the afterEach stops it again
    vi.restoreAllMocks();
  });
});
