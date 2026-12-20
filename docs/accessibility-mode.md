# Accessibility mode

Accessibility mode makes the play loop of the desktop client clean for a screen reader: one simple layout, new game text read as it
arrives, a review pane to read back through earlier text, and nothing on screen that exists only to be looked at or to be programmed.
It is off by default. Everything that could surprise a sighted player (Tab and Escape in the input line, typing in the output
forwarding to the input, the review pane, silencing decoration) applies only while the mode is on.

It is built on two reports in this folder, which it follows and cites by section:

- [accessibility-research.md](accessibility-research.md): sourced research (ARIA `role="log"` and live regions, `ariaNotify()`,
  Mudlet's review commands, screen reader keys, testing). Cited below as "research".
- [accessibility-audit.md](accessibility-audit.md): the audit of our code with file and line evidence and a phased plan. Cited below as
  "audit", with its ids (P1.1 .. P2.x, B1 .. B5, N1 .., I1 ..).

Owner decisions this implements (also: the review pane is never opened by itself on a flood, only the "N more lines" note is said; File Manager and Workbench stay off in the mode, with no "show tools" switch): blind players are not expected to be programmers, so CodeMirror, the File Manager, the Workbench and
similar tools get no accessibility work; the mode switches them off instead.

## Turning it on and off

| How | Notes |
|---|---|
| Preferences > Accessibility > "Accessibility mode" | a plain form; every control has its label |
| `/accessibility on`, `off`, `toggle`, `status`, `keys`, `review`, `rules` | typed in the input line, never sent to the game. (`/a11y` is no longer an alias: it is the engine's command for TinyFugue scripts, [accessibility-tf-hooks.md](accessibility-tf-hooks.md).) |
| **Alt+Shift+A** | works everywhere (also with a dialog open) and announces the change |
| the first-run question | when the system reports a screen reader (below) |

The setting is `accessibility.enabled` in `src/a11y/store.ts`, kept in this computer's local storage (key `wpmu.a11y.v1`) with the other
accessibility preferences. Why not in the engine's settings: the engine saves only the fields its own `Settings` struct has, so a new
field would be dropped on save. The on/off state is also mirrored into the engine setting `screenReader`, which this mode replaces (the
old "Screen-reader mode" check box; its label promised "decoration and motion are skipped" and nothing did, audit section 0). That gives
the migration: a profile with no stored choice whose `screenReader` is on starts with the mode on (`adoptLegacy`), and a profile whose
local storage was cleared gets the mode back from `screenReader`.

## What the mode shows

While the mode is on the window is the **accessible shell** (the package `wp-screenreader`, [accessibility-shell.md](accessibility-shell.md)): a different
interface, not the standard one with parts removed. What the mode does not have is **not there**: no menu entry, no palette entry, no toolbar
button, no Preferences row, no tooltip. Nothing says "not available". The one exception: typing a command or pressing a shortcut for one of them
gets one plain line, "The File Manager is not part of Accessibility mode." (`a11y/gate.ts`).

| Surface | What it shows in the mode | Decision | Why |
|---|---|---|---|
| Window | banner (name, Menu, the world's name as `h1`, state), Commands, Worlds, output, input, status | replaced | purpose-built landmarks; see the shell note |
| Header buttons (Quick, Worlds, sound, search, settings, help, status pill, layouts, add widget, Object Editor) | none: only **Menu** | removed | every one is a toolbar, menu or Quick Access command |
| Tab strip and the "+" button | the list of open worlds (buttons: name, state, new lines); Switch world connects others | replaced | a list reads better than a tab widget and carries state in the name |
| Toolbar | Switch world, Review output, Last table, Read last lines, Read newest line, Status, Time, Activity in other worlds, Stop speech, Accessibility manager, History, Quick Access, Turn off Accessibility mode | kept, trimmed | Announcement rules moved into the manager (its own shortcut and command remain); Preferences is in the Menu |
| Application menu | Worlds, Preferences, Accessibility manager, Help, About, Check for updates, Quit | trimmed | only what someone who cannot see needs; the last two only where the host can |
| Package Manager, Developer Mode, Widget Manager, File Manager, Object Editor, layouts | none | removed | graphical or for programmers; turn the mode off to use them |
| Native macOS menus | Session, Edit, View (Find), Accessibility, Window, Help; no Tools | rebuilt | `App.SetAccessibleShell`; Go test |
| In-window menu bar (Windows, Linux) | none: the Menu button | removed | one menu, keyboard reachable |
| Quick Access | the commands above plus the worlds | trimmed | exactly the commands that exist in the mode; Control+K |
| Switch world | worlds only: open (with state, new lines, important), then saved | new | the old button opened all commands |
| Worlds dialog | a plain list (Connect, Edit, Delete) and a short form | replaced | the World manager has groups, relays, login templates, limits |
| Preferences | one page: Accessibility, Other worlds, Input, Output, Text and contrast, Connection, Sound, Updates, Privacy, About | replaced | search, jump list, help on every control, changes said; same stores |
| History | the command history dialog | kept | a list a reader can walk |
| Help, About, Report a bug | the standard dialogs | kept | native controls, labelled |
| Context menus on output and world tabs | none | removed | pointer shortcuts; the commands are on the toolbar |
| Toasts and notices | polite messages stay 20 s; warnings and errors stay until dismissed | kept | no timing needed for anything important |
| Status bar | one line of text | kept | no clock, no timers |

What the mode switches off, and how, in the standard code (still true in the shell):

| What | How |
|---|---|
| File Manager | the dialog is refused (`openDialog`); one plain line |
| Workbench, CodeMirror editors (the multi-line editor of the input line), Object Editor and its screen | `InputLine` (no editor, no Multi-line button), the shell has no screen host |
| maps, vitals widgets, viewscreens, custom layouts, dock panels, widget space, Mudlet overlay | the shell shows the session view only |
| scene graphics | no `GfxPane`; no `canvas` |
| images (MXP, Pueblo, pictures) | shown as their alternative text (`useImageMode`) |
| developer tools row, the hint strip | not mounted |
| animations, transitions, effects | CSS under `html[data-a11y='on']` (also `.blink`) |
| clocks and timers | the one-second tick is not started; the status line has no clock |

Turning the mode on closes a dialog it does not have.

Kept, and made correct for the mode:

- World tabs: a `tablist` holding only tabs, one tab stop (roving tabindex), Left/Right/Home/End move the focus, Enter or Space opens
  the tab (manual activation: opening a world moves the focus to its input line, which would take the focus from a player who is only
  listening to the tabs), `aria-controls` to the world's `tabpanel`, names like "Cairn, connected, 3 unread". There is no close button
  inside the list: the tab's menu (Shift+F10 or the Menu key) has Close. (audit N3, P2.3)
- Output and review pane; input line; Worlds; Preferences; Help; History.
- Quick Access: a `combobox` with `aria-activedescendant`, `aria-modal`, Tab kept in it, focus restored. (audit N4, P2.4; always, not only in the mode)
- Dialogs: labelled, `aria-modal`, the rest of the page `inert` and `aria-hidden` while one is open, focus restored to the opener or the input
  line. (audit N5, P2.5; in the mode only: elsewhere the backdrop already keeps the pointer out, and the page behind stays readable)
- Toasts: errors are `role="alert"`, the rest a polite status; in the mode they stay 20 s (errors until dismissed). (audit N7)
- A single layout: tabs, output, input, a one-line summary status with no clock.

Always on, for everybody (clearly correct): the status bar is no longer `role="status"` and its clock is `aria-hidden` (audit P1.1, N1, B4);
the window title is "World (state) - WaypointMU" with the unread count of the other worlds first (audit N6, P2.8); error toasts are alerts.

## What is spoken (audit P1.1, P1.2, P1.6; research 2.2)

All speech goes through one announcer (`a11y/announce.ts`, `Announcer.tsx`, `LiveRegion.tsx`): hidden regions that are always mounted,
append-only (`aria-atomic="false"`, `aria-relevant="additions"`), one node per message with its own key (a repeated line is heard again),
a DOM cap per region (game 60 nodes, status 12, alerts 4: removing old nodes is not announced). Where the browser has `ariaNotify()` it is
used instead (feature-detected; the region is then not written, it would be spoken twice); the live region is the fallback. Preference:
"Use the browser's notification call when it has one".

- Game text: foreground world only, coalesced (the output must be quiet for 150 ms, at most 600 ms), paced (see "Speech pacing"), at most 25 lines per announcement; the rest are counted: "N more lines, review
  with Alt+Shift+R" (they are in the review pane). Never assertive. Own-command echo is off unless asked. Decoration is skipped (box
  drawing, rules, runs of punctuation). Lines can be muted by text or `/regex/`; game-side gags already remove their lines before the
  client sees them.
- Status messages, polite and only on transitions (`a11y/transitions.ts`, mounted by `Watchers.tsx`): connected, disconnected, link lost
  or restored, switching worlds ("Nexus."), output paused or held with the number of lines waiting (repeated at most every 10 s), resumed,
  "Activity detected in <world>" (see "Activity in other worlds" below).
- On request only: time and how long the world has been connected (Alt+Shift+T), status (Alt+Shift+S).

## Activity in other worlds

Only worlds other than the one in front are ever announced; nothing is said for the world you are in, and nothing at all with the mode off.
Code: `a11y/activity.ts` (pure, tested with fake timers), wired in `a11y/Watchers.tsx`; settings in Preferences > Accessibility > "Other worlds".

**The sentence** is a template with one placeholder, `{world}`; the default is "Activity detected in {world}". It must contain `{world}`, may
not use another placeholder, is at most 200 characters and cannot be empty; the field shows the reason and keeps the last valid
sentence while the text is invalid. "Reset" restores the default.

**How often** (a plain select; each world can override it, same choices plus "Important lines only"):

| Choice | Meaning |
|---|---|
| Every time | each batch of new text (can be noisy) |
| Once, until I visit that world (default) | one announcement, then silence until you bring that world to the front |
| At most once every N seconds | N from 5 to 600, default 30 |
| Never | nothing about plain activity |
| Important lines only (per world) | plain activity is silent, important lines still announce |

The per-world list is in Preferences > Accessibility, "Each world": every saved world with its choice, default "Inherit the global choice"
(keyed by world name). "Say when other worlds have new text" is the master switch: off means nothing about other worlds at all,
important lines included.

**Important lines** always announce at once, as "<world>: <the line>", even for a world set to Never or Once and right after another
announcement. A line is important when it is, in a world other than the one in front:

- a page or whisper: `Bob pages: ...`, `From afar, Bob pages: ...`, `Bob pages (to you and Al): ...`, `Bob whispers: ...` or `Bob whispers, "..."`
  (the usual MUSH-family wording; a game with other wording is not recognised, add its words under Important words);
- your character name (the character the world's saved login uses) as a whole word, any case;
- one of your Important words (one per row or comma separated), whole words, any case.

Not detected: lines flagged by a trigger. Triggers, hilites and gags run in the engine and the client receives only the resulting text,
with no marker for "a trigger matched", so there is nothing here to reuse; a trigger can be covered by adding its words to Important
words. (A client-side marker would be the way to add this; none exists today.) The client has no other mention machinery to reuse.
Important announcements are rate limited to one per 2 seconds per world; lines in between are counted and said as
"<world>: N more important lines" when the 2 seconds are over. Visiting the world drops what was held (the lines are in the review pane).

**Activity cue**: Speak (the sentence), Sound (a short generated two-note beep) or Both. The client's own sound engine plays what games
ask for and has no channel for interface sounds, so the beep is generated with WebAudio (`a11y/cue.ts`): only in the mode, at the "Cue
volume" slider (a number field, 0 to 100), silent while the client's sound is muted, and "Try the sound" plays it. If the sound cannot
play, Sound mode speaks the sentence instead. Important lines are always spoken, whatever the cue.

**Reading the counts**: Alt+Shift+W or `/accessibility activity` says, for every world in tab order, "Trek 12 new lines; Home none".

## The accessible toolbar

While the mode is on, a toolbar sits in the Commands landmark after the banner (WAI-ARIA toolbar pattern, `packages/wp-screenreader/src/Toolbar.tsx`): role
`toolbar`, named "Accessibility commands", horizontal; one tab stop (roving tabindex), Left/Right (wrapping), Home and End move
between the buttons, Enter and Space activate, Escape goes to the input line and Tab leaves it. It never takes the focus by itself and says
nothing when it appears. Every button has a text label, `aria-keyshortcuts` where there is a key, and a tooltip; targets are at least 44 px, laid out in rows that wrap (never one row that overflows), with room under the title bar, in system colours with a visible 3 px focus ring. The commands announce their results through the announcer. None of
them is a toggle, so none has `aria-pressed`. The toolbar's description says how many commands there are ("12 commands. Left and Right arrows move, Home and End jump."): `aria-posinset`/`aria-setsize` on the buttons would give a "button 3 of 13" in Chromium but axe rejects them on a button (not allowed by ARIA), so the count is text.

| Button | Slash command | Key |
|---|---|---|
| Switch world | `/accessibility worlds` | Alt+Shift+V (the worlds-only finder) |
| Review output | `/accessibility review` | Alt+Shift+R |
| Last table (the newest table the game sent, as a real table) | `/accessibility table` | Alt+Shift+D |
| Read last lines | `/accessibility last` | Alt+Shift+B |
| Read newest line | `/accessibility newest` | Alt+Shift+L |
| Status | `/accessibility status` | Alt+Shift+S |
| Time | `/accessibility time` | Alt+Shift+T |
| Activity in other worlds | `/accessibility activity` | Alt+Shift+W |
| Stop speech | `/accessibility stop` | Alt+Shift+Q |
| Reconnect (only while disconnected) | `/accessibility reconnect` | Alt+Shift+K |
| Accessibility manager (named "Accessibility manager, opens a dialog") | `/accessibility manager` | Alt+Shift+F |
| History | `/accessibility history` | |
| Quick Access | `/accessibility quick` | Ctrl+K (Cmd+K), also from the input line |
| Turn off Accessibility mode | `/accessibility off` | Alt+Shift+A |

Each one except Quick Access is also an entry of Quick Access under the same name (Switch world opens the worlds-only finder: `/accessibility worlds`). Preferences is in the Menu and Quick Access (`/accessibility prefs`). Announcement rules (Alt+Shift+U, `/accessibility rules`) are linked from the manager and listed in Quick Access.

## The review pane (audit P1.3, O1; research 2.2 points 5 and 8)

Alt+Shift+R (or `/accessibility review`, or the "Open the output review" skip link) opens a plain, non-virtualised, read-only list of the
last N lines (default 2000, 100 to 20000) over the output. One line is the tab stop; the focus is on the newest line when it opens.

| Key (in the pane) | Does |
|---|---|
| Up / Down | previous / next line |
| Home / End | first / last line |
| Page Up / Page Down | ten lines |
| Ctrl+F, then Enter / Shift+Enter (F3 also) | search, next / previous match |
| Ctrl+C | copy the selection, or the line the cursor is on |
| Alt+Shift+T | when the line arrived |
| a printable key | go to the input line and type it |
| Escape | close the search, then the pane, and return to the input line |

New lines are appended below; the cursor, the scroll position and the focus never move by themselves. Lines that are only decoration are
`aria-hidden` there when "Skip decoration" is on, but stay visible and selectable. The visual output keeps its place under the pane and is
out of reach (`inert`) while the pane is open.

## Announcement rules and TinyFugue hooks

A TinyFugue trigger or hook can tell the window what to say, play or mute with the engine's `/a11y` command, and the toolbar's
"Announcement rules" dialog writes such triggers for people who do not write TinyFugue. Both are in
[accessibility-tf-hooks.md](accessibility-tf-hooks.md). The window honours them only while the mode is on (`a11y/annotation.ts`; the
live region applies mute and say per line; sounds and important says happen when the line arrives and are rate limited).

## Keys

| Key | Action |
|---|---|
| Alt+Shift+A | Accessibility mode on or off (works with the mode off, too) |
| Alt+Shift+R | open the review pane |
| Alt+Shift+I | go to the input line |
| Alt+Shift+O | go to the game output (it is not a tab stop in the mode, and has a visible focus ring) |
| Alt+Shift+L | read the newest line |
| Alt+Shift+P / Alt+Shift+N | read the previous / next line, moving back and forward through the output |
| Alt+Shift+B | read the last N lines again (preference, default 10); a room look or other block is read whole, as clean text |
| Alt+Shift+G | read the newest room description again, all of it |
| Alt+Shift+T | the time, and how long this world has been connected |
| Alt+Shift+S | status: world, state, pause, activity in other worlds |
| Alt+Shift+W | read the new lines waiting in every world: "Trek 12 new lines; Home none" (also `/accessibility activity`) |
| Alt+Shift+Q | stop what is waiting to be spoken |
| Alt+Shift+K | reconnect the world in front when it has disconnected |
| Alt+Shift+V | open Switch world (`/accessibility worlds`) from anywhere, the input line included |
| Alt+Shift+H | open the Menu (`/accessibility menu`); Escape returns to where the key was pressed |
| Alt+Shift+X | dismiss the newest message (toast; `/accessibility dismiss`); Escape does the same while the focus is in a message |
| (no key) | `/accessibility link` opens the newest link of the game text; links are not tab stops in the mode |
| Alt+Shift+D | open the newest table the game sent as a real table ([accessibility-tables.md](accessibility-tables.md)) |
| Alt+Shift+J | put a marker in the accessibility log ([accessibility-debug-log.md](accessibility-debug-log.md)); `/accessibility log mark [note]` |
| Alt+Shift+U | open the announcement rules ([accessibility-tf-hooks.md](accessibility-tf-hooks.md)); U because Chrome and Edge use Alt+Shift+A, B, I, N and T |
| Alt+Shift+F | open the Accessibility manager ([accessibility-manager.md](accessibility-manager.md)): filters, verbosity, sounds; F for filters |
| Alt+Shift+C | review pane: clean text or raw lines |
| Alt+Shift+E | read the line you are on exactly as the game sent it |
| Alt+Shift+Y | say why the line you are on was changed |
| Alt+Shift+Backspace (in the input line) | clear the line (Escape no longer does) |
| Tab / Shift+Tab (in the input line) | leave / return (no tab character) |

Why these avoid screen reader keys: NVDA uses Insert or CapsLock, JAWS Insert (CapsLock on laptop layouts), Narrator CapsLock or Insert,
VoiceOver Control+Option. None of them uses those. All are Alt+Shift+letter, matched on the physical key (`event.code`), so a Mac's
Option-composed characters and other layouts do not matter. Not used: Alt+Shift alone (Windows switches keyboard layout on it), Ctrl+Alt
(that is AltGr on many layouts, audit I7), Ctrl+Option. Alt+Shift+M (sound mute) and Alt+Shift+Arrows (resize) already existed and are
untouched. A test (`tests/a11y.pure.test.ts`) pins this.

Focus behaviour (audit P1.4, P1.5, O4, I1, I2; research 2.2 point 10 and section 6): while the mode is on, a printable key typed with the
output or the review pane focused moves the focus to the input line and types the character (VIPMud's behaviour; chords, arrows, Page
keys, Tab, function keys and screen reader keys are left alone, AltGr characters are typed); Escape in the output returns to the input;
in the input line Tab leaves it and Escape does not clear the line (Ctrl+U kills it and can be yanked back, Alt+Shift+Backspace clears it).
With the mode off all of this is as it was.

## Preferences (Preferences > Accessibility) and defaults

| Preference | Default |
|---|---|
| Accessibility mode | off |
| When a screen reader is detected | Ask me (once) |
| Tell games I use a screen reader (MTTS) | Automatic |
| Speak new game text | on |
| Speak my own commands | off |
| Say when other worlds have new text (master switch) | on |
| How often to announce activity in another world | Once, until I visit that world |
| Seconds between announcements (for "At most once every N seconds") | 30 (5 to 600) |
| The sentence | "Activity detected in {world}" |
| Activity cue | Speak |
| Cue volume | 40 (0 to 100) |
| Important words | empty |
| Each world | Inherit the global choice |
| Announce connection changes | on |
| Announce when output pauses and resumes | on |
| Skip decoration | on |
| Timestamps | only when I ask (or before every line, or never) |
| Do not speak lines containing | empty |
| Batch interval (ms): how long the output must be quiet | 150 (50 to 2000) |
| Longest wait for a burst (ms) | 600 (100 to 5000) |
| Most speech handed to the reader at once (seconds) | 6 (1 to 60) |
| Speaking rate assumed (words per minute) | 210 (60 to 600) |
| Drop waiting text older than (seconds, 0 never) | 10 |
| Interrupt speech when I send a command | on |
| Speak through VoiceOver announcements (macOS only, shown only where the app offers it) | off |
| Most lines in one announcement | 25 (1 to 200) |
| Lines the review pane keeps | 2000 (100 to 20000) |
| Lines read by "read last lines" | 10 |
| Use the browser's notification call when it has one | on |

Minimum contrast stays under Motion and contrast. Reasoning for the defaults: 150 ms is inside the 50 to 150 ms the research suggests
(2.2 point 3, "tune with testers"); 25 lines keeps a flood from building a multi-minute speech backlog (audit P1.2) while a normal room
description is read whole; echo is off because the player just typed it.

## When the system reports a screen reader

`EngineAPI.screenReaderActive()` (the Go client binding `App.ScreenReaderActive`, `internal/platform/screenreader_*.go`) asks the OS:
Windows `SystemParametersInfo(SPI_GETSCREENREADER)`, macOS `NSWorkspace.isVoiceOverEnabled`, Linux
`gsettings org.gnome.desktop.a11y.applications screen-reader-enabled`. **Detection is advisory**: other software can set the flag, some
screen readers never set it, and on Linux it is only what the desktop's settings say (no GNOME schema, no answer, no offer). The manual
switches always work whatever detection says. The setting "When a screen reader is detected" has three values:

- **Off**: never ask.
- **Ask me** (default): once, a dialog "A screen reader is running" opens with the focus on "Turn on Accessibility mode" (the focus is pulled
  back if something else takes it); the other buttons are "Turn on now and every time" (sets the next value) and "No, keep the full
  interface". Any answer is remembered (`asked`), and not asked again unless the setting is chosen again. Escape is not an answer: it asks
  again next time.
- **Turn on automatically**: the mode is turned on at start and announced politely: "Accessibility mode is on because a screen reader was
  detected. Alt+Shift+R opens the review pane. Alt+Shift+A turns the mode off. Preferences, Accessibility, can stop this."

The browser build has no `screenReaderActive`: use the Preferences switch.

## Telling the game (MTTS)

While the mode is on the client sets MTTS bit 64 (screen reader) in the TTYPE cycle ("MTTS <bits>") and in the NEW-ENVIRON `MTTS`
variable, so a game can improve its output. The setting "Tell games I use a screen reader" is Automatic (follows the mode, the default),
Always, or Never (engine setting `tellScreenReader`; the engine change is in `net/telnet` `EnvInfo.ScreenReader`, `net/proto/ttype`,
`net/proto/newenv`, `app/engine/screenreader.go`). New connections carry it from the start. A game that negotiated NEW-ENVIRON is sent an
INFO (RFC 1572) with the new MTTS when it changes; TTYPE cannot be pushed, so a game that reads only TTYPE learns at the next connection.
Nothing game-side is done by the client: how a game uses the bit is its own business.

## Tests

- `tests/a11y.pure.test.ts`: batching and flood logic, speech text, review navigation, shortcuts, transitions, the setting, the gate.
- `tests/a11y.components.test.tsx`: announcer (append-only, bounded, `ariaNotify`), the live region, a 5000-lines-in-2-s flood (the DOM stays
  bounded; the review buffer keeps every line), the status bar (not a live region, no change on tick, no clock in the mode), typing across
  panes, the review pane (keys, focus, no auto-scroll, cap, search, copy, decoration).
- ui-desktop `tests/a11y.mode.test.tsx`: Tab and Escape in the input in both modes, type-to-input, the mode gate (File Manager not mounted,
  no editor, entries noted), tabs, toasts, window title, the mode switch and `/accessibility`, the first-run question and the three
  detection values, and axe (`vitest-axe`, colour contrast and page-level landmark rules off because jsdom has no layout) on the main
  screen, Preferences, Worlds and Quick Access in both modes, and on the review pane. With the mode off the axe run skips
  `aria-required-children` for the legacy tab strip (buttons inside its tablist); the mode's tabs are the fixed form.

- `tests/a11y.rules.pure.test.ts`, `tests/a11y.rules.components.test.tsx`: the rule builder (golden TinyFugue text for every match kind
  and template, sample-line matching, validation), the dialog (axe on every step, the keystroke counts and focus targets, errors tied to
  fields, add, edit, switch off, delete, discard prompt), the toolbar button and the annotations in the live region.

## Not verified

No real screen reader was run for this work. Unverified: how NVDA, JAWS, Narrator, VoiceOver and Orca speak the live regions and the
review list (the research found no source for `role="log"` under load, 2.3); that `ariaNotify()` exists and speaks in WebView2, WKWebView
and WebKitGTK (sources disagree, research 2.1); the OS detection on real machines (compile-checked for Windows and Linux with CGO off,
macOS built); visual layout of the review pane, the one-line status and the tab strip; colour contrast (jsdom cannot judge it); the
MTTS INFO against a real game. Use the script below.

## Manual test script

Set up: a build of the client, a world you can make print text on demand (a test game that can emit N lines per second, or a TinyFugue
`/repeat`), the screen reader running with its speech viewer or log on (NVDA: Tools > Speech Viewer; Narrator: its settings; VoiceOver:
Caption Panel). Do each section with each reader that applies: **NVDA + the Windows build, JAWS + the Windows build, Narrator + the
Windows build, VoiceOver + the macOS build, Orca + the Linux build.** Note the reader and version, and whether you hear it or see it in
the speech viewer.

1. First run. With the reader running and a fresh profile (`detect` Ask): the first thing read is "A screen reader is running" dialog
   and the focus is on "Turn on Accessibility mode". Choose it; hear "Accessibility mode is on ...". Restart: not asked again. Turn
   detection to Automatic in Preferences, restart: hear the polite startup message. Set it Off: silence. (Windows: the detection needs
   the reader to set the system flag; Linux: Orca with the GNOME setting; macOS: VoiceOver on.)
2. The switch. Alt+Shift+A, `/accessibility off`, `/accessibility on`, Preferences. Each announces once. Alt+Shift+A with a dialog open.
3. Reading new text. Connect, type `look`. The room is read once, as one announcement; your own `look` is not read. A line repeated 20
   times (`/repeat -0.2 20 say You are hungry.` or the test game) is heard 20 times.
4. **Flood test.** Make the game send 500 lines per second for 10 seconds. Expected: speech never falls minutes behind; you hear the first
   25 lines of each batch and "N more lines, review with Alt+Shift+R"; Alt+Shift+Q stops what is queued; afterwards the review pane has
   the lines. Record what each reader does (research section 5: this is the one experiment no source covers). Try again with maximum 5
   lines and with batch 500 ms and note which feels best.
5. Review. Alt+Shift+R: the focus is on the newest line, which is read. Up/Down read line by line; Home/End; Page keys; Ctrl+F search;
   Ctrl+C then paste into the input. While reviewing, let the game print: the focus and the line do not move. Browse mode (NVDA
   Space-toggle, JAWS virtual cursor, VO+arrows) walks the same list. Type `n`: the focus goes to the input and the letter is there.
   Escape from the pane returns to the input. Alt+Shift+P / N / L / B read lines from the input line.
6. Input line. Type text, Escape: the text stays. Tab leaves the line, Shift+Tab returns. Alt+Shift+Backspace clears and says so. Up/Down
   history recall is read (note whether it is, audit I3). Esc in focus mode leaves NVDA's focus mode without losing text.
7. Status. Stay on the game 60 seconds: no time is read. Alt+Shift+T says the time; Alt+Shift+S says the state. Disconnect the game:
   "disconnected" once. Reconnect: "connected". Open a second world and make the first print: "Activity detected in <name>" once, not per line (with the default "Once, until I visit that world"; then visit the world and make it print again). Send yourself a page from another character: it is read at once with the world name.
   PageUp in the visual output (Alt+Shift+O first): "Output paused, N new lines"; End: "Output resumed."
8. Worlds. Tab to the Worlds list: "Cairn, connected, current world", "Trek, connected, 12 new lines"; Enter switches and says "Switched to Trek". Switch world (toolbar) lists open then saved worlds.
9. Dialogs. Open Worlds and Preferences: the reader says the dialog's name; browse mode cannot reach the game behind; Escape closes and
   the focus returns to where it was. Quick Access (Ctrl+K): arrows read the options, the count is read once.
10. Absent items. Open the Menu and Quick Access: no File Manager, Widget Manager, Object Editor, Developer tools or Package Manager anywhere; typing `/files` or pressing its shortcut gives one line, "... is not part of Accessibility mode."
11. Window title. Switch to another app and back: the title read is "World (connected) - WaypointMU".
12. Toasts. Cause an error (connect to a closed port): the error is read at once; an info message is read politely.
13. With the mode **off** on a sighted profile, nothing in the list above changes behaviour: Tab types a tab, Escape clears the line,
    the output is a tab stop, the File Manager works.
14. MTTS. Connect to a game that prints its MTTS value (or `/telnet` debugging, Developer Tools > Telnet): with the mode on the value has
    bit 64; Never removes it; Always sets it with the mode off. Toggle the mode while connected to a NEW-ENVIRON game and look for the INFO.

Questionnaire for the blind tester: the appendix "what to ask a blind tester" in [accessibility-research.md](accessibility-research.md)
(questions 1 to 19); ask it after steps 3 to 7 and send the answers and the speech logs with the reader and version.


## Speech pacing, epochs and the VoiceOver backlog

A polite live region cannot be cancelled: what is written into it queues inside the screen reader. A 35 line room look typed ten times
in a row was minutes of speech, and VoiceOver went on reading an old room long after the screen showed a new one. So the client keeps its
own queue (`src/a11y/pacer.ts`) and hands the reader only what it can speak in a few seconds:

1. Coalescing: lines of a burst are one live region update, made when the output has been quiet for the batching interval (at most
   the longest wait after the first line). Order is kept; nothing is replayed.
2. Cap: at most N lines (25) in one announcement; the first ones are spoken, then "N more lines. Alt+Shift+B reads the last lines."
3. Budget: the pacer estimates how long what it has handed over takes (words at the assumed rate, a little for each line) and hands over
   no more than the budget (6 s) at once; the rest waits in the client.
4. Epochs: every command you send (Enter in the input line) starts a new epoch. What still waits is dropped with one short note
   ("12 lines skipped."). Important lines are never dropped: a page or whisper, and lines with a word from Preferences, Accessibility,
   important words. Off with "Interrupt speech when I send a command".
5. Staleness: waiting text older than 10 seconds is dropped the same way.
6. Priority: the first announcement of an epoch, and important lines, are high. With the macOS announcements (opt-in) high interrupts what
   VoiceOver is saying, and the estimate starts again. The live region path cannot interrupt: be honest about it, it only avoids piling up.

Alt+Shift+Q (quiet) empties the client's queue too, important lines included. Details and the research: accessibility-voiceover-notes.md.

### A new world, a reconnect, a world switch

The front world's text is always spoken, from the first line, when the world is new to you: opened, reconnected (a new session), or
connected in the background and then brought to the front. Text that arrived while it was in the background is spoken at that moment,
under the pacer (the first lines, then "N more lines"). A world you have already been in is not replayed when you switch back to it: the
switch says its name and the new lines follow. The input line is focused with a short hold on speech (450 ms) so that VoiceOver's focus
announcement does not cancel what is said next. See accessibility-voiceover-notes.md.
