---
title: Commands in the window
order: 7
keywords: slash, /help, /upload, window commands
aliases: window commands, /upload, upload
---

Anything you type that starts with `/` is a command; everything else is sent to the game. The window understands three commands itself, before the line reaches the scripting language. Every other command is documented in the [Command reference](help:command-reference), one page each, and works the same as in wpmu.

## Handled by the window

| Command   | Meaning                                                                                                                                         |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `/help`   | open this help; `/help topic` opens a topic and `/help words` searches; see [/help](help:cmd-help)                                              |
| `/upload` | choose a text file and send it line by line; `/upload ~/file.mush` names the file yourself; see [Uploading a file](help:using#uploading-a-file) |
| `/accessibility` | turn [Accessibility mode](help:accessibility) on or off and use its review pane |

`/help` works even when no world is connected. Commands and functions are found with or without the slash or parentheses: `/help def`, `/help /def`, `/help strlen`, `/help expressions`, `/help triggers`.

## WaypointMU's own commands

Besides the TinyFugue-compatible commands, the client has: [/lua](help:cmd-lua), [/js and /loadjs](help:cmd-js), [/scripts](help:cmd-scripts), [/reconnect](help:cmd-reconnect), [/fetch_libs](help:cmd-fetch-libs), [/extensions](help:cmd-extensions), [/package](help:cmd-package), [/mudletrepo](help:cmd-mudletrepo), [/devtools](help:cmd-devtools), [/diaglog](help:cmd-diaglog) and `/objedit` for the Object Editor (see [Editing objects](help:editing)). `/restart` reloads the client, and the desktop client has `/update`. The commands that only make sense in a terminal, such as wpmu's panels, canvases and layouts, and `/attach`, have windows and menus here instead: Relays are in the World manager, see [Relays](help:squatter).

Typing a command that does not exist prints an error, as in TinyFugue. A TinyFugue command that only makes sense in a terminal says so when used: see [Commands that are not supported](help:cmd-unsupported).

## What next

Read [the scripting language](help:lang-overview) to define your own commands with `/def`.
