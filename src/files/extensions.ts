// SPDX-License-Identifier: GPL-3.0-or-later
//
// The file manager's extension points for things that live outside this module. All have a no-op
// default, so the module stands alone: no object-editor, umpp or gmpp import is allowed here.
//
// TODO(gmpp / editor-common), by the owner of the editor libraries:
//   - mushLanguage: highlighting, bracket marks and the bracket checker for MUSH files. The desktop
//     shell registers its own CodeMirror extensions (components/codeeditor); the web client does too.
//   - formats: Expand / Collapse (the offline editor's lib/format today, gmpp format later).
//   - projects: the preprocessor (see project/plugin.ts).
import type { Extension } from '@codemirror/state';
import type { FormatAction } from './fileTypes';
import { noProjects, type ProjectPlugin } from './project/plugin';

export interface FilesExtensions {
  /** CodeMirror extensions for MUSH files. Default: plain text editing. */
  mushLanguage?(): Promise<Extension>;
  /** Format actions of a file type id ("mush", "json"...), added to the type's own. Default: none. */
  formats?(typeId: string): Promise<FormatAction[]>;
  /** The preprocessor plugin. Default: none (folder tree and editor only). */
  projects?: ProjectPlugin;
}

let current: FilesExtensions = {};

/** Replaces what is registered. Call before the panel renders (shells do it at start). */
export function registerFilesExtensions(e: FilesExtensions): void {
  current = { ...e };
}

export const filesExtensions = (): Readonly<FilesExtensions> => current;
export const projectPlugin = (): ProjectPlugin => current.projects ?? noProjects;
