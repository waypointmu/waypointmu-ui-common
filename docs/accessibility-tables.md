# Accessibility tables

Declared tables: a game that knows its player uses a screen reader sends a table that says it is a table, and the client gives the
reader a real HTML table to use its own table keys on. This is a **trial convention**, being tested with blind players. The grammar a
game developer follows is in [screen-reader-friendly-games.md](screen-reader-friendly-games.md), section 5.1; a copyable sample is
[samples/declared-tables-sample-output.txt](samples/declared-tables-sample-output.txt). This file is the design and the test script.

## Why a declared table

The heuristic table rules (T1-1, T1-2, [speech-filter.md](speech-filter.md)) guess from aligned text and are off unless asked for.
A guess can be wrong, and it can only change what is *spoken*; a screen reader's table navigation needs real table markup. A declared
table has no guessing: it starts with `Table:` and has a `Columns:` line, or it is plain text. The heuristic rules keep working for
tables that are not declared.

## Parts

| Part | Where | What |
|---|---|---|
| Parser, words | `src/a11y/speechfilter/table.ts` | recognises a block line by line (`tableAccepts`), parses it (`parseTable`), words it (`tableSpeech`, `rowSpeech`), tab separated text (`tableTsv`). Pure. |
| Rule T1-12 | `speechfilter/blocks.ts` (`resolveDeclared`), `stream.ts` | a new pending kind, `dtable`. The block is held until `End table.`, a blank line, a prompt (flush) or a time limit; the first line carries the speech and the parsed table, the other lines are silent with no review text. |
| Repeats | `blockrepeat.ts` | T1-11 applies: the same table again is "Same as before." (the table is still attached, so the review pane and the dialog show it). |
| Record, hint | `a11y/filter/pipeline.ts`, `a11y/tables/store.ts` | each table is recorded once per world (the last 30; an identical repeat is not listed twice). `withTableHint` adds "Alt+Shift+D opens it." inside the first sentences while the review pane is closed. |
| Table view | `a11y/tables/TableView.tsx` | the semantic HTML table. |
| Review pane | `a11y/ReviewPane.tsx` | a table is one entry of the list, drawn by `TableView`; the other lines of the block are not listed again. The raw toggle (Alt+Shift+C) lists every line as sent. |
| Table dialog | `a11y/tables/TableDialog.tsx` | Alt+Shift+D, the toolbar button Last table, `/accessibility table`, Quick Access (it lists the toolbar). |
| Settings | Accessibility manager, Verbosity and speech, "Tables the game declares" | Table rows: values only (default) / with column names / row header and values; Rows spoken: **Auto** (default) / All rows / First N rows (N default 5) / None (announce only). Rule T1-12 is in "On by default". |

## Speech

One spoken unit, one line for the pacer:

```
Who table, 9 rows, 7 columns. Columns: name, alias, status, on for, idle, class, empire. Alt+Shift+D opens it. Zia, PSI, role-play, ... . Nveid, ...
```

- Values only (default): each row is its values in column order, with a full stop. Empty cells are skipped. A row of only empty cells is "Blank row."
  The owner's blind tester dislikes the column name before every value.
- With column names: `name Zia, alias PSI, ...`; an empty cell is `idle blank`.
- Row header and values: `Zia: PSI, role-play, ...`.
- **Rows spoken** is a choice, and its default is **Auto**: a table of up to 12 rows is read in full (values only, no note), a longer one speaks its first 5 rows and then
  `15 more rows. Alt+Shift+D opens it.` Other choices: **All rows** (every kept row), **First N rows** (N from 1 to 100, default 5, the same note), **None (announce only)**
  (the lead, "Who table, 9 rows, 7 columns. Columns: ...", and nothing of the rows; the table dialog has them). The note names the key, so it is also the hint: when it is
  said, `Alt+Shift+D opens it.` is not added a second time after the column names. Rows past 500 are not kept at all.
- The setting is `table.speak` (`'auto' | 'all' | 'first' | 'none'`) and `table.rows` (the N of `first`). A setting stored before the choice existed becomes Auto when it was the old
  default (25) and "First N rows" when the player had set another number. Auto is `TABLE_AUTO_ALL` (12) and `TABLE_AUTO_FIRST` (5) in `speechfilter/table.ts`.
- The hint (`Alt+Shift+D opens it.`) is part of the same unit, after the column names; it is left out while the review pane is open. It is
  not a second announcement.
- Because the table is one line to the pacer ([accessibility-voiceover-notes.md](accessibility-voiceover-notes.md)) it is handed over whole, or
  dropped whole (a new command, or staleness), never cut in the middle. A long table is a long speech (25 rows is about a minute, which is why Auto stops at 5 of a long one); lines
  that arrive meanwhile wait behind it and, when "drop waiting text after" is set, are counted as skipped. Choose "First N rows" or "None" if that is
  too much; the dialog has every row.
- Nothing about tables goes into a live region except this text. A live region never holds a `<table>`.

## The table view

```html
<table>
  <caption>Who table. Optional summary.</caption>
  <thead><tr><th scope="col">Name</th> ... </tr></thead>
  <tbody><tr><th scope="row">Zia</th><td>PSI</td> ... </tr></tbody>
</table>
```

Rules, all tested (`tests/a11y.tables.test.tsx`): real `table`, `caption`, `thead`, `tbody`; `th scope="col"` for the columns;
`th scope="row"` for the row header column (`Rowheader:`, default the first; none with `Rowheader: 0`); `td` for the rest. No `role`, no
`aria-label` on any part, no `role="presentation"`, nothing focusable inside, no `display: block` or `flex` on a table part (borders
only, for sighted helpers). An empty cell stays empty (a reader says "blank"); an empty row header gets a hidden word "blank" so the
header is not empty. No layout tables anywhere.

**Browse mode.** Nothing inside the table takes the focus, so NVDA and JAWS stay in browse mode and the table keys work. In the review
pane the only tab stop is the list row that holds the table (the same roving stop as every line); in the dialog the focus goes to the
heading ("Who table, 9 rows, 7 columns"), which has `tabindex="-1"`. The earlier tables of the session are in a native select
(focus mode there is correct); the table is read after it. Dialog rules ([accessibility-nvda-jaws-notes.md](accessibility-nvda-jaws-notes.md)):
the focus moves in, one short description ("Use your reader's table keys."), Escape or Close gives the focus back, the page behind is inert.

## Table navigation keys, as documented

From the vendors' own documentation (read in [accessibility-nvda-jaws-notes.md](accessibility-nvda-jaws-notes.md), sections on JAWS and Narrator keys, and the NVDA user guide); **not run by us on a real reader** (below).

| Reader | Move by cell | Other |
|---|---|---|
| NVDA | Ctrl+Alt+Arrows (in browse mode, on a table) | `T` / `Shift+T` next / previous table; NVDA reads the column header (and the row header) when the cell changes, if "Report table row and column headers" is on (Document formatting) |
| JAWS | Alt+Ctrl+Arrows | `T` / `Shift+T` next / previous table |
| Narrator | Ctrl+Alt+Arrows (also Home, End, PgUp, PgDn) | Ctrl+Shift+Alt+Arrows read the row or column; `T` in scan mode |
| VoiceOver (macOS) | VO+Command+Arrows inside a table (first move into it with VO+Shift+Down) | VoiceOver also lists tables in its rotor (VO+U, Tables) |
| Orca | Ctrl+Alt+Arrows in a table | `T` next table in browse |

The VoiceOver and Orca entries are from general knowledge, not from a page read for this project, and are the least certain.

The Standard (visual) window is unchanged: a declared table is shown there as the lines the game sent. (An aligned HTML table in the output pane, behind a setting, was considered and left out: the output pane is a virtualised, line based view.)

## Manual test script

Do it once per reader. Connect to a game (or the test game) that sends the who list from
[samples/declared-tables-sample-output.txt](samples/declared-tables-sample-output.txt), with Accessibility mode on.

1. **Arrival.** Type `who`. You should hear: the table name, its rows and columns, "Columns: name, alias, ...", "Alt+Shift+D opens it.", then each row as its values with no column names. The hint is said once. Nothing else is said for the lines `Columns:`, the rows and `End table.`
2. **Open the table.** Press Alt+Shift+D (or the toolbar button "Last table"). You hear "Table, dialog", "Use your reader's table keys.", then the heading "Who table, 9 rows, 7 columns". The reader should stay in browse (document) mode; if NVDA says "focus mode" at the heading, that is a bug.
3. **NVDA / JAWS.** Press `T` to jump to the table: "table with 10 rows and 7 columns", and the caption. Then Ctrl+Alt+Right Arrow: the next cell should be said with its column name ("Alias, PSI"). Ctrl+Alt+Down Arrow: the same column, next row ("PSI" becomes "Nv"), and when you move to a new row the row header is said ("Nveid"). Ctrl+Alt+Left on the first cell should stay put or say there is nothing further.
4. **Narrator.** Same with Ctrl+Alt+arrows in scan mode.
5. **VoiceOver.** VO+Command+Right Arrow in the table (after VO+Shift+Down into the table's content): each cell with its column header.
6. **Earlier tables.** Ask for `who` again with a different list, press Alt+Shift+D: the newest is shown; Tab to "Table from this session", choose the older one; the table below changes and "Who table, 9 rows, 7 columns." is said.
7. **Copy.** Tab to "Copy as text", press Enter ("Table copied as text."), paste in a text editor: tab separated columns, one row per line.
8. **Leave.** Escape. The focus returns to where it was (the input line, or the toolbar button).
9. **Review pane.** Alt+Shift+R: the table is in the list as a table (use the table keys in it), without the separate `Columns:` and `End table.` lines. Alt+Shift+C switches to the raw lines, which show every line exactly as the game sent it; again for the clean view.
10. **Modes.** In the Accessibility manager, Verbosity and speech, set Table rows to "With column names", type `who`: each row now says the column name before every value. Back to "Values only".
11. **Plain tables.** A table that is not declared (aligned columns) is unchanged: it is spoken as before, and is not in the Table dialog.

What you should hear is what the numbered steps say; anything else is worth a note to the developers: write down the reader, its version, the step and what was said.

## What is unverified

- No real NVDA, JAWS, VoiceOver, Narrator or Orca was run against this. Everything above about how readers treat the markup is from their
  documentation and from the structure the tests check (roles, `scope`, caption, axe's table rules), not from listening.
- Whether NVDA announces "blank" for an empty cell, and whether JAWS reads the caption on entering the table, depends on the reader's settings.
- WKWebView (macOS) and WebKitGTK (Linux) table support is expected to be good, but untested here.
- The trial convention itself: the grammar may change after the blind players' feedback.
