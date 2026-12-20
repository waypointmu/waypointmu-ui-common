/*
 * A declared table as a real HTML table, for a screen reader's own table keys (NVDA and JAWS: Ctrl+Alt+arrows; VoiceOver:
 * VO+Command+arrows). Plain semantics on purpose: <table>, <caption>, <thead>, <th scope="col">, <tbody>, <th scope="row"> for the
 * row header, <td> for the rest. No role, no aria-label on cells, no display other than the table's own, nothing focusable: the
 * reader stays in browse mode (docs/accessibility-tables.md). Used by the review pane and the Table dialog.
 */
import type { DeclaredTable } from '../speechfilter/table';
import { tableName } from '../speechfilter/table';
import './tables.css';

/** The caption: the game's own caption (else the title and "table"), then the summary. */
export function captionOf(t: DeclaredTable): string {
  const head = t.caption.trim() !== '' ? t.caption.trim() : tableName(t);
  const sum = t.summary.trim();
  return sum === '' ? head : `${head}. ${sum}`;
}

export function TableView({ table, className }: { table: DeclaredTable; className?: string }) {
  return (
    <table className={`a11y-table${className ? ` ${className}` : ''}`}>
      <caption>{captionOf(table)}</caption>
      <thead>
        <tr>
          {table.columns.map((c, i) => (
            <th key={i} scope="col">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, r) => (
          <tr key={r}>
            {row.map((cell, c) =>
              c === table.rowHeader ? (
                <th key={c} scope="row">
                  {cell === '' ? <span className="sr-only">blank</span> : cell}
                </th>
              ) : (
                <td key={c}>{cell}</td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
