// SPDX-License-Identifier: GPL-3.0-or-later
// The shared file manager: a tabbed editor and a folder tree over a FileBackend. A shell supplies
// the backend and its ShellCapabilities; see capabilities.ts, extensions.ts and project/plugin.ts.
export { FilesPanel, crumbPath, forgetFilesState, isTfFile, PASSWORD_NOTE, type FilesPanelProps } from './FilesPanel';
export {
  baseName,
  joinPath,
  parentOf,
  safeName,
  safePath,
  shown,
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
export { HOLD_SIDEWAYS, useHoldSideways } from './holdSideways';
export { MemoryBackend, fakeZip } from './memoryBackend';
export { noCapabilities, type ContextItem, type GotoPath, type QuickGoto, type QuickPlace, type Selection, type ShellCapabilities, type UploadToWorld } from './capabilities';
export { filesExtensions, projectPlugin, registerFilesExtensions, type EditorAt, type LanguageContext, type EditorHooks, type Finding, type FilesExtensions, type WorkbenchExtension, type WorkbenchHost, type WorkbenchParts, type WorkspaceExtension, type WorkspaceProps } from './extensions';
export { FILE_TYPES, fileType, formatsFor, hasKnownType, typeForPath, type FileType, type FormatAction } from './fileTypes';
export * from './project';
