/**
 * Declared tables (rule T1-12): a game that knows the player uses a screen reader may send a table that describes itself, so that
 * nothing has to be guessed (docs/screen-reader-friendly-games.md, "Declared tables"; docs/accessibility-tables.md).
 *
 *   Table: Who
 *   Columns: Name | Alias | Status
 *   Zia | PSI | role-play
 *   End table.
 *
 * This file is pure: it recognises the block line by line, parses it into a `DeclaredTable` and words it for speech. It never
 * guesses: a block is a table only when it starts with `Table:` and has a `Columns:` line. Everything else is left to the
 * heuristic table rules (T1-1, T1-2).
 */

/** Most rows kept; the rest are counted, not kept. */
export const TABLE_MAX_ROWS = 500;
/** Longest block (lines) that is held; a block that is longer ends there. */
export const TABLE_MAX_LINES = 2000;
/** Lines after `Table:` that may pass before `Columns:` shows up; after that the line was not a table. */
export const TABLE_MAX_HEADER_LINES = 8;

export type TableMode = 'values' | 'names' | 'rowheader';
export const TABLE_MODES: readonly TableMode[] = ['values', 'names', 'rowheader'];
/** How many rows are spoken: auto (a short table in full, a long one its first rows), all, the first N, or none (announce only). */
export type TableSpeak = 'auto' | 'all' | 'first' | 'none';
export const TABLE_SPEAK: readonly TableSpeak[] = ['auto', 'all', 'first', 'none'];

export interface DeclaredTable {
  /** the name after `Table:` ("Who") */
  title: string;
  /** `Caption:` ('' when none) */
  caption: string;
  /** `Summary:` ('' when none), spoken once */
  summary: string;
  columns: string[];
  /** every row has exactly `columns.length` cells */
  rows: string[][];
  /** 0-based index of the row header column, or -1 for none */
  rowHeader: number;
  separator: 'pipe' | 'tab';
  /** rows with too few or too many cells, and a `Rowheader:` that did not fit */
  warnings: number;
  /** rows past TABLE_MAX_ROWS that were not kept */
  droppedRows: number;
  /** the lines of the block as the game sent them (control codes removed), for the raw view */
  raw: string[];
}

const START = /^\s*table[ \t]*:[ \t]*(.*?)\s*$/i;
const END = /^\s*end[ \t]+table[ \t]*\.?\s*$/i;
const COLUMNS = /^\s*columns[ \t]*:(.*)$/i;
const ROWHEADER = /^\s*row[ \t-]?header[ \t]*:[ \t]*(.*?)\s*$/i;
const CAPTION = /^\s*caption[ \t]*:[ \t]*(.*?)\s*$/i;
const SUMMARY = /^\s*summary[ \t]*:[ \t]*(.*?)\s*$/i;

/** The title when the line starts a declared table (`Table: Who`), else null. */
export function tableStartTitle(plain: string): string | null {
  const m = START.exec(plain);
  return m ? m[1] : null;
}

export const isTableEnd = (plain: string): boolean => END.test(plain);

type Phase = 'header' | 'rows' | 'closed';

/** Where a block is: still in its header lines, in its rows, or closed by `End table.`. Cheap: no cells are cut. */
function phaseOf(lines: readonly string[]): { phase: Phase; rows: number } {
  let phase: Phase = 'header';
  let columns = false;
  let rows = 0;
  for (let i = 1; i < lines.length; i++) {
    const t = lines[i];
    if (END.test(t)) return { phase: 'closed', rows };
    if (rows === 0 && (CAPTION.test(t) || SUMMARY.test(t) || ROWHEADER.test(t))) continue;
    if (!columns) {
      if (COLUMNS.test(t)) {
        columns = true;
        phase = 'rows';
      }
      continue; // unknown lines before `Columns:` are ignored
    }
    if (t.trim() !== '') rows++;
  }
  return { phase, rows };
}

/** Has `End table.` been seen? */
export const tableClosed = (lines: readonly string[]): boolean => phaseOf(lines).phase === 'closed';

/** Has the `Columns:` line been seen (the block is surely a table now)? */
export const tableConfirmed = (lines: readonly string[]): boolean => phaseOf(lines).phase !== 'header';

/**
 * Does the block (its lines so far, the first being `Table:`) take `next`? A new `Table:` closes the first; a blank line ends a
 * table that has no end marker; `End table.` is part of the block and closes it. Before `Columns:` a few unknown lines are allowed.
 */
export function tableAccepts(lines: readonly string[], next: string): boolean {
  const { phase } = phaseOf(lines);
  if (phase === 'closed') return false;
  if (START.test(next)) return false;
  if (phase === 'header') return lines.length < TABLE_MAX_HEADER_LINES;
  if (next.trim() === '') return false;
  return lines.length < TABLE_MAX_LINES;
}

/** Cut a row at unescaped pipes (`\|` is a pipe in a cell), or at tabs; cells are trimmed. */
export function splitRow(line: string, sep: 'pipe' | 'tab'): string[] {
  if (sep === 'tab') return line.replace(/[\r\n]+$/, '').split('\t').map((c) => c.trim());
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && line[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (ch === '|') {
      cells.push(cur);
      cur = '';
    } else cur += ch;
  }
  cells.push(cur);
  return cells.map((c) => c.trim());
}

function rowHeaderOf(spec: string | null, n: number): { index: number; bad: boolean } {
  if (spec === null || spec === '') return { index: 0, bad: false };
  if (/^(0|none|no|off)$/i.test(spec)) return { index: -1, bad: false };
  if (/^\d+$/.test(spec)) {
    const k = parseInt(spec, 10);
    if (k >= 1 && k <= n) return { index: k - 1, bad: false };
  }
  return { index: 0, bad: true };
}

/**
 * Parse a block (its lines, the first being `Table:`). Null when it is not a table: no `Table:` first line, or no `Columns:` line
 * with at least one name. Never throws.
 */
export function parseTable(lines: readonly string[], maxRows = TABLE_MAX_ROWS): DeclaredTable | null {
  if (lines.length === 0) return null;
  const start = START.exec(lines[0]);
  if (!start) return null;
  let columns: string[] | null = null;
  let sep: 'pipe' | 'tab' = 'pipe';
  let caption = '';
  let summary = '';
  let rhSpec: string | null = null;
  const body: string[] = [];
  for (let i = 1; i < lines.length; i++) {
    const t = lines[i];
    if (END.test(t)) break;
    if (body.length === 0) {
      const cap = CAPTION.exec(t);
      if (cap) {
        caption = cap[1];
        continue;
      }
      const sum = SUMMARY.exec(t);
      if (sum) {
        summary = sum[1];
        continue;
      }
      const rh = ROWHEADER.exec(t);
      if (rh) {
        rhSpec = rh[1];
        continue;
      }
    }
    if (!columns) {
      const c = COLUMNS.exec(t);
      if (c) {
        const payload = c[1].trim();
        sep = payload.includes('\t') ? 'tab' : 'pipe';
        const names = splitRow(payload, sep);
        if (names.every((x) => x === '')) return null;
        columns = names.map((x, k) => (x === '' ? `Column ${k + 1}` : x));
      }
      continue;
    }
    if (t.trim() === '') break;
    body.push(t);
  }
  if (!columns) return null;
  const n = columns.length;
  const rh = rowHeaderOf(rhSpec, n);
  let warnings = rh.bad ? 1 : 0;
  const rows: string[][] = [];
  let dropped = 0;
  const glue = sep === 'tab' ? ' ' : ' | ';
  for (const line of body) {
    if (rows.length >= maxRows) {
      dropped++;
      continue;
    }
    let cells = splitRow(line, sep);
    if (cells.length < n) {
      warnings++;
      cells = [...cells, ...Array<string>(n - cells.length).fill('')];
    } else if (cells.length > n) {
      warnings++;
      cells = [...cells.slice(0, n - 1), cells.slice(n - 1).join(glue)];
    }
    rows.push(cells);
  }
  return { title: start[1], caption, summary, columns, rows, rowHeader: rh.index, separator: sep, warnings, droppedRows: dropped, raw: [...lines] };
}

// ---------------------------------------------------------------- words

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
/** Column names are spoken in lower case, but an acronym (HP, ID) keeps its capitals. */
const nameOf = (c: string): string => (/[a-z]/.test(c) || !/[A-Z]{2}/.test(c) ? c.toLowerCase() : c);
const stop = (s: string): string => (/[.!?]$/.test(s) ? s : `${s}.`);

/** "Who table": the title and the word table (not twice). */
export function tableName(t: DeclaredTable): string {
  const title = t.title.trim();
  if (title === '') return 'Table';
  return /\btable$/i.test(title) ? title : `${title} table`;
}

/** "Who table, 9 rows, 7 columns." */
export function tableLead(t: DeclaredTable): string {
  const total = t.rows.length + t.droppedRows;
  return `${tableName(t)}, ${total === 0 ? 'no rows' : plural(total, 'row')}, ${plural(t.columns.length, 'column')}.`;
}

/** What is spoken before any row: the lead, the column names, the summary. The client adds how to open the table after it. */
export function tableHead(t: DeclaredTable): string {
  const parts = [tableLead(t), `Columns: ${t.columns.map(nameOf).join(', ')}.`];
  if (t.summary.trim() !== '') parts.push(stop(t.summary.trim()));
  return parts.join(' ');
}

/** One row as speech (a sentence). `values`: the cells only; `names`: each with its column's name, empty cells as blank; `rowheader`: the row header, then the others. */
export function rowSpeech(t: DeclaredTable, row: readonly string[], mode: TableMode): string {
  const filled = (cells: readonly string[]): string[] => cells.filter((c) => c !== '');
  if (mode === 'names') return stop(row.map((c, i) => `${nameOf(t.columns[i])} ${c === '' ? 'blank' : c}`).join(', '));
  if (mode === 'rowheader' && t.rowHeader >= 0) {
    const head = row[t.rowHeader] === '' ? 'blank' : row[t.rowHeader];
    const rest = filled(row.filter((_, i) => i !== t.rowHeader));
    return rest.length === 0 ? stop(head) : `${head}: ${stop(rest.join(', '))}`;
  }
  const cells = filled(row);
  return cells.length === 0 ? 'Blank row.' : stop(cells.join(', '));
}

/** Rows spoken: "auto" reads a table of up to TABLE_AUTO_ALL rows in full, a longer one TABLE_AUTO_FIRST rows then a note. */
export const TABLE_AUTO_ALL = 12;
export const TABLE_AUTO_FIRST = 5;
/** The key that opens the Table dialog (the client's own constant is this one). */
export const TABLE_OPEN_KEY = 'Alt+Shift+D';

/** The whole table as one spoken text: head, the first `rows` rows, and a note for the rest. */
export function tableSpeech(t: DeclaredTable, o: { mode: TableMode; rows: number; speak?: TableSpeak }): { head: string; text: string } {
  const head = tableHead(t);
  const total = t.rows.length;
  const speak = o.speak ?? 'first';
  const limit = speak === 'all' ? total : speak === 'none' ? 0 : speak === 'auto' ? (total <= TABLE_AUTO_ALL ? total : TABLE_AUTO_FIRST) : Math.max(1, Math.floor(o.rows));
  const parts = [head, ...t.rows.slice(0, limit).map((r) => rowSpeech(t, r, o.mode))];
  const left = total - limit;
  if (left > 0 && speak !== 'none') parts.push(`${plural(left, 'more row')}. ${TABLE_OPEN_KEY} opens it.`);
  if (t.droppedRows > 0) parts.push(`${plural(t.droppedRows, 'row')} past ${TABLE_MAX_ROWS} were not kept.`);
  return { head, text: parts.join(' ') };
}

/** Tab separated text: the column names, then the rows (a tab or a line break inside a cell becomes a space). */
export function tableTsv(t: DeclaredTable): string {
  const cell = (c: string): string => c.replace(/[\t\r\n]+/g, ' ');
  return [t.columns, ...t.rows].map((r) => r.map(cell).join('\t')).join('\n');
}

/** The text the review pane searches and copies: the title, then the tab separated table. */
export const tableReview = (t: DeclaredTable): string => `${tableName(t)}\n${tableTsv(t)}`;

/** The same table (title, columns, cells): the dialog does not list a repeat twice. */
export const sameTable = (a: DeclaredTable, b: DeclaredTable): boolean => a.title === b.title && tableTsv(a) === tableTsv(b);
