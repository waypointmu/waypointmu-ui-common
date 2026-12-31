// SPDX-License-Identifier: GPL-3.0-or-later
//
// What a shell adds to the file manager. The panel's core actions always exist: open, rename,
// duplicate, move, delete, new file and folder, the tree, the tabbed editor. Everything else is a
// capability the shell declares; a capability that is absent hides its control (it is never shown
// disabled), and the panel never asks which shell it is in.
//
// The data parts are plain values or small functions so that a shell can build them from its own
// storage (the desktop app persists recents and bookmarks) and tests can pass literals.
import type { ReactNode } from 'react';
import type { MenuItem } from './ContextMenu';
import type { FileEntry } from './backend';
import type { UploadTarget } from './project/plugin';

/** What the shell's context-menu items are asked about. */
export interface Selection {
  /** where the menu was opened */
  where: 'row' | 'space' | 'tab' | 'editor';
  /** the selected paths (a row's own path when it was not in the selection; empty for the folder background) */
  paths: string[];
  /** the entries of those paths that are in the folder listing */
  entries: FileEntry[];
  /** the folder being looked at */
  cwd: string;
}

/** An item the shell puts into the panel's context menus. Same shape as the panel's own items. */
export type ContextItem = MenuItem;

export interface QuickPlace {
  /** a folder, in the backend's own paths */
  path: string;
  /** shown instead of the path */
  label?: string;
  kind: 'recent' | 'bookmark';
}

export interface QuickGoto {
  /** Recents and bookmarks, in the order to show them. */
  places(): QuickPlace[] | Promise<QuickPlace[]>;
  /** The panel looked at this folder: the shell may add it to its recents. */
  visited?(path: string): void;
  /** Adds or removes a bookmark. Without it the panel offers no bookmark control. */
  setBookmark?(path: string, on: boolean): void | Promise<void>;
}

export interface GotoPath {
  /**
   * What the user typed in the path bar ("~/code", "/Users/me/x", "sub/dir") as a backend path
   * ("" is the root), or null when it is not inside what the backend serves.
   */
  resolve(typed: string, cwd: string): string | null;
  /** A backend path as the user would type it (the path bar's text). */
  display(path: string): string;
  /** A host that can show other places than the one the backend serves (the desktop: anywhere the player can). */
  outside?: {
    /** The names of the folders in `head`, a typed folder that resolve() does not know. */
    folders(head: string, cwd: string): Promise<string[]>;
    /** Shows what was typed, a folder or a file; throws with why it cannot. */
    go(typed: string, cwd: string): Promise<void>;
  };
}

export interface UploadToWorld {
  /** Loads a file into the world in front. The name is the user's: pass it as an argument, never paste it into a command. */
  loadFile?(path: string): void | Promise<void>;
  /** The world a preprocessed project is uploaded to; handed to the project plugin's results. */
  target?: UploadTarget;
}

/**
 * The jail is a policy the host supplies, not a rule of the panel. The panel never assumes a model of
 * granted roots: it uses the backend and these values.
 *  - 'os': the operating system's permissions decide (the desktop File Manager: any path the player could open in Finder).
 *  - 'roots': only folders the player granted (third-party packages).
 * The web client's jail is its virtual FileBackend and needs no policy.
 */
export interface FilesPolicy {
  mode: 'os' | 'roots';
  /** Nothing can be written, renamed, moved, duplicated, deleted or created: those controls are hidden. */
  readOnly?: boolean;
  /** Largest file the backend reads or writes, in bytes. The editor refuses larger ones. */
  maxBytes?: number;
  /** Globs the host denies (informational: the backend already leaves them out of listings and refuses them). */
  deny?: string[];
  /** Delete goes to the system's trash (needs FileBackend.trash). */
  trashOnRemove?: boolean;
}

export interface ShellCapabilities {
  /** The jail the host applies; see FilesPolicy. Absent: no restriction beyond the backend's own. */
  policy?: FilesPolicy;
  /** What the root is called in the path bar. Default "Home". */
  rootLabel?: string;
  /** A folder of the shell's own data in the root: shown like any folder, but changing it is asked about. */
  appDataDir?: string;
  /** Dot files are shown until the user says otherwise. */
  showHidden?: boolean;
  /** Files came into the root through the panel (an upload, an import): the shell may want to react. */
  wrote?(paths: string[]): void;
  /** The start of a downloaded zip's name. Default "files". */
  exportName?: string;
  /** What the system's file manager is called in "Reveal in ...". Default "the file manager". */
  revealName?: string;
  /** A path the panel lists but never reads or changes: the notice shown in its place. null: not locked. */
  locked?(path: string): string | null;

  /** A typed path bar (and Ctrl+L). Without it the path is crumbs only. */
  gotoPath?: GotoPath;
  /**
   * The label of the Go to Folder shortcut ("\u21e7\u2318G", "Ctrl+Shift+G"). Declaring it turns the shortcut on and
   * shows it in the tip of the path bar's Go to Folder button; a shell without it (a web page, where the browser
   * owns that key) has the button and Ctrl+L only. Needs gotoPath.
   */
  gotoShortcut?: string;
  /** A status icon beside rows (cloud sync). The list draws again when version() answers differently. */
  marks?: {
    subscribe(changed: () => void): () => void;
    version(): unknown;
    of(entry: FileEntry): ReactNode;
  };
  /** Up from the top of what the backend serves, where the host can show the folder above. */
  above?(): void;
  /** Finder-style keys and buttons: Back / Forward through the folders visited, parent, home (and the shortcuts help). */
  navKeys?: boolean;
  /** A menu of recent and bookmarked folders. */
  quickGoto?: QuickGoto;
  /** Other folders and drives the shell can show (the Places menu lists them); go() switches to one. */
  drives?(): Promise<{ label: string; current: boolean; go(): void }[]> | { label: string; current: boolean; go(): void }[];
  /** "Reveal in Finder / Explorer". Receives backend paths; the shell maps them to disk. */
  reveal?(path: string): void | Promise<void>;
  /** "Open with...": the system's own handler for the file. */
  openWith?(path: string): void | Promise<void>;
  /** "Copy path": the text to copy for these backend paths (a disk path, say). Without it the control is hidden. */
  copyPath?(paths: string[]): string;
  /** Delete moves to the system's trash (needs FileBackend.trash too). */
  trash?: boolean;
  /** Changes made outside the panel appear by themselves (needs FileBackend.watch too). */
  watch?: boolean;
  /** Dragging rows out of the panel into other apps. Called at drag start with the backend paths. */
  dragOutToSystem?(paths: string[], e: DragEvent): void;
  /** Zip import and export, importing a folder, and download of a file (needs FileBackend.exportZip / importZip). */
  zipImportExport?: boolean;
  /** Load a file into the world in front, and upload a preprocessed project to it. */
  uploadToWorld?: UploadToWorld;

  /** The shell's own items for the context menus, added after the panel's. */
  contextMenuItems?(selection: Selection): ContextItem[];
}

/** Nothing added: the core actions only. */
export const noCapabilities: ShellCapabilities = {};
