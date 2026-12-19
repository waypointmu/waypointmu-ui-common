# Accessibility announcements from TinyFugue: `/a11y` and the rule builder

Accessibility mode speaks the new text of the world in front. A TinyFugue script can change that for the lines and events it knows
about: say something short instead of a long line, play a sound, keep a noisy channel on screen but out of the speech, tag a line with a
category. The commands are the engine's own extension of TinyFugue (`app/engine/a11ycmd.go` in waypointmu; nothing was added to the
shared TinyFugue core, gtfparser). The window follows them **only while Accessibility mode is on**.

Nothing here was tested with a real screen reader. The behaviour was tested with the engine's Go tests, the window's component tests (with
axe) and the mock engine; see "Not verified".

## `/a11y` command reference

```
/a11y say [-i] [-a] <text>   speak <text> for this line
/a11y sound [<name>]         play the accessibility cue ("beep", the only sound there is)
/a11y category <name>        tag the line: channel, page, combat, system, room, or a name of your own
/a11y mute                   do not speak this line (it still displays, logs and matches other triggers)
/a11y unmute                 undo a mute set by an earlier trigger on the same line
/a11y off | on               every /a11y command but list, on and off does nothing while off
/a11y save | load            keep the rules (the a11y_* macros) in the data folder's a11y-rules.tf; start-up loads it
/a11y list [-j]              the announcement rules; -j sends them to the window
```

Options follow TinyFugue's habit of flags before the text: `-i` makes the say **important** (spoken at once, not batched with the other
new text, not held back by the activity frequency of another world), `-a` speaks the line itself as well (without it a say replaces the
line's speech; the line is always displayed). They combine: `-ia`.

**Inside a trigger** the commands annotate the line being processed. Several on one line add up, in the order the triggers ran: says are
joined with a space, `important` and `-a` are on if any asked, the last `category` and `sound` win, and `mute` follows the last `mute` or
`unmute`. **Outside a line** (a hook such as `CONNECT`, `DISCONNECT` or `PROMPT`, a macro, or typed) `say` and `sound` are announced at
once; `mute`, `unmute` and `category` mean nothing there. A gagged line (`-ag`) still has its say and sound announced.

### Important: use a regular expression and `-F`

* A trigger gets `%{P1}`, `%{P2}`, ... only from a **regular expression** (`-mregexp`); a glob trigger (`-t'* pages: *'`) gives no `%{P1}`.
  `%*` is the whole line. So:

  ```
  /def -F -mregexp -t'^(.+?) pages: ' = /a11y say -i Page from %{P1}
  ```

* TinyFugue runs only the best matching trigger for a line unless a trigger has `-F` (fall through). Put `-F` on every announcement
  trigger so it never hides your own triggers, and so a mute can sit next to a gag or a highlight. The rule builder always writes `-F`.
* Several commands in a body are separated by ` %; ` (a literal percent sign is `%%`).

### Examples

A page announcement (important, with the sender's name). MUSH wording is `Dana pages: hello`, `From afar, Dana pages: hello`, `Dana pages
(to you and Bob): hello`:

```
/def -F -mregexp -t'^(?:From afar, )?(.+?) pages(?: \([^)]*\))?: ' = /a11y category page %; /a11y say -i Page from %{P1}
```

A combat summary: speak a short message, importantly, instead of the whole long line:

```
/def -F -mregexp -t'hits you for (\d+)' = /a11y category combat %; /a11y say -i Hit for %{P1}
```

Mute a noisy channel from speech but keep it on screen (the line is displayed, logged, and still matches your other triggers):

```
/def -F -mregexp -t'^<Public>' = /a11y category channel %; /a11y mute
```

A sound when your name is mentioned (and say who):

```
/def -F -mregexp -t'(?i)\bRowan\b' = /a11y sound %; /a11y say Mention: %*
```

Say when the connection changes (hooks; `/def -h`):

```
/def -F -hDISCONNECT = /a11y say -i Connection lost
/def -F -hCONNECT = /a11y say Connected
```

Turn the rules off for a while and on again: `/a11y off`, `/a11y on`.

`(?i)` at the start of a pattern makes it ignore case. The engine's regular expressions are PCRE; the rule builder's sample-line test uses
JavaScript's and says so, so a rare pattern may differ.

## What reaches the window

A line carries an optional annotation, backward compatible (an older window ignores it, and a window ignores it with the mode off):

```json
{ "session": "moo", "seq": 12, "kind": "game", "spans": [...],
  "a11y": { "say": "Page from Dana", "important": true, "also": false, "sound": "beep", "category": "page", "mute": false } }
```

All fields are optional. A say or sound outside a line is the event `a11y` with `{ "session": "moo", "a11y": { "say": "...", "important": true } }`.
`/a11y list -j` answers with the event `a11y-rules` with `{ "rules": [{ "name", "pattern", "style", "hook", "body", "world", "enabled", "priority" }] }`.

In the window (`src/a11y/annotation.ts`):

| Annotation | Effect |
|---|---|
| `mute` | the line is not spoken; it is shown, logged and in the review pane. A muted line in another world is not an "important" line either |
| `say` | spoken instead of the line, through the same batching and flood limit as every line (`-a`: the say, then the line) |
| `say` + `important` | spoken when the line arrives, in any world (another world's is prefixed with its name), polite, not batched. Rate limited: at most 5 says in 3 seconds, the rest are only in the review pane |
| `sound` | the accessibility cue (the activity cue's sound, at the cue volume; muted when the client's sound is muted), at most one per 300 ms |
| `category` | kept with the line; the window has no per-category preferences yet, so it is not used for speech |

## Rules for people who do not write TinyFugue: Alt+Shift+U

The toolbar button **Announcement rules** ("Announcement rules, opens a dialog"), `/accessibility rules`, Alt+Shift+U and Quick Access
open a dialog (Accessibility mode only). It lists this world's rules and adds new ones in three steps, using only native controls:

1. **What should be announced?** A group of radio buttons, each with its description: Someone pages me; Someone speaks in my room; Someone
   I name speaks or pages; My name or a word is mentioned; Channel message; Someone arrives or leaves my room; Combat or damage taken;
   Connection lost or restored; Custom. Wording differs between games, so every template says it may need adjusting, and step 3 shows
   the pattern and tests it. The templates are a data table (`src/a11y/rules/templates.ts`).
2. **Details**: only the two to four fields the template needs, already filled in so Enter works at once. An **Advanced** button
   (`aria-expanded`) holds how a line is matched (custom rules), ignore case, this world or all worlds, priority, an extra sound, mute, and
   the category.
3. **Test and save**: what would be said for a sample line ("Would say: Page from Dana (important)."), a button that speaks that result,
   Save, and the TinyFugue text that will be stored, read only, with a Copy button.

"Someone pages me" from the toolbar is: Enter (open the dialog from the toolbar button; with no rules it opens on step 1), Enter (the
template), Enter (the details), Tab, Enter (Save rule). With rules already there the dialog opens on the list and the path is Tab, Enter
(Add rule) first: six keys after the dialog is open. A test pins both.

The list has one row per rule with buttons named for it ("Edit rule: Someone pages me", "Test rule: ...", "Delete rule: ...", and a check
box "Enabled: ..."), a confirmation before a delete (focus on Cancel) and the check box "Disable all announcement rules" (`/a11y off` in
the engine, kept by the window and sent again when the window starts). Every result is announced ("Rule added: Someone pages me. 1 rule.").
Escape closes; if the form was changed it asks first. Every step has a visible Cancel button.

### How rules persist, and limits

* A rule is a real TinyFugue macro in the world's own definitions, named `a11y_<n>` (a hook's `a11y_<n>_CONNECT`/`_DISCONNECT`), written
  with `/def` through the console input and removed with `/undef`. It appears in `/list` and can be edited by hand. After every change the
  window sends `/a11y save`, which writes the rules (only the `a11y_*` macros) to `a11y-rules.tf` in the client's data folder, and the engine
  loads that file at start-up (after the startup files, not with `--no-rc`). `/a11y load` loads it again. Rules you write by hand are kept
  the next time the window saves, or at once with `/a11y save`. "This world" is `-w<world>`; the rules are the client's, not stored inside
  a game's own definitions file.
* A disabled rule is the same macro with `-E0`.
* The list's names ("Someone pages me") are kept by the window in local storage (`wpmu.a11y.rules.v1`); the engine only knows the trigger
  and the body. A rule edited or written by hand shows what it says instead. Editing a rule opens it as a regular expression.
* A pattern cannot contain both a single and a double quote. A say is at most 500 characters.
* The speech filter's own mute list (Preferences > Accessibility, "lines to keep quiet") is separate and still works.
* The window's "Quick Access" and the toolbar need the engine for rules; without one (the web client against an engine that lacks `/a11y`)
  the dialog opens but nothing is saved.
* Lua and JavaScript: `wpmu.tf("/a11y say Hello")` works from a Lua script today (outside a line it is announced at once). Dedicated
  `wpmu.a11y.say/sound/category/mute` calls that annotate a line from a script are not done: they need a new host call in both script
  engines, their parity tests and the permission model.
* Later: GMCP `Room.Info` could tell the "someone speaks in my room" template which names are in the room.

## Try it with a screen reader

Nothing here has been run with a real screen reader: please do, and report what you hear.

1. Turn Accessibility mode on (Alt+Shift+A). Connect to a world.
2. Press Tab until you hear "Accessibility commands, toolbar". Press Right Arrow until you hear **"Announcement rules, opens a dialog,
   button"** (NVDA/JAWS: arrow keys work in focus mode, which they enter by themselves when focus lands on the toolbar button).
   VoiceOver: use VO+Right Arrow, or Tab.
3. Press Enter. You should hear "Announcement rules, dialog" and then the step: "Step 1 of 3: What should be announced?", then the group
   "Choose a template", "Someone pages me, radio button, 1 of 9, checked" and its description. With rules you hear "Announcement rules, 2
   rules" first; Tab goes to "Add rule", Enter moves to step 1.
4. Press Down Arrow: the next template and its description. Up Arrow returns. Press Enter on "Someone pages me".
5. You hear the group "Step 2 of 3: Details for Someone pages me" and "What to say, edit, Page from {1}" with the hint "{1} is the name of
   the person." Press Enter.
6. You hear "Step 3 of 3: Test and save". Tab: "Save rule, button". (Browse mode: read down to hear "Would say: Page from Dana (important)."
   Tab to "Speak preview" to hear it on demand.) Press Enter on **Save rule**.
7. You hear "Rule added: Someone pages me. 1 rule." and the focus is on "Announcement rules, 1 rule". Tab through "Edit rule: Someone pages
   me", "Test rule: ...", "Delete rule: ..." and the check box "Enabled: ...".
8. Close with Escape (or the Close button). Focus returns to the toolbar button. Have someone in the game page you: you hear "Page from
   <name>" instead of the whole line. Type `/list a11y_*` to see the trigger.
9. Errors: add a Custom rule, choose Advanced > "matches a regular expression", type `(` in the text and press Next. You hear "1 problem to
   fix. That is not a valid regular expression ..." and focus is in the text field, which reads its error as its description.

## Not verified

Not run: any real screen reader (NVDA, JAWS, Narrator, VoiceOver, Orca); the dialog in the real WebView on each platform (focus
restoration to the toolbar, `aria-describedby` read when the dialog opens, Escape in NVDA's browse mode: see
[accessibility-nvda-jaws-notes.md](accessibility-nvda-jaws-notes.md)); the sound through a real audio device; PCRE versus JavaScript
differences for unusual patterns; the real engine from the window (the window's tests use the mock engine, the engine's tests use a real
engine with a fake game).
