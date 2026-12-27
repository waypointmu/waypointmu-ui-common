---
title: Editing objects and attributes
order: 5
keywords: edit, /edit, /objedit, Object Editor, attribute, attributes, dbref, softcode, mush
aliases: object editor, editor view, editing objects, attribute editor, objedit
---

The **Object Editor** edits a MUSH object's attributes as files. It is a package, `c/waypointmu/object-editor-client`, and it belongs to MU* games: PennMUSH, CobraMUSH, TinyMUX, TinyMUSH, RhostMUSH and the like. It is offered only in a world whose game type is one of those; see [Game type](help:worlds-window#game-type).

## Opening it

- **View > Object Editor** (Cmd-E on macOS, Ctrl-E elsewhere, outside the input line) opens the editor for the world in front. The same key goes back to the game. The web client has it in its main menu under Scripts and Packages.
- `/objedit` does the same from the input line. `/edit` is something else: it is the scripting language's own command.
- If the package is not installed or not switched on in this world, the client says so and tells you the `/package` command to install or enable it.
- A small screen, such as a phone or a tablet held upright, has no Object Editor.

To write softcode without it, use the command window's multi-line editor; see [Multi-line mode](help:using#multi-line-mode). To send a whole file of softcode, see [Uploading a file](help:using#uploading-a-file).
