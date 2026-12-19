# Accessibility conformance: the whole interface, Accessibility mode off and on

Date: 2026-12-19. Scope: every screen and dialog of the desktop client (ui-common and ui-desktop; the native menus of the Go client
only by reading). Method: source reading, the rules of [accessibility-mode-review.md](accessibility-mode-review.md) Part 1 (92
sourced tips and the common-mistakes list) applied to each screen, `eslint-plugin-jsx-a11y`, axe-core through `vitest-axe` on every dialog
and screen in both modes, structural tests for what axe does not check, and computed WCAG contrast over the theme palettes.

**Nothing in this document was verified with a real screen reader** (NVDA, JAWS, Narrator, VoiceOver, Orca), and nothing was run in a
real browser or WebView. jsdom has no layout, so colour contrast, target size, zoom and reflow are covered by computation or by reading
CSS, not by looking. "Pass" below means "no finding in the checks listed", not "a person using a screen reader succeeded". The
[manual test script](#manual-test-script) at the end is what remains to be done.

Related: [accessibility-mode.md](accessibility-mode.md) (the mode, its keys and its own manual script), [accessibility-audit.md](accessibility-audit.md),
[accessibility-research.md](accessibility-research.md).

## What was changed in this pass (by area)

| Area | Change |
|---|---|
| Tooling | `eslint-plugin-jsx-a11y` (recommended rules) in ui-common's ESLint config. **85 findings in ui-common before, 0 after** (21 fixed in the markup, 64 justified in place with `eslint-disable-next-line ... -- reason`, none disabled in bulk). ui-desktop is not linted by its own config; run with ui-common's config: **34 before, 0 after** (9 fixed, 25 justified). The reasons are of five kinds: composite widgets that own a key handler while their children hold the focus, pointer-only backdrop clicks with an Esc route, dialog-opens-on-its-safe-button `autoFocus`, MXP/widget action links that are `<a role="button">` with no URL, and focusable separators (splitters). Unrelated findings that were already in main (9 `no-explicit-any` in `wp-mudart-render`, 1 `no-control-regex` in `api/ansi.ts`) are untouched, so `npm run lint` still reports those 10. |
| axe | Before: the mode work ran axe on the main screen, Preferences, Worlds and Quick Access in both modes and on the review pane (9 runs). After: **+76** App-level runs in ui-desktop `tests/a11y.screens.test.tsx` (18 dialogs x 2 modes, the 12 Preferences sections x 2 modes, main screen with a toast of each level, search bar, tab menu, app menu x 2 modes, 4 prompts x 2 modes), **+7** in ui-desktop `tests/files/a11y.files.test.tsx` (File Manager screen, the five toolbar dropdowns, context menu, command palette, Go to Folder, shortcuts sheet, every Workbench drawer tab and the More items, Define Manager, the "More" popover), **+3** in ui-common `tests/files/a11y.files.test.tsx` (web File Manager: list, open file, dropdown, context menu, question dialog). Colour-contrast is off in axe (no layout) and covered by `tests/a11y.contrast.test.ts` (27 tests). |
| Structure tests | ui-desktop `tests/a11y.structure.test.tsx` (30): every dialog in both modes is a labelled modal whose label is a heading, the page behind it is `inert` and `aria-hidden`, the focus is inside, Escape closes it and the focus returns to the input line; no positive `tabindex`, no duplicate id, every `aria-labelledby/describedby/controls/owns/activedescendant/errormessage` points at something. ui-common `tests/a11y.focustips.test.tsx` (3). |
| Violations axe and the structure tests found | (1) the File Manager's editor tab list held close buttons (`aria-required-children`); (2) the Workbench "More views" popover held `menuitem`s with no `menu` parent; (3) `<form role="alertdialog">` (`aria-allowed-role`) in the File Manager's question box; (4) a second `banner` landmark from `<header>` elements inside the File Manager (`landmark-no-duplicate-banner`, `landmark-unique`); (5) with the mode off the page behind a dialog was reachable by Tab and a virtual cursor (found by the structure test); (6) the legacy world tabs had no roving tabindex, arrows, `aria-controls`, tab panel or state in the name. All fixed. |
| Dialogs | The page behind any open dialog is `inert` and `aria-hidden` **in both modes** (it was only in the mode). A dialog whose body starts with a paragraph gets that paragraph as `aria-describedby`. Stacked dialogs: the newest is the live one, the older ones are inert until it closes. |
| World tabs, mode off | Same pattern as the mode's tabs: one tab stop (the front world's), Left/Right/Home/End move the focus, Enter or Space opens, `aria-controls` the world's tab panel (the panel now exists in both modes), the name says state and unread count and relay link, the close button is a pointer shortcut (`aria-hidden`, `tabindex=-1`) and Close is in the tab's menu (Menu key or Shift+F10). The look is unchanged. |
| File Manager | Editor tabs: roving tabindex, arrows, tab panel, close buttons out of the list (Close is in the tab menu). The question box is an `alertdialog` that is labelled and described (a `div`, not the `form`). `<header>` landmarks replaced. Sort buttons are named "Sort by Name, sorted ascending" (they were `columnheader` buttons outside any table, with `aria-sort`, which is invalid there); the `aria-multiselectable` on a list was removed (selection is `aria-pressed` on each row). Workbench: "More views" is a real `menu` (arrows, first item focused, Escape returns). Diff lines say "Added:" or "Removed:" in text for a reader (the `aria-label` on a plain div was never spoken); the `+`/`-` stay visible. |
| Names | 23 `aria-label`s on plain `span`/`div`/`p` (not spoken by most readers) now sit on an element with a role (`img` for badges and marks, `group` for blocks). |
| Forms | Quick connect and Rename: required fields are `required` and `aria-required`, the error `<p role="alert">` has an id and the fields point at it with `aria-describedby` and `aria-invalid`. The key-capture field of Preferences no longer swallows Escape and Tab (it trapped Escape), and its hint is `aria-describedby` text (`aria-description` is not in ARIA 1.2). |
| Menus | `role=menu`, `menubar` containers are programmatically focusable (`tabindex=-1`) in all web menus; `<hr role=separator>` redundancy removed. |
| Contrast | `themes/contrast.ts`: `themeTokens` now guarantees 4.5:1 for `--ui-text-dim`, `--ui-accent`, `--ui-danger`, `--ui-warn`, `--ui-ok` against the panel, the alternate panel and the output background, makes `--ui-accent-text` readable on the accent, and adds `--ui-control-border` (3:1 against the same surfaces) that buttons, inputs, selects and textareas use for their edge (WCAG 1.4.11). Built-in themes before: 29 failing pairs in 6 of the 7 themes (the 3:1 control-edge pairs included; high-contrast was clean). Player themes get the same guarantee, so no theme file can make unreadable chrome. The theme JSON files themselves live in the engine repo and were not edited. |
| CSS | `styles/a11y.css` (imported last): a focus ring where a stylesheet had removed it (`.output`, Quick Access search, help page), 24px pointer targets (Accessibility mode and touch screens: a real minimum size; the normal look: a larger transparent hit area on the few small status and input-line buttons; a 24px hit area for splitters), `prefers-contrast: more` (borders and dim text raised to full contrast, thicker focus ring), `forced-colors: active` (system colours, borders on controls, selected/current/pressed shown by an edge and a mark, status dots get a border, `Highlight` focus ring), reduced motion for scrolling and SVG animation (the global `prefers-reduced-motion` rule in `app.css` already covered CSS animations). |
| Tooltips | `a11y/FocusTips.tsx`: a control with a `title` shows it on keyboard focus too (WCAG 1.4.13: dismissible with Escape, does not cover the focused control, hidden from the tree because the name is already spoken). |

## The matrix

Cell values: **Pass** (no finding in the checks named in the column legend), **Fixed** (a finding was fixed in this pass), **SR** (needs a real
screen reader to confirm), **Gap** (known gap, listed below), **n/a**. Columns: *Name* = every control has name, role, state; *Kbd* = keyboard
operable, no trap, Esc closes transient UI; *Focus* = focus moves in, returns, visible indicator, order; *Pattern* = the standard widget
pattern; *Contrast* = text 4.5:1 and UI 3:1 by computation over the built-in themes (not measured on screen); *Motion* = prefers-reduced-motion;
*Zoom* = 200% and text scaling; *axe* = axe-core in jsdom, both modes (colour contrast excluded); *SR* = needs a real screen reader.

Every row's *Contrast* cell is **Pass (computed)** for the theme tokens and **Gap (not measured)** for colours written directly in a
stylesheet (some `rgba()` shadows, hover tints and `opacity` dimming), which no check here reads. *Zoom* is **Gap** for every row: see "Known gaps".
*SR* is **SR** for every row by definition; it is not repeated in each cell.

| Screen or dialog | Name | Kbd | Focus | Pattern | Contrast | Motion | axe off/on | Notes |
|---|---|---|---|---|---|---|---|---|
| Skip links, window title | Pass | Pass | Pass | Pass | Pass | n/a | Pass/Pass | title "World (state) - WaypointMU" (mode work) |
| World tabs (mode on) | Pass | Pass | Pass | Pass (tabs, roving, panel) | Pass | n/a | n/a/Pass | mode work; unchanged |
| World tabs (mode off) | Fixed | Fixed | Fixed | Fixed (tabs, roving, panel); Gap: the `+` button is inside the tablist | Pass | n/a | Pass (with `aria-required-children` off)/n/a | the `+` and the legacy flex layout (`.tabbar > *` rules, drag regions) keep it in the list; the mode's tabs are the correct form |
| Output pane | Pass | Pass | Fixed (ring when focused with the mode off) | Pass (`role=log`, not live) | Pass | Pass | Pass/Pass | virtualised: the review pane is the reading route (mode) |
| Input line | Pass | Pass | Pass | Pass | Pass | n/a | Pass/Pass | Tab and Escape differ by mode, by design |
| Status bar | Pass | Pass | Pass | Pass (not a live region) | Pass | n/a | Pass/Pass | clock is `aria-hidden`, none in the mode |
| Header buttons, header menu (desktop) | Pass | Pass | Pass | Fixed (menu containers focusable, separators) | Pass | n/a | Pass/Pass | icon-only buttons have names; `title` tips now also show on focus |
| In-window menu bar (Windows/Linux) | Pass | Pass | Pass | Fixed (as above) | Pass | n/a | Gap (not run in axe; the header menu is) | SR |
| Quick Access (palette) | Pass | Pass | Fixed (focus ring on the search box) | Pass (combobox, activedescendant, modal) | Pass | n/a | Pass/Pass | |
| Worlds / World manager | Pass | Pass | Pass | Pass | Pass | n/a | Pass/Pass | long form: error text is `role=alert`; field association not checked field by field |
| Quick connect | Fixed (required, invalid, error association) | Pass | Pass | Pass | Pass | n/a | Pass/Pass | |
| Rename, Away, Connection settings | Fixed (Rename) / Pass | Pass | Pass | Pass | Pass | n/a | Pass/Pass | |
| Preferences, 12 sections | Fixed (key field) | Fixed (key field Escape) | Pass | Pass | Pass | Pass | Pass/Pass (12 x 2) | section list, fields, hints; the Accessibility section was not touched (other worker) |
| Help browser | Pass | Pass | Pass | Pass (tree, treeitem, `toolbar`) | Pass | Pass | Pass/Pass | |
| History | Pass | Pass | Pass | Pass (listbox, options, activedescendant) | Pass | n/a | Pass/Pass | |
| About, Diagnostics, Diagnostic log, Script log | Pass | Pass | Pass | Pass | Pass | n/a | Pass/Pass | |
| Bug report (and screenshot editor) | Pass | Gap (the screenshot region editor is pointer-only; the report can be sent without it) | Pass | Pass | Pass | n/a | Pass/Pass | |
| Update settings (Preferences) | Pass | Pass | Pass | Pass | Pass | n/a | Pass/Pass | covered by the Preferences runs |
| Libraries, Packages, Mudlet repository, Package settings | Pass | Pass | Pass | Pass | Pass | n/a | Pass/Pass | |
| Layout settings, Widget manager | Pass | Pass | Pass | Pass | Pass | n/a | Pass (mode off only: not mounted in the mode) | decorative widgets and the drag-to-arrange layout are out of the mode; arranging by keyboard exists in the dialog |
| Permission, question, package prompt, certificate, microphone consent | Pass | Pass | Pass | Pass (labelled, described by the first paragraph) | Pass | n/a | Pass/Pass (4 x 2) | consent and certificate: first control is the safe one |
| First-run screen-reader dialog | Pass | Pass | Pass | Pass | Pass | n/a | Pass/Pass (mode work) | |
| Search bar | Pass | Pass | Pass | Pass (`role=search`) | Pass | n/a | Pass/Pass | |
| Toasts | Pass | n/a | n/a | Pass (error alert, others status) | Pass | Pass | Pass/Pass | |
| Tab menu, context menus (web) | Pass | Pass | Fixed (focusable container) | Pass (`menu`, `menuitem`) | Pass | n/a | Pass/Pass | |
| Emoji picker, icon picker | lint only | lint only | lint only | lint only | Pass | n/a | Gap (not run in axe) | read and linted (jsx-a11y), never opened under axe |
| MXP / Pueblo links, output links | Pass | Pass | Pass | Pass (`a role=button` for actions, `a href` for URLs) | Pass | n/a | Pass (via output) | hint is a `title`: also shown on focus now |
| Input resize handle, splitters | Pass | Pass (arrows) | Pass | Pass (`separator`, value, label) | Pass | n/a | Pass | hit area now 24px |
| File Manager: list, toolbar, dropdowns | Fixed (sort buttons) | Pass | Pass | Fixed | Pass | Pass | Pass/n-a (not in the mode) | |
| File Manager: editor tabs | Fixed | Fixed | Fixed | Fixed (tabs, roving, panel) | Pass | n/a | Pass | |
| File Manager: command palette, Go to Folder, shortcuts, question box | Fixed (question box) | Pass | Pass | Fixed (alertdialog) | Pass | n/a | Pass | |
| Workbench drawer tabs, "More" views | Fixed ("More views" menu) | Fixed (arrows in the menu) | Pass | Fixed | Pass | Pass | Pass | |
| Game tab, Define Manager, diff and report views | Fixed (diff lines) | Pass | Pass | Pass | Gap (the diff tints are 18% mixes of ok/danger; the `+`/`-` and the words carry the meaning, the text on the tint was not measured) | n/a | Pass | |
| CodeMirror editor | n/a | n/a | n/a | n/a | n/a | n/a | excluded | out of scope by decision (the mode switches it off) |
| DevTools row and panels (developer tools) | not examined in depth | | | | | | not run | lint-justified only; off in the mode |
| Widgets, GPlus layouts, docks, Mudlet overlay, viewscreens | not examined in depth | | | | | | not run | decorative or developer content, off in the mode; lint-justified |
| Native menus (macOS menu bar, Windows frameless menu) | n/a | n/a | n/a | OS | n/a | n/a | n/a | not changed; the OS draws them. On Windows the page-drawn menu is the in-window bar above |

## Known gaps (do not claim these as done)

1. **Legacy world tabs, mode off**: the `+` (new connection) button sits inside the tablist element. The structure that fits the pattern
   exactly is the mode's (`a11y/AccessibleTabs.tsx`). The axe runs with the mode off skip `aria-required-children` for this one reason.
   Fix when the header CSS (child-combinator rules in `chrome.css` and `window-controls.css`, the title-bar drag regions) is reworked.
2. **Zoom, text scaling and reflow (1.4.4, 1.4.10)**: nothing here measured them. The base font is set in px (`body` 13px; the output font is a
   preference in px), `body` has `min-width: 600px` and the app shell is `overflow: hidden`, so reflow at 320 CSS px (400% zoom of a 1280 window) fails by design.
   Page zoom to 200% of a normal desktop window (640 CSS px) should work; text-only scaling is not supported. A browser run is needed.
3. **Contrast on screen**: the theme tokens are guaranteed by computation; colours written into stylesheets directly (shadows, hover tints, `opacity` for
   disabled and dim text, game colours) were not measured. Game colours are lifted by the "minimum contrast" preference (default 3:1, which is below 4.5:1).
4. **Pointer-only functions**: the bug-report screenshot region editor; drag to move/resize some panes (keyboard alternatives exist for dialogs: Alt+Shift+Arrows, splitters: arrows); the
   drag-arranged widget layouts (arranging by dialog exists).
5. **Close buttons of tabs** are pointer-only shortcuts now (Close is in the tab menu, Menu key or Shift+F10); the key is not discoverable from the tab. A visible hint or a
   shortcut (not Ctrl+W: it closes the window on some platforms) is a decision for the owner.
6. **Tooltips**: the browser's own `title` stays hover-only; `FocusTips` adds the focus case. A touch long-press tip exists only in the File Manager (`Tooltip.tsx`).
7. **Disabled submit buttons** hide the reason from keyboard and screen reader users (Quick connect, Rename). Best practice is to keep them enabled and report the error; changed only
   the error association here.
8. **DevTools, widgets, GPlus, Mudlet overlay**: not examined beyond lint; they are off in Accessibility mode.
9. The 10 lint errors that main already has (not a11y) remain.

## What could not be verified without NVDA, JAWS, VoiceOver, Narrator or Orca

- How any reader announces: the tab strips (roving focus, "tab, Cairn, connected, selected, 1 of 3"), the dialogs (title heading as label, first paragraph as description, the
  `inert` background in browse mode), the Quick Access combobox, the File Manager editor tab list and its panel, the "More views" menu, the diff lines ("Added:"), the focus
  tips, the required/invalid fields and their alerts.
- Whether `inert` + `aria-hidden` on the background keeps each reader's virtual cursor inside the dialog in WebView2, WKWebView and WebKitGTK; whether the polite status
  and `ariaNotify` regions of the mode speak in all three (see accessibility-mode.md "Not verified").
- Whether `aria-hidden` on a focusable-by-mouse close button (tabindex -1) causes a "hidden focus" announcement when clicked.
- Whether `role="img"` on the unread/TinyFugue badges is read in the right place in the tab's name (the tab has its own `aria-label`; the badges are inside it and
  hidden from the name).
- Forced-colours rendering on Windows High Contrast (the rules were written from the CSS system-colour keywords, never seen), `prefers-contrast: more` on macOS.
- Zoom to 200% and 400%, text-only scaling, the contrast of colours that are not tokens.
- Anything in the DevTools, widget, GPlus, dock and Mudlet screens.

## Manual test script

Follow the setup of "Manual test script" in [accessibility-mode.md](accessibility-mode.md) (readers, speech viewer, the builds). Do each group with the mode **off and on** unless it
says otherwise, and note reader, version, platform and what was heard.

1. **Play screen** (accessibility-mode.md steps 3 to 8). Mode off: Tab through the page: the skip link, the header, the tab strip is one stop, Left/Right move along the tabs and read
   "name, connected, N unread", Enter opens one, Shift+F10 opens its menu with Close; the close x is not reachable by Tab and is not read. The output is a stop with a visible ring.
   The status bar is not read as it changes.
2. **Dialogs** (steps 9 and 10, then each of: Worlds, Quick connect, Rename, Preferences, Help, History, About, Diagnostics, Diagnostic log, Script log, Bug report, Libraries,
   Packages, Mudlet repository, Away, Connection settings). For each: the title is read as the dialog's name, the first paragraph as its description, browse mode cannot reach the
   page behind, Tab stays inside, Escape closes and the focus returns to where it was. In Quick connect and Rename: leave Host empty or type a bad name: the error is read when it appears
   and the field says "invalid".
3. **Preferences**: every section: each control is read with its label, hint and state; the key-capture field (Input) takes a key, and Escape and Tab leave it.
4. **Prompts**: provoke a permission question (a package that asks for the network), a yes/no question, a text prompt, an untrusted certificate, the microphone consent: each takes the
   focus on its safe or primary button, is read with its description, and answering returns the focus.
5. **Menus**: the header menu and the in-window menu bar (Windows/Linux, Alt), the tab menu, a File Manager context menu: arrows, Home/End, Escape, the first item is read when opened.
6. **Help and History**: the help tree reads level and position, History's list reads "N of M" and the selected entry; both keep the cursor where it was after Escape.
7. **File Manager** (mode off only): open a folder and a file: the list rows say selected/not (`aria-pressed`); the editor tab strip reads "tab, name, selected" and Left/Right move; the
   command palette (Ctrl+K), Go to Folder, shortcuts, a Delete question; the Workbench drawer tabs and the More views menu; the Define Manager; open a game diff and hear "Added:"
   and "Removed:".
8. **Visual**: with the screen reader off: Windows High Contrast on (selected tab, selected option, status dots and focus ring are visible), macOS "Increase contrast", OS reduced
   motion on (no animation anywhere, also in the busy indicators), zoom to 200% in each dialog (nothing clipped or overlapping), Tab through the header to see the focus tips and
   Escape to dismiss one.
9. **Both themes families**: switch through all seven built-in themes and look at the dim text, the status badges, the control edges and the focus ring.

Report anything that differs from the matrix by editing the row and moving the cell to Gap, with the reader and version.

## The accessible shell (wp-screenreader)

Rows for the shell and its pages; columns as above. Nothing is **SR** confirmed: no real reader was run. See
[accessibility-shell.md](accessibility-shell.md) for the technology matrix (screen readers, braille, magnifiers, voice control, switches, OS settings).

| Part | Name | Kbd | Focus | Pattern | Contrast | Motion | Zoom | axe | Notes |
|---|---|---|---|---|---|---|---|---|---|
| Landmarks and outline (banner, Commands, Worlds, main, Send a command, Status; one h1) | Pass | Pass | Pass | Pass | Pass (system colours) | n/a | SR | Pass | structure snapshot test |
| Skip links, tab order (under 20 stops) | Pass | Pass | Pass | Pass | Pass | n/a | n/a | Pass | `shell.test.tsx` |
| Toolbar (one tab stop, 12 commands, wraps) | Pass | Pass | Pass | Pass (toolbar) | Pass | n/a | Pass (rem, flex-wrap) | Pass | 44 px targets |
| Menu (7 items, capability gated) | Pass | Pass | Pass | Pass (menu) | Pass | n/a | n/a | Pass | Escape returns focus |
| Worlds list, Switch world, Quick Access | Pass | Pass | Pass | Pass (list of buttons) | Pass | n/a | Pass | Pass | voice-name walker |
| Preferences page, Worlds page, Accessibility manager | Pass | Pass | Pass | Pass (native forms) | Pass | n/a | SR | Pass | changes announced and written as text |
| Voice control (Label in Name, unique names) | Pass | n/a | n/a | n/a | n/a | n/a | n/a | n/a | `voice.ts` over every shell screen; real Dragon, Voice Control, Voice Access: untested |
| Braille (plain lines, text for every cue) | SR | SR | SR | n/a | n/a | n/a | n/a | n/a | untested on a display |

## Sighted-look check of the conformance pass (before and after)

Headless Chrome, 1280 by 800, the app in the browser preview with the mock engine, the parent of the conformance commits (7ab8ce5) against `main`, all seven built-in themes, the
shell, Worlds, Preferences, History and the File Manager preview (dark and light). Element boxes of every button, tab, menu item and select were compared.

What the pass had changed for sighted users:

1. A global `min-height: 24px` made five controls taller: the mute button of the status bar (14 to 24 px, the status bar grew 3 px), the emoji button (20 to 24), History and
   Multi-line (22.8 to 24) and the timestamp toggle (21 to 24). Nothing else, and the File Manager toolbar, the Workbench bar, the world tabs and the header did not change.
2. Every button, input, select and textarea got a lighter edge (`--ui-control-border`, 3:1): clearly visible on the dark themes (WaypointMU edge `#2a3a66` became `#5e6c8f`).
3. The contrast guarantee moved text colours a little: dim text, accent, danger, warn and ok in the light theme (colour distance 8 to 18 of 441), danger in the dark theme (36).
   The five other themes did not change.

Decision:

- **Pointer targets:** the 24 px minimum applies in Accessibility mode and on coarse pointers. In the normal look the small controls keep their size and get a transparent
  hit area (`::after`, 6 px above and below), which meets 2.5.8 and changes no pixel. Measured after: zero boxes differ from before in every screen.
- **Control edges:** the 3:1 edge applies in Accessibility mode, under `prefers-contrast: more` and in forced colours. The normal look keeps the theme's own border. 1.4.11 for
  control edges is therefore met in those modes and is a deliberate Gap in the normal look (the theme's border, which a theme author chose).
- **Text colours:** the 4.5:1 guarantee stays always on. The largest shift is a slightly lighter red in the dark theme, and a slightly darker dim text, accent and warn in the light
  theme; none changes a theme's character, and a theme that fails by a lot is still nudged only as far as needed.
- Zoom: 640 CSS px wide at device scale 2 (200 percent): the page does not scroll sideways (scrollWidth 640) in the shell, Worlds and Preferences; the world tab strip scrolls inside
  itself, as designed.
