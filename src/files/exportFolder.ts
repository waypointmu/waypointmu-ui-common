// Saving files from the Workbench into a folder on the user's computer (File System Access API), only into a
// folder the user picked, and never over an existing file without being asked.
import { baseName, parentOf, safePath, type FileBackend } from './backend';
import { FOLDER_LIMITS, type DirHandle } from './importFolder';

export interface OutFile {
  /** path relative to the picked folder */
  path: string;
  data: Uint8Array;
}

/** The files below the given paths (folders walked), paths relative to each one's parent. The identity file stays. */
export async function gather(backend: FileBackend, paths: string[]): Promise<{ files: OutFile[]; left: string[] }> {
  const files: OutFile[] = [];
  const left: string[] = [];
  let bytes = 0;
  const visit = async (path: string, base: string, depth: number): Promise<void> => {
    if (!safePath(path)) return;
    const e = await backend.stat(path);
    if (!e || e.private) return;
    if (e.dir) {
      if (depth > FOLDER_LIMITS.depth) return void left.push(path);
      for (const k of await backend.list(path)) await visit(k.path, base, depth + 1);
      return;
    }
    if (e.size > FOLDER_LIMITS.fileBytes || files.length >= FOLDER_LIMITS.files || bytes + e.size > FOLDER_LIMITS.totalBytes) return void left.push(path);
    const data = await backend.read(path);
    bytes += data.length;
    files.push({ path: base ? path.slice(base.length + 1) : path, data });
  };
  for (const p of paths) await visit(p, parentOf(p), 0);
  return { files, left };
}

const has = async (dir: DirHandle, parts: string[]): Promise<boolean> => {
  try {
    let d = dir;
    for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
    await d.getFileHandle(parts[parts.length - 1]);
    return true;
  } catch {
    return false;
  }
};

/** Relative paths that already exist in the chosen folder. */
export async function existingIn(dir: DirHandle, files: OutFile[]): Promise<string[]> {
  const out: string[] = [];
  for (const f of files) if (await has(dir, f.path.split('/'))) out.push(f.path);
  return out;
}

/** Writes the files into the folder, creating subfolders; paths in `skip` are left alone. */
export async function saveInto(dir: DirHandle, files: OutFile[], skip: Set<string>): Promise<{ written: number; failed: string[] }> {
  let written = 0;
  const failed: string[] = [];
  for (const f of files) {
    if (skip.has(f.path)) continue;
    try {
      const parts = f.path.split('/');
      if (parts.some((p) => !p || p === '.' || p === '..' || baseName(p) !== p)) throw new Error('name');
      let d = dir;
      for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
      const h = await d.getFileHandle(parts[parts.length - 1], { create: true });
      const w = await h.createWritable!();
      await w.write(f.data as BufferSource);
      await w.close();
      written++;
    } catch {
      failed.push(f.path);
    }
  }
  return { written, failed };
}
