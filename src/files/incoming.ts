// Files coming in by drag and drop or the upload button. Names are the sender's and untrusted: an
// entry whose path is not a plain relative path is left out.
import { safePath } from './backend';

export interface Incoming {
  /** relative to the folder it is dropped into */
  path: string;
  file: Blob;
}
export interface Gathered {
  files: Incoming[];
  /** names left out: unusable, too big, or past the count limit */
  skipped: string[];
}

export const LIMITS = { fileBytes: 16 << 20, files: 2000, depth: 16 };

// The parts of the File and Directory Entries API used here (webkitGetAsEntry).
interface Entry {
  name: string;
  isFile: boolean;
  isDirectory: boolean;
  file?(ok: (f: File) => void, fail: (e: unknown) => void): void;
  createReader?(): { readEntries(ok: (e: Entry[]) => void, fail: (e: unknown) => void): void };
}

function add(into: Gathered, path: string, file: Blob): void {
  if (!safePath(path) || file.size > LIMITS.fileBytes || into.files.length >= LIMITS.files) into.skipped.push(path);
  else into.files.push({ path, file });
}

async function walk(entry: Entry, prefix: string, depth: number, into: Gathered): Promise<void> {
  const path = prefix + entry.name;
  // entry.name is one segment; anything else ("a/../b") is refused before it is joined further
  if (!safePath(entry.name) || entry.name.includes('/') || depth > LIMITS.depth || into.files.length >= LIMITS.files) {
    into.skipped.push(path);
    return;
  }
  try {
    if (entry.isFile && entry.file) {
      add(into, path, await new Promise<File>((ok, fail) => entry.file!(ok, fail)));
    } else if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader();
      // readEntries gives a folder's content in batches and an empty one at the end
      for (;;) {
        const batch = await new Promise<Entry[]>((ok, fail) => reader.readEntries(ok, fail));
        if (batch.length === 0) break;
        for (const child of batch) await walk(child, path + '/', depth + 1, into);
      }
    }
  } catch {
    into.skipped.push(path);
  }
}

export function fromList(list: ArrayLike<File>): Gathered {
  const out: Gathered = { files: [], skipped: [] };
  for (const f of Array.from(list)) add(out, f.name, f);
  return out;
}

/** Must be called inside the drop event: the DataTransfer is emptied when the handler returns. */
export function fromDrop(data: DataTransfer): Promise<Gathered> {
  const entries = Array.from(data.items ?? [])
    .filter((i) => i.kind === 'file')
    .map((i) => (i as unknown as { webkitGetAsEntry?(): Entry | null }).webkitGetAsEntry?.() ?? null);
  if (entries.length === 0 || entries.some((e) => !e)) return Promise.resolve(fromList(data.files));
  return (async () => {
    const out: Gathered = { files: [], skipped: [] };
    for (const e of entries) await walk(e!, '', 0, out);
    return out;
  })();
}
