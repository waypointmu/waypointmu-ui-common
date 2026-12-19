// SPDX-License-Identifier: GPL-3.0-or-later
//
// The file manager's one seam to storage. The panel and the editor touch files only through a
// FileBackend: no fs, fetch, OPFS or host global anywhere else in this module (a test enforces it).
// What a shell keeps behind it (the browser's OPFS home, a folder on the player's disk granted to
// the desktop app, an in-memory tree in tests) is that shell's business.
//
// Paths are relative to the backend's root, "/" separated: "tiny.world", "tf/rome.tf"; "" is the
// root itself. They never start with "/" and never hold "." or ".." segments. The panel only sends
// such paths, but an implementation must check them again (safePath) and must not follow a link out
// of the root.

export interface FileEntry {
  path: string;
  /** the last segment of path */
  name: string;
  dir: boolean;
  /** bytes; 0 for a folder */
  size: number;
  /** milliseconds since 1970, when known */
  mtime?: number;
  /** a file that is listed but never read, changed, exported or imported */
  private?: boolean;
}

/**
 * check: write nothing, only report what an import would do.
 * skip: write the files that do not exist yet; leave the others alone.
 * overwrite: write every file, replacing existing ones.
 */
export type ImportMode = 'check' | 'skip' | 'overwrite';

export interface ImportResult {
  /** files written; in check mode, the new files that would be */
  written: string[];
  /** files in the zip that already exist (in every mode) */
  conflicts: string[];
  /** zip entry names that are never written: outside the root, unusable, or a file/folder clash */
  rejected: string[];
  /** a plain reason for some of the rejected entries, by entry name */
  reasons?: Record<string, string>;
}

/** Options of an import. appData: also restore entries under .wpmu (settings, permissions, packages). Off by default. */
export interface ImportOptions {
  appData?: boolean;
}

/** A change a backend saw on its own (a file watcher). */
export interface WatchEvent {
  kind: 'create' | 'change' | 'remove' | 'rename' | 'overflow';
  /** the path that changed; for 'overflow' the folder to list again */
  path: string;
}

/** One item in a backend's trash. */
export interface TrashItem {
  /** the backend's own id for it: what restore and purge take */
  id: string;
  /** the name it had */
  name: string;
  /** where it was, as a backend path ("" when the backend cannot say) */
  from: string;
  /** milliseconds since 1970 */
  deletedAt: number;
  size: number;
  dir?: boolean;
  /** its record is lost: it can only be restored to a place the user names */
  orphan?: boolean;
}

/**
 * A trash the backend keeps itself (the desktop's virtual trash, for systems with no usable one). A
 * backend that has one sets FileBackend.trashBin; the panel then shows a Trash view and Delete moves there.
 */
export interface TrashBin {
  list(): Promise<TrashItem[]>;
  /**
   * Puts it back where it was. `asCopy`: under a new name, because the original name is taken now.
   * `to`: a backend path to restore to instead (an orphan has no original place, so it needs one).
   */
  restore(id: string, opts?: { asCopy?: boolean; to?: string }): Promise<void>;
  /** Deletes it for good. */
  purge(id: string): Promise<void>;
  /** Deletes everything for good, or only what has been there longer than that many days. */
  empty(olderThanDays?: number): Promise<void>;
}

export interface FileBackend {
  /** The direct children of a folder. */
  list(dir: string): Promise<FileEntry[]>;
  /** null when there is nothing at path. */
  stat(path: string): Promise<FileEntry | null>;
  read(path: string): Promise<Uint8Array>;
  /** Creates or replaces a file. The parent folder must exist. */
  write(path: string, data: Uint8Array): Promise<void>;
  /** Creates a folder and any missing parents. An existing folder is not an error; a file there is. */
  mkdir(path: string): Promise<void>;
  /** Renames or moves a file or folder. Fails if `to` exists or is inside `from`. */
  rename(from: string, to: string): Promise<void>;
  /** Removes a file, or a folder with everything in it. */
  remove(path: string): Promise<void>;

  // ---- optional capabilities: the panel offers them only when the shell says so (ShellCapabilities)
  // and the backend has the method.

  /** The whole root as a zip, or only `paths` (files and folders, each with what is in it), entry names relative to the root. */
  exportZip?(paths?: string[]): Promise<Uint8Array>;
  importZip?(zip: Uint8Array, mode: ImportMode, opts?: ImportOptions): Promise<ImportResult>;
  /**
   * Moves to the trash instead of deleting for good: the system's (which the panel cannot list or restore
   * from) or the backend's own (see trashBin).
   */
  trash?(path: string): Promise<void>;
  /** The backend's own trash: when present the panel shows a Trash view, and Delete moves there. */
  trashBin?: TrashBin;
  /** Reports changes made outside the panel. Returns what stops the watching. */
  watch?(dir: string, on: (e: WatchEvent) => void): () => void;
}

const MAX_NAME_BYTES = 255;

/** One path segment: no separators, no control characters, not "." or "..". */
export function safeName(name: string): boolean {
  return (
    name !== '' &&
    name !== '.' &&
    name !== '..' &&
    // eslint-disable-next-line no-control-regex
    !/[/\\\u0000-\u001f\u007f]/.test(name) &&
    new TextEncoder().encode(name).length <= MAX_NAME_BYTES
  );
}

/** True for a path below the root ("" is the root itself and is not accepted here). */
export function safePath(path: string): boolean {
  return path !== '' && path.split('/').every(safeName);
}

export const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
export const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));
export const joinPath = (dir: string, name: string): string => (dir ? `${dir}/${name}` : name);
/** path is dir itself or somewhere inside it. */
export const within = (path: string, dir: string): boolean => path === dir || path.startsWith(dir + '/');

/** A name as shown: characters that could disguise it (bidi overrides, zero width) become U+FFFD. */
export const shown = (s: string): string =>
  // eslint-disable-next-line no-control-regex
  s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '\ufffd');
