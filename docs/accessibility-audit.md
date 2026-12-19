# WaypointMU desktop client: accessibility audit (screen reader and keyboard-only play)

Date: 2026-12-19. Read-only audit of ui-common, ui-desktop, the Go client (Wails) and the engine.
Method: source reading and greps with file:line evidence, plus a few computed contrast ratios. No screen reader
was run: every "a screen reader would ..." statement is derived from the markup and must be confirmed in the
verification steps below. Not examined in depth: the DevTools panels (ui-desktop/src/devtools), GPlus screens,
the Mudlet overlay, the Game tab report and any diff view (none found in the files audited; see section 4).

Rating scale: works / partial / missing / risky. Severity (from a blind player's view): blocker (stops or badly
degrades playing), major, minor.

Paths are relative to /Users/rock/mush/squat unless noted. U = waypointmu-ui-common, D = waypointmu-ui-desktop,
C = waypointmu-client, E = waypointmu.

---------------------------------------------------------------------------------------------------------------

## Executive summary

1. There is more accessibility work than usual already: a skip link, a `role="log"` output pane, a labelled
   `Command input`, a real modal Dialog (labelled, `aria-modal`, focus trap, Esc, focus restore), tablist/tab on the
   world tabs, `role=menubar/menu/menuitem` web menus, a combobox command palette in the File Manager, a keyboard
   operable splitter, reduced-motion CSS, a minimum-contrast setting, and an opt-in "Screen-reader mode" that mirrors
   new lines to a live region. The foundations are sound; the gaps are in the play loop itself.
2. The output pane is a virtualised list (only visible rows plus 20 overscan are in the DOM:
   U/src/components/output/OutputPane.tsx:108-119, :484-509), with `aria-live="off"` (:476). In a screen reader's
   browse/review mode the player can only reach roughly one screenful of recent text; the rest of the 20,000-line
   scrollback does not exist as DOM. Line-by-line history review is not possible with a screen reader's own commands.
3. The only path that speaks new game text is the opt-in LiveRegion (U/src/components/output/LiveRegion.tsx), off by
   default (U/src/api/types.ts:1574 `screenReader: false`) and fragile when on: `aria-atomic="true"` with the whole
   batch replaced every 400 ms, only the last 50 lines kept, identical consecutive text is not re-announced, no
   priority or flood control, and the foreground session only.
4. The "Screen-reader mode" checkbox promises "decoration and motion are skipped"
   (U/src/components/dialogs/prefs/tabs.tsx:1280) but `screenReader` is read in exactly one place (LiveRegion.tsx:7).
   Nothing is skipped. The label over-promises.
5. The status bar is `<footer role="status">` (U/src/components/statusbar/StatusBar.tsx:34) and contains a clock or
   connection timer that re-renders every second (U/src/App.tsx:267 tick, StatusBar.tsx:98-108). A polite live
   region that changes every second can make NVDA/JAWS speak the time over the game. This is likely the single worst
   noise source and is an easy fix.
6. Focus handling around the input line is the opposite of VIPMud: typing while the output pane has focus does
   nothing (no handler anywhere forwards keys to the input; grep finds none), Tab inside the input inserts a tab
   character (U/src/lib/keymap.ts:66, :303-304) so the keyboard is trapped in the input unless the user knows
   Shift+Tab, and Esc clears the typed line (keymap.ts:65, :305). The output pane has `tabIndex={0}` with
   `outline: none` (U/src/styles/app.css:257), so it is a silent tab stop.
7. The output cannot be edited by accident (not contenteditable, not a textarea), which is the Mush Reader problem
   solved by design. It also cannot overflow the way a notepad window does: the buffer is a ring (U/src/state/buffer.ts:101-109,
   cap 20000). Good.
8. Keyboard operability is mostly present, but ARIA semantics are uneven: tabs have `role=tab` but no roving tabindex,
   no arrow keys, no tabpanel (U/src/components/tabs/TabBar.tsx:52-90); the desktop Quick Access list has
   `aria-selected` but no `aria-activedescendant`/combobox so arrow-key selection is silent
   (D/src/components/chrome/QuickPalette.tsx:57-90); the File Manager list is a `<ul aria-multiselectable>` of
   toggle buttons with a stray `role=columnheader` (U/src/files/FileList.tsx:66-110).
9. Platform layer: nothing disables the web view's accessibility tree, and all three web views (WKWebView, WebView2,
   WebKitGTK) expose it. Risks: the default Windows title bar is frameless "integrated" with a page-drawn menu bar and
   caption buttons (C/internal/platform/titlebar.go:44-49, C/main.go:97); the window title is never updated with
   world/connection state; there is no TTS or braille path (the "speech" feature is speech-to-text only,
   E/app/engine/speech.go:13-17).
10. Test infrastructure for accessibility is essentially absent: one live-region test (D/tests/app.test.tsx:395-410),
    no axe-core, no jsx-a11y ESLint rules (U/eslint.config.js, package.json), no a11y tests under U/tests. Cheap wins
    are listed in section 7.

### Top 5 blockers (for a blind player)

1. B1 Output history is not reviewable with a screen reader (virtualised DOM, `aria-live="off"`, focusable pane with
   no focus indicator).
2. B2 New text is not spoken by default, and the opt-in live region is lossy and not flood-safe.
3. B3 Focus does not return to the input when typing in the output; Tab is trapped in the input and Esc wipes the line.
4. B4 The status bar `role="status"` live region ticks every second (clock/elapsed) and will interrupt or drown game output.
5. B5 State changes that matter (connection lost/restored, `--More--` pause, background activity, input history recall,
   dialogs/toasts of error level) are either not announced or announced at the wrong politeness.

---------------------------------------------------------------------------------------------------------------

## 0. What already exists (inventory)

| Item | Evidence |
|---|---|
| Skip link "Skip to input" | U/src/App.tsx:337-342, `.skip` CSS app.css:106-120 (only link; no "skip to output") |
| Screen-reader mirror (opt-in) | U/src/components/output/LiveRegion.tsx:1-53; mounted U/src/App.tsx:388 |
| Accessibility preferences page | U/src/components/dialogs/prefs/tabs.tsx:1272-1306 (Screen-reader mode, Minimum contrast 0/3/4.5/7) |
| `role="log"` output, labelled | U/src/components/output/OutputPane.tsx:474-477 |
| Command input labelled | U/src/components/input/InputLine.tsx:1055-1058; password: PasswordInput.tsx:54 |
| Modal dialog pattern | U/src/components/dialogs/Dialog.tsx:216-224 (`role=dialog`, `aria-modal`, `aria-labelledby`), focus trap :170-188, Esc :157-162, restore :150-153 |
| Splitter with keyboard | U/src/components/input/ResizeHandle.tsx:94-104 (`role=separator`, valuenow/min/max, tabIndex 0) |
| Reduced motion | U/src/styles/app.css:806-817, 1103-1112, 2231; codeeditor.css:214; busy/BusyIndicator.tsx:12; gplus store.ts:104 |
| Busy announcer | U/src/components/busy/BusyIndicator.tsx:79 (sr-only polite) |
| Web menus | D/src/components/menu/MenuBar.tsx:508-530, D/src/components/chrome/AppMenu.tsx:98-228 |
| File Manager palette, context menu | U/src/files/CommandPalette.tsx:45-88 (combobox + activedescendant), ContextMenu.tsx:112-131 |
| Editor Esc-then-Tab escape | U/src/files/CodeArea.tsx:210-218,248-250; D/src/components/codeeditor/CodeEditor.tsx:108-146 |
| Tooltip with `aria-describedby`, keeps own name | U/src/files/Tooltip.tsx:3,93,125 |
| Not present | `prefers-contrast`, `forced-colors`, `axe`, `jsx-a11y`, any `tests/*a11y*`, `aria-activedescendant` in QuickPalette, `inert`, `document.title` updates |

---------------------------------------------------------------------------------------------------------------

## 1. Output pane

| Aspect | Rating | Evidence / finding |
|---|---|---|
| DOM structure | risky | `useVirtualizer` (OutputPane.tsx:108-119) renders `items` only (:466, :484); rows are absolutely positioned with `transform: translateY` (:496). Overscan 20 (:24). Roughly 50-100 rows exist at any time out of up to 20000 (cap: U/src/api/types.ts:1565). |
| Role | partial | `role="log"` + `aria-label="Game output"` (:474-475) is the right role, but `role=log` implies `aria-live="polite"`, and the code explicitly sets `aria-live="off"` (:476), so nothing is announced from it by design. |
| Live announcements | partial | Handled by the separate LiveRegion (see below), not by the log. |
| Flooding at high line rates | partial | LiveRegion batches at 400 ms and truncates to the last 50 lines (LiveRegion.tsx:24-34): the flood is bounded, but lines beyond 50 per batch are silently lost to the screen reader user. No rate limit across batches, no way to interrupt. |
| Scrollback cap | works | Ring in the engine (E/app/engine/output.go:17-50, default 20000, engine.go:243) and the window (U/src/state/buffer.ts:101-109, trims with 5% hysteresis, `droppedFront`). Older lines are re-fetched on scroll (`loadOlder`, OutputPane.tsx:262-276). The buffer never "fills up so new text can't be read": it drops the oldest. |
| Text selection / copy | works | Plain DOM text, `::selection` styled (app.css:88). Box-drawing runs are wrapped in spans but copy as text (StyledRuns.tsx:10-24, 100). |
| Line-by-line review by keyboard | missing | Native caret navigation does not exist (not a text field). In browse mode a screen reader can walk the rendered DOM only; reading with Down-arrow past the viewport edge relies on the virtualiser scrolling and re-rendering, which it does only through the `scroll` event (:278-304). Home/End/PageUp/PageDown are app hotkeys (global-keys.ts:151-162). There is no "previous line / next line / read last N lines" command. |
| Focusable | risky | `tabIndex={0}` (:477) but `.output { outline: none }` (app.css:257), and the global `:focus-visible` rule (app.css:84) loses to it. A focused log has no visible indicator and a screen reader may announce "Game output, log" on every Tab pass. |
| Editable | works | Not editable. |
| Typing while it has focus | missing | No keydown handler on `.output`, no forwarding. `global-keys.ts` handles only specific shortcuts. Printable characters typed in the output are dropped. |
| Colour / ANSI | partial | Colour is applied by inline style (StyledRuns.tsx:26-34); bold/dim/italic/blink are classes; no text alternative. The text itself is unchanged, which is what a screen reader reads, so colour-only meaning is lost to the blind player (inherent) and not available as optional speech (e.g. "bold", "red"). `minContrast` lifts game colours to 3:1 by default (types.ts:1569), good for low vision. |
| Images | partial | `<img alt={img.alt}>` (PictureRun.tsx:59); depends on the sender providing alt text. |
| Links / MXP / Pueblo | partial | `<a href="#" role="button">` for MXP actions (StyledRuns.tsx:79-92) and real `<a href>` for URLs (:95-107). Reachable by Tab, but with only ~70 rows rendered the Tab order is unpredictable, and the hint is in `title` (hover/long-press), not a visible or announced description. No keyboard way to "activate the nth link in recent output". |
| Rules / art | partial | `<span role="separator">` for rules (StyledRuns.tsx:75). ASCII art and box-drawing characters are read out character by character (no `aria-hidden` option for decoration); the "Screen-reader mode ... decoration skipped" label (tabs.tsx:1280) is not implemented. Block-art runs make text transparent but still readable (StyledRuns.tsx:56-64). |
| `--More--` / pause | risky | Pause logic (U/src/lib/pause.ts, more.ts) is visual: a `<button class="jump-live">` appears when paused (OutputPane.tsx:515-524). It is not a live region, so nothing is announced when it appears; `aria-label` is set only for the TF pager (:519). The status bar shows `--More--` (StatusBar.tsx:79-81) inside the ticking `role=status`. A screen reader user who reads upward (scroll event) will trigger `pauseOnScroll` (default true, types.ts:1575) and silently stop following. |
| Timestamps | partial | Optional (default off, types.ts:1567). When on, `aria-hidden="true"` (LineRow.tsx:49-51), i.e. never spoken. A blind player cannot hear when a line arrived. Toggle button in the status bar has `aria-pressed` (StatusBar.tsx:91-97). |
| Background sessions | partial | Unread count badge on tab with `aria-label` on a bare `<span>` (TabBar.tsx:107): `aria-label` on a generic span is not reliably exposed. LiveRegion only follows the foreground session. |

### LiveRegion detail (U/src/components/output/LiveRegion.tsx)

- Off unless `screenReader` is true (:7, :48); default false (types.ts:1574). A first-time blind user will hear nothing
  until they find Settings > Accessibility. There is no first-run prompt.
- `aria-atomic="true"` (:49) plus replacing the entire text node: some screen readers re-read the entire region, others
  detect only the diff. If two consecutive batches have identical text, React does not change the DOM and nothing is
  spoken (a repeated "You are hungry." is lost).
- `polite` queue: when output arrives faster than speech, NVDA/JAWS build a backlog that is read minutes later; there is
  no flush/cancel.
- Only `kind !== 'echo'` is filtered (:28). System lines, errors, GMCP-injected lines and channel chatter all speak with equal priority.
- `lastSeq` is reset when switching the foreground session (:19-22): backlog is not read (good) but new lines that arrived
  while another tab was foreground are never spoken.
- Not tied to focus: speaks even when the user is reading output or editing in a dialog.
- `\n` joined into an `sr-only` div with `white-space: pre-wrap` (app.css:97-104): relies on the screen reader honouring line breaks in live updates; many speak it as one run.

### Defects

| ID | Defect | Severity |
|---|---|---|
| O1 | Virtualised DOM: no line-by-line history review for screen readers | blocker |
| O2 | Live region off by default, no first-run offer | blocker |
| O3 | Live region lossy (50-line cap, identical-text dedupe), no flood control/flush | blocker |
| O4 | No type-to-focus redirect from output to input (VIPMud behaviour) | blocker |
| O5 | Pause (`--More--`/scroll-up) is silent; reading history auto-pauses | major |
| O6 | Focusable log with `outline: none` | major |
| O7 | Timestamps `aria-hidden`; no way to hear them | minor |
| O8 | Decoration (box drawing, rules, ASCII art) is read; "decoration skipped" claim is false | major |
| O9 | MXP link description only in `title`; no keyboard link list | minor |
| O10 | Unread badge uses `aria-label` on a span | minor |

---------------------------------------------------------------------------------------------------------------

## 2. Input line

| Aspect | Rating | Evidence / finding |
|---|---|---|
| Label/role | works | `<textarea aria-label="Command input">` (InputLine.tsx:1055-1058). The game's own prompt is a `span.game-prompt` with `title` (:1047-1049), not associated (`aria-describedby`) with the textarea, so the prompt text (e.g. "HP: 30 >") is not announced on focus. |
| Multi-line | partial | A textarea with `rows`; Shift+Enter makes a newline (keymap.ts:64); Enter submits (:63). An "editor" mode toggle exists (button `aria-pressed`, :1167-1169). Not announced when the mode switches. |
| History navigation | risky | Up/Down and C-p/C-n replace the text programmatically (InputLine.tsx:858-905). NVDA/JAWS usually speak the new line when the caret moves in a focused edit, but with a React-controlled value reset this is inconsistent across NVDA/JAWS/VoiceOver; the recalled command is not announced via a live region, and the position in history ("3 of 20") is not conveyed. Verify per reader. |
| Password input | works | `type="password"`, `aria-label="Password input"` (PasswordInput.tsx:54-55). Typed characters are echoed as bullets by the reader, which is the normal behaviour. |
| Completion | partial | Only the emoji shortcode popup: `aria-autocomplete`, `aria-controls`, `aria-activedescendant`, `role=listbox/option` (:1058-1060, :1178-1184), which is the correct pattern. No command or name completion. |
| Key conflicts with screen readers | partial | See below. |
| Browse vs focus mode | partial | The textarea is a native edit control so NVDA/JAWS switch to focus mode automatically; Enter, arrows, Home/End are consumed by the app via `preventDefault` (:858-905) which is expected inside an edit control. Esc clears the line (keymap.ts:65): NVDA users press Esc to leave focus mode, JAWS uses NumPad Plus, so a stray Esc loses typed text. |
| Tab key | risky | `Tab: 'tab'` inserts a tab character (keymap.ts:66, :303-304) so Tab does not move focus out of the input. Only Shift+Tab leaves. WCAG 2.1.2 (no keyboard trap) violation from a blind user's view. Escape-then-Tab exit exists only in the code editors, not here. |
| Disabled input | partial | `disabled` with `placeholder={disabledReason}` (:1062): a disabled textarea is not focusable, so the reason is not discoverable by Tab; it should be `readOnly` with `aria-describedby`. |

### Shortcut conflict check

- Screen reader modifiers: NVDA = Insert / CapsLock, JAWS = Insert (and CapsLock in laptop layout), VoiceOver = Ctrl+Option (VO), Narrator = CapsLock/Insert.
  The app never binds Insert or CapsLock (grep of global-keys.ts, keymap.ts): no direct conflict. Good.
- Ctrl+Alt+I (devtools, global-keys.ts:25-31): on Windows, AltGr is reported as Ctrl+Alt; AltGr+I on layouts that
  use it for a character would open devtools. F12 as well. Minor.
- VO-style chords (Ctrl+Option+X): the app mostly requires `!ctrl` for Alt-only combos (Alt+Digit, global-keys.ts:51)
  and `ctrl && !alt` for Ctrl combos, so VO chords pass through. OK.
- Alt+letter is used by the input line (M-b, M-f, M-d, keymap.ts:42-54). On Windows the in-window menu bar uses
  access keys (AppMenu.tsx header comment); verify that Alt+F/B/D in the input is not captured by menu access keys.
- Alt+1-9 (switch world), Ctrl+Tab (cycle worlds), Ctrl+` (cycle windows), Ctrl+O, Ctrl+R, PageUp/PageDown, End, F1
  (global-keys.ts). PageUp/PageDown are `preventDefault`ed everywhere outside dialogs (:152-160), including in browse mode: they
  scroll the log instead of the screen reader's own page navigation.
- Alt+Shift+Arrow resizes the input line (InputLine.tsx:855-860) and nudges dialogs (Dialog.tsx:164-176): both
  unannounced and unrelated to a screen reader user's goals; potential clash with reader "select" commands is low.

### Defects

| ID | Defect | Severity |
|---|---|---|
| I1 | Tab inserts a tab char: keyboard trap | blocker |
| I2 | Esc wipes the line with no undo and no announcement | major |
| I3 | History recall and mode changes (editor/multiline) not announced | major |
| I4 | Game prompt not tied to the input (`aria-describedby`) | major |
| I5 | Disabled input is not focusable; reason not discoverable | minor |
| I6 | PageUp/PageDown/End hijacked globally | minor |
| I7 | AltGr + Ctrl+Alt+I collision | minor |

---------------------------------------------------------------------------------------------------------------

## 3. Navigation and focus

| Aspect | Rating | Evidence / finding |
|---|---|---|
| Tab order | partial | Order follows DOM: header/tabs, workspace (output tab stop, then input), status bar buttons. The output pane is the first main stop and silent (O6). |
| Skip links | partial | One: "Skip to input" (App.tsx:337-342). No "Skip to output", no "Skip to world tabs". |
| Landmarks | partial | `<main aria-label="Session ...">` (SessionView.tsx:56), `<main aria-label="Home">` (ConsoleView.tsx:13), `<header>` (App.tsx:353, :365), `<footer role=status>` (StatusBar.tsx:34), `role=search` (SearchBar.tsx:66), `<nav>` in Help and World Manager. Missing: the tab bar and menu bar are not in a `<nav>`/`role=navigation`; the status bar's `footer` also carries `role=status`, overriding its `contentinfo` landmark role. |
| Dialogs: role, label, modal, trap, Esc, restore | works | Dialog.tsx:150-188, :216-224. Caveats: the page behind is not `inert` or `aria-hidden` (the backdrop is a sibling), so virtual cursor can still wander out of the modal in browse mode (NVDA/JAWS honour `aria-modal` inconsistently). Focus restore targets `document.activeElement` at open time; if that node was removed, focus is lost (:150-153). Mouse-only close on backdrop is fine. Quick Access (D QuickPalette.tsx:45) is `role=dialog` without `aria-modal` and has no focus trap or restore; the File Manager palette (CommandPalette.tsx:45-48) has `aria-modal` but no verified trap. |
| Esc | works | Dialog and menus handle Esc and stop propagation. |
| Command palette semantics | risky | File Manager palette: combobox + listbox + activedescendant = correct (CommandPalette.tsx:68-82). Desktop Quick Access (QuickPalette.tsx:57-90): `<input>` + `role=listbox` of `<button role=option>` with `aria-selected`, no `role=combobox`, no `aria-controls`/`aria-activedescendant`, focus stays in the input: arrowing changes selection silently (nothing is spoken). |
| World tabs | partial | `role=tablist` + `role=tab` + `aria-selected` (TabBar.tsx:52-90). Missing: roving tabindex, Left/Right/Home/End, `aria-controls`, `role=tabpanel` on the session area, unread/state in the tab's accessible name (badge `aria-label` on span, :107). Alt+1-9 and Ctrl+Tab are provided as shortcuts (global-keys.ts:51-66) but not announced anywhere. The close "x" has a name (`Disconnect NAME`, :132). Tab context menu by `ContextMenu` key (:89-93): good. |
| Menus | partial | Web menu bar uses `role=menubar/menu/menuitem(checkbox/radio)` with arrows/Esc (MenuBar.tsx:484-530, AppMenu.tsx:92-171): good. macOS uses the native NSMenu (C/internal/platform/menu_darwin.m, menu.go): good. Gaps: items inside `role=menu` are `<button>`s focused programmatically, but `aria-activedescendant`/roving is not needed; need to verify `aria-expanded` closes and that focus returns to the trigger. |
| Icon-only toolbar buttons | works | Header buttons have `aria-label` (DesktopHeader.tsx:160-227, TabBar.tsx:143-211, WindowControls.tsx:23-55, files IconButton.tsx:25). |
| Tooltips | partial | Files tooltips are focus-capable and `aria-describedby` (Tooltip.tsx:93); elsewhere `title=` only (TabBar.tsx:59,87, StatusBar.tsx). `title` carries real information (link state, charset, timer details) that keyboard/screen reader users do not reliably get. |
| Toasts | partial | `<div role="status" aria-live="polite">` (App.tsx:137); errors are not `role=alert`; auto-dismiss after 6 s (:131-133) and only the first is dismissed per tick: a user reading with a screen reader may miss them. |
| Status bar | risky | See B4: `role="status"` footer with a per-second clock/timer (App.tsx:267, StatusBar.tsx:98-108). Connection state changes (Connected/Ended/Link detached) change text inside that same region so they might be spoken among clock updates, or lost; there is no dedicated assertive announcement for "Disconnected". Ended banners use `role="status"` (EndedBanner.tsx:61) and error `role="alert"` (:67): good. |
| Unread/activity indicators | partial | Tab badge and "Active: N" (StatusBar.tsx:74-77). Visual and badge-only; nothing spoken when another world gets new output. |
| Resizable panes | partial | Input resize handle is keyboard operable with `role=separator` (ResizeHandle.tsx:70-104). Dialog resize (`resizable` grip) has no keyboard alternative: Dialog.tsx only offers move (Alt+Shift+Arrows), not size. Dock panes were not audited. |
| Drag-only interactions | partial | Dialog move has a keyboard alternative; File Manager drag-and-drop between folders (FileList.tsx:134-137, `draggable`) has Cut/Copy/Paste or Move via the context menu? Not verified; confirm a "Move to..." menu item exists. |
| Window title | missing | `document.title` is not set to the world/connection state (only gplus popped widget and speech listening change it, SpeechConsent.tsx:39). A screen reader announces the window title when switching apps. |
| Focus indicators | partial | Global `:focus-visible` outline 2px accent (app.css:84-87) with exceptions: output pane (:257), menus use background change (`outline: none`, app.css:1137, 1215), theme-waypointmu.css:143, help.css:55,67, codeeditor.css:77. Menus replace outline by a filled background, which is acceptable if contrast is adequate. |

### Defects

| ID | Defect | Severity |
|---|---|---|
| N1 | Status bar live region ticks every second | blocker |
| N2 | Connection state and activity changes not announced assertively | major |
| N3 | Tabs lack roving tabindex/arrows/tabpanel | major |
| N4 | Quick Access: no combobox/activedescendant, no trap/restore | major |
| N5 | Page behind modal not inert | major |
| N6 | Window title not updated | minor |
| N7 | Toast: error not alert, auto-dismiss 6 s | major |
| N8 | Information only in `title` | minor |
| N9 | Dialog cannot be resized by keyboard | minor |
| N10 | Tab bar / menus not in a navigation landmark; status `role` hides contentinfo | minor |

---------------------------------------------------------------------------------------------------------------

## 4. File Manager, editor, workbench

| Aspect | Rating | Evidence / finding |
|---|---|---|
| File list roles | risky | `<ul aria-multiselectable="true">` (FileList.tsx:104-110) is not a valid use (that attribute belongs to `listbox`/`grid`/`tree`). Each row is a `<button aria-pressed aria-current>` (:128-135): "toggle button pressed" is announced instead of "selected". Header cells use `role="columnheader"` on `<button>` inside `role="row"` but without a `grid`/`table` ancestor (:66-70, :97): invalid ARIA tree. Detail columns (size, modified, type) are spans, not cells, so a reader says "name, size, date" as one run. |
| Selection semantics | partial | Ctrl/Shift multi-select works by mouse (`onPick`); keyboard handled by `onListKey` (FilesPanel.tsx:1992-2000) - not verified in detail. |
| Context menus | works | Menu key and Shift+F10 (FilesPanel.tsx:2330-2338) and `role=menu` (ContextMenu.tsx:112-131) with focus into the first item (:44). |
| Dialog | works | `role=dialog aria-modal aria-label` (FilesPanel.tsx:2362-2366). Same inert caveat as N5. |
| Open-file tabs | partial | `role=tablist/tab/aria-selected` (:2434-2441) without arrows/tabpanel; unsaved marker is `aria-label` on a span (:2447). |
| CodeMirror 6 editor | partial | `contentAttributes` sets `aria-label` and `aria-multiline` (CodeArea.tsx:163-170). CM6 gives a real `contenteditable` with `role=textbox`; NVDA/JAWS read characters and lines well in focus mode; VoiceOver is more variable. `lineWrapping`, `drawSelection` (custom selection layer: native selection is hidden but the caret reads fine). Tab: Esc-then-Tab exits (CodeArea.tsx:210-218, :248-250) - good but undocumented in the UI; there is a tip system (EditorStatus.tsx:55-62) which could host it. |
| Line/column | partial | A status line shows the cursor position (EditorStatus, D EditorPane.tsx:130 `aria-label="Cursor position"`), but it is not a live region and not spoken when the caret moves. |
| Diagnostics | risky | Lint markers use line-class + `title` (CodeArea.tsx:150-157) and gutter icons with `aria-label` (:124). No diagnostics panel or F8-style "next problem" (grep: no `lintKeymap`, no `openLintPanel`). The Problems tab lists them (ResultsPane.tsx:81) but is only reachable through the tab strip. Errors are never announced as the user types. |
| Folding | partial | `foldGutter()` and `foldKeymap` present (CodeArea.tsx:176, :255); gutter markers are mouse targets; keyboard folding via Ctrl+Shift+[ ] (CM default). Not announced. |
| Workbench tabs | partial | `role=tablist/tab` with `aria-selected` and, in ResultsPane.tsx:86, `role=tabpanel`; no arrows, no `aria-controls`. Sidebar tabs (ProjectSidebar.tsx:68,133) same. Headings `<h3>` exist for Includes/Outline (:143-146). |
| Tables | partial | PackagesSection table has `aria-label` but `<th>` without `scope` (WorldPackagesSection.tsx:204-208); Emoji table uses `scope="col"` (EmojiPicker.tsx:280-284); no `<caption>` anywhere. The Define manager and the Game tab report were not found in these files and are not audited. |
| Diff views | not audited | No diff component located. If added, +/- must carry text ("added"/"removed"), not colour alone. |

### Defects

| ID | Defect | Severity |
|---|---|---|
| F1 | File list ARIA invalid (ul+multiselectable, buttons+aria-pressed, orphan columnheaders) | major |
| F2 | Editor: no announcement of diagnostics, cursor, fold state; no next-problem key | major |
| F3 | Esc-then-Tab not discoverable | minor |
| F4 | Workbench/sidebar/editor tabs lack arrows/aria-controls | minor |
| F5 | Tables lack `scope`/captions | minor |

---------------------------------------------------------------------------------------------------------------

## 5. Visual and motion

| Aspect | Rating | Evidence / finding |
|---|---|---|
| Contrast of the built-in dark theme | works | Computed (WCAG): output text #d8e2ef on #0b1020 = 14.5:1; chrome text #e3ecf8 on panel #0f1630 = 15.0:1; textDim #93a6c2 on panel = 7.2:1; accentText on accent = 12.0:1; danger #ff6b6b on panel = 6.4:1. Non-text: panel border #2a3a66 on panel = 1.6:1 (below the 3:1 non-text guidance for borders that define controls). ANSI dark blue #0000aa on #0b1020 = 1.4:1, which `minContrast` default 3 corrects (types.ts:1569, tabs.tsx:1286-1306). Other themes were not computed. |
| Forced colours / high contrast | missing | No `forced-colors` or `prefers-contrast` media query anywhere. Windows High Contrast users get UA overrides; custom `outline`/background-only states (menus, selected rows) may vanish. |
| Reduced motion | works | `prefers-reduced-motion` blocks in app.css:806-817 (also stops `.blink`, animates to dotted underline), 1103-1112, 2231; BusyIndicator uses the query. The app does not offer its own override (no "reduce motion" setting independent of the OS). |
| Focus visibility | partial | see section 3. |
| Zoom / text size | partial | Font sizes in CSS are px (57 `font-size: Npx` declarations in app.css, 0 rem). The output font size is an app setting (`fontSize`); the chrome does not scale with browser zoom per rem, though webview zoom (Ctrl +/-) scales px too. Check that the Wails webview zoom is not disabled. Layout has `min-width: 600px` (app.css:45): at 400% zoom it will scroll horizontally. |
| Target size | partial | Tab close "x" and header icons are small (12-16 px SVGs); not measured. Target 24x24 CSS px (WCAG 2.2 AA). |
| Colour-only information | risky | Status glyphs have text alongside (StatusBar.tsx:42-44 "Connected"/"Ended"), good. Tab state is a class (`tab ended`, `tab connecting`) and a coloured dot `aria-hidden` (TabBar.tsx:97): the accessible name of an ended tab does not say it ended. Unread badge colour only plus count. Search highlights `hl`/`hl-cur` are colour/background only (StyledRuns.tsx:46). Lint line classes `wpf-line-error/warn` rely on colour plus a gutter icon. |

---------------------------------------------------------------------------------------------------------------

## 6. Platform layer (Wails)

| Aspect | Rating | Evidence / finding |
|---|---|---|
| Web view accessibility on each OS | works (unverified) | Wails v2 uses WKWebView (macOS, exposes the DOM to VoiceOver), WebView2/Chromium (Windows, UIA tree, NVDA and JAWS use the IAccessible2/UIA browser mode; Narrator works), WebKitGTK (Linux, AT-SPI; Orca supports WebKitGTK in browse mode but with lower fidelity than Firefox/Chromium, notably live regions and `aria-activedescendant`). No code in C/main.go:90-125 or C/internal/ disables accessibility; there are no `grep` hits for accessibility, NSAccessibility, UIA or AT-SPI anywhere in the client. Windows `Windows.Options` has no `WebviewGpuIsDisabled` or accessibility flag. |
| Frameless / custom title bar | risky | Windows default is `TitleBarIntegrated` (titlebar.go:44-49), `Frameless: true` on non-macOS integrated (main.go:97). The page draws the menu bar and the caption buttons (D WindowControls.tsx:19-55, labelled "Minimise/Maximise/Close", in a `role=group`). Custom caption buttons are inside the page DOM, so they are found by Tab, but the OS-level title bar UIA node, system menu (Alt+Space), snap and `Win+arrow` rely on the frame guard (C/internal/frameguard). Risk for NVDA/Narrator: the window title and the frame buttons come from page content; set `document.title` (N6) and consider `system` as the default when a screen reader is running (Windows: `SPI_GETSCREENREADER`, macOS: VO status). Linux defaults to `system` (good). macOS uses the native traffic lights with `titlebar_darwin.go`. |
| Native menus | works | macOS: NSMenu (menu_darwin.m, menu.go): fully accessible to VoiceOver. Windows/Linux: web menu bar (MenuBar.tsx) with correct roles (see section 3). |
| Native dialogs | works | Open/Save panels are native (C/internal/app/app_dialogs.go). |
| Notifications | partial | Attention (dock bounce/flash/badge) in C/internal/platform/attention_*.go, badge.go; these are visual attention cues. A true OS toast notification that the screen reader reads (Windows Action Center, macOS Notification Center) for "tell" or "page" was not found; check `internal/app/app_attention.go` for what triggers it. |
| Keyboard shortcut registration | works | Shortcuts are web `keydown` handlers (global-keys.ts). No OS-level global hotkeys located that would clash with reader keys. |
| Direct speech / braille output | missing | `E/app/engine/speech.go` and `C/internal/app/app_speech.go` are speech-to-text (a microphone recognizer, `-tags wpmu_speech`, `SpeechStatus{Available,Compiled,Backend,OnDevice}`), consent via SpeechConsent.tsx. There is no TTS and no braille path. Options to add one: (a) rely on live regions (current), (b) call the platform speech API through Wails (NSSpeechSynthesizer/AVSpeechSynthesizer, SAPI/Windows.Media.SpeechSynthesis, speech-dispatcher), (c) screen reader direct APIs (NVDA controller client DLL, JAWS COM `FSAPI`, VoiceOver `NSAccessibilityPostNotification` with announcement, Tolk library on Windows, `SRAL`). For VIPMud-like parity (interrupt, per-channel voices), (c) is what MUD clients use. |
| Engine -> window line flow | works | E/app/engine/session.go:340-345 pump batches network events; rings per session (output.go:17-50); the window receives lines via events and a scrollback API; /limit filters (output.go:21-24). Nothing is dropped between engine and window except at the ring cap. |

---------------------------------------------------------------------------------------------------------------

## 7. Testing infrastructure

- Existing: one test (D/tests/app.test.tsx:395-410) that the LiveRegion batches lines. No a11y tests in U/tests (grep for `a11y|axe|aria` in tests: only incidental).
- Absent: `jest-axe`/`vitest-axe`/`@axe-core/playwright` in package.json (checked U/package.json, D/package.json); `eslint-plugin-jsx-a11y` in U/eslint.config.js.
- Cheap additions:
  1. Add `eslint-plugin-jsx-a11y` (recommended preset, warn level first). Catches `aria-label` on spans, invalid roles, click handlers without keys, missing labels. Effort S.
  2. Add `vitest-axe` and a test per major surface (Dialog, TabBar, StatusBar, OutputPane, InputLine, QuickPalette, FileList, MenuBar) running `axe` in jsdom with `color-contrast` disabled (jsdom has no layout). Effort S-M.
  3. A "live region contract" test: the status region must not change text on `tick()` (assert no mutation in `role=status` across a faked second), the LiveRegion keeps ordering and does not lose lines at 500 lines/s. Effort S.
  4. A keyboard smoke test with `@testing-library/user-event`: Tab sequence from the output reaches input; Esc/Tab behaviours; type-in-output redirects. Effort S.
  5. Playwright against the Vite dev build with `@axe-core/playwright` for real layout contrast and focus order. Effort M.

---------------------------------------------------------------------------------------------------------------

## Prioritised fix plan

Notation: S = under a day, M = a few days, L = a week or more. Risk: regression risk for existing behaviour.
Manual verification must use real readers: NVDA 2025+ with Firefox-free WebView2 (Windows 11), JAWS 2025, Narrator,
VoiceOver on macOS (Cmd+F5), and Orca on Linux.

### Phase 1: blockers that stop a blind player playing

**P1.1 Silence the status bar clock (S, low risk).**
Scope: U/src/components/statusbar/StatusBar.tsx. Remove `role="status"` from the `<footer>` (use `role="contentinfo"`/default), keep a separate sr-only `role="status"` that updates only on state transitions (Connected, Ended, Link detached, `--More--` on/off, Suspended). Give the ticking clock/timer `aria-hidden="true"` or `role="timer"` with `aria-live="off"`, plus a key (for example Ctrl+Alt+T... choose a non-conflicting key, see P4) that speaks the time and elapsed time on demand.
Verify: NVDA/JAWS: stay on the game for 30 s: no time announcements. Disconnect the game: "Disconnected from NAME" heard once. Test: render StatusBar, advance fake timers by 5 s, assert no change inside any live region.

**P1.2 Make the live region reliable and on by default for screen reader users (M, medium risk).**
Scope: U/src/components/output/LiveRegion.tsx, U/src/api/types.ts (defaults), prefs/tabs.tsx, App.tsx.
 - Replace "replace whole text, atomic" with an append-only list of `<div>` per line inside `aria-live="polite" aria-atomic="false" aria-relevant="additions"`, trimming old children (keep about 100) so the screen reader announces only additions. Use unique keys so identical lines are announced.
 - Remove the 50-line truncation; cap by characters and drop with an explicit "N lines skipped" notice, and offer a "flush speech" key that clears the region.
 - Flood control: coalesce in 150-250 ms windows; above a rate threshold (for example 30 lines/s) switch to summary mode ("40 new lines") and expose the full text through review commands (P1.3).
 - Offer the mode on first run: detect `window.matchMedia('(prefers-reduced-motion)')` is not a reader signal; instead ask at first launch ("Are you using a screen reader?") and add an engine flag the Go client can answer with the OS screen-reader state (Windows `SystemParametersInfo(SPI_GETSCREENREADER)`, macOS `NSWorkspace.isVoiceOverEnabled`, Linux GSettings `org.gnome.desktop.a11y.applications screen-reader-enabled`).
 - Also announce the foreground session only, but add per-world "announce background activity" (see P4).
Verify: NVDA and JAWS: run a scripted game that emits identical lines 20 times; hear 20. Emit 500 lines/s for 5 s; no multi-minute backlog; "skipped" notice heard. VoiceOver: confirm that the polite appends are spoken.

**P1.3 Reviewable history that does not depend on the virtualised DOM (L, medium-high risk).**
Scope: new component U/src/components/output/ReviewPane.tsx plus handle.ts, OutputPane.tsx, global-keys.ts.
 - Keep the virtualised visual pane but mark it `aria-hidden`-free for sighted use; for screen reader mode, render a second, non-virtualised, read-only "Review" view (a `role=document` or plain `<pre>` list of the last N lines, N configurable, default 1000) that is reachable by a key (for example F6 or Ctrl+Shift+R) and by a landmark. It must be a real DOM so browse mode, find, line navigation, and copy all work.
 - Provide VIPMud-style review commands that speak into the live region: previous/next/first/last line, "read last N lines", "read the current line again" (see Phase 4 for the full set).
 - Alternatively, render all rows when `screenReader` is on and cap by scrollback setting; measure the cost at 20000 lines (likely too slow), so prefer the separate capped review view.
Verify: NVDA browse mode: Up/Down arrows move line by line through 1000 lines; copy works; JAWS virtual cursor same; VoiceOver: VO+Down. Test: DOM contains N rows when review is open; Playwright arrow navigation.

**P1.4 Return focus to the input when typing in the output (S, low risk).**
Scope: U/src/components/output/OutputPane.tsx (and the new ReviewPane), U/src/components/input/InputLine.tsx, global-keys.ts.
 - On `keydown` in `.output` (and the review pane) with a printable key and no Ctrl/Alt/Meta (or Backspace, Enter), focus the input and re-dispatch the key (insert the character). Do not intercept navigation keys (arrows, PageUp/Down, Home/End, Tab, Esc) or screen reader modifiers (Insert, CapsLock, Ctrl+Alt).
 - Make the pane focusable only through an explicit shortcut and give it a visible focus ring; set `tabIndex={-1}` by default so Tab does not stop on a silent pane (leave the review pane as the explicit stop).
 - Add "Alt+O / Ctrl+Shift+I: focus input/output" with an announcement ("Input", "Output").
Verify: NVDA browse mode on the review pane, type "look" and Enter: focus moves to input and the command is sent. Test: user-event type in `.output` then expect textarea value.

**P1.5 Fix the input keyboard trap and destructive Esc (S, low risk).**
Scope: U/src/lib/keymap.ts, InputLine.tsx.
 - Tab moves focus (to the next control), Ctrl+I/Ctrl+Tab? No: keep literal tab insertion on `C-v Tab`/`C-Tab` only. Make it a setting for TinyFugue purists.
 - Esc: do not clear a non-empty line; make it a two-step (first Esc announces "Press Escape again to clear") or move clear to Ctrl+U (already killed line, with yank). Keep the TF keymap option.
Verify: NVDA focus mode: Tab leaves input; Esc leaves focus mode without wiping text. Test: keymap unit tests.

**P1.6 Pause and buffer state announcements (S, low risk).**
Scope: OutputPane.tsx (pause button), pause.ts, a shared `announce()` helper (see P2.1).
 - When pause starts/ends: polite "Output paused, N new lines" / "Resumed". Make the jump button an `aria-live` addition and give it an accessible name always.
 - Do not pause because a screen reader moved the review pane; pause is for the visual pane only.
 - Announce when scrollback trims on a very large `droppedFront`? Not required (ring behaviour is fine), but add an `Output buffer: 20000 lines kept` line in the review pane header.
Verify: JAWS: scroll up with PageUp, hear "paused, 12 new"; End key: "live".

### Phase 2: full keyboard operability, dialogs, tabs, menus, names/roles

**P2.1 Central announcer service (S).** Scope: new U/src/lib/announce.ts + one persistent pair of regions (polite and assertive) mounted once in App.tsx next to LiveRegion. Route Toasts, connection changes, history recall (I3), mode changes (editor/multiline), unread background activity, and errors through it. Toast errors use assertive; stop auto-dismissing while a screen reader mode is on (N7).
Verify: NVDA speech viewer shows each announcement exactly once.

**P2.2 Input: describe the game prompt and history (S).** Scope: InputLine.tsx. `aria-describedby` to the prompt span; announce recalled history items with position ("3 of 20: look") through P2.1; announce editor/multiline toggles.

**P2.3 World tabs pattern (S-M).** Scope: TabBar.tsx. Roving tabindex, Left/Right/Home/End, `aria-controls` to the session `main` (`role=tabpanel`), accessible name includes state and unread ("Cairn, connected, 3 unread"), switching with Alt+N announces the world name.

**P2.4 Quick Access combobox (S).** Scope: D/src/components/chrome/QuickPalette.tsx. Copy the File Manager palette pattern (combobox, listbox, `aria-activedescendant`, `aria-controls`), add `aria-modal`, a focus trap and focus restore.

**P2.5 Modal isolation (S).** Scope: Dialog.tsx, App.tsx. Apply `inert` to the app root while a dialog is open (fallback `aria-hidden` on the siblings). Restore focus to the opener, falling back to the input when the opener is gone. Add keyboard resize (Ctrl+Alt+Arrows or in-dialog "Make larger") (N9).

**P2.6 Landmarks and skip links (S).** Scope: App.tsx, TabBar, MenuBar. Wrap tabs and menus in `<nav aria-label>`, give the output region a labelled landmark, add skip links "Skip to output review" and "Skip to world tabs". Keep status as `contentinfo` (P1.1).

**P2.7 Replace `title`-only information (S).** Scope: TabBar.tsx, StatusBar.tsx. Put the content in `aria-label`/visually hidden text or `aria-describedby`; add `aria-label` only on elements with a role (badges become `<span role="img">` or hidden text).

**P2.8 Window title (S).** Scope: U App.tsx effect + Go `runtime.WindowSetTitle`. "WORLD (Connected) - WaypointMU", updated on foreground/state change, with an unread count when backgrounded.

**P2.9 Forced colours and contrast (M).** Scope: app.css and theme-waypointmu.css. Add `@media (forced-colors: active)` rules that restore outlines and borders (`outline: 2px solid Highlight`, `border: 1px solid CanvasText`, selected rows with `Highlight`), `prefers-contrast: more` increases borders to 3:1 and uses `minContrast` 4.5 automatically, and an in-app "Reduce motion" override. Raise `--ui-border` to 3:1 on controls.

**P2.10 Windows title bar default under a screen reader (S).** Scope: C/internal/platform/titlebar.go. When the OS reports a screen reader (SPI_GETSCREENREADER), default to `system` (native frame) unless the user chose otherwise; add a setting description.
Verify: Narrator and NVDA announce the window title and the native caption buttons.

### Phase 3: File Manager, editor, workbench

**P3.1 File list semantics (M).** Scope: U/src/files/FileList.tsx, FilesPanel.tsx. Use `role="listbox"` (or `role="grid"` in details mode with real `row`/`gridcell`/`columnheader` and roving tabindex) and `aria-selected` instead of `aria-pressed`; announce selection count in a status line. Keep drag-and-drop optional with "Move to..." in the context menu.
Verify: NVDA browse: "list box, 14 items", arrow keys read name, size, modified; space selects ("selected").

**P3.2 Editor announcements (M).** Scope: CodeArea.tsx, CodeEditor.tsx, EditorStatus.tsx. Add a polite live region for: diagnostics count changes, "Line 12, column 4" on request (a shortcut, not on every move), fold open/closed. Add `lintKeymap` (Ctrl+Shift+M opens the problems panel, F8/Shift+F8 next/previous problem) and make the lint panel `role=list`. Document "Esc then Tab leaves the editor" in the editor's `aria-description`/hint.
Verify: NVDA focus mode: type an error: hear "1 error" once; F8 reads the problem text.

**P3.3 Tab strips and tables (S).** Scope: FilesPanel.tsx, ProjectSidebar.tsx, ResultsPane.tsx, WorldPackagesSection.tsx. Shared `Tabs` component with arrows/roving/`aria-controls`; `scope` on `th`; `caption`.

**P3.4 Diffs and colour-only meaning (S).** Scope: wherever diff/lint lines are drawn. Add text prefixes or `aria-label` ("added", "removed", "error", "warning") to colour-coded rows; search highlight gets an underline plus a count announced by `aria-live` (already present at SearchBar.tsx:97).

### Phase 4: optional

- **P4.1 Direct speech/braille layer (L).** A Go-side `Announce(text, interrupt, channel)` API exposed through Wails: macOS `NSAccessibilityPostNotificationWithUserInfo` with `NSAccessibilityAnnouncementRequestedNotification`, Windows through Tolk/SRAL or UIA `UiaRaiseNotificationEvent`, Linux via speech-dispatcher or AT-SPI. Benefits over live regions: immediate interrupt, no dependence on browser live-region quirks, separate voices. Keep live-region mode as the fallback.
- **P4.2 Review-cursor commands (M).** Previous/next/first/last line, previous/next word or character, read current line, read all new, read lines N-M, copy line, jump to next/previous link or prompt. Bind to NumPad-like defaults and to customisable keys; avoid Insert/CapsLock/Ctrl+Alt chords.
- **P4.3 Sounds (M).** Earcons for connect/disconnect, new line in another world, pause, error (the audio engine already exists: U/tests/audio.engine.test.ts, U/src/audio). Per-event enable and volume.
- **P4.4 Per-user verbosity and Accessibility preferences panel (M).** Extend prefs/tabs.tsx:1272-1306: announce timestamps, announce ANSI attributes (bold, colour names) optionally, skip decoration (box-drawing, rules, repeated punctuation), announce echo of sent commands, read prompts, group/ungroup line-by-line vs paragraph, history position announcement, timer announcements, maximum announce rate, auto-pause behaviour, tab behaviour in the input.
- **P4.5 Timestamps on request (S).** Key to speak the time of the current review line, and a setting to prefix spoken lines with time.
- **P4.6 Channel mute/gag and routing (M).** Per-world rules ("do not speak lines matching ...", "speak with priority ...", "route to a separate review buffer") using the existing trigger system, so chatter does not bury combat output.
- **P4.7 Hotkeys (S).** A documented, remappable set of accessible hotkeys with an in-app cheat-sheet page (U/src/files/ShortcutsHelp.tsx exists for files; add one for the client) and a keyboard help page announced via F1.

### Suggested sequencing

1. P1.1, P1.4, P1.5, P1.6 (small, high value) -> ship and test with the blind player.
2. P1.2 + P2.1 (live region and announcer) -> second round of testing.
3. P1.3 (review pane) which is the largest piece; prototype first with a capped DOM.
4. P2.x in order 2.3, 2.4, 2.5, 2.6, 2.8, 2.9, 2.10.
5. P3.x; then Phase 4 by feedback.

### Cheap automated safety net (do first)

- `eslint-plugin-jsx-a11y` (warn).
- `vitest-axe` suites for the surfaces above.
- A live-region contract test and a focus/keyboard flow test (Tab order, Esc, type-to-input).

### Open questions for the blind tester

1. Which reader and browser engine combination matters most (NVDA + WebView2, JAWS, VoiceOver, Orca)?
2. Do they want the live region to speak every line, or only when the output pane is not being reviewed?
3. Preferred review keys (NumPad layout like VIPMud/JAWS, or arrows in a review pane).
4. Should timestamps, ANSI attributes and box art be spoken or silent?
