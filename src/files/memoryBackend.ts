// SPDX-License-Identifier: GPL-3.0-or-later
// A FileBackend held in memory, for tests and for trying the panel without a shell behind it. Its "zip" is
// NOT a real zip: it is a JSON list of entries, good only for round trips through this class.
import {
  baseName,
  joinPath,
  parentOf,
  safePath,
  within,
  type FileBackend,
  type FileEntry,
  type ImportMode,
  type ImportOptions,
  type ImportResult,
  type TrashBin,
  type TrashItem,
  type WatchEvent,
} from './backend';

interface Node {
  dir: boolean;
  data: Uint8Array;
  mtime: number;
}

/** The fake zip's content: [entry name, text]. */
export const fakeZip = (entries: [string, string][]): Uint8Array => new TextEncoder().encode(JSON.stringify(entries));

export class MemoryBackend implements FileBackend {
  private nodes = new Map<string, Node>();
  /** paths that are listed but never read, exported or imported (what FileEntry.private means) */
  private locked: Set<string>;
  /** the calls made, in order: "list a", "write a/b"... for tests of what the panel did */
  readonly calls: string[] = [];
  /** the folder that holds app data, if the test wants the app-data rules (restoring it needs an opt-in) */
  readonly appDir: string;

  constructor(files: Record<string, string | Uint8Array> = {}, opts: { privatePaths?: string[]; appDir?: string } = {}) {
    this.locked = new Set((opts.privatePaths ?? []).map((p) => p.toLowerCase()));
    this.appDir = opts.appDir ?? '';
    for (const [path, content] of Object.entries(files)) {
      this.check(path);
      this.makeDirs(parentOf(path));
      this.put(path, typeof content === 'string' ? new TextEncoder().encode(content) : content);
    }
  }

  private check(path: string): void {
    if (!safePath(path)) throw new Error(`not a path in your home folder: ${path}`);
  }
  private put(path: string, data: Uint8Array): void {
    this.nodes.set(path, { dir: false, data: data.slice(), mtime: Date.now() });
  }
  private need(path: string): Node {
    this.check(path);
    const n = this.nodes.get(path);
    if (!n) throw new Error(`no such file: ${path}`);
    return n;
  }
  private isDir(path: string): boolean {
    return path === '' || this.nodes.get(path)?.dir === true;
  }
  private makeDirs(path: string): void {
    if (!path) return;
    this.check(path);
    const parts = path.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const p = parts.slice(0, i).join('/');
      const n = this.nodes.get(p);
      if (n && !n.dir) throw new Error(`a file is in the way: ${p}`);
      if (!n) this.nodes.set(p, { dir: true, data: new Uint8Array(), mtime: Date.now() });
    }
  }
  private entry(path: string, n: Node): FileEntry {
    return { path, name: baseName(path), dir: n.dir, size: n.data.length, mtime: n.mtime, ...(this.locked.has(path.toLowerCase()) ? { private: true } : {}) };
  }

  async list(dir: string): Promise<FileEntry[]> {
    if (dir) this.check(dir);
    if (!this.isDir(dir)) throw new Error(`no such folder: ${dir}`);
    return [...this.nodes].filter(([p]) => parentOf(p) === dir).map(([p, n]) => this.entry(p, n));
  }
  async stat(path: string): Promise<FileEntry | null> {
    this.check(path);
    const n = this.nodes.get(path);
    return n ? this.entry(path, n) : null;
  }
  async read(path: string): Promise<Uint8Array> {
    this.calls.push(`read ${path}`);
    if (this.locked.has(path.toLowerCase())) throw new Error('this file is private: it cannot be read, changed, exported or imported');
    const n = this.need(path);
    if (n.dir) throw new Error(`is a folder: ${path}`);
    return n.data.slice();
  }
  async write(path: string, data: Uint8Array): Promise<void> {
    this.check(path);
    if (!this.isDir(parentOf(path))) throw new Error(`no such folder: ${parentOf(path)}`);
    if (this.nodes.get(path)?.dir) throw new Error(`is a folder: ${path}`);
    this.put(path, data);
  }
  async mkdir(path: string): Promise<void> {
    this.check(path);
    this.makeDirs(path);
  }
  async rename(from: string, to: string): Promise<void> {
    this.need(from);
    this.check(to);
    if (this.nodes.has(to)) throw new Error(`already there: ${to}`);
    if (within(to, from)) throw new Error('a folder cannot be moved into itself');
    if (!this.isDir(parentOf(to))) throw new Error(`no such folder: ${parentOf(to)}`);
    for (const [p, n] of [...this.nodes]) {
      if (!within(p, from)) continue;
      this.nodes.delete(p);
      this.nodes.set(to + p.slice(from.length), n);
    }
  }
  async remove(path: string): Promise<void> {
    this.need(path);
    for (const p of [...this.nodes.keys()]) if (within(p, path)) this.nodes.delete(p);
  }
  /** Optional capabilities, switched on by tests: see FileBackend. */
  trashed: string[] = [];
  trash?: (path: string) => Promise<void>;
  watch?: (dir: string, on: (e: WatchEvent) => void) => () => void;
  private watchers = new Set<(e: WatchEvent) => void>();
  /** Makes trash() and watch() exist, as a shell's backend that has them would. */
  withTrashAndWatch(): this {
    this.trash = async (path) => {
      await this.remove(path);
      this.trashed.push(path);
    };
    this.watch = (_dir, on) => {
      this.watchers.add(on);
      return () => void this.watchers.delete(on);
    };
    return this;
  }
  trashBin?: TrashBin;
  /** Gives it a trash of its own (a "virtual trash"): trash() moves into it, and the bin lists, restores, purges and empties. */
  withTrashBin(): this {
    const held = new Map<string, { item: TrashItem; nodes: [string, Node][] }>();
    let n = 0;
    this.trash = async (path) => {
      const e = this.need(path);
      const nodes = [...this.nodes].filter(([p]) => within(p, path));
      const id = `t${++n}`;
      held.set(id, { item: { id, name: baseName(path), from: path, deletedAt: Date.now() + n, size: e.data.length, dir: e.dir }, nodes });
      await this.remove(path);
      this.trashed.push(path);
    };
    this.trashBin = {
      list: async () => [...held.values()].map((h) => h.item),
      restore: async (id, opts) => {
        const h = held.get(id);
        if (!h) throw new Error('not in the trash');
        let to = h.item.from;
        if (this.nodes.has(to) && !opts?.asCopy) throw new Error(`already there: ${to}`);
        if (this.nodes.has(to)) {
          const dot = to.lastIndexOf('.') > to.lastIndexOf('/') ? to.lastIndexOf('.') : to.length;
          to = `${to.slice(0, dot)} (restored)${to.slice(dot)}`;
        }
        this.makeDirs(parentOf(to));
        for (const [p, node] of h.nodes) this.nodes.set(to + p.slice(h.item.from.length), node);
        held.delete(id);
      },
      purge: async (id) => void held.delete(id),
      empty: async () => held.clear(),
    };
    return this;
  }
  /** What a file watcher would report: the change is made and the watchers told. */
  async changeOutside(path: string, text: string): Promise<void> {
    this.makeDirs(parentOf(path));
    this.put(path, new TextEncoder().encode(text));
    for (const w of this.watchers) w({ kind: 'change', path });
  }
  async exportZip(paths?: string[]): Promise<Uint8Array> {
    const d = new TextDecoder();
    for (const p of paths ?? []) {
      this.check(p);
      if (!this.nodes.has(p)) throw new Error(`${p} is not there`);
    }
    return fakeZip(
      [...this.nodes]
        .filter(([p, n]) => !n.dir && !this.locked.has(p.toLowerCase()) && (!paths?.length || paths.some((q) => within(p, q))))
        .map(([p, n]) => [p, d.decode(n.data)]),
    );
  }
  async importZip(zip: Uint8Array, mode: ImportMode, opts?: ImportOptions): Promise<ImportResult> {
    let entries: [string, string][];
    try {
      entries = JSON.parse(new TextDecoder().decode(zip)) as [string, string][];
      if (!Array.isArray(entries)) throw new Error();
    } catch {
      throw new Error('not a zip file');
    }
    const out: ImportResult = { written: [], conflicts: [], rejected: [], reasons: {} };
    for (const [name, text] of entries) {
      const blocked = (): boolean => {
        const parts = name.split('/');
        return parts.slice(0, -1).some((_, i) => {
          const n = this.nodes.get(parts.slice(0, i + 1).reduce(joinPath, ''));
          return n !== undefined && !n.dir;
        });
      };
      if (this.locked.has(name.toLowerCase())) {
        out.rejected.push(name);
        out.reasons![name] = 'a private file is never imported';
        continue;
      }
      if (this.appDir && name.split('/')[0].toLowerCase() === this.appDir && (!opts?.appData || !name.startsWith(`${this.appDir}/`))) {
        out.rejected.push(name);
        out.reasons![name] = 'app data is only restored when you choose to';
        continue;
      }
      if (!safePath(name) || this.nodes.get(name)?.dir || blocked()) {
        out.rejected.push(name);
        continue;
      }
      const exists = this.nodes.has(name);
      if (exists) out.conflicts.push(name);
      if (exists && mode !== 'overwrite') continue;
      out.written.push(name);
      if (mode === 'check') continue;
      this.makeDirs(parentOf(name));
      this.put(name, new TextEncoder().encode(text));
    }
    return out;
  }
}
