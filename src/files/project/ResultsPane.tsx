// SPDX-License-Identifier: GPL-3.0-or-later
// Right side, project files only: Commands | Problems, and whatever the project plugin adds (Defines,
// profiles, upload: ProjectPlugin.Results). Presentational: it reads the model the plugin's engine made.
import { useState } from 'react';
import { shown } from '../backend';
import type { Project } from './useProject';
import type { UploadTarget } from './plugin';
import './project.css';

export type { UploadTarget } from './plugin';

export interface Loc {
  file: string;
  line: number;
}

export interface ResultsPaneProps {
  project: Project;
  onJump(loc: Loc): void;
  upload?: UploadTarget;
  /** some file of the project has unsaved text */
  unsaved?: boolean;
  onCollapse?(): void;
}

export interface Counts {
  commands: number;
  errors: number;
  warnings: number;
}

export function countsOf(project: Project): Counts {
  const all = project.model?.result.diagnostics ?? [];
  return {
    commands: project.model?.result.commands.length ?? 0,
    errors: all.filter((d) => d.severity === 'error').length,
    warnings: all.filter((d) => d.severity === 'warning').length,
  };
}

/** The collapsed results pane. */
export function ResultsStrip({ project, onOpen }: { project: Project; onOpen?(): void }) {
  const c = countsOf(project);
  return (
    <button type="button" className="wpp-strip" aria-label={`Show results: ${c.commands} commands, ${c.errors} errors, ${c.warnings} warnings`} onClick={onOpen}>
      <span>{c.commands} cmd</span>
      <span className={c.errors ? 'um-sev-error' : ''}>{c.errors} err</span>
      <span className={c.warnings ? 'um-sev-warning' : ''}>{c.warnings} warn</span>
    </button>
  );
}

type Tab = string;

const text = (s: string): string => s.split('\n').map(shown).join('\n');

export function ResultsPane({ project, onJump, upload, unsaved, onCollapse }: ResultsPaneProps) {
  const [tab, setTab] = useState<Tab>('commands');
  const { model } = project;
  if (project.unavailable) return <p className="wpp-note">The preprocessor is not available.</p>;
  if (project.error) return <p role="alert">{shown(project.error)}</p>;
  if (!model) return <p className="wpp-note" role="status">Preprocessing...</p>;

  const counts = countsOf(project);
  const Extra = project.plugin.Results;
  const problems = [
    ...model.result.diagnostics.filter((d) => d.severity !== 'info').map((d) => ({ severity: d.severity, message: d.message, file: d.file, line: d.line })),
    ...model.problems.map((m) => ({ severity: 'error' as const, message: m, file: '', line: 0 })),
  ];
  const where = (file: string, line: number) =>
    file && line > 0 ? (
      <button type="button" className="um-link wpp-loc" onClick={() => onJump({ file, line })}>{shown(file)}:{line}</button>
    ) : (
      <span className="um-loc">{shown(file)}</span>
    );

  return (
    <div className="wpp-results">
      <div className="wpp-tabs" role="tablist" aria-label="Results">
        <button type="button" role="tab" aria-selected={tab === 'commands'} onClick={() => setTab('commands')}>Commands ({counts.commands})</button>
        <button type="button" role="tab" aria-selected={tab === 'problems'} onClick={() => setTab('problems')}>Problems ({counts.errors + counts.warnings})</button>
        {(project.plugin.tabs ?? []).map((t) => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>)}
        {Extra && <button type="button" role="tab" aria-selected={tab === 'plugin'} onClick={() => setTab('plugin')}>More</button>}
        {onCollapse && <button type="button" aria-label="Hide results" onClick={onCollapse}>×</button>}
      </div>
      <div className="wpp-scroll" role="tabpanel">
        {tab === 'commands' && model.result.commands.slice(0, 2000).map((c, i) => (
          <div key={i} className="um-cmd">
            {where(c.origin.file, c.origin.line)}
            <span>{text(c.text)}</span>
          </div>
        ))}
        {tab === 'commands' && model.result.commands.length > 2000 && <p className="wpp-note">Only the first 2000 are listed.</p>}
        {tab === 'problems' && problems.length === 0 && <p className="wpp-note">No problems.</p>}
        {tab === 'problems' && problems.slice(0, 500).map((d, i) => (
          <div key={i} className={`um-cmd um-sev-${d.severity}`}>
            {where(d.file, d.line)}
            <span>{d.severity}: {text(d.message)}</span>
          </div>
        ))}
        {(project.plugin.tabs ?? []).filter((t) => t.id === tab).map((t) => <div key={t.id}>{t.render({ main: model.main, model, onJump, upload, unsaved })}</div>)}
        {tab === 'plugin' && Extra && <Extra main={model.main} model={model} onJump={onJump} upload={upload} unsaved={unsaved} />}
      </div>
    </div>
  );
}
