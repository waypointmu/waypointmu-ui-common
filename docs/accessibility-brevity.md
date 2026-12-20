# Brevity: the style guide for the words of the accessible shell

A screen reader says every name, role, state and description each time the focus lands. Every extra word is paid for on every visit, by
someone who cannot skim. The accessible shell ([accessibility-shell.md](accessibility-shell.md)) therefore says as little as it can
without losing meaning. This is the rule book, the list of what was shortened, the three levels of wording, and the test that keeps it
short. The wording lives in two tables of the same shape: `packages/wp-screenreader/src/strings.ts` (the shell) and `src/a11y/strings.ts`
(announcements, first run, review pane, summary status, which the standard window shares).

## The rules

1. **Lead with the key word.** The thing first, the detail after: "Trek, 12 new", not "12 new lines in Trek". A voice-control user can say
   the name; a speech user hears the identity before anything else.
2. **Names are four words or fewer** where possible, six at the very most. The test fails on a seventh word unless the name is on an
   allow-list with a reason (there is none today).
3. **State only exceptions.** Do not say "connected", "enabled", "button", "dialog", "current world" when that is the normal case or
   when the platform already says it (`aria-current`, `aria-expanded`, `aria-haspopup`, checkbox and radio state, the role). A world
   that is fine is just its name.
4. **No instructions in visible text.** Not "Choose a world. Down arrow moves into the list." Help is one short sentence in
   `aria-describedby` ("Type to filter. Arrows move. Enter switches."), or behind a Help button, or in the manager's Detailed level. A
   description is never longer than one short sentence at Normal.
5. **No repeated context.** The dialog's name is not repeated by its children ("Find world", not "Search worlds in this dialog"); a
   landmark and its heading do not say the same thing twice; a hint is not part of a control's name (it is described by id, outside
   the label).
6. **Numbers as digits.** "12 new", "3 of 5", "2 results".
7. **Consistent patterns.**
   * Worlds (state word: always `disconnected`, never `ended`; the page of saved worlds is `Saved worlds`): `Name` · `Name, current` · `Name, 12 new` · `Name, important` · `Name, disconnected` · `Name, connecting` · `Name, saved`
     (a saved world that is not open). Exceptions combine in that order: `Moon Base, 15 new, important`.
   * Connection: `Connecting to Trek.` · `Connected to Trek.` · `Disconnected from Trek. Alt+Shift+K reconnects.` ·
     `Reconnected to Trek.` · `Reconnect failed: timed out.` · `Link to Trek lost.` · `Reconnecting, 2 of 3.`
   * Status: name first, then only what is not normal: `Trek. Paused, 5 new. Activity in 2 worlds.`
   * Changes: `Setting value.` (`Beep volume 40.`), not "Beep volume set to 40 percent."
8. **Announcements are short, and said once.** "Activity in Trek" is the model, but the owner's chosen default for the setting stays
   "Activity detected in {world}" (Preferences, Other worlds; the setting is the player's sentence). A change is announced by one voice:
   the announcer. A visible status region is for browse mode and braille and does not also speak (the disconnect notice is a live
   region in role only).
9. **No filler.** No "Please", "You can", "Note that", "In order to", "There is", "It is". Say the thing.
10. **Keep destructive confirmations clear.** A confirmation names the thing and the loss: "Reset Output to defaults?", "Unsent text
    will be lost." They are short, not vague.
11. **The visible text is in the name.** A control's accessible name always contains its visible text (the voice-name test), so a voice
    user who says what they see is understood. Shortening is done to the visible text and the name together.

## Three levels: Minimal, Normal, Detailed

The Verbosity setting (Accessibility manager, Preferences) chooses one of three presets. It already set batching, lines per announcement,
your own commands, other worlds and times; it now also sets **the wording**:

| Level | What the shell says |
|---|---|
| **Minimal** | Names only. No descriptions, no hints, no tooltips, no extra context in announcements ("Paused.", "Reconnected."). |
| **Normal** (default) | The short wording of this guide: one short description where it earns its place, exceptions in names. |
| **Detailed** | The longer wording the shell had before this pass: ", opens a dialog" in names, full help sentences, "Cairn, connected, current world", numbered ranges, every state. |

A custom mix of the five values reads as Normal. The strings are kept, not deleted: each id has three variants
`[minimal, normal, detailed]` (`null` says nothing at that level), and `levelOf`, `pick`, `fill` (`src/a11y/verbosity.ts`) choose and fill
them. Preferences rows have a short `tip` (Normal) next to the long `help` (Detailed); Minimal shows neither.

## What was audited and changed

| Where | Before | Normal now |
|---|---|---|
| Switch world | title, 2-sentence instruction, "Search worlds", "4 results." on open, headings "Open worlds" / "Saved worlds", "trek, connected, current world", an open world listed again as saved | description "Type to filter. Arrows move. Enter switches.", "Find world", count said politely 400 ms after typing, headings "Open" / "Saved", "Trek, current", "Moon Base, 15 new", "Dungeon, saved"; an open world is listed once; Enter on the field picks the first match; 1 to 9 switch to the Nth open world |
| Toolbar | label "Accessibility commands", description "12 commands. Left and Right arrows move, Home and End jump.", "Switch world, opens a dialog", a sentence tooltip on every button | label "Tools", description "Arrows move.", name "Switch world" (the popup role says the rest), tooltip is the key ("Alt+Shift+R") |
| Banner and worlds list | state always spoken, "No world open" + "Use Switch world to open one"; "Cairn, connected, current world", "Trek, connected, 12 new lines" | state only when not connected; "Cairn", "Trek, 12 new"; heading "Worlds" |
| Input | form "Send a command", h2 "Command input" | "Input" |
| Menu | menu named "Application menu" under a button "Menu" | "Menu" |
| Status line | "Cairn. Connected. 2 other worlds have new text" | "Cairn. Activity in 2 worlds" |
| Disconnect | the standard strip: "You disconnected · 05:38 PM", Reconnect, Close tab, an icon-only close | the shell's own notice (below) |
| Preferences | 27-word opening, "Jump to a section", "Reset section: Output", a help paragraph per row with "From 0 to 100.", long labels ("How often to tell me about other worlds") | 7 words on open ("Preferences. Changes apply at once. Find setting"), "Sections", "Reset Output", a short tip per row, no ranges (the number field exposes them), labels of 6 words or fewer |
| Worlds page | "Your saved worlds. Connect to one, change it, delete it, or add a new one.", "Host name or address", "port" and "open now" in each row | no description; "Host"; "Dungeon, d.example 4300, encrypted, open" |
| Accessibility manager | a 50-word opening (hints inside radio labels, so they were part of the names) | 12 words; hints are described by id, not part of names; built-in rule hints drop the before/after sample (kept at Detailed) |
| Review pane | "Review, 40 lines. Up and Down move, Escape leaves.", "Why was this changed", "Stop speaking lines like this", 40-word key list | "40 lines. Arrows move. Esc leaves.", "Why changed", "Mute lines like this", short key list |
| First run | "A screen reader is running" + 40 words + 25 words of hint, buttons of 3 to 5 words | "Screen reader found" + 6 words; "Turn on", "Turn on always", "Keep full interface" |
| Announcements | "Accessibility mode is on. Alt+Shift+R opens the review pane. Alt+Shift+A turns the mode off." and similar | "Accessibility mode on. Alt+Shift+R reviews." "Paused, 3 new." "Resumed." "Link to Trek lost." "No text." |
| Errors | "The world was not saved. X", "The update check failed: X" | "Not saved. X", "Update check failed: X" |

### Strings added with the activity settings, suggested filters, rows spoken and readable colours

Each is `[Minimal, Normal, Detailed]` in `packages/wp-screenreader/src/strings.ts` (`null`: nothing is said at that level).

| Id | Minimal | Normal | Detailed |
|---|---|---|---|
| `ow.preview` | none | It will say: {text} | It will say: {text} |
| `ow.reset` | Reset | Reset to "{text}" | Reset the sentence to "{text}" |
| `ow.reset.said` | Reset. | Sentence reset. | The sentence is back to "{text}". |
| `ow.bad` | {why} | Not kept: {why} | This sentence is not kept: {why} |
| `ow.noworlds` | No saved worlds. | No saved worlds. Worlds you save appear here. | There are no saved worlds yet. Worlds you save appear here, each with its own choice. |
| `ow.worldset` | {name}: {value}. | {name}: {value}. | Activity in {name}: {value}. |
| `sg.switch` | Suggest filters | Suggest filters | Suggest filters from recent output |
| `sg.switch.h` | none | Looks at recent lines, here only. | Looks at the last lines of each world, on this computer only. Nothing is sent and nothing is applied by itself. |
| `sg.intro` | none | Noise found in recent output. Nothing changes until you accept. | (the long form: worked out on this computer only, nothing sent, nothing applied until you accept) |
| `sg.sample`, `sg.often`, `sg.does`, `sg.test` | the bare value, "9 of 39." | "Sample: ...", "Seen: ...", "It would: ...", "Fits 9 of the last 39 lines." | "A sample line: ...", "How often: ...", "If you accept, the filter would do this: ...", "Tested on the last 39 lines: it fits 9 of them." |
| `sg.accept`, `sg.dismiss` | Accept {name}, Dismiss {name} | the same | Accept the filter {name}, Dismiss {name} and do not offer it again |
| `sg.accepted`, `sg.dismissed` | Added. Dismissed. | Added the filter {name}. Dismissed. Not offered again. | the same, with "It is now in My filters." and "It will not be offered again." |
| `sg.told` (src/a11y/strings.ts) | {n} suggested filters. | {n} suggested filters. Alt+Shift+F opens the manager. | ... opens the Accessibility manager. |
| `tbl.rows`, `tbl.rows.h`, `tbl.n`, `tbl.n.h` | Rows spoken, First N rows | Rows spoken ("Auto reads up to 12 rows, else the first 5. The rest is in the table dialog."), N for "First N rows" | the long help for both |
| Preferences rows `template`, `perworld`, `suggest`, `readable`, `readablestd` | label only | label and one short tip ("What is said. {world} is the name.", "Inherit, or choose for one world.", "Offers filters for repeated noise.", "Lightness only. Hue stays.", "When the mode is off.") | label and the full help |

Kept long on purpose, with the reason:

* **The privacy note** in Preferences ("A game learns one bit: a screen reader is in use (MTTS), only if allowed. Nothing else leaves
  this computer.") is content, not a hint, and the player has a right to read exactly what is shared. It is the one long sentence.
* **The reset and close confirmations** ("Reset Output to defaults?", "Unsent text will be lost.") name the thing and the loss.
* **Game text, the world's name, the player's own activity sentence** are not ours to shorten.
* **The standard window's input buttons** (Emoji, Open history, Multi-line) keep their tooltips: they are shared with the standard window.
* **Detailed** keeps everything long, by design.

## Disconnect and reconnect (the shell's own notice)

The standard strip is not drawn in the shell. In its place, under the commands, a purpose-built region:

* Text "Disconnected from Trek" (Detailed adds the reason); no time anywhere (the time is on request, Alt+Shift+T).
* Buttons: **Reconnect now** (the toolbar's button is **Reconnect**, so no two share a name), **Dismiss**, then last **Close Trek** (the visible text is the name; it ends the session). With text typed but not
  sent it asks once in one line ("Unsent text will be lost." Close Trek anyway / Keep); with none it closes at once. Nothing steals focus.
* The region is a `status` (a disconnect you made) or an `alert` (an unexpected loss), with `aria-live="off"`: the announcer is the one
  voice and says "Disconnected from Trek. Alt+Shift+K reconnects." once; the region is for browse mode and braille.
* A **Reconnect** toolbar button, first after Switch world, only while the front world is disconnected; if it goes away while it has
  focus, the focus moves to the next toolbar button. Alt+Shift+K, `/accessibility reconnect` and a Quick Access entry do the same; the
  worlds list says "Trek, disconnected".
* Preferences, Connection, **Reconnect automatically**: Off, Ask (announce and offer, the default), On (up to 3 tries after 3, 15 and 45
  seconds, one "Reconnecting, 2 of 3." each, one "Reconnect failed" at the end). The engine only reconnects when asked (`reconnect`);
  there is no automatic reconnect of a world session in it (the one in the engine is for relay links, `autoReconnectSquatters`), so the
  retry loop is in the client (`src/a11y/reconnect.ts`) and no engine code was added.

## The test

`packages/wp-screenreader/tests/brevity.test.tsx` counts what a reader says, with `computeAccessibleName` and
`computeAccessibleDescription` (the same helper family as the voice-name walker, `tests/readout.tsx`):

* every control name on every screen is 6 words or fewer (an allow-list with reasons; empty today);
* a dialog opens in 12 words or fewer at Normal: its name, its description, and the control that has the focus;
* Minimal says no more than Normal, Normal no more than Detailed (and less, for dialogs);
* at Minimal no control has a description (except the standard input buttons).

The existing tests stay: a name contains its visible text, names are unique on a screen (the one allowed repeat is a command that is on
the menu and the toolbar), axe, the structure snapshot.

### Readouts, before and after (the words spoken as a dialog opens, Normal)

**Switch world** — 28 words before, 11 after.

> Before: "Switch world. Choose a world. Open worlds come first, then saved worlds that can be connected. Down arrow moves into the list,
> Escape closes. Search worlds. 7 results." Then "Open worlds", "Cairn, connected, current world", "Trek, connected, 12 new lines, important",
> "Hogwarts MUSH, not connected" ...
>
> After: "Switch world. Type to filter. Arrows move. Enter switches. Find world." Then "Open", "Cairn, current", "Trek, 12 new, important",
> "Saved", "Hogwarts MUSH, saved" ... (the count, "7 results", only after typing).

**Preferences** — 29 words before, 7 after.

> Before: "Preferences. Every setting on one page. Find a setting by typing, or use the list to jump to a section. Changes apply at once. Find a
> setting. 29 settings."
>
> After: "Preferences. Changes apply at once. Find setting."

**Accessibility manager** — 50 words before, 12 after.

> Before: "Accessibility manager. What the screen reader is told, in one page. Use the list below to jump to a section. Every change applies at
> once. Follow recommended rules The recommended rules of this version of the app apply. Rules you turn off stay off. New recommended rules
> arrive with updates."
>
> After: "Accessibility manager. Changes apply at once. Follow recommended rules. Recommended rules apply."

Also: **Worlds** 19 to 3 words, **First run** 49 to 11 (Detailed keeps the long text). The toolbar read "Switch world, opens a dialog" with a
15-word tooltip description and the worlds list "Cairn, connected, current world"; it reads "Switch world", no description, "Cairn".
