/* eslint-disable react-hooks/exhaustive-deps -- ported intact from the web client; the dependency lists are deliberate */
// SPDX-License-Identifier: GPL-3.0-or-later
// One project's state: the model of the main file, and what the user chose for this session
// (allowed files, pointed includes, flag switches). The preprocessor itself is a ProjectPlugin
// (plugin.ts); without one there is no project and only the folder tree is shown.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { analyzeProject, type ProjectModel, type ReadFile } from './model';
import { noProjects, type ProjectEngine, type ProjectPlugin } from './plugin';

export interface ProjectInput {
  /** the main file, root-relative; null: nothing to analyse */
  main: string | null;
  readFile: ReadFile;
  /** change it whenever any file's text changed (typing included): the project is read again */
  version: number;
  plugin?: ProjectPlugin;
  homeDir?: string;
}

export interface Project {
  plugin: ProjectPlugin;
  engine: ProjectEngine | null;
  /** the preprocessor could not be loaded: only the folder tree */
  unavailable: boolean;
  main: string | null;
  model: ProjectModel | null;
  /** the model is older than the text */
  stale: boolean;
  error: string;
  hasIncludes: boolean;
  allow(path: string): void;
  point(missingPath: string, chosenPath: string): void;
  /** what the flag switches say: true defines the name, false leaves it undefined */
  switches: Record<string, boolean>;
  setSwitch(name: string, on: boolean): void;
  refresh(): void;
}

export function useProject({ main, readFile, version, plugin = noProjects, homeDir }: ProjectInput): Project {
  const [engine, setEngine] = useState<ProjectEngine | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [done, setDone] = useState<{ key: object; model: ProjectModel } | null>(null);
  const [error, setError] = useState('');
  const [allowed, setAllowed] = useState<ReadonlySet<string>>(new Set<string>());
  const [pointers, setPointers] = useState<Record<string, string>>({});
  const [switches, setSwitches] = useState<Record<string, boolean>>({});
  const [nonce, setNonce] = useState(0);
  const read = useRef(readFile);
  read.current = readFile;

  // the preprocessor is fetched with the first file that needs it
  const wantsPreprocessor = main !== null;
  useEffect(() => {
    if (!wantsPreprocessor) return;
    let live = true;
    void plugin
      .load()
      .catch(() => null)
      .then((m) => {
        if (!live) return;
        setEngine(() => m);
        setUnavailable(!m);
      });
    return () => {
      live = false;
    };
  }, [plugin, wantsPreprocessor]);

  // what was allowed, pointed at or switched belongs to one project
  useEffect(() => {
    setAllowed(new Set());
    setPointers({});
    setSwitches({});
  }, [main]);

  const key = useMemo(() => ({}), [main, version, allowed, pointers, switches, nonce, engine]);
  useEffect(() => {
    if (!engine || !main) return;
    let live = true;
    const t = setTimeout(() => {
      const off = (n: string): boolean => switches[n] === false;
      const base = plugin.options?.() ?? {};
      const overrides: Record<string, string> = Object.fromEntries(Object.entries(base.overrides ?? {}).filter(([n]) => !off(n)));
      for (const [n, on] of Object.entries(switches)) if (on && !(n in overrides)) overrides[n] = '1';
      analyzeProject(engine, {
        main,
        homeDir,
        readFile: (p) => read.current(p),
        allowed,
        pointers,
        options: { ...base, defines: (base.defines ?? []).filter(([n]) => !off(n)), overrides },
      }).then(
        (model) => {
          if (!live) return;
          setDone({ key, model });
          setError('');
        },
        (e: unknown) => {
          if (!live) return;
          setDone(null);
          setError(e instanceof Error ? e.message : String(e));
        },
      );
    }, 150);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key]);

  const model = done && done.model.main === main ? done.model : null;
  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  return {
    plugin,
    engine,
    unavailable,
    main,
    model,
    stale: !done || done.key !== key,
    error,
    hasIncludes: !!model && model.tree.children.length > 0,
    allow: (path) => setAllowed((s) => new Set([...s, path])),
    point: (from, to) => setPointers((p) => ({ ...p, [from]: to })),
    switches,
    setSwitch: (name, on) => setSwitches((s) => ({ ...s, [name]: on })),
    refresh,
  };
}
