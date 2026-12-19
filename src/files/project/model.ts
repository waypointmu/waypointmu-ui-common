// The project of a main file: what it includes, what is wrong with that, and what the preprocessor
// makes of it. Every path here is relative to the user's home, as FileBackend's are.
//
// Files are untrusted. They are read only through ReadFile, only inside home, and outside the main
// file's folder only after the user said so. Nothing from a file is evaluated here; the parser's own
// expression evaluator is the only thing that looks at #if.
import { safePath, within, parentOf } from '../backend';
import type { ParseOptions, ParseResult } from './types';
import type { ProjectEngine } from './plugin';

/** undefined: there is no such (readable) file. Unsaved editor text should win over the stored file. */
export type ReadFile = (path: string) => Promise<string | undefined>;

/** The root as the preprocessor sees it: the absolute paths it works with start here. A virtual prefix, never a real path. */
export const HOME = '/home/waypoint';
export const MAX_FILE_CHARS = 1_000_000;
const MAX_FILES = 300;
/** a file that includes itself twice would otherwise run practically for ever */
const MAX_READS = 3000;
const MAX_ROUNDS = 40;

export type NodeState = 'ok' | 'missing' | 'needs-ok' | 'outside' | 'cycle' | 'off' | 'ambiguous';

export interface IncludeNode {
  /** the name as the directive writes it (the main file: its path) */
  name: string;
  /** the file read; for missing and needs-ok, the file that would be; undefined for 'outside' and 'off' */
  path?: string;
  /** the #include line; absent for the main file */
  from?: { file: string; line: number };
  state: NodeState;
  /** this file was already included further up the list; its children are shown there */
  repeated?: boolean;
  children: IncludeNode[];
}

export interface OutlineItem {
  kind: 'attr' | 'define';
  name: string;
  /** what an &ATTR is set on */
  object?: string;
  file: string;
  line: number;
  /** in a block the preprocessor leaves out */
  off: boolean;
}

export interface ProjectModel {
  main: string;
  tree: IncludeNode;
  result: ParseResult;
  /** per file: the lines (1-based) in switched-off blocks, for greying */
  offLines: Record<string, number[]>;
  /** why the run is incomplete, if it is */
  problems: string[];
}

export interface AnalyzeInput {
  main: string;
  readFile: ReadFile;
  homeDir?: string;
  /** files outside the main file's folder the user has allowed */
  allowed?: ReadonlySet<string>;
  /** a missing include (the path it was looked for) read from another file the user chose */
  pointers?: Record<string, string>;
  options?: Partial<ParseOptions>;
}

/** "a/./b/../c" made plain; always absolute. */
function normalize(p: string): string {
  const out: string[] = [];
  for (const s of p.split('/')) {
    if (s === '..') out.pop();
    else if (s !== '' && s !== '.') out.push(s);
  }
  return '/' + out.join('/');
}

/** The home-relative path of an absolute one, or null when it is not a usable file inside home. */
export function homeRelative(abs: string, homeDir: string = HOME): string | null {
  const n = normalize(abs);
  const root = normalize(homeDir);
  if (!n.startsWith(root + '/')) return null;
  const rel = n.slice(root.length + 1);
  return safePath(rel) ? rel : null;
}

/** Inside the main file's folder (a main file at the top of home: all of home). */
export const insideProject = (path: string, main: string): boolean => parentOf(main) === '' || within(path, parentOf(main));

const DIRECTIVE = /^[ \t]*#[ \t]*([A-Za-z0-9_]+)\b[ \t]*(.*?)\r?$/;

/** The lines of each file that conditions leave out. */
function offBlocks(file: string, text: string, conds: NonNullable<ParseResult['trace']>['conds']): number[] {
  const taken = new Map<number, boolean>();
  for (const c of conds) if (c.file === file) taken.set(c.line, taken.get(c.line) === true || c.taken === true);
  const stack: { parent: boolean; done: boolean }[] = [];
  let on = true;
  const off: number[] = [];
  text.split('\n').forEach((l, i) => {
    const kw = DIRECTIVE.exec(l)?.[1];
    if (kw === 'if' || kw === 'ifdef' || kw === 'ifndef') {
      const t = taken.get(i + 1) === true;
      stack.push({ parent: on, done: t });
      on = on && t;
    } else if ((kw === 'elif' || kw === 'else') && stack.length) {
      const top = stack[stack.length - 1];
      const t = !top.done && (kw === 'else' || taken.get(i + 1) === true);
      top.done = top.done || t;
      on = top.parent && t;
    } else if (kw === 'endif' && stack.length) on = stack.pop()!.parent;
    else if (!on) off.push(i + 1);
  });
  return off;
}

export function outlineOf(model: ProjectModel, file: string): OutlineItem[] {
  const text = model.result.trace?.sources[file];
  if (text === undefined) return [];
  const off = new Set(model.offLines[file]);
  const out: OutlineItem[] = [];
  text.split('\n').forEach((l, i) => {
    const attr = /^&([^\s=]+)\s+([^=]*)=/.exec(l);
    if (attr) out.push({ kind: 'attr', name: attr[1], object: attr[2].trim(), file, line: i + 1, off: off.has(i + 1) });
    const d = DIRECTIVE.exec(l);
    const name = d?.[1] === 'define' ? /^[A-Za-z_][A-Za-z0-9_]*/.exec(d[2])?.[0] : undefined;
    if (name) out.push({ kind: 'define', name, file, line: i + 1, off: off.has(i + 1) });
  });
  return out;
}

class TooMuch extends Error {}

export async function analyzeProject(engine: ProjectEngine, input: AnalyzeInput): Promise<ProjectModel> {
  const { main, readFile, homeDir = HOME, allowed = new Set<string>(), pointers = {}, options = {} } = input;
  const root = normalize(homeDir);
  const abs = (rel: string): string => `${root}/${rel}`;
  const mainText = safePath(main) ? await readFile(main) : undefined;
  if (mainText === undefined) throw new Error(`cannot read ${main}`);

  const texts = new Map<string, string | undefined>(); // by home-relative path of the file really read
  const problems: string[] = [];
  const wanted = new Set<string>();
  const real = (rel: string): string => (Object.prototype.hasOwnProperty.call(pointers, rel) ? pointers[rel] : rel);
  const mayRead = (rel: string): boolean => insideProject(rel, main) || allowed.has(rel) || Object.prototype.hasOwnProperty.call(pointers, rel);
  // include paths are looked at from the main file's folder; "~" is home
  const includePaths = (options.includePaths ?? []).map((p) =>
    p === '~' || p.startsWith('~/') ? root + p.slice(1) : p.startsWith('/') ? p : parentOf(abs(main)) + '/' + p,
  );

  let reads = 0;
  const lookup = (path: string): string | undefined => {
    if (++reads > MAX_READS) throw new TooMuch();
    const rel = homeRelative(path, root);
    if (rel === null || !mayRead(rel)) return undefined;
    const file = real(rel);
    if (file === main) return mainText;
    if (!texts.has(file)) wanted.add(file);
    return texts.get(file);
  };

  const run = (read: (p: string) => string | undefined): ParseResult =>
    engine.parse(mainText, { ...options, includePaths, file: abs(main), readFile: read, trace: true });
  let result: ParseResult | undefined;
  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      reads = 0;
      wanted.clear();
      result = run(lookup);
      if (wanted.size === 0) break;
      for (const file of wanted) {
        if (texts.size >= MAX_FILES) {
          problems.push(`more than ${MAX_FILES} included files: the rest were not read`);
          texts.set(file, undefined);
          continue;
        }
        let t = await readFile(file).catch(() => undefined);
        if (t !== undefined && t.length > MAX_FILE_CHARS) {
          problems.push(`${file} is too large and was not read`);
          t = undefined;
        }
        texts.set(file, t);
      }
    }
  } catch (e) {
    // TooMuch, or the parser ran out of stack or memory on a hostile file
    problems.push(e instanceof TooMuch ? 'the includes go round in circles too often: preprocessing stopped' : `preprocessing failed: ${e instanceof Error ? e.message : String(e)}`);
    result = undefined;
  }
  // nothing usable: show the main file alone, with its includes unread
  if (!result) result = run(() => undefined);

  // every file name the run reports, back to a home-relative path
  const rel = (p: string): string => {
    const r = homeRelative(p, root);
    return r === null ? p : real(r);
  };
  const at = <T extends { file: string; includedFrom: { file: string; line: number }[] }>(x: T): T => ({
    ...x,
    file: rel(x.file),
    includedFrom: x.includedFrom.map((s) => ({ ...s, file: rel(s.file) })),
  });
  const trace = result.trace!;
  const mapped: ParseResult = {
    ...result,
    commands: result.commands.map((c) => ({ ...c, origin: at(c.origin) })),
    diagnostics: result.diagnostics.map(at),
    trace: {
      defines: trace.defines.map(at),
      undefs: trace.undefs.map(at),
      conds: trace.conds.map(at),
      uses: trace.uses.map(at),
      sources: Object.fromEntries(Object.entries(trace.sources).map(([k, v]) => [rel(k), v])),
    },
  };
  const sources = mapped.trace!.sources;
  sources[main] = mainText;
  const offLines = Object.fromEntries(Object.entries(sources).map(([f, t]) => [f, offBlocks(f, t, mapped.trace!.conds)]));

  // ---- the tree
  const uses = new Map<string, Map<number, ParseResult['includes'][number]>>();
  for (const u of result.includes) {
    const f = rel(u.from.file);
    let m = uses.get(f);
    if (!m) uses.set(f, (m = new Map()));
    if (!m.has(u.from.line)) m.set(u.from.line, u);
  }
  const listed = new Set<string>([main]);
  const children = (file: string, above: string[]): IncludeNode[] => {
    const text = sources[file];
    if (text === undefined) return [];
    const out: IncludeNode[] = [];
    const off = new Set(offLines[file]);
    let comment = false;
    text.split('\n').forEach((l, i) => {
      const line = i + 1;
      const from = { file, line };
      const u = uses.get(file)?.get(line);
      const d = DIRECTIVE.exec(l);
      const written = d?.[1] === 'include' ? /^["<]([^">]*)[">]/.exec(d[2])?.[1] ?? d[2] : undefined;
      if (comment) comment = !l.includes('@@/');
      else if (l.includes('/@@') && l.indexOf('@@/', l.lastIndexOf('/@@')) < 0) comment = true;
      if (!u) {
        if (written !== undefined && off.has(line)) out.push({ name: written, from, state: 'off', children: [] });
        return;
      }
      const node: IncludeNode = { name: u.name, from, state: 'ok', children: [] };
      if (u.resolved !== undefined) {
        const path = rel(u.resolved);
        node.path = path;
        if (above.includes(path) || path === file) node.state = 'cycle';
        else if (listed.has(path)) node.repeated = true;
        else {
          listed.add(path);
          node.children = children(path, [...above, file]);
        }
      } else if (u.ambiguous) node.state = 'ambiguous';
      else {
        const dirs = [...(u.name.startsWith('<') ? [] : [parentOf(abs(file))]), ...includePaths];
        const found = dirs.map((dir) => homeRelative(`${dir}/${u.name}`, root));
        const blocked = found.find((p) => p !== null && !mayRead(p));
        const first = blocked ?? found.find((p) => p !== null);
        node.state = blocked ? 'needs-ok' : first ? 'missing' : 'outside';
        if (first) node.path = first;
      }
      out.push(node);
    });
    return out;
  };
  const tree: IncludeNode = { name: main, path: main, state: 'ok', children: children(main, []) };
  return { main, tree, result: mapped, offLines, problems };
}
