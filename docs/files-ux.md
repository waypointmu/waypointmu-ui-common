# File Manager and mini IDE: what is shown, and when

One rule decides every control: **how often does someone want it?** Sort it into a tier. A new control goes in the
lowest tier that still lets people find it.

## Tier 1: always visible (editing stays roomy and calm)

- the file list with names, sizes and where you are (breadcrumb), Back / Forward / Up
- search, **New**, and one **More** button
- the open file's tab with its unsaved dot, **Save**, one **Editor actions** button
- the text itself
- one slim status bar: Files toggle, `Ln, Col`, language, encoding, line ends, and for a project the error / warning
  counts, `N defines on` and the **Workbench** toggle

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

- **More** (file list): selected-item actions, new folder, upload, import / export, Go to Folder, Trash, hidden files,
  sort, view, expand the browser, keyboard shortcuts, properties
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
4. Every truncated text has a tooltip; every icon-only button has a name and a tip; one icon size (16px) and one
   spacing scale (4 / 8 / 12).
5. Nothing is told by colour alone.
