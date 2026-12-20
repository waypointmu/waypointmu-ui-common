/*
 * The Table dialog (Alt+Shift+D, the toolbar's "Last table", /accessibility table): the newest declared table of the world in front as a
 * real table, with the earlier ones of this session to pick from, Copy as text (tab separated) and Close. Dialog rules
 * (docs/accessibility-nvda-jaws-notes.md): the focus moves in to the heading; the dialog is described by one short sentence; Escape or
 * Close gives the focus back to what opened it (the shared Dialog does that). The table itself is static text for the reader's table keys.
 */
import { useId, useState } from 'react';
import { Dialog } from '../../components/dialogs/Dialog';
import { useSessions, useUi } from '../../state/stores';
import { announce } from '../announce';
import { tableName, tableTsv } from '../speechfilter/table';
import type { DeclaredTable } from '../speechfilter/table';
import { useTables } from './store';
import { TableView } from './TableView';

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** "Who table, 9 rows, 7 columns" (no full stop: it is a heading). */
export function tableTitle(t: DeclaredTable): string {
  const total = t.rows.length + t.droppedRows;
  return `${tableName(t)}, ${plural(total, 'row')}, ${plural(t.columns.length, 'column')}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function TableDialog() {
  const fg = useSessions((s) => s.fg);
  const all = useTables((s) => s.entries);
  const entries = all.filter((e) => e.session === fg);
  const [pick, setPick] = useState<number | null>(null);
  const descId = useId();
  const selId = useId();
  const close = (): void => useUi.getState().openDialog(null);
  const shown = entries.find((e) => e.id === pick) ?? entries[entries.length - 1];
  const copy = (): void => {
    if (!shown) return;
    void copyText(tableTsv(shown.data)).then((ok) => announce(ok ? 'Table copied as text.' : 'Could not copy the table.'));
  };
  return (
    <Dialog
      title="Table"
      onClose={close}
      size="large"
      className="a11y-table-dialog"
      describedBy={descId}
      footer={
        <>
          <button type="button" onClick={copy} disabled={!shown}>
            Copy as text
          </button>
          <button type="button" onClick={close}>
            Close
          </button>
        </>
      }
    >
      <p id={descId} className="sr-only">
        Use your reader&apos;s table keys.
      </p>
      {shown ? (
        <>
          <h3 className="at-heading" tabIndex={-1} data-autofocus>
            {tableTitle(shown.data)}
          </h3>
          {entries.length > 1 && (
            <div className="at-pick">
              <label htmlFor={selId}>Table from this session</label>
              <select
                id={selId}
                value={shown.id}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setPick(id);
                  const t = entries.find((x) => x.id === id);
                  if (t) announce(`${tableTitle(t.data)}.`);
                }}
              >
                {[...entries].reverse().map((e, i) => (
                  <option key={e.id} value={e.id}>
                    {`${tableName(e.data)}, ${plural(e.data.rows.length + e.data.droppedRows, 'row')}${i === 0 ? ', newest' : ''}`}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="at-scroll">
            <TableView table={shown.data} />
          </div>
          {shown.data.warnings > 0 && (
            <p className="hint">{`${plural(shown.data.warnings, 'row')} did not match the column line and were padded or joined. The raw view has the lines as the game sent them.`}</p>
          )}
        </>
      ) : (
        <h3 className="at-heading" tabIndex={-1} data-autofocus>
          No table yet.
        </h3>
      )}
    </Dialog>
  );
}
