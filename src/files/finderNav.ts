// SPDX-License-Identifier: GPL-3.0-or-later
//
// Finder-style navigation of the file manager: the keys, the visited-folder history of one window, the
// shortcut table, and the pure logic of "Go to Folder" (resolving what was typed, completing it).
// Nothing here touches the DOM; FilesPanel and GotoFolder use it.
import { parentOf, safePath, type FileBackend } from './backend';
import type { GotoPath } from './capabilities';

export type NavAction = 'goto' | 'back' | 'forward' | 'parent' | 'home' | 'help';

export interface KeyLike {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export const isMac = (): boolean => typeof navigator !== 'undefined' && /Mac|iP(hone|ad)/.test(navigator.platform);

/**
 * What a key press means to the folder navigation, or null. macOS: Cmd+Shift+G go to folder, Cmd+[ / Cmd+]
 * back / forward, Cmd+Up parent, Cmd+Shift+H home. Elsewhere: Ctrl+Shift+G, Alt+Left / Alt+Right, Alt+Up,
 * Alt+Home. "?" (no modifier) is the shortcuts help. Only `goto` should fire inside a text field.
 */
export function navAction(e: KeyLike, mac: boolean): NavAction | null {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (mac) {
    if (e.metaKey && !e.ctrlKey && !e.altKey) {
      if (e.shiftKey && k === 'g') return 'goto';
      if (e.shiftKey && k === 'h') return 'home';
      if (!e.shiftKey && k === '[') return 'back';
      if (!e.shiftKey && k === ']') return 'forward';
      if (!e.shiftKey && k === 'ArrowUp') return 'parent';
      if (!e.shiftKey && k === '/') return 'help';
    }
  } else {
    if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && k === 'g') return 'goto';
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      if (k === 'ArrowLeft') return 'back';
      if (k === 'ArrowRight') return 'forward';
      if (k === 'ArrowUp') return 'parent';
      if (k === 'Home') return 'home';
    }
  }
  if (k === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) return 'help';
  return null;
}

/** The shortcut table shown in the help popover. */
export function shortcutTable(mac: boolean, goto?: string): Array<[string, string]> {
  return mac
    ? [
        ['Go to Folder...', goto ?? '\u21e7\u2318G'],
        ['Type a path', '\u2318L'],
        ['Back', '\u2318['],
        ['Forward', '\u2318]'],
        ['Enclosing folder', '\u2318\u2191'],
        ['Home', '\u21e7\u2318H'],
        ['This list', '?'],
      ]
    : [
        ['Go to Folder...', goto ?? 'Ctrl+Shift+G'],
        ['Type a path', 'Ctrl+L'],
        ['Back', 'Alt+Left'],
        ['Forward', 'Alt+Right'],
        ['Parent folder', 'Alt+Up'],
        ['Home', 'Alt+Home'],
        ['This list', '?'],
      ];
}

/** The folders visited in one window, with a position: Back and Forward move it, a new visit drops what was ahead. */
export class NavHistory {
  private stack: string[];
  private at = 0;
  constructor(start: string) {
    this.stack = [start];
  }
  get current(): string {
    return this.stack[this.at];
  }
  get canBack(): boolean {
    return this.at > 0;
  }
  get canForward(): boolean {
    return this.at < this.stack.length - 1;
  }
  push(dir: string): void {
    if (dir === this.current) return;
    this.stack = [...this.stack.slice(0, this.at + 1), dir];
    this.at = this.stack.length - 1;
  }
  /** Moves by one step and returns the folder there; null at an end. */
  step(by: 1 | -1): string | null {
    const to = this.at + by;
    if (to < 0 || to >= this.stack.length) return null;
    this.at = to;
    return this.stack[to];
  }
}

// ---- Go to Folder

/** A path that cannot be gone to. `code` is the backend's own code where it has one. */
export class GotoError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'GotoError';
  }
}

export interface GotoTarget {
  /** the folder to show */
  dir: string;
  /** a file that was named: select it in `dir` */
  file?: string;
}

const codeOf = (e: unknown): string | null => {
  const c = (e as { code?: unknown } | null)?.code;
  return typeof c === 'string' ? c : null;
};

/**
 * What the user typed, as a folder (or a file in a folder) the backend has. Throws GotoError with the exact
 * reason: 'outside-root' when the shell cannot map it, the backend's own code (not-granted, permission, denied,
 * not-found, ...) when it refuses, 'unsupported' for a special file.
 */
export async function resolveTarget(gp: GotoPath, backend: FileBackend, typed: string, cwd: string): Promise<GotoTarget> {
  const text = typed.trim();
  const dir = gp.resolve(text, cwd);
  if (dir === null) throw new GotoError('outside-root', `${text} is outside the folder the File Manager can open.`);
  if (dir === '') return { dir: '' };
  if (!safePath(dir)) throw new GotoError('invalid-path', `${text} is not a usable path.`);
  let entry;
  try {
    entry = await backend.stat(dir);
  } catch (e) {
    throw new GotoError(codeOf(e) ?? 'io', e instanceof Error ? e.message : String(e));
  }
  if (!entry) throw new GotoError('not-found', `There is no folder ${text}.`);
  if (entry.dir) return { dir };
  if (entry.private) throw new GotoError('unsupported', `${text} is a special file, not a folder.`);
  return { dir: parentOf(dir), file: dir };
}

/** The longest common start of the names, ignoring case; the first name's own case is kept. */
export function commonPrefix(names: string[]): string {
  if (!names.length) return '';
  let p = names[0];
  for (const n of names.slice(1)) {
    let i = 0;
    while (i < p.length && i < n.length && p[i].toLowerCase() === n[i].toLowerCase()) i++;
    p = p.slice(0, i);
  }
  return p;
}

/**
 * Sub-folders matching the last segment of what is typed, as complete typed strings ending in "/".
 * The parent part is resolved by the shell, so "~/co" lists the home folder. Hidden folders only when
 * the segment starts with ".". `ci`: compare ignoring case (macOS, Windows).
 */
export async function completions(gp: GotoPath, backend: FileBackend, typed: string, cwd: string, ci: boolean, max = 40): Promise<string[]> {
  const cut = typed.lastIndexOf('/');
  const head = typed.slice(0, cut + 1);
  const seg = typed.slice(cut + 1);
  if (seg === '..' || (cut < 0 && (seg.startsWith('~') || /^[A-Za-z]:/.test(seg)))) return [];
  const dir = gp.resolve(head === '' ? '.' : head, cwd);
  if (dir === null ? !gp.outside : dir !== '' && !safePath(dir)) return [];
  let names: string[];
  try {
    names = dir === null ? await gp.outside!.folders(head, cwd) : (await backend.list(dir)).filter((e) => e.dir && !e.private).map((e) => e.name);
  } catch {
    return [];
  }
  const norm = (s: string): string => (ci ? s.toLowerCase() : s);
  const want = norm(seg);
  return names
    .filter((n) => (seg.startsWith('.') || !n.startsWith('.')) && norm(n).startsWith(want))
    .sort((a, b) => a.localeCompare(b))
    .slice(0, max)
    .map((n) => `${head}${n}/`);
}
