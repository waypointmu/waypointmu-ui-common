// SPDX-License-Identifier: GPL-3.0-or-later
// The Trash view of the file manager: what a backend's trash (FileBackend.trashBin) holds, with
// Restore, Restore as copy (the original name is taken), Delete permanently and Empty trash.
// Presentational: the panel does the asking and the calling.
import { shown, type TrashItem } from './backend';
import { sizeText } from './FileList';
import * as I from './icons';

export interface TrashViewProps {
  items: TrashItem[] | null;
  /** original paths that exist now: their Restore becomes Restore as copy */
  taken: ReadonlySet<string>;
  busy: boolean;
  crumb(path: string): string;
  onRestore(item: TrashItem, asCopy: boolean): void;
  onPurge(item: TrashItem): void;
  onEmpty(): void;
  onBack(): void;
}

const when = (ms: number): string => (ms ? new Date(ms).toLocaleString() : '');

export function TrashView({ items, taken, busy, crumb, onRestore, onPurge, onEmpty, onBack }: TrashViewProps) {
  return (
    <section className="wpf-trash" aria-label="Trash">
      <div className="wpf-pathrow">
        <button type="button" onClick={onBack}>
          <I.IconUp size={16} />
          <span>Back to files</span>
        </button>
        <button type="button" disabled={busy || !items?.length} onClick={onEmpty}>
          Empty trash
        </button>
      </div>
      {items === null && <p role="status">Loading...</p>}
      {items?.length === 0 && <p className="wpf-note">The trash is empty.</p>}
      {!!items?.length && (
        <ul className="wpf-trashlist" aria-label="Trashed items">
          {items.map((t) => {
            const copy = t.from !== '' && taken.has(t.from);
            return (
              <li key={t.id} data-trash={t.id}>
                <span className="wpf-name">{shown(t.name)}</span>
                <span className="wpf-where">{t.from ? crumb(t.from.includes('/') ? t.from.slice(0, t.from.lastIndexOf('/')) : '') : ''}</span>
                <span>{when(t.deletedAt)}</span>
                <span>{t.dir ? 'folder' : sizeText(t.size)}</span>
                <button type="button" disabled={busy} onClick={() => onRestore(t, copy)}>
                  {t.orphan ? 'Restore to\u2026' : copy ? 'Restore as copy' : 'Restore'}
                </button>
                <button type="button" disabled={busy} onClick={() => onPurge(t)}>
                  Delete permanently
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
