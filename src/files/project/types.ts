// SPDX-License-Identifier: GPL-3.0-or-later
//
// The shape of a preprocessor's run, as the project view reads it. These are this module's own types:
// a plugin (the UMPP engine of the Object Editor today, gmpp later) returns data of this shape, and
// nothing in the file manager imports a preprocessor. Field names follow what the web client's
// project view has always read, so a plugin that already produces them needs no adapter.

export interface Origin {
  file: string;
  /** first physical line of the command in `file` (1-based) */
  line: number;
  endLine: number;
  /** the #include lines that brought `file` in, outermost first */
  includedFrom: { file: string; line: number }[];
}

export interface Command {
  text: string;
  origin: Origin;
}

export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  severity: Severity;
  message: string;
  file: string;
  /** physical line in `file` (0: none) */
  line: number;
  includedFrom: { file: string; line: number }[];
  fatal?: boolean;
}

export interface Site {
  file: string;
  line: number;
  includedFrom: { file: string; line: number }[];
}

export interface DefineEvent extends Site {
  name: string;
  value: string;
  kind: 'source' | 'option' | 'override' | 'builtin';
}

export interface CondEvent extends Site {
  kind: 'if' | 'ifdef' | 'ifndef' | 'elif';
  arg: string;
  evaluated: boolean;
  /** the branch is taken */
  taken?: boolean;
}

export interface ParseTrace {
  defines: DefineEvent[];
  undefs: (Site & { name: string })[];
  conds: CondEvent[];
  uses: (Site & { name: string })[];
  /** the text of each file that was read, by the name the run used for it */
  sources: Record<string, string>;
}

export interface IncludeUse {
  /** the name as written */
  name: string;
  from: { file: string; line: number };
  /** the path it was read from; undefined when not found */
  resolved?: string;
  ambiguous?: string[];
}

export interface ParseResult {
  includes: IncludeUse[];
  commands: Command[];
  diagnostics: Diagnostic[];
  defines: Record<string, string>;
  fatal: boolean;
  trace?: ParseTrace;
}

/** What a run is given. Everything but `file` and `readFile` is the plugin's to interpret. */
export interface ParseOptions {
  file?: string;
  readFile?: (path: string) => string | undefined;
  includePaths?: string[];
  defines?: [string, string][];
  overrides?: Record<string, string>;
  trace?: boolean;
  [more: string]: unknown;
}
