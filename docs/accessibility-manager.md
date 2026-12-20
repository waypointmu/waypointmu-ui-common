# The Accessibility manager

One accessible page (a dialog) for what the screen reader is told. It is part of the accessible shell (`packages/wp-screenreader`,
see [accessibility-shell.md](accessibility-shell.md)) and works only while Accessibility mode is on. Open it from the toolbar ("Accessibility
manager, opens a dialog"), the Menu, Preferences > Accessibility (a button), `/accessibility manager`, Quick Access, or **Alt+Shift+F**.

Layout: the title, a one-sentence description, a status line (every change is also written there, for a braille display), a "Jump to a section"
list and the sections as `h3` headings. No tabs. Native controls only. Every change applies at once and is announced.

## Sections

1. **What is spoken.** The filter mode (radio): **Follow recommended rules** or **Custom: use only my choices**. Every built-in rule is a checkbox
   with its explanation and a before and after example (generated from the filter's own catalogue), grouped *On by default*, *Recommended*,
   *Advanced* and *Off unless you ask for it*, each with its source label `(built-in)` and a `new` badge when it waits for a decision. **Speak a
   sample** speaks the examples of the rules that are on through the filter as it is set. **Turn off all filtering** leaves lines as the game
   sends them (your own filters still apply).
2. **Suggested filters** (only while there is something to suggest: no heading, no jump link and no list when empty; with items the jump list says "Suggested filters (3)").
   Noise found in what each world said lately, offered as filters; nothing changes until you accept. See below.
3. **My filters.** The list (use, **Edit filter: name**, **Delete filter: name** with a confirmation), **Add a filter** (a guided form: name; match
   *contains* / *starts with* / *wildcard* / *regular expression (JavaScript)*; text; ignore case; action *do not speak*, *replace*, *speak other words*,
   *play a sound*, *put in a category*; every world or this world; a test box with sample lines whose status updates when the typing stops;
   validation by the filter's `validateRule`), and **Export my filters** / **Import filters** (text or a file; data only, never code).
   Regular expressions are **JavaScript**: the dialect is said on the field and PCRE-only syntax (`(?i)`, `(?>`, `\A`, possessive quantifiers,
   `\Q..\E`, POSIX classes) is warned about. TinyFugue announcement rules keep the engine's PCRE.
   In the review pane, **Stop speaking lines like this** and **Always speak lines like this** open this form already filled in from the line
   under the cursor, with a suggested pattern (the start of the line up to the first number).
   The switch **Suggest filters** (on by default) sits at the top of this section: off, nothing is analysed and nothing is announced.
4. **Announcement rules.** A button to the existing rule builder (the three-step dialog); not duplicated here.
5. **Other worlds.** The switch for activity in other worlds and a button to the activity settings (frequency, sentence, cue, important words).
6. **Verbosity and speech.** Presets **Minimal / Normal / Detailed** that set the existing preferences together (batching interval, lines per
   announcement, own-command echo, other-world activity, times); the preset is worked out from the values (so "set one by one" shows no preset),
   review buffer size, lines read by "Read last lines", times, and per category (*channel, page, combat, system, room, everything else*) **Speak /
   Sound only / Mute**. A category comes from a TinyFugue `/a11y` annotation or from a filter of yours. Muted lines stay in the review pane.
7. **Sounds.** Beep volume and **Play the beep** (the reused cue).
8. **Debug log.** Record an accessibility log, the caption strip, the viewer ([accessibility-debug-log.md](accessibility-debug-log.md)); sits before Reset.
9. **Reset.** Per section (what is spoken, my filters, verbosity and speech, sounds) and everything, each with a confirmation.

## Suggested filters

The manager looks at what each open world said lately (its review buffer, at most the last 2,000 lines) and offers filters for noise. It is worked out on this
computer, in memory, when the manager opens and now and then (every minute) while the mode is on. Nothing is sent anywhere, **nothing is applied by itself**, and the
only thing stored is the hash of a dismissed suggestion (`suggest.dismissed` in `wpmu.a11y.filters.v1`; 8 hex digits and a kind letter such as `s-1f3a9c02`, never text,
at most 500). Pure analysis: `src/a11y/filter/suggest.ts`; the store and the review-buffer reading: `src/a11y/filter/suggestions.ts`; the section: `packages/wp-screenreader/src/SuggestSection.tsx`.

Four kinds of noise, found in this order, and a line found by one is not looked at by the next:

| Kind | Found when | Offered action |
|---|---|---|
| block (d) | the same block of 2 to 6 different lines, 4 times or more | mute from speech (an anchored list of the block's lines) |
| symbols (c) | 6 or more lines in a row, at least half of whose characters are neither letters nor digits, that no rule already changes or silences | mute from speech (`^[^A-Za-z0-9]{4,}$` for lines of only symbols, else lines that start like the first one) |
| shape (a) | one line shape (numbers, times, ids and uuids replaced by `#`) 8 times or more inside 5 minutes, and no line of it has an important word (a page, your name, a word you listed) | mute from speech; when every line is identical, replace with "Same as before." |
| prefix (b) | a tag that starts the line (`<Public>`, `[OOC]`, `Pub:`) on 40% or more of the lines (and at least 8 of at least 20) | replace: speak the line without the tag; mute from speech when it is a burst (8 in 5 minutes) and has no important line |

Lines the filters already change or silence (built-in rules and yours) are left out, so accepting a suggestion makes it go away and a built-in rule is not suggested again.
Each item shows the world and a name, a **sample** line, **how often** ("9 times in 5 minutes", "40% of 50 lines start with <Public>"), what the filter would do, and a
**test result**: "Fits 9 of the last 39 lines." The buttons are "Accept World: name" and "Dismiss World: name" (names are unique). **Accept** makes an ordinary filter of yours (the
same draft and `validateRule` as "make a filter from a line", scoped to that world); it is then in My filters, where it can be edited or deleted. **Dismiss** stores the hash
of the shape so it is not offered again, in any world. After either, the focus moves to the next item's Accept, or to My filters when none is left.

**Announcement.** At most once every 10 minutes, and only for a suggestion you have not been told about this session and not dismissed, the announcer says
"1 suggested filter. Alt+Shift+F opens the manager." (Minimal: "1 suggested filter."). It is not said while the manager is open, with the switch off, or with the mode off.
The same switch is in Preferences > Accessibility ("Suggest filters").

## How the filter is applied

For the world in front, every displayed line goes to **one filter per world**, in order (`src/a11y/filter/pipeline.ts`):

    TinyFugue /a11y annotation  >  speech filter  >  category route  >  batching and flood cap  >  announcer

* The filter makes `speech` (or nothing). An annotation's *say* replaces it and *mute* silences it; the annotation's category, else the one a
  filter of yours set, decides *speak*, *sound only* or *mute*. Activity announcements for other worlds are not filtered.
* Declared tables (rule T1-12, On by default) have two choices under Verbosity and speech: Table rows (values only, with column names, row header and values) and Rows spoken (Auto, the default: up to 12 rows in full, a longer table its first 5; All rows; First N rows, N default 5; None, announce only); see [accessibility-tables.md](accessibility-tables.md).
* Held lines (a table, a numbered list, a run of repeats) are released by a 50 ms timer, and at a prompt, when you type, and when the window is
  hidden. When the choices change a new filter is made after the old one is flushed.
* The review pane shows the filter's clean text, or the raw lines (button **Raw lines**, `aria-pressed`, **Alt+Shift+C**). **Read raw line**
  (**Alt+Shift+E**) and **Why was this changed** (**Alt+Shift+Y**, speaks the rules that changed the line) work in the pane and on the newest line.
  Lines with nothing to read (dividers, blank lines) are hidden from the screen reader in the clean view and shown in the raw view.
* Your own echo is fed only when "Repeat my own commands" is on. The flood summary, the speech queue cap and the TinyFugue annotations work as before.
* Nothing runs, and nothing is stored, while the mode is off.

## What is stored (overrides only)

Key `wpmu.a11y.filters.v1` next to the other `wpmu.a11y.*` keys: `mode`, `customBase`, `enabled` (per-rule flags that differ from the default),
`userRules`, `filtering`, `seen`, `migrated`, `room`, `table` (what is spoken of a declared table: `mode`, `speak`, `rows`), `suggest` (`on`, and the hashes of the dismissed suggestions). A copy of the built-in rules or of their defaults is **never** stored: the recommended set of the
installed version applies by itself. Per-category choices (only those that are not "speak") are in `wpmu.a11y.v1` (`categories`).

* **Follow recommended:** *On by default* and *Recommended* rules are on, *Advanced* and *Off unless you ask for it* (map summary, colour words,
  times) are off and **never turn on by an update**. A rule you turned off stays off.
* **Custom:** `customBase` is the catalogue version you chose it at; a rule introduced later waits, marked `new`, off, until you decide.
* **New rules notice.** The app ships `CATALOGUE_VERSION`; the store keeps the version you have been told about (`seen`). After an update the
  start says once "Filters updated: N new rules, review them in the Accessibility manager." and marks them seen.
* **Migration** (once, `migrated`): "Skip decoration" off turns the decoration rules off; each row of the old list of lines to keep quiet becomes
  an ignore filter of your own. Running it again changes nothing.

### Rule sources

Rules have a source, in this order of precedence: **built-in** < **pack** < **yours** (labels `built-in`, `pack: <name>`, `yours`). Built-in
rules ship in the app now. `registerPack({ name, rules })` (`filter/sources.ts`) is the seam package delivery will use: a pack's rules rank below
yours and can be switched on and off like any rule. Nothing registers a pack today, and no packaging is built. Delivering new recommended
rules by the package manager is a later step; today they arrive with app updates.

## Tests

`packages/wp-screenreader/tests/manager.test.tsx` (structure, jump list, axe with the form open, every rule, overrides-only storage, modes,
sample, filters form and test status, PCRE warnings, keyboard path, import and export round trip, presets, per-category routing, sounds, reset)
and `tests/a11y.filter.test.tsx` (pipeline order, raw and clean, new-rules notice, storage, flood, migration, mode off).

## Verbosity also sets the wording

The three presets (Minimal, Normal, Detailed) set the batching and the other speech values as before, and now also how much the shell
says: Minimal has no descriptions or hints, Normal the short wording, Detailed the longer older wording. See
[accessibility-brevity.md](accessibility-brevity.md). A custom mix of values reads as Normal.
