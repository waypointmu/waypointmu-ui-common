// Files coming in (a drop, an upload, a zip, a folder) under names that are already taken.
import { type FileBackend, type FileEntry, baseName, joinPath, parentOf } from './backend';

export type ClashChoice = 'replace' | 'both' | 'skip';
export type Decision = ClashChoice | `${ClashChoice}-all`;

/** Asks about each path in turn until an "-all" answer settles the rest. null: cancelled. */
export async function decideClashes(paths: string[], ask: (path: string, left: number) => Promise<Decision | null>): Promise<Map<string, ClashChoice> | null> {
  const out = new Map<string, ClashChoice>();
  let all: ClashChoice | null = null;
  for (const [i, path] of paths.entries()) {
    if (!all) {
      const a = await ask(path, paths.length - i);
      if (!a) return null;
      if (a.endsWith('-all')) all = a.slice(0, -4) as ClashChoice;
      else {
        out.set(path, a as ClashChoice);
        continue;
      }
    }
    out.set(path, all);
  }
  return out;
}

/** "notes 2.txt", or the first such name nothing has. */
export async function freeName(fs: FileBackend, path: string): Promise<string> {
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let n = 2; n < 1000; n++) {
    const to = joinPath(parentOf(path), `${stem} ${n}${ext}`);
    if (!(await fs.stat(to))) return to;
  }
  throw new Error(`There is no free name for ${path}.`);
}

/** An entry beside `path` whose name differs from it only in case. */
export async function caseTwin(fs: FileBackend, path: string): Promise<FileEntry | null> {
  const name = baseName(path).toLowerCase();
  try {
    return (await fs.list(parentOf(path))).find((e) => e.name.toLowerCase() === name) ?? null;
  } catch {
    return null; // the folder is new
  }
}

/**
 * Runs an import that can only skip or overwrite as a whole, with a choice per taken name: what is
 * to be kept both ways is copied aside first, and what is to be skipped is put back afterwards.
 */
export async function importWithClashes<T>(fs: FileBackend, how: ReadonlyMap<string, ClashChoice>, run: () => Promise<T>): Promise<T> {
  const taken = [...how.values()].some((c) => c !== 'skip');
  const back: [string, Uint8Array][] = [];
  for (const [path, choice] of how) {
    if (choice === 'both') await fs.write(await freeName(fs, path), await fs.read(path));
    else if (choice === 'skip' && taken) back.push([path, await fs.read(path)]);
  }
  try {
    return await run();
  } finally {
    for (const [path, data] of back) await fs.write(path, data);
  }
}
