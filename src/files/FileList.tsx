// The list of one folder: the narrow pane's rows, and the expanded view's details table or icon grid.
import type { DragEvent, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { shown, type FileEntry } from './backend';
import { FileIcon, IconSortAsc, IconSortDesc, KIND_NAME, kindOf } from './icons';
import { Tooltip } from './Tooltip';

export type SortKey = 'name' | 'size' | 'mtime' | 'type';
export interface Sort {
  key: SortKey;
  desc: boolean;
}
export type ListMode = 'narrow' | 'details' | 'grid';

export const sizeText = (n: number): string =>
  n < 1024 ? `${n} B` : n < 1 << 20 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1 << 20)).toFixed(1)} MB`;

export const when = (t?: number): string => {
  if (!t) return '';
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Folders first, then by the chosen column. */
export function sortEntries(list: FileEntry[], sort: Sort, isApp: (p: string) => boolean): FileEntry[] {
  const dir = sort.desc ? -1 : 1;
  const type = (e: FileEntry): string => KIND_NAME[kindOf(e.name, e.dir, isApp(e.path))];
  return [...list].sort((a, b) => {
    if (a.dir !== b.dir) return Number(b.dir) - Number(a.dir);
    let c = 0;
    if (sort.key === 'size') c = a.size - b.size;
    else if (sort.key === 'mtime') c = (a.mtime ?? 0) - (b.mtime ?? 0);
    else if (sort.key === 'type') c = type(a).localeCompare(type(b));
    return (c || a.name.localeCompare(b.name, undefined, { numeric: true })) * (c || sort.key === 'name' ? dir : 1);
  });
}

export interface FileListProps {
  rows: FileEntry[];
  mode: ListMode;
  selection: ReadonlySet<string>;
  primary: string;
  label: string;
  sort: Sort;
  empty: string;
  isApp(path: string): boolean;
  onSort(key: SortKey): void;
  onPick(e: FileEntry, ev: { ctrl: boolean; shift: boolean }): void;
  onOpen(e: FileEntry): void;
  onClear(): void;
  onKeyDown(ev: KeyboardEvent): void;
  onDragStartRow(e: FileEntry, ev: DragEvent): void;
  onDropOn(dir: FileEntry, ev: DragEvent): void;
  /** spread on a row and on the empty space */
  rowMenu(e: FileEntry): object;
  spaceMenu: object;
  /** a status icon beside a row (cloud sync); left out, rows are as they always were */
  mark?(e: FileEntry): ReactNode;
  /** the ".." row that goes up one folder; left out at the top */
  onUp?(): void;
}

export function FileList(p: FileListProps) {
  const details = p.mode === 'details';
  const arrow = (key: SortKey) => (p.sort.key === key ? p.sort.desc ? <IconSortDesc size={14} /> : <IconSortAsc size={14} /> : null);
  const head = (key: SortKey, text: string, cls: string) => (
    <button
      type="button"
      className={`wpf-col ${cls}`}
      aria-label={`Sort by ${text}${p.sort.key === key ? (p.sort.desc ? ', sorted descending' : ', sorted ascending') : ''}`}
      onClick={() => p.onSort(key)}
    >
      <span>{text}</span>
      {arrow(key)}
    </button>
  );
  const dropTarget = (e: FileEntry) =>
    e.dir
      ? {
          onDragOver: (ev: DragEvent) => {
            ev.preventDefault();
            ev.stopPropagation();
            ev.currentTarget.classList.add('drop');
          },
          onDragLeave: (ev: DragEvent) => ev.currentTarget.classList.remove('drop'),
          onDrop: (ev: DragEvent) => {
            ev.preventDefault();
            ev.stopPropagation();
            ev.currentTarget.classList.remove('drop');
            p.onDropOn(e, ev);
          },
        }
      : {};
  return (
    <div className={`wpf-listbox wpf-mode-${p.mode}`}>
      {details && (
        <div className="wpf-heads" role="group" aria-label="Sort the list">
          {head('name', 'Name', 'c-name')}
          {head('size', 'Size', 'c-size')}
          {head('mtime', 'Modified', 'c-when')}
          {head('type', 'Type', 'c-type')}
        </div>
      )}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- key handling for a composite widget (dialog, region, toolbar, splitter); focus stays on its children and this only implements the pattern keys */}
      <ul
        className="wpf-tree wpf-list"
        aria-label={p.label}
        {...p.spaceMenu}
        onClick={(e) => e.target === e.currentTarget && p.onClear()}
        onKeyDown={p.onKeyDown}
      >
        {p.onUp && (
          <li>
            <button type="button" className="wpf-row wpf-uprow" aria-label="Up one folder (..)" onClick={p.onUp} onDoubleClick={p.onUp}>
              <span className="wpf-twist" aria-hidden="true" />
              <span className="wpf-updots" aria-hidden="true">..</span>
              <span className="wpf-upnote">Up one folder</span>
            </button>
          </li>
        )}
        {p.rows.map((e) => {
          const on = p.selection.has(e.path);
          const app = p.isApp(e.path);
          const name = shown(e.name) + (e.dir ? '/' : '');
          const mark = p.mark?.(e);
          return (
            <li key={e.path} className={mark ? 'wps-has' : undefined}>
              <button
                type="button"
                className={`wpf-row${on ? ' selected' : ''}`}
                aria-current={e.path === p.primary ? 'true' : undefined}
                aria-pressed={on}
                data-path={e.path}
                draggable
                onClick={(ev: MouseEvent) => p.onPick(e, { ctrl: ev.ctrlKey || ev.metaKey, shift: ev.shiftKey })}
                onDoubleClick={() => p.onOpen(e)}
                onDragStart={(ev) => p.onDragStartRow(e, ev)}
                {...dropTarget(e)}
                {...p.rowMenu(e)}
              >
                <span className="wpf-twist" aria-hidden="true">
                  {e.dir && p.mode === 'narrow' ? '▸' : ''}
                </span>
                <FileIcon name={e.name} dir={e.dir} appData={app && e.dir} size={p.mode === 'grid' ? 40 : 18} />
                <Tooltip text={name} truncated>
                  <span className="wpf-name">{name}</span>
                </Tooltip>
                {app && <span className="wpf-badge">app data</span>}
                {!details && !e.dir && <span className="wpf-size">{sizeText(e.size)}</span>}
                {details && (
                  <>
                    <span className="wpf-cell c-size">{e.dir ? '' : sizeText(e.size)}</span>
                    <span className="wpf-cell c-when">{when(e.mtime)}</span>
                    <span className="wpf-cell c-type">{KIND_NAME[kindOf(e.name, e.dir, app && e.dir)]}</span>
                  </>
                )}
              </button>
              {mark}
            </li>
          );
        })}
        {p.rows.length === 0 && <li className="wpf-empty">{p.empty}</li>}
      </ul>
    </div>
  );
}
