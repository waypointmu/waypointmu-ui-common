---
title: Accessibility mode
order: 9
keywords: accessibility, screen reader, nvda, jaws, voiceover, narrator, review pane, a11y, speech, announce, alt+shift, contrast, mtts, live region
aliases: accessibility, accessibility mode, screen reader, screen readers, a11y, review pane, accessible
---

**Accessibility mode** gives a screen reader player one plain layout: new game text is read as it arrives, a review pane reads back through earlier text, and nothing on screen exists only to be looked at. It is off by default, and it works in the desktop client and the web client.

## Turning it on and off

- **Alt+Shift+A** works everywhere, also with a dialog open, and announces the change.
<!-- gui -->
- **Preferences > Accessibility > Accessibility mode**.
<!-- web -->
- Open **Settings**, choose **All settings...**, then **Accessibility**, and use the check box "Accessibility mode". The **Screen reader mode** box in the Preferences window is kept in step with it. See [Preferences](help:settings).
<!-- end -->
- `/accessibility on`, `off`, `toggle` or `status`, typed in the input line (it is never sent to the game). `/accessibility keys`, `review` and `rules` list the keys, open the review pane and open the announcement rules.
- When the system reports a screen reader, the client can ask once, or turn the mode on by itself: **When a screen reader is detected** in Preferences > Accessibility. Detection is only a hint.

## What the mode changes

The window becomes a simpler shell with a **Menu** button, a list of open worlds, the output, the input line and one status line. The File Manager, the multi-line editor, the Object Editor, the Package Manager, maps, widgets, custom layouts, animations and clocks are not there; turn the mode off to use them. Pictures show as their alternative text. Typing a command for something the mode does not have gives one plain line saying so.

## Keys

Every key is Alt+Shift and a letter (Option+Shift on a Mac), chosen so they do not clash with screen reader keys.

| Key | Does |
| --- | --- |
| Alt+Shift+A | turn the mode on or off |
| Alt+Shift+R | open the review pane (Escape closes it) |
| Alt+Shift+I, Alt+Shift+O | go to the input line, go to the game output |
| Alt+Shift+L, P, N | read the newest line, the previous line, the next line |
| Alt+Shift+B | read the last lines again (how many is a preference) |
| Alt+Shift+G | read the newest room description again |
| Alt+Shift+T, S | say the time and connection time, say where you are and what is happening in other worlds |
| Alt+Shift+W | read the new lines waiting in every world |
| Alt+Shift+U | the announcement rules: what the client says for lines you choose |
| Alt+Shift+C, E, Y | switch the review pane between clean and raw text, read a line as the game sent it, say why a line was changed |
| Alt+Shift+F | the Accessibility manager: filters, verbosity and sounds |
| Alt+Shift+K | reconnect this world when it has disconnected |
| Alt+Shift+D | open the newest table the game sent as a real table |
| Alt+Shift+V | Switch world: the open worlds, then the saved ones |
| Alt+Shift+H | the menu: Worlds, Preferences, Help and the rest |
| Alt+Shift+J | put a marker in the accessibility log, when it is on |

`/accessibility keys` shows the same list in the client.

## Preferences

**Preferences > Accessibility** has the mode and the screen reader detection; what is spoken (new text, your own commands, connection changes, pauses, timestamps and filters); how other worlds are announced, with a cue sound and important words; the pace (how long new lines are collected, how many are spoken at once, how many the review pane keeps); and **Minimum contrast**, which lightens or darkens game colours to reach a contrast you choose.

**Tell games I use a screen reader** sends that fact to games with the MTTS terminal type bits, so a game can send simpler text. Automatic follows the mode.

## Games and accessibility

A game that knows its player uses a screen reader can declare a table: a `Table:` line, a `Columns:` line, the rows and `End table.`. The mode reads it as values and offers a real table view with **Alt+Shift+D**. This convention is still being tried with players.

See also [Keyboard shortcuts](help:keys), [Preferences](help:settings) and [Using the client](help:using).
