// The declutter pass (docs/files-ux.md): few controls on the main screen, the rest in menus, the status bar, the palette.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MemoryBackend } from '../../src/files/memoryBackend';
import { filterCommands, type PaletteCommand } from '../../src/files/CommandPalette';
import { AdaptiveWorkbench } from '../../src/files/project/AdaptiveWorkbench';
import { mounter, settle } from './harness';

const m = mounter();
beforeEach(() => {
  m.start();
  localStorage.clear();
});
afterEach(() => m.stop());
const files = { 'a.txt': 'hi', 'sub/b.txt': 'there' };
const mount = () => m.mount({ backend: new MemoryBackend(files), onClose: () => {}, capabilities: {} });
const key = async (el: Element, k: string, init: KeyboardEventInit = {}) => {
  act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })));
  await settle();
};

describe('the file list toolbar', () => {
  it('has Places, New, three labelled dropdowns and Expand as icons; the rest is in the dropdowns, grouped', async () => {
    await mount();
    const bars = [...m.host.querySelectorAll('.wpf-icons button, .wpf-navgroup button')].map((b) => b.getAttribute('aria-label'));
    expect(bars).toEqual(['Up one folder', 'Places', 'New file', 'File actions', 'Go to', 'View', 'Icon view']); // no Expand while nothing is open: the list already has the whole window
    expect(await m.openMenu('File actions')).toEqual(expect.arrayContaining(['Open folder', 'Rename', 'Delete', 'New folder', 'Properties']));
    const heads = [...document.body.querySelectorAll('.wpf-menu-head')].map((h) => h.textContent);
    expect(heads).toEqual(expect.arrayContaining(['Selected item']));
    expect(await m.openMenu('View')).toEqual(expect.arrayContaining(['Refresh', 'Show hidden files']));
    expect(await m.openMenu('Places')).toEqual(expect.arrayContaining(['Home']));
  });

  it('shows no editor until a file is open: the list has the whole width, and the editor comes with the first file', async () => {
    await mount();
    expect(m.host.querySelector('.wpa')!.classList.contains('wpa-bare')).toBe(true);
    expect(m.host.querySelector('.wpf')!.classList.contains('wpf-bare')).toBe(true);
    act(() => void m.row('a.txt').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    await settle();
    expect(m.host.querySelector('.wpa')!.classList.contains('wpa-bare')).toBe(false);
    await m.click('Close a.txt');
    expect(m.host.querySelector('.wpa')!.classList.contains('wpa-bare')).toBe(true);
  });
});

describe('the editor', () => {
  it('has a tab line with Save and one Editor actions button, and a status bar with the language', async () => {
    await mount();
    await m.click('a.txt');
    act(() => void m.row('a.txt').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    await settle();
    expect(m.host.querySelector('select')).toBeNull();
    expect([...m.host.querySelectorAll('.wpf-eact button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Save', 'Editor actions']);
    expect(m.host.querySelector('.wpa-statusbar')!.textContent).toContain('Plain text');
    expect(m.host.querySelector('.wpa-statusbar')!.textContent).toMatch(/Ln \d+, Col \d+/);
    expect(await m.openMenu('Editor actions')).toEqual(expect.arrayContaining(['Find', 'Go to line', 'Language\u2026']));
  });

  it('shows a first-use tip once, and remembers that it was dismissed', async () => {
    await mount();
    act(() => void m.row('a.txt').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    await settle();
    expect(m.host.querySelector('.wpf-hint')).not.toBeNull();
    await m.click('Dismiss this tip');
    expect(m.host.querySelector('.wpf-hint')).toBeNull();
    expect(localStorage.getItem('wpf-hint-v1')).toBe('1');
  });
});

describe('the command palette', () => {
  it('opens with Ctrl+K, filters by words, runs a command and closes with Escape', async () => {
    await mount();
    await key(m.host.querySelector('.wpf')!, 'k', { ctrlKey: true });
    const dlg = document.querySelector('[role=dialog][aria-label="Command palette"]')!;
    expect(dlg).not.toBeNull();
    const box = dlg.querySelector('input')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'new fol');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
    expect([...dlg.querySelectorAll('[role=option]')].map((o) => o.querySelector('.wpf-pc-label')!.textContent)).toEqual(['New folder']);
    await key(dlg, 'Escape');
    expect(document.querySelector('[aria-label="Command palette"]')).toBeNull();
  });

  it('filterCommands needs every word', () => {
    const c = (label: string, group = ''): PaletteCommand => ({ id: label, label, group, run: () => {} });
    const all = [c('Open the Workbench', 'Workbench'), c('Define Manager...', 'Workbench'), c('Rename', 'Files')];
    expect(filterCommands(all, 'defin man').map((x) => x.label)).toEqual(['Define Manager...']);
    expect(filterCommands(all, 'workbench').length).toBe(2);
    expect(filterCommands(all, '').length).toBe(3);
  });
});

describe('the Workbench panel (the results slot)', () => {
  const wb = () => (
    <AdaptiveWorkbench files="F" editor="E" results="R" resultsLabel="Workbench" editorStatus={<span>cursor</span>} statusBar={<span>build</span>} onInsert={() => {}} />
  );
  it('is closed by default, opens from its status-bar toggle and closes with Escape; the choice is remembered', () => {
    const { container } = render(wb());
    const toggle = screen.getByRole('button', { name: 'Workbench' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('.wpa-results')!.classList.contains('wpa-open')).toBe(false);
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem('wpmu.files.layout.v2')!).desktop.results).toBe(true);
    fireEvent.keyDown(container.querySelector('.wpa-results')!, { key: 'Escape' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });
  it('has a status bar with the Files toggle, the editor status and the build', () => {
    render(wb());
    const bar = document.querySelector('.wpa-statusbar')!;
    expect(bar.textContent).toContain('cursor');
    expect(bar.textContent).toContain('build');
    const files = screen.getByRole('button', { name: 'Files' });
    expect(files.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(files);
    expect(files.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('the ".." row', () => {
  it('goes up one folder, and is absent at the top', async () => {
    await mount();
    expect(m.host.querySelector('.wpf-uprow')).toBeNull();
    act(() => void m.host.querySelector('[data-path="sub"]')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })));
    await settle();
    const up = m.host.querySelector<HTMLButtonElement>('.wpf-uprow')!;
    expect(up).not.toBeNull();
    act(() => void up.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
    await settle();
    expect(m.host.querySelector('.wpf-uprow')).toBeNull();
  });
});
