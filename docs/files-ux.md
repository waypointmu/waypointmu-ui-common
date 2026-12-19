# File Manager and mini IDE: what is shown, and when

One rule decides every control: **how often does someone want it?** Sort it into a tier. A new control goes in the
lowest tier that still lets people find it.

## Tier 1: always visible (editing stays roomy and calm)

- the file list with names, sizes and where you are (breadcrumb), Back / Forward / Up
- search, and one row of icons: **Places**, **New**, the dropdowns **File actions**, **Go to** and **View**, the list / icon
  toggle (when the list is wide) and **Expand** (the file manager takes the whole window)
- nothing else: with no file open there is no editor, the list has the whole width and its details columns
- the open file's tab with its unsaved dot, **Save**, one **Editor actions** button
- the text itself
- one slim status bar: Files toggle, `Ln, Col`, language, encoding, line ends, and for a project the error / warning
  counts, `N defines on` and the **Workbench** toggle

- when a game is bound, one quiet **sync chip** next to the Game chip: Not checked / In sync / N need attention / N changed on
  the game / N of yours to upload / Uploaded, not verified. It opens the Game tab. It shows nothing while no game is bound.
  A check read back from an earlier session says when it was made ("In sync, checked 2 h ago") and becomes "Stale check
  (2 h ago)" when the files changed since or it is older than 24 hours.

No pane, drawer or toolbar of a project is open until it is asked for. A first-use tip (dismissible, remembered) says where to look.

## Tier 2: sometimes (pulled into view, dismissed with Esc)

One dock slot under the editor, **one panel at a time**, with tabs: Output, Commands, Problems, Defines report,
Include list, Dry run, Game, Project files. It opens from the Workbench toggle, from a status-bar chip (the problem
count opens Problems), from the command palette, or from the first-use tip. It is closed by default, remembers its
height and whether it was open, and Esc closes it. It never changes the editor's width.

In context: hover a name for its value and definition, F12 goes to the definition, Shift+F12 lists the uses.

The **Define Manager** (status bar chip, Workbench bar, Ctrl/Cmd+Shift+D) is a dialog: every define of the project,
searchable and filterable, with switch, value, add, remove, where it is set and where it is tested.

## Tier 3: rarely (menus and dialogs)

- **Places**: Home, Desktop / Documents / Downloads when they exist, other folders and drives, bookmarks, recent
  folders, bookmark this folder, the Trash
- **File actions**: open, rename, download, move to the trash, new folder, upload, import, export, properties
- **Go to**: Go to Folder, Type a path, Home, bookmarks, keyboard shortcuts
- **View**: refresh, hidden files, expand, sort, list or icons
- **Editor actions**: Expand, Collapse, Format, Find, Go to line, language
- Workbench bar `...`: game, dry run, save to the project file, help; presets are in the Define Manager
- right-click menus on rows, tabs, the editor and the empty space

## Command palette

Ctrl/Cmd+K (or Ctrl/Cmd+Shift+P) lists every view and action (menus' items, the editor's, the Workbench's). If a
control is not on the main screen, it must be in the palette.

## Rules for new work

1. Default view: file list and editor only.
2. A control used less than most sessions goes behind a menu, the palette or a dialog.
3. Panels share the one dock slot; do not add a second always-open pane.
4. Popups (menus, popovers, tooltips) are children of `<body>`, fixed, flipped and shifted into the window: no pane can clip
   them. Dropdown buttons carry a caret and a label.
5. Every truncated text has a tooltip; every icon-only button has a name and a tip; one icon size (16px) and one
   spacing scale (4 / 8 / 12).
6. Nothing is told by colour alone.
7. Upload is never silent: every press ends in a dialog (what is missing, or the plan to confirm).

## Coming back

Closing the File Manager (to look at the game) and opening it again finds it where it was: folder, selection, search,
the open tabs with their unsaved edits and their dirty marks, the active tab, each cursor and scroll, the sidebar tab,
the Workbench drawer (open or closed, its height and tab). Closing never asks about unsaved edits. If a file changed on
disk meanwhile, the tab says so with Reload from disk / Keep my edits (an unedited tab is loaded again). This is kept in
memory for the run of the app, by the shell's key for the folder (`stateKey`); nothing is kept across a restart.

## The Game tab is a path, not a wall of buttons

Game stays under the Workbench's "More" (it is not used every session). Inside it, one calm **Next:** line says what to do
from what is known (pick a game, make a baseline, suggest defines, check, review, upload, verify), with five step buttons
(1 Game, 2 Baseline, 3 Defines, 4 Check, 5 Upload; a later step done counts the earlier ones as done or skipped). The
sections are the same ones as before, in that order; Tracked objects is folded under Check (open while nothing is tracked).
The result of Check is kept per project for the run of the app, so it is still there after another tab was shown, and the
status bar chip and the Upload dialog read it.

The report is grouped by what to DO: Needs your attention, Safe to take from the game, Nothing to decide. Kinds are in plain
words (the technical class is the tooltip). The Upload dialog says, at the plan, what the last check found that the upload
would replace (or that no check was made). After an upload it asks for the verify, and failure text says nothing is undone
automatically (gmpp has no rollback).

### The last check survives a restart (derived data)

The result of Check for changes is also kept in the editor's **cache**, so it is still there after the app is closed and
opened again. The cache is *derived data*: it lives outside the project (never in the project folder or in `.murcs`), it is
disposable (delete it and nothing is lost; check again), and it is rebuilt on demand. It holds only the last result per
project and game. The Go client keeps it as
`<settings folder>/cache/projects/<hash of the project's absolute folder>/check-<hash of the game>.json` (the settings folder
is `~/.wpmu`), written through a temporary file and renamed, with a schema number; a file that cannot be read, has another
schema or names another game is ignored. The bridge calls are `gmpp.cache.get / put / clear / fingerprint`, for the File
Manager only.

What is kept: the result, when it was taken, the game it was taken on (host:port, else the world's name) and a fingerprint
of what it was computed from (the tracked objects, the defines and the text of every project file). When the project and a
game come up, the check kept for that game is put back, worded as an earlier session's ("Checked 2 h ago (last session)."),
never as if it were fresh. It is called **stale**, calmly, when the fingerprint no longer matches ("Stale: your files changed
since; check again.") or it is older than 24 hours ("Stale: older than 24 hours; check again."). A stale check counts as not
checked for the next-step line and the chip, its report is shown but cannot be applied, and the Upload dialog does not quote
it as what the game holds. A check kept for another game is not shown. Pressing Check for changes replaces it.

### Verify against the game

After an upload the dialog asks for the verify (it is never automatic). It is also reachable later: the **Upload** step of the
Game tab, the Workbench `...` menu and the command palette all have "Verify against the game". It reads the game with the bound
connection and compares it with what the last upload sent; it is off, with a one-line reason, while no game is bound or there
is no upload of this run of the app to verify (the upload record is kept in memory).

### Recognising the game (is it the one existing/ came from?)

A game with no baseline is not a blank: when the project's existing/ is the decompile of the owner's own database and that
database is the game that is bound, the tool should say so. When a game is bound and has no baseline, one quiet, read-only
look runs in the background, once per bind and game: gmpp reads a bounded sample (at most 20, a spread over the objects
existing/ names; paced to the account's limit, with progress and a Stop button, never blocking) and compares each attribute with
the text existing/ holds. It says, in plain words in the Next line, the Game chip's tooltip and the Baseline section:

- **Original**: nearly all (97 % or more) attributes identical, every sampled object found: "This game matches your existing/
  files: it looks like the original database (N of M attributes identical). That makes it a good game to upload your new code
  to." One primary button, **Use it as this game's baseline** (existing/ exactly as it is becomes the game's baseline: nothing
  is rewritten and no game is read; the label existing/ had stays in the store).
- **Close**: mostly alike (60 % or more) but some differ: "The game has changed since existing/ was taken: N attributes
  differ." Use it / Check for changes; the differences are listed on demand under "Why it says this".
- **Not the same game**: objects missing or unrelated: "This does not look like the game existing/ came from." Match and
  Create baseline stay as they were.
- A game that already has a baseline is not looked at.

The Upload dialog says under "Send to" whether the chosen game is a **Good upload target** (original) or to take care
("close to existing/, but N differ: uploading replaces the game's changes"; "not the game existing/ came from"). Everything is
read-only until a button is pressed. The answer is derived data: kept in memory and in the editor's cache (kind `recognise`,
per project and game), so it survives a restart, worded as an earlier session's and stale on the same rules as the check
(files changed since, or older than 24 hours; a stale one is shown but not trusted, with Look at the game again).

### Never sideways, and chrome is not text

The File Manager's root, card, panes and the Workbench drawer never scroll horizontally: they are `overflow-x: hidden` with
`min-width: 0` children, long text wraps, and a wide table, diff or `pre` scrolls inside its own container (`.wpf-xscroll`, and
tables in the Game tab). The drawer's content scrolls inside the drawer (`overscroll-behavior: contain`). Dragging a text
selection past an edge scrolls the nearest scrollable ancestor even when it is `overflow: hidden`, so `holdSideways.ts` puts a
root or pane that got scrolled sideways back to 0. Chrome (tabs, step chips, buttons, labels, section titles, toolbars, the
status bar, sidebar rows, the editor gutter) is `user-select: none`; content (the editor text, command output, report cards,
diffs, tables, the Next line, status and alert text) stays selectable. A new control is chrome unless it shows text a person
may want to copy.

### Naming an open connection

A connection opened by address is called `host:port` (never `host,port`). **Name this game...** in the Game chip's menu (only
for a connection that is not a saved world) opens the app's rename dialog: the open session is renamed without reconnecting and
the tab, status bar, chip and "Send to" list follow. Saving a new world at the address of an open connection in the World
manager offers, in one line, "Use this name for the open connection". The game's profile id keeps the id it had while the
connection was named by its address.
