// The seam: the file manager touches files only through FileBackend. Every other door is made to throw,
// then the panel is driven through its core actions; and the source is scanned for imports and globals
// that would be another door (the host bridge, fs, fetch, the web client's engine, the editor libraries).
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { act } from 'react';
import { vi } from 'vitest';
import { MemoryBackend } from '../../src/files/memoryBackend';
import { mounter, settle } from './harness';

vi.mock('../../src/files/LazyCodeArea', () => ({
  LazyCodeArea: (p: { id: number; value: string; onChange(id: number, v: string): void }) => (
    <textarea aria-label="editor" value={p.value} onChange={(e) => p.onChange(p.id, e.target.value)} />
  ),
}));

const m = mounter();
const doors: [string, string][] = [];
beforeEach(() => {
  m.start();
  const w = window as unknown as Record<string, unknown>;
  const boom = (name: string) => () => {
    throw new Error(`BYPASS: ${name} used outside the backend`);
  };
  vi.stubGlobal('fetch', boom('fetch'));
  vi.stubGlobal('XMLHttpRequest', boom('XMLHttpRequest'));
  vi.stubGlobal('indexedDB', { open: boom('indexedDB') });
  for (const name of ['wpmuWeb', 'go', 'runtime', 'showDirectoryPicker', 'showOpenFilePicker', 'showSaveFilePicker']) {
    Object.defineProperty(w, name, {
      configurable: true,
      get: () => {
        doors.push([name, new Error().stack ?? '']);
        throw new Error(`BYPASS: window.${name} read outside the backend`);
      },
    });
  }
});
afterEach(() => {
  m.stop();
  vi.unstubAllGlobals();
  for (const name of ['wpmuWeb', 'go', 'runtime', 'showDirectoryPicker', 'showOpenFilePicker', 'showSaveFilePicker']) delete (window as unknown as Record<string, unknown>)[name];
  doors.length = 0;
});

const input = (el: Element, value: string) =>
  act(() => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

it('opens, edits, saves, creates, renames, duplicates and deletes with every other door shut', async () => {
  const b = new MemoryBackend({ 'a.txt': 'one', 'd/x.txt': 'x' });
  await m.mount({ backend: b, onClose: () => {}, capabilities: { gotoPath: { resolve: (t) => t, display: (p) => p } } });
  // open and save
  await m.click('a.txt');
  input(m.host.querySelector('textarea')!, 'two');
  await settle();
  await m.click('Save');
  expect(new TextDecoder().decode(await b.read('a.txt'))).toBe('two');
  // new file
  await m.click('New file');
  input(m.host.querySelector('[aria-label=Name]')!, 'new.txt');
  await m.click('Create');
  expect(await b.stat('new.txt')).not.toBeNull();
  // duplicate, rename and delete from the context menu
  const item = (label: string) => [...document.body.querySelectorAll<HTMLElement>('[role^=menuitem]')].find((e) => e.textContent?.includes(label))!;
  await m.rightClick(m.row('a.txt'));
  act(() => void item('Duplicate').click());
  await settle();
  expect(await b.stat('a copy.txt')).not.toBeNull();
  await m.rightClick(m.row('new.txt'));
  act(() => void item('Rename').click());
  await settle();
  input(m.host.querySelector('[aria-label=Name]')!, 'renamed.txt');
  await m.click('Rename', true);
  expect(await b.stat('renamed.txt')).not.toBeNull();
  await m.rightClick(m.row('renamed.txt'));
  act(() => void item('Delete').click());
  await settle();
  await m.click('Delete', true);
  expect(await b.stat('renamed.txt')).toBeNull();
  // goto a folder
  await m.click('Type a path');
  input(m.host.querySelector('input[aria-label="Go to folder"]')!, 'd');
  act(() => void m.host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  await settle();
  expect(m.host.querySelector('[data-path="d/x.txt"]')).not.toBeNull();
  expect(doors).toEqual([]);
  // everything that reached storage is in the backend's own log
  expect(b.calls.length).toBeGreaterThan(0);
});

describe('the source of the module', () => {
  const root = join(__dirname, '../../src/files');
  const walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []));
  const code = (p: string): string =>
    readFileSync(p, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  const sources = walk(root).map((p) => [relative(root, p), code(p)] as const);

  it('imports nothing from a shell, the editor libraries or node', () => {
    const bad = sources.flatMap(([f, c]) =>
      [...c.matchAll(/from\s+'([^']+)'|import\(\s*'([^']+)'\s*\)/g)]
        .map((x) => x[1] ?? x[2])
        .filter((spec) => /^@desktop|^@mobile|object-editor|waypointmu-libs|umpp|gmpp|^node:|^fs$|wailsjs|\.\.\/(platform|api|state)\//.test(spec))
        .map((spec) => `${f}: ${spec}`),
    );
    expect(bad).toEqual([]);
  });

  it('names no storage or host global outside the backend', () => {
    const doorsRe = /\b(fetch\s*\(|XMLHttpRequest|wpmuWeb|indexedDB|navigator\.storage|getDirectory\s*\(|window\.go\b|\.runtime\b|require\()/;
    const bad = sources.filter(([, c]) => doorsRe.test(c)).map(([f]) => f);
    expect(bad).toEqual([]);
  });

  it('uses the File System Access picker only in the zip/folder transfer code, which a shell must declare', () => {
    const bad = sources.filter(([f, c]) => /showDirectoryPicker|showOpenFilePicker/.test(c) && !/importFolder|exportFolder/.test(f)).map(([f]) => f);
    expect(bad).toEqual([]);
  });
});
