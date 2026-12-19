// SPDX-License-Identifier: GPL-3.0-or-later
//
// The project view's extension point. The web client's version of this panel loaded the Object
// Editor's UMPP engine, its Defines panel and its formatter straight from a sibling checkout. In the
// shared module none of that is imported: a shell registers a ProjectPlugin (and the file-type
// extensions in ../extensions.ts), and with none registered the panel is the folder tree and the
// editor only (the "unavailable" state the web panel already had).
//
// TODO(gmpp): what will plug in here, by the owner of the gmpp bridge:
//   - Detect(name, head)  -> ProjectPlugin.isMainFile and the FileType registry
//   - ProjectFor(fs, path) -> ProjectPlugin.load(): an engine whose parse() is gmpp's include walk
//   - format/lint          -> FilesExtensions.formats / FilesExtensions.mushLanguage (extensions.ts)
//   - the Defines panel    -> ProjectPlugin.Results (a component given the model and the file jumper)
import type { ComponentType } from 'react';
import type { ParseOptions, ParseResult } from './types';

/** The preprocessor: text and options in, the run out. Synchronous: analyzeProject calls it in rounds. */
export interface ProjectEngine {
  parse(text: string, options: ParseOptions): ParseResult;
}

/** The connected world an upload goes to. send() sends one line and resolves with the reply. */
export interface UploadTarget {
  worldName: string;
  connected: boolean;
  send(text: string, o: { timeoutMs: number }): Promise<{ ok: boolean; lines: string[]; error?: string }>;
}

/** What the plugin's own results component is given. */
export interface ProjectResultsProps {
  main: string;
  model: import('./model').ProjectModel;
  onJump(loc: { file: string; line: number }): void;
  upload?: UploadTarget;
  /** some file of the project has unsaved text */
  unsaved?: boolean;
}

/** A tab of the results pane a plugin adds (Output, Defines, Include...). Listed in order after Commands and Problems. */
export interface ResultsTab {
  id: string;
  label: string;
  render(props: ProjectResultsProps): import('react').ReactNode;
}

export interface ProjectPlugin {
  /** Tabs of the results pane; add one by listing it, no change to the pane. */
  tabs?: ResultsTab[];
  id: string;
  /** Files the project view applies to: opening one makes it the main file unless it belongs to the open project (.mush, .minc, .umpp for UMPP). */
  isMainFile(path: string): boolean;
  /** Loaded with the first file that needs it. null: it cannot be, and only the folder tree is offered. */
  load(): Promise<ProjectEngine | null>;
  /** Run options for the engine (defines, include paths...), read for every run. */
  options?(): Partial<ParseOptions>;
  /** Extra results beside the generic Commands and Problems: Defines, profiles, upload. */
  Results?: ComponentType<ProjectResultsProps>;
}

/** The default: no preprocessor. No file is a main file, nothing loads. */
export const noProjects: ProjectPlugin = {
  id: 'none',
  isMainFile: () => false,
  load: async () => null,
};
