// Importing a folder from the user's computer: gathering the files (a <input webkitdirectory> list, a drop, or a
// directory handle), and planning what would happen before anything is written. Names are the sender's and
// untrusted: every path is checked here, and the engine checks it again.
import { joinPath, safePath, within, type FileBackend } from './backend';
import type { Gathered, Incoming } from './incoming';

export const FOLDER_LIMITS = { fileBytes: 16 << 20, totalBytes: 64 << 20, files: 2000, depth: 32 };
export const APP_DIR = '.wpmu';

/** The files of a folder input: webkitRelativePath is "chosen/sub/file", so the chosen folder's name is kept. */
export function fromFolderList(list: ArrayLike<File>): Gathered {
  const out: Gathered = { files: [], skipped: [] };
  for (const f of Array.from(list)) {
    const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    out.files.push({ path, file: f });
  }
  return out;
}

// the parts of the File System Access API that are used
export interface DirHandle {
  kind: 'directory';
  name: string;
  entries(): AsyncIterable<[string, FileHandle | DirHandle]>;
  getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<FileHandle>;
}
export interface FileHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable?(): Promise<{ write(d: BufferSource | Blob): Promise<void>; close(): Promise<void> }>;
}

export const canPickDirectory = (): boolean => typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';

/** The user picks a folder (the browser asks; this never reads anything on its own). */
export async function pickDirectory(mode: 'read' | 'readwrite'): Promise<DirHandle | null> {
  try {
    return await (window as unknown as { showDirectoryPicker(o: object): Promise<DirHandle> }).showDirectoryPicker({ mode });
  } catch {
    return null; // cancelled or refused
  }
}

/** Walks a directory handle; the folder's own name is the first segment. */
export async function fromDirectoryHandle(root: DirHandle): Promise<Gathered> {
  const out: Gathered = { files: [], skipped: [] };
  const walk = async (dir: DirHandle, prefix: string, depth: number): Promise<void> => {
    for await (const [name, h] of dir.entries()) {
      const path = `${prefix}/${name}`;
      if (depth > FOLDER_LIMITS.depth || out.files.length + out.skipped.length > FOLDER_LIMITS.files * 4) {
        out.skipped.push(path);
        continue;
      }
      try {
        if (h.kind === 'directory') await walk(h, path, depth + 1);
        else out.files.push({ path, file: await h.getFile() });
      } catch {
        out.skipped.push(path);
      }
    }
  };
  await walk(root, root.name, 1);
  return out;
}

export interface Planned extends Incoming {
  exists: boolean;
}
export interface ImportPlan {
  /** what would be written, with the final path */
  files: Planned[];
  bytes: number;
  /** final paths that already exist */
  conflicts: string[];
  /** left out, with a plain reason */
  refused: { path: string; reason: string }[];
  /** some of the files are below ~/.wpmu and need the app data question */
  appData: boolean;
}

/** Looks at everything and writes nothing. `into` is the folder the files go into ("" is home). */
export async function planFolderImport(backend: FileBackend, into: string, got: Gathered): Promise<ImportPlan> {
  const plan: ImportPlan = { files: [], bytes: 0, conflicts: [], refused: [], appData: false };
  for (const s of got.skipped) plan.refused.push({ path: s, reason: 'could not be read, or too deep' });
  const seen = new Set<string>();
  for (const f of got.files) {
    const path = joinPath(into, f.path);
    const refuse = (reason: string): void => void plan.refused.push({ path, reason });
    if (!safePath(path) || f.path.split('/').some((x) => x === '' )) refuse('the name cannot be used');
    else if (path.split('/').length > FOLDER_LIMITS.depth) refuse('too deep');
    else if (path.toLowerCase() === `${APP_DIR}/device`) refuse("this browser's identity file is never imported");
    else if (f.file.size > FOLDER_LIMITS.fileBytes) refuse(`larger than ${FOLDER_LIMITS.fileBytes >> 20} MB`);
    else if (seen.has(path)) refuse('the same name twice');
    else if (plan.files.length >= FOLDER_LIMITS.files) refuse(`more than ${FOLDER_LIMITS.files} files`);
    else if (plan.bytes + f.file.size > FOLDER_LIMITS.totalBytes) refuse(`more than ${FOLDER_LIMITS.totalBytes >> 20} MB in all`);
    else {
      seen.add(path);
      let there = null;
      try {
        there = await backend.stat(path);
      } catch {
        /* a file where a folder is needed: handled when writing */
      }
      if (there?.dir) {
        refuse('a folder with this name is there');
        continue;
      }
      plan.files.push({ path, file: f.file, exists: !!there });
      plan.bytes += f.file.size;
      if (there) plan.conflicts.push(path);
      if (within(path, APP_DIR)) plan.appData = true;
    }
  }
  return plan;
}

export interface Progress {
  done: number;
  total: number;
}

/**
 * Writes the plan. mode skip leaves existing files alone. Stops, between files, when `cancelled()` says so.
 * Returns the paths written and those that failed.
 */
export async function writePlan(
  backend: FileBackend,
  plan: ImportPlan,
  mode: 'skip' | 'overwrite',
  readBlob: (b: Blob) => Promise<Uint8Array>,
  progress: (p: Progress) => void,
  cancelled: () => boolean,
  withAppData: boolean,
): Promise<{ written: string[]; failed: string[]; stopped: boolean }> {
  const todo = plan.files.filter((f) => (mode === 'overwrite' || !f.exists) && (withAppData || !within(f.path, APP_DIR)));
  const written: string[] = [];
  const failed: string[] = [];
  let stopped = false;
  for (const [i, f] of todo.entries()) {
    if (cancelled()) {
      stopped = true;
      break;
    }
    progress({ done: i, total: todo.length });
    try {
      const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '';
      if (dir) await backend.mkdir(dir);
      await backend.write(f.path, await readBlob(f.file));
      written.push(f.path);
    } catch {
      failed.push(f.path);
    }
  }
  progress({ done: written.length + failed.length, total: todo.length });
  return { written, failed, stopped };
}
