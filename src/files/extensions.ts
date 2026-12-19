// SPDX-License-Identifier: GPL-3.0-or-later
//
// The file manager's extension points for things that live outside this module. All have a no-op
// default, so the module stands alone: no object-editor, umpp or gmpp import is allowed here.
//
// TODO(gmpp / editor-common), by the owner of the editor libraries:
//   - mushLanguage: highlighting, bracket marks and the bracket checker for MUSH files. The desktop
//     shell registers its own CodeMirror extensions (components/codeeditor); the web client does too.
//   - formats: Expand / Collapse / Format of MUSH text.
//   - projects: the preprocessor (see project/plugin.ts).
//   - detectType, findings, workspace: type detection for unnamed files, the gutter's findings, and a pane
//     for project folders.
import type { Extension } from '@codemirror/state';
import type { ComponentType, ReactNode } from 'react';
import type { FileBackend } from './backend';
import type { FormatAction } from './fileTypes';
import { noProjects, type ProjectPlugin } from './project/plugin';

/** One finding about a file's text, for the editor's gutter. */
export interface Finding {
  severity: 'error' | 'warning' | 'info';
  message: string;
  /** 1-based; 0 or less: not about a line (shown on the first) */
  line: number;
}

/** What a workspace panel (a shell's extra pane for the folder being looked at) is given. */
export interface WorkspaceProps {
  backend: FileBackend;
  /** what probe() returned for this folder */
  info: unknown;
  /** the folder being looked at */
  cwd: string;
  /** the file in the editor, or null */
  openPath: string | null;
  readOnly: boolean;
  /** open a file, at a line when given */
  onOpen(path: string, line?: number): void;
  /** files were made, changed or removed behind the panel's back: list again */
  onFilesChanged(): void;
  /** the text of an open file that has unsaved changes (else undefined) */
  unsavedText(path: string): string | undefined;
}

/** A shell's pane for folders that are something more than files (a project of its kind). */
export interface WorkspaceExtension {
  /** Looks at a folder. null: it is nothing special, and no pane is shown. */
  probe(req: { cwd: string }): Promise<unknown | null>;
  /** A file name whose appearing in (or going from) the folder being looked at means: ask probe() again. */
  marker?: string;
  Panel: ComponentType<WorkspaceProps>;
}

/** What a highlighter is told about the file it is for. */
export interface LanguageContext {
  /** the file's path in the file manager's root */
  path?: string;
}

/** A place in the open file: 1-based line and column. */
export interface EditorAt {
  line: number;
  col: number;
}

/** What a workbench adds to the editor: keys, and a hover text. Called with the cursor's place. */
export interface EditorHooks {
  keys?: { key: string; run(at: EditorAt): boolean | void }[];
  hover?(at: EditorAt): Promise<string | null> | string | null;
}

/** What a workbench controller is given by the panel, on every render. */
export interface WorkbenchHost {
  backend: FileBackend;
  /** the folder being looked at */
  cwd: string;
  openPath: string | null;
  /** the file type id of the open file ("mush"...) */
  openTypeId: string;
  /** the text of the open file (the editor's, unsaved included); null when none or not text */
  openText: string | null;
  /** the text of every open file that has unsaved changes */
  unsaved: ReadonlyMap<string, string>;
  readOnly: boolean;
  /** open a file, at a line when given */
  onOpen(path: string, line?: number): void;
  /** files were made, changed or removed behind the panel's back */
  onFilesChanged(): void;
  /** the cursor of the editor, as it moves */
  subscribeCursor(cb: (c: { path: string; line: number; col: number }) => void): () => void;
}

/** What an active workbench puts in the panel. */
export interface WorkbenchParts {
  toolbar: ReactNode;
  /** the Project tab of the sidebar */
  sidebar: { label?: string; content: ReactNode };
  /** the optional Output part; null: none */
  output: ReactNode | null;
  results: ReactNode;
  status: ReactNode;
  /** lines of the open file a branch not taken leaves out */
  offLines?: number[];
  findings?: Finding[];
  editor?: EditorHooks;
  /** keys typed anywhere in the panel; it may call preventDefault */
  onKeyDown?(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; preventDefault(): void }): void;
  /** changes whenever the project's options change: the editor then reads its highlighting again */
  syntaxKey?: string | number;
  /** a new number toggles the Output part */
  toggleOutput?: number;
  /** a new number opens the results (the Workbench panel) */
  openResults?: number;
  /** a new number closes the results */
  closeResults?: number;
  /** what the command palette lists for this workbench (its views and actions) */
  commands?: { label: string; keys?: string; run(): void }[];
}

export interface WorkbenchExtension {
  /**
   * Called on every render of the panel (a React hook: the same call every time). null: no workbench for what is open.
   */
  useController(host: WorkbenchHost): WorkbenchParts | null;
}

export interface FilesExtensions {
  /** A project workbench: toolbar, include tree, output and results around the editor. Default: none. */
  workbench?: WorkbenchExtension;
  /** CodeMirror extensions for MUSH files. Default: plain text editing. */
  mushLanguage?(ctx?: LanguageContext): Promise<Extension>;
  /** Format actions of a file type id ("mush", "json"...), added to the type's own. Default: none. */
  formats?(typeId: string): Promise<FormatAction[]>;
  /** The preprocessor plugin. Default: none (folder tree and editor only). */
  projects?: ProjectPlugin;
  /**
   * The file type id ("mush", ...) of a file whose name does not say (no known extension), from its
   * first bytes. null: no opinion. Never called for a name with a known extension.
   */
  detectType?(req: { path: string; head: string }): Promise<string | null>;
  /**
   * Findings about the text of an open file, for the gutter. null: this extension does not look at
   * such files (the editor's own checks stay). Throwing is the same as null.
   */
  findings?(req: { path: string; typeId: string; text: string }): Promise<Finding[] | null>;
  /** An extra pane for the folder being looked at, when probe() says it is one. */
  workspace?: WorkspaceExtension;
}

let current: FilesExtensions = {};

/** Replaces what is registered. Call before the panel renders (shells do it at start). */
export function registerFilesExtensions(e: FilesExtensions): void {
  current = { ...e };
}

export const filesExtensions = (): Readonly<FilesExtensions> => current;
export const projectPlugin = (): ProjectPlugin => current.projects ?? noProjects;
