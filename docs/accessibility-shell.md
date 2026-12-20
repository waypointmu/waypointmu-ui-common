# The accessible shell (wp-screenreader)

While Accessibility mode is on, the window is not the standard window with parts removed. It is a shell of its own, built for someone who
cannot see the screen and for screen readers, braille displays and voice control. It lives in the in-repo package
`packages/wp-screenreader` (the `wp-` name is the in-repo convention of `wp-mudart-render`; `waypoint-*` names are for downloadable
mudcpk packages). It is compiled into the app, not downloaded, and the app swaps to it live in the same window.

This note is the design: landmarks, tab order, headings, what is in and out and why, the package boundary, the live switch, the settings
page and the assistive technology matrix. What the mode turns off, key by key, is in [accessibility-mode.md](accessibility-mode.md)
("What the mode shows"); the Accessibility manager is in [accessibility-manager.md](accessibility-manager.md); the speech filter in
[speech-filter.md](speech-filter.md); what a game may learn in [accessibility-privacy.md](accessibility-privacy.md).

## The shell: landmarks, headings, tab order

| Order | Landmark | Contents |
|---|---|---|
| 1 | skip links | Skip to input, Skip to output, Skip to worlds (visible on focus) |
| 2 | `banner` (`header`) | the application name as text, the **Menu** button, the one `h1` (the world's name, or "No world open"), the state of the world as text (not live), on a frameless Windows or Linux window the host's window buttons |
| 3 | `navigation` "Commands" | the accessible toolbar (WAI-ARIA toolbar, one tab stop, arrows, Home, End, Escape to the input) |
| 4 | `navigation` "Worlds" | `h2` "Worlds" and a list of buttons: "Cairn" (the current one has `aria-current`), "Trek, 12 new, important". Replaces the tab strip. When the front world has disconnected, a status notice follows (see below). |
| 5 | `main` | the game output (and the review pane over it). With no world open: the home console. |
| 6 | `form` "Input" | `h2` "Input" and the input line. The focus lands here when the mode turns on. |
| 7 | `contentinfo` "Status" | one line of text, never a clock |

Outline: `h1` world, `h2` Worlds, `h2` Input. Dialogs have their own `h2` and sections are `h3`.

The tab order is the table order and is short: three skip links, Menu, **one** stop for the toolbar, one stop per open world, the output,
the input line and the few buttons next to it. There is no hover-only control, no timer, no drag, no icon-only control and no custom widget:
everything is a native `button`, `a`, `input`, `select`, `textarea` or list. The test `shell.test.tsx` keeps a structure snapshot of the
whole outline; a change to it is a change to this table.

### How it differs from the standard shell

The standard shell has a header of tools, a tab strip, widgets, docks, graphics, the File Manager and a multi-section Preferences. The
accessible shell has none of those: no header controls other than Menu, no tab strip (a list of worlds), no dock, no graphics pane, no
Object Editor, no widgets or layouts, no Package Manager, no developer tools, no clock. They are not greyed out and no text says they are
"not available": they do not exist in the mode. The only place one is named is the one plain line given to someone who types its command
or presses its shortcut ("The File Manager is not part of Accessibility mode."). Turning the mode off brings the standard window back.

### The application menu

One **Menu** button in the banner. Contents, and nothing else: **Worlds, Preferences, Accessibility manager, Help, About WaypointMU, Check for
updates, Quit**. The last two are drawn only when the host says it can (`capabilities.checkForUpdates`, `capabilities.quit`): a browser
build omits them without a word.

Left out, with reasons: *Package Manager* (a tool for scripts and add-ons: its dialog is not designed for a screen reader and no player
needs it to play or to update the app; turn the mode off to use it. Updates of the app itself are "Check for updates".) *Developer Mode,
Widget Manager, File Manager, Object Editor, layouts* (graphical or for programmers).

The native macOS menu follows the shell: the page calls `App.SetAccessibleShell(on)` (`engine.setAccessibleShell`) and the Go client rebuilds
the menu: Session (New Connection, Worlds, Connection Settings, Close Session), Edit, View (Find), **Accessibility** (Switch World, Quick Access,
Review Output, Read Last Lines, Status, Stop Speech, Accessibility Manager), Window, Help (WaypointMU Help, Report a Bug) and the application
menu. No Tools menu, Object Editor, panels, relays or script log. `TestAccessibleNativeMenu` checks it. Windows and Linux draw no menu bar in
the shell; the Menu button is the menu, and it is keyboard reachable (Alt+Shift+H opens it from anywhere, Down Arrow on the button too; Alt+Shift+F and the toolbar open the manager, Control+K Quick Access, Alt+Shift+V Switch world).

The same words appear on the toolbar, in Quick Access and in the menu: Switch world, Review output, Last table (a table the game declared, as a real table: [accessibility-tables.md](accessibility-tables.md)), Read last lines, Status, Preferences,
Accessibility manager. The only deliberate duplicate is Accessibility manager (toolbar and menu). One term per concept: **Switch world** is the
finder of open and saved worlds; **Saved worlds** is the page (menu, Quick Access, dialog title) that adds, edits and deletes them; a world that has
ended is **disconnected** everywhere (banner, status line, buttons).

### Fixes of the inspection audit

What changed after [accessibility-inspection.md](accessibility-inspection.md) (the status column there says which finding is which):

* **Isolation.** `Dialog` makes the dialog's siblings inert at every level up to the app root (the finders are drawn inside `.shell`, which used
  to be skipped), and makes what mounts later inert when it appears (the shell loads after a start-up dialog such as "While you were away"); a
  focus that lands in the held background comes back into the dialog.
* **Focus back.** A dialog opened from the Menu returns the focus to what opened the menu (the Menu button, or the input line when Alt+Shift+H
  opened it): the menu marks it with `data-focus-return="pending"` and the dialog takes it. A dialog with no opener returns to the input line.
* **Keys.** Control+K works from the input line; Alt+Shift+V (Switch world), Alt+Shift+H (Menu), Alt+Shift+X (dismiss the newest message);
  Escape in a message dismisses it. Links in the game text are not tab stops (`tabindex=-1`); `/accessibility link` and a Quick Access entry
  open the newest. The review pane's six buttons are one roving toolbar (one tab stop).
* **One voice.** `/accessibility status` and the Status button speak through the announcer only (no toast in the mode, no usage line); the
  client's own "Disconnected." line is not spoken as game text (the announcer has said it once, with the key); the notice's button is
  "Reconnect now", the toolbar's "Reconnect".
* **Messages** sit in a strip under the shell in the mode (never over the Emoji, History or toolbar buttons); "Dismiss: <first words>".
* **Descriptions** are 12 words or fewer (`splitHelp`); the rest shows at Detailed only. A dialog's first paragraph is its description only
  when it is that short.
* **Transient regions.** A node leaves the announcer and game text regions 8 seconds after it was added (`REGION_LINGER_MS`); the regions stay
  in the page and exposed. The review pane has the record.
* **Escape** from a toolbar button goes to the input line on the first press (the focus tip goes away on the same press).
* **Counts** ("5 results", "6 settings") are spoken once typing has stopped for 600 ms, and only when the number differs.
* **Visible words** instead of glyphs in the mode: Close, Dismiss, Emoji, Back, Forward, Home, Regex. Targets are 24 px at least.

### Disconnected worlds

The standard window's strip ("You disconnected · 05:38 PM", Reconnect, Close tab, ×) is not drawn. The shell has its own notice, a
Reconnect toolbar button, Alt+Shift+K, `/accessibility reconnect`, a Quick Access entry and a Preferences setting (Connection, Reconnect
automatically: Off, Ask, On). It is described, with the reasons, in [accessibility-brevity.md](accessibility-brevity.md).

### Switch world and Quick Access

Two finders, one component, both labelled dialogs with a search field and a list of native buttons (arrow keys move, one tab stop):

* **Switch world** lists the open worlds first, then the saved worlds that are not open (a world is listed once). A world is its name and
  only what is exceptional: `Trek, current`, `Moon Base, 15 new`, `Moon Base, important`, `Old Keep, disconnected`, and for a saved world
  `Dungeon, saved`. The search field is "Find world"; its count ("5 results") is said politely after typing, never on open. Enter in the
  field picks the first match; the digits 1 to 9 switch to the Nth open world (from the list, or from an empty field). Escape closes and
  the focus goes back to the toolbar button. The dialog still moves the focus in (the field). `/accessibility worlds` opens it. The
  wording rules and the three levels: [accessibility-brevity.md](accessibility-brevity.md).
* **Quick Access** (`Control+K`, Command+K on a Mac) lists exactly the commands that exist in the mode (the toolbar's, Announcement rules, New
  connection, Worlds, Preferences, Help, About, Check for updates, Report a bug, Connection settings, Search the output, Close this world)
  and the worlds. `/accessibility quick`.

"Important" comes from the activity watcher (a line with the player's name or important words in a world that is not in front); it clears
when the world is visited.

## Preferences and Worlds in the shell

**Preferences** is one page (a dialog), not the standard multi-section dialog: "Find a setting" (filters by label and help), "Jump to a section"
list, no tabs and no side navigation, native controls only, one sentence of help tied to every control (`aria-describedby`), changes applied at
once and said ("Batching interval set to 200 milliseconds."), "Reset section: X" with a confirmation. Every row reads and writes the same store
as the standard Preferences (`useSettings` saved through the engine, or `useA11y`), so the two windows always agree (test `settings.test.tsx`).

Sections, with reasons:

| Section | Rows | Why |
|---|---|---|
| Accessibility | mode at start (off, ask, automatic), tell games I use a screen reader (the MTTS bit), verbosity preset, batching interval, review buffer, repeat my commands, other worlds, **suggest filters**, times, beep volume, link to the Accessibility manager | the settings of the mode |
| Other worlds | how often, seconds, told by speaking or a beep, important words, **the sentence** (a text field with the `{world}` check, a preview, and Reset), **each world** (a list of the saved worlds, each a select: inherit the global choice, every time, once until I visit, at most once every N seconds, never, important lines only) | where the activity settings of the old Preferences went; the same `useA11y` fields (`activityTemplate`, `worldFreq`), so the standard dialog and this page always agree (test `settings.test.tsx`, "Other worlds") |
| Input | commands kept in history, show what I type | the two input settings a blind player uses; the editor and multi-line settings are for the editor, which the mode has not |
| Output | lines kept, wrap column, times on lines | memory and wrapping |
| Text and contrast | text size, colour theme (only themes with 7:1 text), **make game colours readable** (default on in the mode: lightness only, hue kept, [accessibility-readable-colours.md](accessibility-readable-colours.md)), the same for the standard window (default off), minimum contrast of game colours | low vision. Windows High Contrast and the contrast preference always take over |
| Connection | default text encoding, reconnect to a relay | the two that change whether play works. Per world settings are in the Worlds page |
| Sound | mute game sound, game sound volume | |
| Updates | Check for updates (only where the host can) | |
| Privacy | the MTTS-only rule in plain words | so the player can read what a game learns: one bit, the screen reader flag of MTTS, only when allowed; the reader's name, settings and speech never leave the computer |
| About | opens About | |

Not in the page, on purpose: Appearance and themes editors, Display and GMCP+ layouts, widgets, docks, Scripting (Lua, JavaScript, limits, errors),
Packages, Extensions, Input editor and key capture, emoji, speech to text (dictation of the OS is used), Security (granted permissions), Advanced,
Logging (there is no global logging setting: logs are made per world with `/log`). A setting a blind player needs that is not here is reachable
by turning the mode off, which brings the standard Preferences back; nothing was deleted from them.

**Worlds** is a plain list: for each saved world a paragraph (name, host, port, encrypted, open now) and three buttons, **Connect: name** (or
**Switch to: name**), **Edit: name**, **Delete: name** (asks first). **Add world** and **Edit** open a short form: name, host, port, TLS, character
name, password (stored with `setWorldPassword`, never in the world list). The standard World manager (groups, relays, login templates, script
limits, themes) is in the standard window.

## The package boundary

```
packages/wp-screenreader/
  src/index.ts        loadScreenReader(host) -> { ScreenReaderShell, ScreenReaderDialog }
  src/host.ts         ScreenReaderHost, registerHost()
  src/deps.ts         what the modules take from the host, by name
  src/ScreenReaderShell.tsx, Finder.tsx, ShellMenu.tsx, Toolbar.tsx, SettingsPage.tsx, settingsModel.ts,
      WorldsPage.tsx, Manager.tsx, FiltersSection.tsx, Dialogs.tsx, shellStore.ts, *.css
  tests/              structure, landmarks, tab order, voice names, menus, finders, Preferences, Worlds, architecture, live switching
```

* **App-neutral.** The package imports no Wails or Go binding, nothing from `ui-desktop` or `ui-mobile`, no OS detection, nothing of the
  standard window (App, header, tabs, Package Manager, File Manager). It takes values only from itself and `react`, `react-dom`, `zustand`;
  `import type` from `@common/...` names the data shapes of the contract. `tests/architecture.test.ts` fails otherwise.
* **Host interface** (`host.ts`). `components` (Dialog, InputLine, SessionOutput, ConsoleView, StatusBar, optional `WindowChrome`), `stores`
  (sessions, ui, client settings), `controller` (switch, connect, menu actions), `a11y` (mode store, announcer, commands, speech filter and its
  settings, verbosity), `app` (default settings, world validation, themes and contrast, the Quick Access modifier, `canType`) and
  `capabilities` (`quit`, `checkForUpdates`, `bugReport`). A feature whose capability is missing is omitted, with no text about it.
* **Who supplies the host.** The desktop app (`ui-desktop/src/screenReaderHost.tsx`) builds it and registers `loadScreenReader` through
  `parts.ts`. The shared UI only asks `parts().loadScreenReader` (`a11y/screenReader.tsx`); a host that registers none keeps the standard window
  with the mode on. **The web client could register the same shell later with its own adapter** (no `WindowChrome`, `quit` and
  `checkForUpdates` false, no OS detection; the mode is offered by the setting and `/accessibility on`). That adapter is not built now.
* **Lazy.** `import('wp-screenreader')` runs only when the mode is on (`useScreenReaderLoader`): a sighted player never downloads or runs it. The
  standard window never imports it (architecture test).
* **Stays outside the package, on purpose:** the mode store, the announcer, the commands, the speech filter, its settings and the manager's
  data (`src/a11y/`): the standard window reads the mode flag and the live region, the review pane and the watchers belong to the output. They
  come to the package through the host.

### Live switching

Turning the mode on or off swaps the shell in the same window: no reload, no teardown. Sessions, scrollback, settings and filters are shared
stores; the unsent single-line text is carried across (`lib/inputHandoff.ts`, armed only for a switch); the focus lands in the input line of the
accessible shell. `switch.test.tsx` renders the real app, types half a command, switches to the accessible shell and back, and checks all of it.
The native menu follows through `SetAccessibleShell`.

## Assistive technology compatibility

No real assistive technology was run. Everything below is design against the documents of each reader and automated checks (axe in jsdom,
roles and names computed with `dom-accessibility-api`, structure snapshots); where only a real reader can say, the cell says **untested**.
The player's reader is not detected by name for any behaviour: the shell works the same for all of them, and nothing about the reader's identity
leaves the machine.

| Technology | What the shell does | Covered by | Untested |
|---|---|---|---|
| **NVDA, JAWS, Narrator** (Windows), **VoiceOver** (macOS), **Orca** (Linux) | landmarks, one `h1`, native controls, polite live regions, `ariaNotify` where the engine has it, no Insert/CapsLock/Control+Option key, a toolbar and a menu that use the WAI-ARIA patterns | `shell.test.tsx` structure and axe; [accessibility-nvda-jaws-notes.md](accessibility-nvda-jaws-notes.md) | how each speaks the toolbar, the menu, the finders and the live region; browse mode behind a dialog (`inert`) in WebView2, WKWebView, WebKitGTK |
| **Braille displays** (through the reader) | review and output lines are plain text; decoration-only lines are hidden from the review list; the raw view is one button away; every beep or spoken announcement is also text in the status area of the manager or Preferences (and a sound cue falls back to speech); cursor routing works on a list of text and on the input line | `a11y.components.test.tsx` review; manager `am-status` and settings status | cursor routing and panning on a real display |
| **Screen magnifiers** (Windows Magnifier, ZoomText, macOS Zoom) | large high-contrast focus rings (3 px `Highlight`), focus never moves off screen by itself, the input caret is the real caret, nothing appears on hover only, sizes in `rem` and fluid layout (no 600 px minimum width in the shell), text-only zoom reflows | `shell.css`; zoom check in accessibility-conformance.md | follow-caret and follow-focus of each product |
| **Speech recognition and voice control** (Dragon, macOS Voice Control, Windows Voice Access) | every control is a native one with a short unique name that contains its visible text (WCAG 2.5.3), no icon-only controls, repeated actions carry the item ("Edit: Cairn"), the same words on toolbar, menu and Quick Access, dictation into the input line works (OS dictation; the app's own microphone control is not in the shell: the OS tool does the job) | `voice.ts` walker run on the shell, the menu, both finders, Preferences, Worlds and the manager: native role, name, visible text in name, name unique per screen | "show numbers" and "click" overlays in each product |
| **Switch access, keyboard emulation** | everything is operable by keyboard, a short predictable tab order (under 20 stops), no timing: important toasts never time out in the mode, no drag, no hover | `shell.test.tsx` tab order | scanning with a real switch |
| **OS display settings** | `prefers-reduced-motion`, `prefers-contrast`, `forced-colors` (system colours: the shell uses `Canvas`, `CanvasText`, `Highlight`), the OS text size through `rem` | `a11y.css`, `shell.css` | Windows High Contrast, macOS Increase contrast |
| **Sticky keys, one-handed use** | no shortcut needs more than Alt+Shift+letter; each has a toolbar, menu or Quick Access alternative | `keys.ts` test | |

Shortcuts of the manager work: **Alt+Shift+F** Accessibility manager, **C** clean or raw review, **E** read the raw line, **Y** why a line was changed.
They avoid A, B, I, N, T and P (and the earlier L, O, R, S, U, W, Q, M).

## Settings and Worlds tests

`settings.test.tsx` (structure, axe, announcements, store sync with the standard Preferences, jump list, search, reset, privacy text, capability
gating) and `shell.test.tsx` (Worlds list and form).
