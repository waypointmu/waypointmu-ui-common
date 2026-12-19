// The kinds of file the editor knows. A new kind is a new entry here: the panel and the editor know
// only this interface. Highlighters and format actions are loaded the first time a file needs them, so
// this module must not import CodeMirror (types only). File contents are only ever read as text.
import type { Extension } from '@codemirror/state';
import { filesExtensions, type LanguageContext } from './extensions';

export interface FormatAction {
  id: string;
  label: string;
  /** The new text, and something to tell the user. Throws (or rejects), with the text left alone, if it cannot. */
  run(text: string): { text: string; note?: string } | Promise<{ text: string; note?: string }>;
}

export interface FileType {
  id: string;
  name: string;
  /** lower case, without the dot */
  extensions: string[];
  /** whole file names, lower case */
  fileNames?: string[];
  /** highlighting and indent rules; left out: plain text */
  load?(ctx?: LanguageContext): Promise<Extension>;
  /** fold by indentation */
  fold?: boolean;
  /** bracket checking and marking of the MUSH editor instead of the general bracket matching */
  mush?: boolean;
  /** format actions; an empty list when the capability is not there */
  formats?(): Promise<FormatAction[]>;
}

/** The stream modes of this folder and of @codemirror/legacy-modes, as a highlighter. */
const stream = async (mode: (m: typeof import('./modes')) => Promise<unknown>): Promise<Extension> => {
  const m = await import('./modes');
  return m.highlight((await mode(m)) as Parameters<typeof m.highlight>[0]);
};

// ---- JSON

/**
 * Re-spaces JSON without rewriting any of its values: JSON.parse only says whether it is JSON (writing
 * the parsed value back would round big numbers and drop repeated keys). `indent` 0 is compact.
 */
export function respaceJson(source: string, indent: number): string {
  const bom = source.startsWith('﻿') ? '﻿' : '';
  const body = source.slice(bom.length);
  try {
    JSON.parse(body);
  } catch (e) {
    throw new Error(`Not changed: this is not valid JSON. ${e instanceof Error ? e.message : ''}`.trim());
  }
  const tokens = body.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? [];
  if (!indent) return bom + tokens.join('') + (body.endsWith('\n') ? '\n' : '');
  let out = '';
  let depth = 0;
  const line = (): string => '\n' + ' '.repeat(indent * depth);
  tokens.forEach((t, i) => {
    if (t === '{' || t === '[') {
      out += t;
      depth++;
      if (tokens[i + 1] !== '}' && tokens[i + 1] !== ']') out += line();
    } else if (t === '}' || t === ']') {
      depth--;
      if (tokens[i - 1] !== '{' && tokens[i - 1] !== '[') out += line();
      out += t;
    } else if (t === ',') out += t + line();
    else if (t === ':') out += ': ';
    else out += t;
  });
  return bom + out + (body.endsWith('\n') ? '\n' : '');
}

const jsonActions: FormatAction[] = [
  { id: 'format', label: 'Format', run: (t) => ({ text: respaceJson(t, 2) }) },
  { id: 'compact', label: 'Compact', run: (t) => ({ text: respaceJson(t, 0) }) },
];

// ---- the registry

export const FILE_TYPES: FileType[] = [
  { id: 'text', name: 'Plain text', extensions: ['txt', 'md', 'log'] },
  {
    id: 'mush',
    name: 'MUSH',
    extensions: ['mush', 'minc'],
    fold: true,
    mush: true,
    load: async (ctx) => (await filesExtensions().mushLanguage?.(ctx)) ?? [],
  },
  {
    // highlighting only: TF text is never reformatted or preprocessed here
    id: 'tf',
    name: 'TinyFugue',
    extensions: ['tf', 'tfrc', 'world'],
    fileNames: ['tfrc'],
    load: () => stream(async (m) => m.tf),
  },
  {
    id: 'javascript',
    name: 'JavaScript',
    extensions: ['js', 'mjs', 'cjs'],
    fold: true,
    load: () => stream(async () => (await import('@codemirror/legacy-modes/mode/javascript')).javascript),
  },
  {
    id: 'json',
    name: 'JSON',
    extensions: ['json'],
    fold: true,
    load: () => stream(async () => (await import('@codemirror/legacy-modes/mode/javascript')).json),
    formats: async () => jsonActions,
  },
  {
    id: 'lua',
    name: 'Lua',
    extensions: ['lua'],
    fold: true,
    load: () => stream(async () => (await import('@codemirror/legacy-modes/mode/lua')).lua),
  },
  {
    id: 'shell',
    name: 'Shell',
    extensions: ['sh', 'bash', 'zsh'],
    fold: true,
    load: () => stream(async () => (await import('@codemirror/legacy-modes/mode/shell')).shell),
  },
  {
    id: 'xml',
    name: 'XML',
    extensions: ['xml', 'svg', 'html', 'htm'],
    fold: true,
    load: () => stream(async () => (await import('@codemirror/legacy-modes/mode/xml')).xml),
  },
  {
    id: 'yaml',
    name: 'YAML',
    extensions: ['yaml', 'yml'],
    fold: true,
    load: () => stream(async () => (await import('@codemirror/legacy-modes/mode/yaml')).yaml),
  },
  {
    id: 'toml',
    name: 'TOML',
    extensions: ['toml'],
    load: () => stream(async () => (await import('@codemirror/legacy-modes/mode/toml')).toml),
  },
  { id: 'lpc', name: 'LPC', extensions: ['lpc', 'c', 'h'], fold: true, load: () => stream(async (m) => m.lpc) },
  { id: 'moo', name: 'MOO', extensions: ['moo'], fold: true, load: () => stream(async (m) => m.moo) },
];

/** The type's own format actions and those the shell registered for it (extensions.ts). */
export async function formatsFor(id: string): Promise<FormatAction[]> {
  const own = (await fileType(id).formats?.()) ?? [];
  const more = (await filesExtensions().formats?.(id).catch(() => [])) ?? [];
  return [...own, ...more];
}

export const fileType = (id: string): FileType => FILE_TYPES.find((t) => t.id === id) ?? FILE_TYPES[0];

/** The name says what the file is: a known extension or file name (a plain .txt counts). */
export function hasKnownType(path: string): boolean {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
  return FILE_TYPES.some((t) => t.fileNames?.includes(name) || (ext !== '' && t.extensions.includes(ext)));
}

export function typeForPath(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
  return (FILE_TYPES.find((t) => t.fileNames?.includes(name) || (ext !== '' && t.extensions.includes(ext))) ?? FILE_TYPES[0])
    .id;
}

// ---- the user's choice of type, remembered per file

const KEY = 'waypointmu.files.types';
const KEEP = 500;

function choices(): Map<string, string> {
  try {
    return new Map(JSON.parse(localStorage.getItem(KEY) ?? '[]') as [string, string][]);
  } catch {
    return new Map();
  }
}

export function rememberedType(path: string): string {
  const id = choices().get(path);
  return id && FILE_TYPES.some((t) => t.id === id) ? id : typeForPath(path);
}

/** Changes the stored choices; storage that is full or forbidden only means they are not remembered. */
function store(change: (c: Map<string, string>) => void): void {
  const c = choices();
  change(c);
  try {
    localStorage.setItem(KEY, JSON.stringify([...c].slice(-KEEP)));
  } catch {
    /* not remembered */
  }
}

export const rememberType = (path: string, id: string): void =>
  store((c) => {
    c.delete(path);
    if (id !== typeForPath(path)) c.set(path, id);
  });

/** A file or folder was renamed, or (`to` null) removed. */
export const moveTypes = (from: string, to: string | null): void =>
  store((c) => {
    for (const [path, id] of [...c]) {
      if (path !== from && !path.startsWith(from + '/')) continue;
      c.delete(path);
      if (to !== null) c.set(to + path.slice(from.length), id);
    }
  });
