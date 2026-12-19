// Left side: Files | Project. Project is the include tree from the main file and the outline of the
// current file. It appears only when there is a preprocessor and the main file has includes.
import { useState, type ReactNode } from 'react';
import { shown } from '../backend';
import { outlineOf, type IncludeNode, type NodeState } from './model';
import type { Project } from './useProject';
import './project.css';

export interface MissingActions {
  /** make an empty file at this path, then call project.refresh() and open it */
  create(path: string): void;
  /** store a file the user dropped or picked from the device at this path, then project.refresh() */
  dropIn(path: string, file: File): void;
  /** let the user choose a file already in home; undefined: cancelled */
  pick?(): Promise<string | undefined>;
}

export interface ProjectSidebarProps {
  /** the preprocessor's project; not needed when `projectPane` stands for it */
  project?: Project;
  /**
   * A shell's own content for the Project tab (its include tree, with the states and actions it knows). The tabs and
   * the folder tree stay this component's: Files | Project. `label` names the tab.
   */
  projectPane?: { label?: string; content: ReactNode };
  /** the file in the editor, home-relative */
  current: string | null;
  onOpen(path: string, line?: number): void;
  actions?: MissingActions;
  /** the existing folder tree (the Files tab, and all there is without the preprocessor) */
  folderTree: ReactNode;
  unsaved?: ReadonlySet<string>;
}

const STATE_TEXT: Record<NodeState, string> = {
  ok: '',
  missing: 'missing',
  'needs-ok': 'outside this folder',
  outside: 'outside your files: never read',
  cycle: 'includes itself (cycle)',
  off: 'switched off',
  ambiguous: 'ambiguous',
};

export function ProjectSidebar({ project, projectPane, current, onOpen, actions, folderTree, unsaved }: ProjectSidebarProps) {
  // the folder's files show first; a shell's pane is one tab away (it may arrive after the first render)
  // (what the player picked is kept for the session: the panel comes back on the same tab)
  const [picked, setPicked] = useState<'files' | 'project' | null>(() => {
    try {
      const v = sessionStorage.getItem('wpf-sidebar-tab');
      return v === 'files' || v === 'project' ? v : null;
    } catch {
      return null;
    }
  });
  const setTab = (t: 'files' | 'project'): void => {
    setPicked(t);
    try {
      sessionStorage.setItem('wpf-sidebar-tab', t);
    } catch {
      /* not remembered */
    }
  };
  const tab = picked ?? (projectPane ? 'files' : 'project');
  if (projectPane) {
    return (
      <div className="wpp-side">
        <div className="wpp-tabs" role="tablist" aria-label="Sidebar">
          {(['files', 'project'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {t === 'files' ? 'Files' : (projectPane.label ?? 'Project')}
            </button>
          ))}
        </div>
        <div className="wpp-scroll" hidden={tab !== 'files'}>{folderTree}</div>
        {tab === 'project' && <div className="wpp-scroll">{projectPane.content}</div>}
      </div>
    );
  }
  const model = project?.model;
  const offer = !!project?.hasIncludes && !!model;
  if (!project || !model || !offer) return <div className="wpp-side">{folderTree}</div>;
  const outline = outlineOf(model, current && model.result.trace?.sources[current] !== undefined ? current : model.main);

  const node = (n: IncludeNode, key: string): ReactNode => {
    const open = n.path !== undefined && (n.state === 'ok' || n.state === 'cycle');
    const marks = [STATE_TEXT[n.state], n.repeated ? 'repeated' : '', n.path && unsaved?.has(n.path) ? 'unsaved' : ''].filter(Boolean).join(', ');
    return (
      <li key={key}>
        <button
          type="button"
          className={`wpp-row wpp-inc-${n.state}`}
          aria-current={n.path === current ? 'true' : undefined}
          onClick={() => (open ? onOpen(n.path!) : n.from && onOpen(n.from.file, n.from.line))}
        >
          <span className="wpp-name">{shown(n.name)}</span>
          {marks && <span className="wpp-mark">{marks}</span>}
        </button>
        {n.state === 'needs-ok' && (
          <div className="wpp-acts">
            <button type="button" onClick={() => project.allow(n.path!)}>Allow reading {shown(n.path!)}</button>
          </div>
        )}
        {n.state === 'missing' && actions && (
          <div className="wpp-acts">
            <button type="button" aria-label={`Create ${shown(n.path!)}`} onClick={() => actions.create(n.path!)}>Create</button>
            <label className="wpp-file">
              Add from device
              <input
                type="file"
                aria-label={`Add ${shown(n.path!)} from this device`}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) actions.dropIn(n.path!, f);
                  e.target.value = '';
                }}
              />
            </label>
            {actions.pick && (
              <button type="button" aria-label={`Use another file for ${shown(n.name)}`} onClick={() => void actions.pick!().then((p) => p !== undefined && project.point(n.path!, p))}>
                Use another file
              </button>
            )}
          </div>
        )}
        {n.children.length > 0 && <ul>{n.children.map((c, i) => node(c, `${key}.${i}`))}</ul>}
      </li>
    );
  };

  return (
    <div className="wpp-side">
      <div className="wpp-tabs" role="tablist" aria-label="Sidebar">
        {(['files', 'project'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === 'files' ? 'Files' : 'Project'}
          </button>
        ))}
      </div>
      <div className="wpp-scroll" hidden={tab !== 'files'}>{folderTree}</div>
      {tab === 'project' && (
        <div className="wpp-scroll">
          <h3>Includes</h3>
          <ul className="wpp-tree" aria-label="Include tree">{node(model.tree, '0')}</ul>
          {model.problems.map((p) => <p key={p} role="alert">{shown(p)}</p>)}
          <h3>Outline</h3>
          <ul className="wpp-tree" aria-label="Outline">
            {outline.map((o) => (
              <li key={`${o.kind}${o.line}${o.name}`}>
                <button type="button" className={`wpp-row${o.off ? ' wpp-inc-off' : ''}`} onClick={() => onOpen(o.file, o.line)}>
                  <span className="wpp-name">{o.kind === 'attr' ? '&' : '#define '}{shown(o.name)}</span>
                  <span className="wpp-mark">{[o.object ? shown(o.object) : '', o.off ? 'off' : ''].filter(Boolean).join(', ')}</span>
                </button>
              </li>
            ))}
          </ul>
          {outline.length === 0 && <p className="wpp-note">No &amp;ATTR or #define in this file.</p>}
          <p className="wpp-note">Main file: {shown(model.main)}</p>
        </div>
      )}
    </div>
  );
}
