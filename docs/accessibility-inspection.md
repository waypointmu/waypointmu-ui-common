# Accessibility inspection of the accessible shell

An audit of the accessible shell (`packages/wp-screenreader`) against the project's own accessibility documents, made with a harness that
renders the real app in headless Chrome and records what the browser gives to assistive technology. It is the substitute for a run with
NVDA, JAWS, Narrator and VoiceOver, which nobody on the project can do yet. It does not replace one: see "What this cannot tell".

Documents it is checked against: [accessibility-shell.md](accessibility-shell.md), [accessibility-mode.md](accessibility-mode.md),
[accessibility-manager.md](accessibility-manager.md), [accessibility-nvda-jaws-notes.md](accessibility-nvda-jaws-notes.md) (its section 7
developer checklist of 35 items, the component notes of section 5 and the conflict table of section 6; cited below as "nvda s7 n"),
[accessibility-mode-review.md](accessibility-mode-review.md) Part 1 (the numbered tips, cited as "tip n"),
[accessibility-conformance.md](accessibility-conformance.md), [accessibility-privacy.md](accessibility-privacy.md),
[speech-filter.md](speech-filter.md), and WCAG 2.2 where a rule can be tested by a machine.

## Method

`scripts/a11y-inspect/` holds the harness.

* `entry.tsx` and `index.html`: the real `App` on the mock engine (`MockEngine`, demo scenario: four worlds, one disconnected, two with
  unread lines), Accessibility mode on, the shell loaded through `parts.ts` and `loadScreenReader` as the desktop app loads it, with the
  package's own test host (`packages/wp-screenreader/tests/testHost.tsx`). No private data: the mock engine only. Served by a Vite server
  the harness starts and stops itself (`session.mjs`, `vite.config.ts`); nothing of any other WaypointMU process is touched.
* `states.mjs`: 22 states, each reached with real key events the way a keyboard user gets there (focus a control, press Enter or a
  shortcut): default, the "While you were away" dialog, no world open, a disconnected front world, the review pane, Switch world, Quick
  Access, the menu, the Accessibility manager (and its Add a filter form), Preferences, the Worlds page (and its Add world form, with and
  without an error), the announcement rule builder (steps 1 to 3), the first-run question, Help, History, an error and an information toast,
  and a flood of 5,000 lines. The manager and Preferences are one page each with a jump list, so "each section" is one transcript and the
  section headings are in it.
* `ax.mjs`: Chrome's own accessibility tree (`Accessibility.getFullAXTree`) turned into a reading transcript in document order, like a
  screen reader's browse mode: landmark, heading and level, role, name, state, description. Plain text runs are shortened after a few lines.
* `lib.mjs`: the Tab walk with real key events (focus order, role, name, description, visibility, whether something covers the focused
  element, whether a focus indicator is drawn), the live-region log (a `MutationObserver` on every `aria-live`, `role=status|alert|log`
  region, plus a wrapper on `document.ariaNotify`), the dialog life cycle (open, Escape, where focus goes).
* `checks.mjs`: the check engine (32 rules, below) and axe-core 4 with the WCAG 2.0, 2.1, 2.2 A and AA rules, in the real layout with real
  contrast.
* `activation.mjs`: Enter, Space and the documented shortcut on every toolbar button, the toolbar and menu keys, the skip links.
* `live.mjs`: a script that plays game lines, a burst, activity in another world, a page, a disconnect, a typed command, each toolbar
  command, toasts, a world switch, the review pane; twice, once with `ariaNotify` off (the DOM regions speak) and once on.
* `journeys.mjs`: thirteen journeys with real keys, counting keystrokes and recording focus and what was spoken at each step.

Output is in `docs/inspection/` (plain text, no private data, times of day replaced by `HH:MM`): `states/<id>.txt` (transcript and tab
order of each state), `checks.txt` and `checks.json`, `activation.txt`, `live-log-dom.txt`, `live-log-ariaNotify.txt`, `journeys.txt`.
They are the golden files: a change that alters what assistive technology is given shows up as a diff.

### How to re-run

```
npm run a11y:inspect            # renders everything and compares with docs/inspection/: exit 1 and the first differing lines if anything changed
npm run a11y:inspect:update     # after a deliberate change: rewrite the golden files
node scripts/a11y-inspect/run.mjs --only=default,menu --print    # a few states, shown on screen, nothing compared
npx vitest run --pool=forks --poolOptions.forks.maxForks=2 --poolOptions.forks.minForks=1 tests/a11y.inspect.test.ts         # the cheap test: golden files exist, every state was reached
A11Y_INSPECT=1 npx vitest run --pool=forks --poolOptions.forks.maxForks=2 --poolOptions.forks.minForks=1 tests/a11y.inspect.test.ts   # also re-runs the harness (needs Chrome)
```

Needs Google Chrome (`CHROME_PATH` if it is not in the usual place), `npm run help:build` (the npm script does it). A full run takes
about 35 minutes: every state is a fresh page, dialogs a second one for the Escape and focus-return check, and the live script waits for the
speech pacer to go quiet between steps. Run it alone; it starts one Chrome and one Vite server and stops both.

## What this shows and what it does not

This shows what **Chrome** exposes: roles, names, descriptions, states, order, focus behaviour, live-region additions. WebView2 is
Chromium, so most of it carries over to Windows; WKWebView (VoiceOver on macOS) and WebKitGTK (Orca) differ in details the harness cannot
see. Real readers also add their own behaviour on top (browse mode and focus mode switching, how a live region is queued, whether a
description is spoken at all, verbosity settings). Where this report says "spoken", it means "entered a live region" or "was given as a
name, role or description": whether and when the reader speaks it is the reader's decision.

Checks that still need a real NVDA, JAWS, Narrator or VoiceOver (and a blind tester) are listed at the end.

## Rules and where they come from

| Rule id | What is checked | Source |
|---|---|---|
| no-application | no `role=application` | nvda s7 3 |
| radio-fieldset | radios are native, in a fieldset with a legend | nvda s5(b), s7 10 |
| toolbar-roving | toolbars have 3 or more buttons, a label, one tab stop, no field inside | nvda s5(a), s7 7 |
| names-present, names-unique, label-in-name | every control has a name, unique on the screen, holding its visible text | accessibility-shell.md (voice control), WCAG 2.5.3, 4.1.2 |
| no-icon-only, no-title-only | no control shown as a glyph or picture only, none named by `title` alone | accessibility-shell.md ("no icon-only control") |
| heading-outline | one h1, no skipped level (a dialog's own outline starts at h2) | accessibility-shell.md, WCAG 1.3.1 |
| landmarks, content-in-landmarks | one main, labelled and distinct landmarks, text inside landmarks | accessibility-shell.md |
| duplicate-ids | no duplicate id | WCAG 4.1.1, aria references |
| describedby-short | `aria-describedby` target exists and is 20 words or fewer | nvda s7 6, s5(b) |
| live-exist, live-quiet | live regions exist and are not hidden; nothing in them or in the status text changes by itself, no clock | nvda s7 18, s5(d); accessibility-shell.md |
| tabindex-positive, tab-budget, reachable | no positive tabindex; under 20 tab stops; every control reachable by Tab or in a roving group | WCAG 2.4.3, 2.1.1; accessibility-shell.md |
| focus-visible-element, focus-ring, focus-not-obscured | focus lands on visible, non-inert elements; a focus indicator of 2 px or more; the focused element is not covered | nvda s7 26, 28; WCAG 2.4.7, 2.4.11 |
| field-labels, tables, images | labelled fields and error association; table headers; alt text | nvda s5(g), s7 24; WCAG 1.3.1, 1.1.1 |
| target-size | 24 by 24 CSS pixels (the label counts for a checkbox or radio) | WCAG 2.5.8 |
| lang-title | `lang` and a title | WCAG 3.1.1, 2.4.2 |
| dialog-semantics | modal, named, the page behind inert and out of browse mode | nvda s5(b), s7 4, 26 |
| dialog-focus-in, dialog-focus-restore | focus moves inside on open, comes back on close | nvda s7 5, 27; tip 17, 19, 45 |
| dialog-no-trap | Tab stays inside, Escape closes | WCAG 2.1.2 |
| dialog-readout | name, description and first control read on open within 40 words | nvda s5(b), s7 6 |
| axe | axe-core WCAG A and AA | accessibility-conformance.md |

## Results by state and rule

Pass and FAIL counts per state (32 rules; "n/a" rules are not counted), then the states in which each rule fails. The full matrix and the detail of every
failure with the document it comes from are in `docs/inspection/checks.txt`.

| state | pass | FAIL |
|---|---|---|
| default | 26 | 3 |
| away-dialog | 24 | 7 |
| no-world | 27 | 2 |
| ended-world | 26 | 3 |
| review-pane | 26 | 3 |
| switch-world | 26 | 5 |
| quick-access | 26 | 5 |
| menu | 25 | 4 |
| manager | 28 | 3 |
| manager-add-filter | 28 | 3 |
| preferences | 27 | 4 |
| worlds-page | 29 | 2 |
| worlds-add | 28 | 3 |
| worlds-add-error | 28 | 3 |
| rules-step1 | 28 | 3 |
| rules-step2 | 29 | 2 |
| rules-step3 | 29 | 2 |
| first-run | 30 | 1 |
| help | 26 | 5 |
| history | 30 | 1 |
| toast-error | 24 | 5 |
| flood-5000 | 27 | 2 |

Per rule (FAIL in these states; every other applicable state passes):

| rule | FAIL in |
|---|---|
| no-application | none |
| radio-fieldset | none |
| toolbar-roving | help |
| names-present | none |
| names-unique | default, away-dialog, ended-world, menu, help, toast-error |
| label-in-name | none |
| no-icon-only | default, away-dialog, no-world, ended-world, review-pane, switch-world, quick-access, menu, manager, manager-add-filter, preferences, worlds-page, worlds-add, worlds-add-error, rules-step1, rules-step2, rules-step3, first-run, help, history, toast-error, flood-5000 |
| no-title-only | none |
| heading-outline | none |
| landmarks | none |
| content-in-landmarks | none |
| duplicate-ids | none |
| describedby-short | manager, manager-add-filter, rules-step1, rules-step3 |
| live-exist | none |
| tabindex-positive | none |
| reachable | none |
| field-labels | none |
| tables | none |
| images | none |
| target-size | review-pane, manager, manager-add-filter, preferences, worlds-add, worlds-add-error, rules-step1, rules-step2, help |
| lang-title | none |
| dialog-semantics | away-dialog, switch-world, quick-access |
| dialog-readout | none |
| axe | default, away-dialog, no-world, switch-world, quick-access, menu, preferences, toast-error, flood-5000 |
| live-quiet | none |
| tab-budget | ended-world, review-pane, menu, toast-error |
| focus-visible-element | none |
| focus-ring | help |
| focus-not-obscured | away-dialog, switch-world, quick-access, toast-error |
| dialog-focus-in | away-dialog |
| dialog-focus-restore | preferences, worlds-page, worlds-add, worlds-add-error |
| dialog-no-trap | away-dialog, switch-world, quick-access |


## Journeys of a blind player

The traces are in `docs/inspection/journeys.txt` (keys, focus and what was spoken at each step). Keystrokes exclude typed characters.
The start is the command input with the mode on. Where the shell has changed since (the brief worker's shorter wording, the Reconnect
button and Alt+Shift+K), the traces are of the current main.

### J1 First launch and the mode question
Keys: 1 (Enter on the focused primary button). The question opens with the focus on the primary button, so one key answers it, which is good.
Friction:
* **Minor**: the dialog's description is also its visible first paragraph, so browse mode reads it twice (tip 66, nvda s7 6). The readout on
  open is within budget in the current main (`dialog-readout` passes for `first-run`).
* **Minor**: Escape does not answer, it asks again next time (the text says so). A reader user pressing Escape out of habit is asked again at
  every start.
* **Major**: right after answering, the "While you were away" dialog opens (when sessions were restored) and the shell mounts behind it
  late; see finding 4.

### J2 Connect to a saved world
Control+K, the documented shortcut printed on the toolbar button, does nothing from the command input on Windows and Linux (the input
keeps Control+K for editing; Command+K works on a Mac). Typing `/accessibility worlds` and Enter works: 3 keystrokes plus 21 and the name.
By the toolbar, Shift+Tab from the input reaches Switch world after 7 presses with an empty world and about 13 with the link-rich demo
output (every URL in the game text is a tab stop, see below).
Friction: **Major**, the only documented shortcut for the finder is dead where the player is. **Minor**: connecting speaks "Activity detected
in Dungeon" and the first lines of the new world as well.

### J3 Read incoming text
0 keystrokes: lines arrive and are spoken (batched, paced, capped, with "N lines skipped" notes). Alt+Shift+L (newest) and Alt+Shift+B
(last lines) work from the input. Friction: **Minor**: the hidden "New game text" region keeps the spoken lines as page text, so browse mode
meets a second copy of recent game text at the end of the page (finding 9).

### J4 Send a command
1 keystroke after typing. The command is not echoed (by design: "repeat my commands" is off). Nothing is spoken until the game answers; a
command the game does not answer is silent ("silent failure" if the game is slow; there is no "sent" signal). **Minor**.

### J5 Re-read missed lines
Alt+Shift+R, then arrows: 1 keystroke to open, 1 per line, Escape back. The focus lands on a list item (a focus-mode stop in NVDA; nvda
s5(c) prefers browse mode here, but the shell has its own arrow keys and says so). Alt+Shift+C switches clean and raw and says so. Good.
**Minor**: the review pane adds 6 tab stops (the page has 20 to 21 stops against the "under 20" promise), and the key list is a
disclosure the player has to find.

### J6 Switch worlds
Alt+digit switches by position (1 keystroke, speaks the world's name). Via the finder 3 keystrokes plus the typed name. The world buttons
come after the toolbar in Tab order and say unread counts, which helps. **Minor**: Alt+digit has no entry on the toolbar or in Quick Access, so it is found only in the key help.

### J7 Another world has activity
"Activity detected in Moon Base Alpha" is spoken with no count and no sample; Alt+Shift+W gives the counts ("Moon Base Alpha 14 new", ...).
Alt+Shift+S (status) adds the same again. **Minor**: the first message cannot be acted on, the second takes a key.

### J8 The world disconnects, then reconnect
Spoken at once: "Disconnected from X. Alt+Shift+K reconnects." (current main). That is the best message of the set: it names the key.
It is followed by "N lines skipped" and the game's own "Disconnected." (finding 6). Via Tab the Reconnect button is 13 presses from the input (it comes before the input in
document order and the focus wraps through the whole page), so the key is the way. **Major** when the player does not know the key.

### J9 Add an announcement rule
Alt+Shift+U, then Tab, Enter on Next (step 1), 3 Tabs and Enter (step 2), Tab and Enter on Save rule: 9 keystrokes for the first template and
its defaults. The step headings take the focus, "Rule added: Someone pages me. 1 rule." is spoken. **Good**: the number of keystrokes is
low. **Minor**: nine radio choices each have a description in `aria-describedby` and the same words as text, so the first radio is
announced with its full description (22 to 27 words on several), and the page reads twice in browse mode.

### J10 Adjust the filters
Alt+Shift+F, then 30 Tab presses to "Add a filter" (the page is 65 tab stops long and 280 transcript lines: the jump list goes by links,
the rules are checkboxes with a long description each). **Major**: no way to reach a section by a heading key except in browse mode, and
there the page is long; the jump list links are 18 px high (WCAG 2.5.8). A "Find a filter" field like Preferences has would cut it.

### J11 Change a setting
Control+comma opens Preferences (the standard window's shortcut works), the "Find a setting" field has the focus, 9 typed characters narrow
to the setting, 2 Tabs reach it. 5 keystrokes plus typing: **good**. **Minor**: "N settings match" is spoken after almost every
keystroke (29, 18, 6 ...), which is noise while typing; the sentence should wait for a pause. The menu path (the Menu button has no shortcut
and Shift+Tab does not reach it quickly) is much longer.

### J12 Open help
F1 opens Help with the focus in the search field, Escape closes it and the focus goes back to the input. 2 keystrokes. Good. The help
window itself has a toolbar that contains a search field and three tab stops, and an unreadable `Home` focus indicator (checks).

### J13 Leave the mode
Alt+Shift+A: "Accessibility mode is off." and the standard window. 1 keystroke, no confirmation, and the same key turns it on again.
**Minor**: a mistaken press throws the player into the visual window with no way to know it other than the sentence.

## Findings, prioritised

Severity: **blocker** (cannot do a main task or loses the player), **major** (hard, repeated or silent failure), **minor**. Effort S (hours),
M (a day or two), L (more). Risk is the risk of the change. "Evidence" names a state or journey in `docs/inspection/`.

| # | Sev | Finding | Where | Why (citation) | Effort | Risk |
|---|---|---|---|---|---|---|
| 1 | major | Dialogs the shell draws itself (Switch world, Quick Access) do not make the shell inert: Tab walks out of the dialog onto the page behind, the banner, nav, main, form and footer stay in browse mode, 13 controls are reachable. `Dialog.isolateBackground` makes siblings of the dialog's ancestor inert, and the finder is rendered inside `.shell`, which contains it, so the shell is skipped. Evidence: `states/switch-world`, `states/quick-access` (`dialog-semantics`, `dialog-no-trap`). | `packages/wp-screenreader/src/Finder.tsx` rendered inside `ScreenReaderShell.tsx`; `src/components/dialogs/Dialog.tsx` | nvda s5(b) "rest of the page inert", s7 26; tip 45 | S (render the finder outside `.shell`, or make `isolateBackground` walk to the shell's children) | low |
| 2 | major | Closing Preferences, Worlds or Help opened from the Menu drops the focus to the page body (the menu item that opened it is gone). Help fell back to the input, Preferences and Worlds do not. After it a reader user is nowhere. Evidence: `checks.txt` `dialog-focus-restore`, confirmed by hand (Menu, Enter, Preferences, Escape: `BODY`). | `ShellMenu.tsx` (restore focus to the Menu button), `Dialog.tsx` fallback | nvda s7 27; tip 17, 19 | S | low |
| 3 | major | Control+K is on the toolbar button as the Quick Access shortcut and does nothing from the command input on Windows and Linux (`ScreenReaderShell.tsx` returns for `.inputline`), which is where the focus lives. There is no shortcut at all for Switch world (the finder) or the Menu, and Shift+Tab from the input crosses every URL in the game text (links are tab stops) before it reaches the toolbar. Evidence: `journeys.txt` J2, `activation.txt`. | `ScreenReaderShell.tsx` (the key handler), `keys.ts`, output links | tips 16, 24, 25, 26 (reach every function by a key from where the player is) | M (a key for Quick Access that works in the input, one for Switch world, one to focus the toolbar; links in the output out of the tab order in the mode, opened by a command on the last link) | low to medium (key choice: avoid A, B, I, N, T and the keys already taken, see the conflict table) |
| 4 | major | The "While you were away" dialog (and any start-up dialog opened before the lazy shell loads) leaves the focus in the command input and the shell is not inert behind it: Escape from the input does nothing, Tab walks the page. The shell mounts after the dialog, so `isolateBackground` never saw it. Evidence: `states/away-dialog` (`dialog-focus-in`, `dialog-semantics`, `dialog-no-trap`). Seen on the mock start-up; confirm in the app. | `src/App.tsx` (Dialogs and the shell load order), `Dialog.tsx` | nvda s7 5, 26; tip 45 | M (isolate from a layout effect on the shell's mount, or open the dialog after the shell is ready) | medium |
| 5 | major | Two voices for one message (DOM mode, `nativeNotify` off): the Status button and Alt+Shift+S enter both the polite announcer and an information toast (`role=status`), so the same text is spoken twice; and the text ends with the usage line of the command ("Usage: /accessibility [on \| off \| toggle \| ...") on every press. Evidence: `live-log-dom.txt` "Status button". | `src/a11y/commands.ts` (`statusText` and the `/accessibility` handler), `App.tsx` Toasts | nvda s5(d) ("do not mirror the same line into two regions"); tip 66, 67 | S | low |
| 6 | minor | Reconnect is announced three ways: "Disconnected from X. Alt+Shift+K reconnects." (good, it names the key), then "N lines skipped" and the game's own "Disconnected." from the game-text region; and two buttons named "Reconnect" exist on the screen (toolbar and the ended banner), against unique names. Evidence: `live-log-dom.txt` "The front world disconnects", `states/ended-world` (`names-unique`). | `SessionView` ended banner, `Toolbar.tsx` | tip 66; accessibility-shell.md (unique names) | S | low |
| 7 | major | An error toast covers the Emoji and Open history buttons of the input line (focus not obscured) and stays until dismissed (right for errors), but its Dismiss button is the last stop after the input and there is no key for it; two toasts have two buttons of the same name. Evidence: `states/toast-error` (`focus-not-obscured`, `names-unique`). | `App.tsx` Toasts, `app.css` | WCAG 2.4.11; nvda s5(g); tip 64, 65 | S (place the toasts away from the input, name the buttons "Dismiss: <message start>", Escape dismisses the newest) | low |
| 8 | major | Long names and descriptions: the manager and rule builder radios and rule checkboxes carry help text of 20 to 36 words in `aria-describedby` and the same words again as page text, so every focus reads the help and browse mode reads it twice. Dialog descriptions are 22 to 40 words and repeat the first paragraph. Evidence: `describedby-short`, `dialog-readout` (first-run: 52 words), manager transcript. | `Manager.tsx`, `FiltersSection.tsx`, `Dialog.tsx` (lead paragraph as description), `FirstRun.tsx` | nvda s5(b), s7 6 | M (short description of 20 words or fewer; the long text behind a "More" disclosure or the help; do not use the first paragraph as description when it is the visible text) | low |
| 9 | minor | The hidden "New game text" live region keeps the spoken lines as page text: browse mode, arrowing to the end of the page, meets a second copy of recent game text (26 lines), then stale announcements ("Hogwarts MUSH connected. Moon Base Alpha connected. ...") outside any landmark. Evidence: transcripts of every shell state. | `LiveRegion.tsx`, `Announcer.tsx` | nvda s5(d) ("trim old nodes from the top"), tip 28 | S (trim nodes a few seconds after they were spoken) | low |
| 10 | minor | Status line vocabulary: "disconnected" in the banner and the world buttons, "Ended" in the status line, "You disconnected" in the banner; "Switch world" on the toolbar, "Worlds" in the menu and Quick Access (a different page); "Status" and "Time" say little until pressed. Evidence: `states/ended-world`, `states/quick-access`. | strings of the shell | accessibility-shell.md ("the same words appear ..."), tip 67 | S | low |
| 11 | minor | Escape from the toolbar needs two presses: the first dismisses the `title` tooltip box (`FocusTips`), the second goes to the input. The tip text repeats the button's description, which the reader already speaks. Evidence: `activation.txt` "Toolbar keys". | `FocusTips.tsx`, `Toolbar.tsx` | nvda s5(a); tip 41 | S (no focus tip on the toolbar buttons in the mode) | low |
| 12 | minor | "N settings match", "N results" are spoken after almost every keystroke while typing in the search fields of Preferences and the finders (3 or more sentences for 9 characters). Evidence: `journeys.txt` J11, J2. | `SettingsPage.tsx`, `Finder.tsx` | tip 66; nvda s5(b) (debounce 400 to 700 ms) | S | low |
| 13 | minor | Icon-only or glyph-only controls remain: `x` Close dialog on every dialog, Emoji (an svg), Back, Forward, Home and the regular expression toggle in Help and History, Dismiss message. They have names, but the visible text is a glyph, against "no icon-only control". Evidence: `no-icon-only` in every state. | `Dialog.tsx`, `InputLine.tsx`, Help | accessibility-shell.md; WCAG 2.5.3 | S for the shell parts (a visible "Close" word) | low |
| 14 | minor | Targets under 24 px: the jump lists of the manager and Preferences (18 px high links), the radio rows of the rule builder (the label is 18 px high), the TLS checkbox of the Worlds form, the help topic tree. Evidence: `target-size`. | `manager.css`, `shell.css` | WCAG 2.5.8 | S | low |
| 15 | minor | Tab stops: the disconnected world (21), the review pane (20), the menu (20) and the toast state (21) exceed the "under 20" promise; the page grows by 6 stops for every link-rich screen of game text. Evidence: `tab-budget`. | output links; review pane | accessibility-shell.md | S to M (with finding 3) | low |
| 16 | minor | Help: the "Help navigation" toolbar holds a search field and three tab stops (no roving), duplicate names (a topic is listed in two trees), and the Home tree item has no focus indicator. Evidence: `states/help`. | `src/components/help/HelpBrowser.tsx` | nvda s5(a), s7 7; WCAG 2.4.7 | S | low |
| 17 | minor | No Tab-free reach for "Skip to input" on the home console (the skip link target is missing when no world is open: axe `skip-link`); the Menu button on the closed state does not open on Arrow Down (APG menu button). Evidence: `states/no-world`, `activation.txt`. | `ScreenReaderShell.tsx`, `ShellMenu.tsx` | tip 21; APG | S | low |
| 18 | minor | Game colours fail contrast (axe `color-contrast`, 12 nodes in the demo text) unless the "minimum contrast of game colours" setting is on; the flood state shows a scrollable output region that axe reports as not keyboard focusable (the skip link focuses it). Evidence: `axe` row. | settings default; `OutputPane.tsx` | WCAG 1.4.3, 2.1.1 | S (default the setting on in the mode) | low |
| 19 | minor | The sr-only description of the toolbar ("12 commands. Left and Right arrows move ...") is page text as well as the description: browse mode reads it, then the buttons. Evidence: every shell transcript. | `Toolbar.tsx` | nvda s5(a) (use one of the two) | S | low |

## Status after the fixes

The golden files in `docs/inspection/` were regenerated after the second round of fixes (one full run). Failing checks, summed over the 22 states:

| rule | first run | after round one | after round two (this run) |
|---|---|---|---|
| toolbar-roving | 1 | 0 | 0 |
| names-unique | 6 | 6 | 0 |
| no-icon-only | 22 | 1 | 0 |
| describedby-short | 4 | 2 | 0 |
| reachable | 0 | 4 | 4 (on purpose: see below) |
| target-size | 9 | 2 | 0 |
| dialog-semantics | 3 | 0 | 0 |
| axe | 9 | 4 | 1 |
| tab-budget | 4 | 0 | 0 |
| focus-ring, focus-not-obscured, dialog-focus-in, dialog-focus-restore | 10 | 0 | 0 |
| dialog-no-trap | 3 | 2 | 2 |
| **total** | **71** | **21** | **7** |

Round two: `names-unique` (the help page's repeated topic links say where they are, the away dialog's buttons name the world, the links of the game text are a log and are not counted:
they are out of the tab order and opened by `/accessibility link`), `axe` colour contrast (readable game colours, default on in the mode:
[accessibility-readable-colours.md](accessibility-readable-colours.md); the 12 nodes are gone), `no-icon-only` (the first-run question's close is the word Close),
`describedby-short` (the debug log's switch), `target-size` (the pacing checkboxes), and the toolbar's description (finding 19: it is a `hidden` element that the toolbar
points at, so it is a description and no longer page text). `reachable` lists the links of the game text on purpose.

Still failing, and why: `dialog-no-trap` for Switch world and Quick Access (the harness' Tab walk leaves the finder for the document body; the unit test for the roving
list item passes, so the remaining path is not understood and needs a look at the live page), and `axe` `scrollable-region-focusable` in the flood state (the output is
a scrollable region with no tab stop of its own; the skip link focuses it; giving it `tabindex=0` would add a stop to the tab order).

| # | Status | How |
|---|---|---|
| 1 | fixed | `Dialog.isolateBackground` makes siblings inert at every level; `dialog-semantics` passes in all states |
| 2 | fixed | the menu names the opener (`data-focus-return`), body is never taken for an opener; `dialog-focus-restore` passes |
| 3 | fixed | Control+K from the input; Alt+Shift+V Switch world, Alt+Shift+H Menu, Alt+Shift+X dismiss message; links `tabindex=-1`, `/accessibility link`; `tab-budget` passes |
| 4 | fixed | late-mounted siblings are held inert (MutationObserver) and a stray focus returns; `dialog-focus-in`, `dialog-semantics` pass for `away-dialog` |
| 5 | fixed | status speaks through the announcer only in the mode, no usage line (other commands share the path: `say` in `runAccessibilityCommand`) |
| 6 | fixed | the client's "Disconnected." line is not spoken; notice button "Reconnect now", toolbar "Reconnect"; "N lines skipped" is the pacer's own note and stays |
| 7 | fixed | messages are a strip under the shell; "Dismiss: <first words>"; Escape and Alt+Shift+X |
| 8 | fixed | descriptions are 12 words or fewer (`splitHelp`, template texts); the rest shows at Detailed only |
| 9 | fixed | nodes leave the regions after 8 s; the regions stay exposed |
| 10 | partly | "disconnected" and "Saved worlds" unified; "Status" and "Time" keep their names; the reason "You disconnected" is the engine's wording |
| 11 | fixed | the first Escape leaves the toolbar and dismisses the tip |
| 12 | fixed | counts after 600 ms of quiet, text unchanged when the number is |
| 13 | fixed in the mode | visible words (Close, Dismiss, Emoji, Back, Forward, Home, Regex); the first-run question's dialog still shows the glyph (the mode is not on yet when it opens) |
| 14 | fixed | 24 px rows and labels |
| 15 | fixed | review bar is one roving toolbar, Help bar is a group with words, Home tree item has its own ring, no "Skip to input" without an input |
| 16, 17 | fixed | Help (see 15); Menu opens on Down Arrow |
| 18 | partly | game colours: fixed (readable colours; contrast failures gone from the run); the scrollable flood region is still reported by axe |
| 19 | fixed | the description is a hidden element the toolbar points at |

What is **good** and passes everywhere the harness looked: no `role=application`; native radios in fieldsets with legends; one h1 and an
unbroken outline; labelled, unique landmarks; no duplicate ids; no positive tabindex; live regions exist before they are used and are not
hidden; the game output log is `aria-live=off` (so it does not speak twice); the toolbar has one tab stop and arrow keys; no clock or ticking text
in the banner or status; the toast for an error is a `role=alert`; every dialog opened from a toolbar button returns the focus to it; every
control has a name; 11 of the 13 toolbar commands have a shortcut that does the same as the button (Switch world and History have none).

### Ideas beyond the current plan

* **A key to reach the toolbar and the finder from the input** (finding 3), and a stable "home" key set: input (Alt+Shift+I), output (O),
  toolbar, worlds. Slack's F6 between regions (tip 24) is the model.
* **Say less where the screen reader already says it.** Focus changes, button names and "current world" are spoken by the reader; the shell
  repeats "Switched to X" after "X." and "Activity detected in X" after "X connected". One sentence for each event.
* **A short summary instead of "Activity detected in X"**: "Moon Base Alpha, 2 new" and a sound for pages (the earcon exists), so a page
  can be told from background noise.
* **Re-read the last announcement** (Orca's "last nine messages" idea, tip 43): a key and a list of the last ten things the app said, since
  readers differ (tip 40) and speech can be interrupted by the reader's own keys.
* **Prompt and sent-command feedback**: a short sound or "sent" for a command the game does not answer, so silence is distinguishable from
  lag.
* **Links in game text**: take them out of the tab order in the mode and give one command, "open the last link", plus the review pane's
  list. Every URL is now a tab stop in front of the toolbar.
* **A "Find" field in the manager** like Preferences has, and collapsing the 30 rules into their groups (the page is 65 tab stops).
* **A first-run check of the reader's own settings**: nothing to detect, but a short page "How the shell and your reader work together"
  (browse mode, forms mode, Escape in NVDA) linked from the question, since nvda s9 lists that Escape behaviour as unverified.
* **A regression gate**: run `npm run a11y:inspect` in CI on a machine with Chrome and fail on any diff of `docs/inspection/states` or any
  new `FAIL` in `checks.json` (the vitest test does the first half when `A11Y_INSPECT=1`).

## What this cannot tell, and needs a real reader

1. How NVDA, JAWS, Narrator, VoiceOver and Orca queue and speak polite live regions, `ariaNotify`, and `role=alert` (nvda s7 19, tip 40); whether
   the shell's pacing, "N lines skipped" notes and `ariaNotify` path give one clean voice or doubles. The DOM log above lists what
   could be spoken twice; only a reader can say what is.
2. Browse mode behind a dialog (`inert`) in WebView2, WKWebView and WebKitGTK, and finding 1 and 4 fixed.
3. NVDA's focus-mode switch on the toolbar, the review pane's focusable list items, the menu, and Escape in auto focus mode (nvda s9 item 2).
4. Whether position text ("1 of 12") is given for toolbar buttons and whether the toolbar's description is spoken at all (nvda s9 item 5).
5. `aria-keyshortcuts`, `aria-errormessage`, `aria-current` support (nvda s9 item 4).
6. The first-run question with a reader that has not yet built the accessibility tree (nvda s5(f)).
7. Voice control ("click Close dialog", the numbers overlay), switch access, braille display routing and panning.
8. Windows High Contrast and macOS Increase contrast; zoom and magnifier follow-focus; the 7:1 themes.
9. The Alt+Shift conflict table (nvda s6) in the real WebView2 window, and with two keyboard layouts installed.
10. How long a full day of play feels: fatigue, speech rate, the review pane against the reader's own review cursor.

## Notes on the data

* Times of day in the transcripts are replaced by `HH:MM`; counts that depend on the demo (12 and 27 unread lines, link-rich output) are
  the mock engine's.
* The speech pacer of the current main delays and coalesces game lines; the live script waits for it to go quiet between steps. A change in
  the pacer's timing can move text from one step to the next in `live-log-*.txt`; that is a diff to read, not a failure of the harness.
* `live-quiet` ignores the game text of the front world (a world new to you is spoken from its first line, which is not a timer) and
  watches everything else: announcer, status and banner text.
* axe runs on the page as rendered with the mock engine's themes; game colours come from the demo text.
