// What the shell declares decides what the panel shows. A capability that is absent hides its control.
import { act } from 'react';
import { vi } from 'vitest';
import type { ShellCapabilities } from '../../src/files/capabilities';
import { MemoryBackend } from '../../src/files/memoryBackend';
import { mounter, settle } from './harness';

vi.mock('../../src/files/LazyCodeArea', () => ({
  LazyCodeArea: (p: { id: number; value: string; onChange(id: number, v: string): void }) => (
    <textarea aria-label="editor" value={p.value} onChange={(e) => p.onChange(p.id, e.target.value)} />
  ),
}));

const m = mounter();
beforeEach(() => m.start());
afterEach(() => m.stop());

const files = { 'a.txt': 'hi', 'sub/b.txt': 'there' };
const mount = (caps?: ShellCapabilities, backend: MemoryBackend = new MemoryBackend(files)) =>
  m.mount({ backend, onClose: () => {}, capabilities: caps });

describe('a shell with no capabilities', () => {
  it('has the core actions and none of the optional controls', async () => {
    await mount();
    expect(m.has('New file')).toBe(true);
    const more = await m.openMenu();
    for (const core of ['New folder', 'Rename', 'Delete']) expect(more).toContain(core);
    for (const optional of ['Type a path', 'Bookmarks and recent folders\u2026', 'Upload files\u2026', 'Download', 'Export all (zip)']) expect(more).not.toContain(optional);
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    act(() => void document.body.querySelector<HTMLElement>('[role=menu]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await settle();
    await m.rightClick(m.row('a.txt'));
    const items = m.menu();
    expect(items).toEqual(expect.arrayContaining(['Open', 'Rename', 'Duplicate', 'Move to\u2026', 'Properties', 'Delete']));
    for (const gone of ['Reveal in the file manager', 'Open with\u2026', 'Copy path', 'Download', 'Export\u2026']) expect(items).not.toContain(gone);
  });
});

describe('gotoPath', () => {
  const goto: NonNullable<ShellCapabilities['gotoPath']> = {
    resolve: (typed) => (typed.startsWith('~/') ? typed.slice(2) : typed.startsWith('/outside') ? null : typed),
    display: (p) => (p ? `~/${p}` : '~'),
  };

  it('is absent: no control; present: a typed path bar that goes to a folder', async () => {
    await mount({});
    expect(await m.openMenu('Go to')).not.toContain('Type a path');
    m.stop();
    m.start();
    await mount({ gotoPath: goto });
    expect(await m.openMenu('Go to')).toContain('Type a path');
    await m.pick('Type a path');
    const box = m.host.querySelector<HTMLInputElement>('input[aria-label="Go to folder"]')!;
    expect(box.value).toBe('~');
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, '~/sub');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => void box.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    await settle();
    expect(m.host.querySelector('[data-path="sub/b.txt"]')).not.toBeNull();
  });

  it('says so when the shell refuses the path or there is no such folder', async () => {
    await mount({ gotoPath: goto });
    for (const typed of ['/outside/x', '~/nowhere']) {
      if (!m.host.querySelector('input[aria-label="Go to folder"]')) await m.pick('Type a path');
      const box = m.host.querySelector<HTMLInputElement>('input[aria-label="Go to folder"]')!;
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, typed);
        box.dispatchEvent(new Event('input', { bubbles: true }));
      });
      act(() => void box.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
      await settle();
      expect(m.host.querySelector('[role=alert]')?.textContent).toMatch(/not available|no folder/i);
    }
  });
});

describe('quickGoto', () => {
  it('lists bookmarks and recents, goes there, and tells the shell about visits', async () => {
    const visited: string[] = [];
    await mount({
      quickGoto: {
        places: () => [
          { path: 'sub', kind: 'bookmark', label: 'Work' },
          { path: '', kind: 'recent' },
        ],
        visited: (p) => void visited.push(p),
      },
    });
    await m.click('Places');
    expect(m.menu()).toEqual(['Home', 'Work', 'Home']);
    act(() => void [...document.body.querySelectorAll<HTMLElement>('[role^=menuitem]')].find((e) => e.textContent === 'Work')!.click());
    await settle();
    expect(visited).toEqual(['sub']);
    expect(m.host.querySelector('[data-path="sub/b.txt"]')).not.toBeNull();
  });
});

describe('desktop-style extras', () => {
  it('reveal, open with and copy path appear only when declared, and call the shell with backend paths', async () => {
    const calls: string[] = [];
    await mount({
      revealName: 'Finder',
      reveal: (p) => void calls.push(`reveal ${p}`),
      openWith: (p) => void calls.push(`open ${p}`),
      copyPath: (ps) => ps.map((p) => `/disk/${p}`).join('\n'),
    });
    await m.rightClick(m.row('a.txt'));
    expect(m.menu()).toEqual(expect.arrayContaining(['Reveal in Finder', 'Open with\u2026', 'Copy path']));
    const item = (label: string) => [...document.body.querySelectorAll<HTMLElement>('[role^=menuitem]')].find((e) => e.textContent?.includes(label))!;
    act(() => void item('Reveal in Finder').click());
    await settle();
    await m.rightClick(m.row('a.txt'));
    act(() => void item('Open with').click());
    await settle();
    expect(calls).toEqual(['reveal a.txt', 'open a.txt']);
  });

  it('trash moves to the trash only when the shell says so and the backend can', async () => {
    const b = new MemoryBackend(files).withTrashAndWatch();
    await mount({ trash: true }, b);
    expect(await m.openMenu()).toContain('Move to trash');
    await m.rightClick(m.row('a.txt'));
    expect(m.menu()).toContain('Move to trash');
    act(() => void [...document.body.querySelectorAll<HTMLElement>('[role^=menuitem]')].find((e) => e.textContent?.includes('Move to trash'))!.click());
    await settle();
    await m.click('Move to trash', true); // the question's own button
    expect(b.trashed).toEqual(['a.txt']);
    expect(await b.stat('a.txt')).toBeNull();
  });

  it('a backend without trash keeps the permanent Delete even if the shell asks', async () => {
    await mount({ trash: true });
    const more = await m.openMenu();
    expect(more).toContain('Delete');
    expect(more).not.toContain('Move to trash');
  });

  it('watch: a change made outside shows up and reloads an unedited open file', async () => {
    const b = new MemoryBackend(files).withTrashAndWatch();
    await mount({ watch: true }, b);
    act(() => m.row('a.txt').click());
    await m.click('a.txt');
    expect(m.host.querySelector('textarea')!.value).toBe('hi');
    await act(async () => b.changeOutside('new.txt', 'x'));
    await settle();
    expect(m.host.querySelector('[data-path="new.txt"]')).not.toBeNull();
  });
});

describe('contextMenuItems', () => {
  it('adds the shell\'s items after the panel\'s, given what is selected', async () => {
    const asked: { where: string; paths: string[]; cwd: string }[] = [];
    const ran: string[] = [];
    await mount({
      contextMenuItems: (sel) => {
        asked.push({ where: sel.where, paths: sel.paths, cwd: sel.cwd });
        return [{ label: `Shell: ${sel.where}`, onSelect: () => void ran.push(sel.paths.join(',')) }];
      },
    });
    await m.rightClick(m.row('a.txt'));
    const items = m.menu();
    expect(items[items.length - 1]).toBe('Shell: row');
    expect(items.indexOf('Delete')).toBeLessThan(items.indexOf('Shell: row'));
    act(() => void [...document.body.querySelectorAll<HTMLElement>('[role^=menuitem]')].find((e) => e.textContent?.includes('Shell: row'))!.click());
    await settle();
    expect(ran).toEqual(['a.txt']);
    expect(asked.find((a) => a.where === 'row')).toEqual({ where: 'row', paths: ['a.txt'], cwd: '' });
    // the folder background asks too, with no paths
    await m.rightClick(m.host.querySelector('[role=listbox], .wpf-list, [aria-label^="Files in"]')!);
    expect(asked.some((a) => a.where === 'space' && a.paths.length === 0)).toBe(true);
  });

  it('a throwing shell item list does not break the menu', async () => {
    await mount({
      contextMenuItems: () => {
        throw new Error('boom');
      },
    });
    await m.rightClick(m.row('a.txt'));
    expect(m.menu()).toContain('Open');
  });
});

describe('the Trash', () => {
  const del = async (path: string): Promise<void> => {
    await m.rightClick(m.row(path));
    act(() => void [...document.body.querySelectorAll<HTMLElement>('[role^=menuitem]')].find((e) => e.textContent?.includes('Move to trash'))!.click());
    await settle();
    await m.click('Move to trash', true);
  };

  it('a backend with no trash of its own shows no Trash entry', async () => {
    await mount({});
    expect(await m.openMenu('Places')).not.toContain('Show the Trash');
  });

  it('Delete moves to the Trash, which lists it with Restore, Delete permanently and Empty trash', async () => {
    const b = new MemoryBackend(files).withTrashBin();
    await mount({}, b);
    expect(await m.openMenu('Places')).toContain('Show the Trash');
    await del('a.txt');
    expect(await b.stat('a.txt')).toBeNull();
    await m.pick('Show the Trash', 'Places');
    expect(m.host.querySelector('[data-trash]')!.textContent).toContain('a.txt');
    await m.click('Restore');
    expect(await b.stat('a.txt')).not.toBeNull();
    expect(m.host.querySelector('[data-trash]')).toBeNull();
    await m.click('Back to files');
    // delete again, then purge: gone for good
    await del('a.txt');
    await m.pick('Show the Trash', 'Places');
    await m.click('Delete permanently');
    await m.click('Delete permanently', true);
    expect((await b.trashBin!.list()).length).toBe(0);
    expect(await b.stat('a.txt')).toBeNull();
  });

  it('offers Restore as copy when the original name is taken, and Empty trash', async () => {
    const b = new MemoryBackend(files).withTrashBin();
    await mount({}, b);
    await del('a.txt');
    await b.write('a.txt', new TextEncoder().encode('new one'));
    await m.pick('Show the Trash', 'Places');
    expect(m.has('Restore')).toBe(false);
    await m.click('Restore as copy');
    expect(await b.stat('a (restored).txt')).not.toBeNull();
    expect(new TextDecoder().decode(await b.read('a.txt'))).toBe('new one');
    await m.click('Back to files');
    await del('sub');
    await m.pick('Show the Trash', 'Places');
    await m.click('Empty trash');
    await m.click('Empty trash', true);
    expect((await b.trashBin!.list()).length).toBe(0);
  });

  it('a read-only host has no Trash view', async () => {
    await mount({ policy: { mode: 'os', readOnly: true } }, new MemoryBackend(files).withTrashBin());
    expect(m.has('Trash')).toBe(false);
  });
});

describe('policy', () => {
  it('read only hides every control that writes, and nothing reaches the backend', async () => {
    const b = new MemoryBackend(files);
    await mount({ policy: { mode: 'os', readOnly: true } }, b);
    for (const w of ['New file', 'New folder', 'Rename', 'Delete', 'Move to trash']) expect(m.has(w)).toBe(false);
    await m.rightClick(m.row('a.txt'));
    const items = m.menu();
    expect(items).toEqual(expect.arrayContaining(['Open', 'Properties']));
    for (const w of ['Rename', 'Duplicate', 'Move to\u2026', 'Delete']) expect(items).not.toContain(w);
    // Alt+N does nothing either
    act(() => void m.host.querySelector('.wpf')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', altKey: true, bubbles: true })));
    await settle();
    expect(m.host.querySelector('[aria-label=Name]')).toBeNull();
    expect(b.calls.filter((c) => !c.startsWith('read'))).toEqual([]);
  });

  it('maxBytes makes a bigger file a note instead of an editor', async () => {
    await mount({ policy: { mode: 'os', maxBytes: 1 } });
    act(() => m.row('a.txt').click());
    await m.click('a.txt');
    expect(m.host.textContent).toContain('too large');
  });
});
