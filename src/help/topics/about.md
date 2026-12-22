---
title: About and credits
order: 20
keywords: about, credits, licence, license, gpl, copyright, thanks, dependencies, wails, react, gopher-lua, quickjs, gtfparser, repositories, github, waypointmu, wpmu
aliases: about, credits, license, licence, thanks, acknowledgements
---

The **WaypointMU Client** is a graphical client for MU* games, on the desktop and in the browser. It runs on the **waypointmu** engine, the same engine as **wpmu**, the WaypointMU terminal client. Its commands and scripting are fully compatible with TinyFugue and feel like it, so TinyFugue users are at home; on top of that come remote relays, real menus and panels, the mouse, 256 and true colour, Lua and JavaScript scripts, MXP and Pueblo, and GMCP+ screens. The desktop client and wpmu share one data folder, the world list, the downloaded libraries and your scripts.

<!-- web -->
The web client runs the same engine in your browser and reaches games through a relay. Its worlds, settings and scripts are kept in the browser.
<!-- end -->

## TinyFugue compatibility

The client's command language is TinyFugue-compatible: it runs on **gtfparser**, a TinyFugue-language implementation of its own, and loads TinyFugue's standard library (**tf-lib**, downloaded on first run) unchanged. How it compares is described in [TinyFugue Script Compatibility](help:compat).

tf-lib is TinyFugue's standard library and carries its own copyright notice. `/help copyright` shows it, introduced by a line saying that the notice belongs to the tf-lib library.

## Licence

The WaypointMU Client is free software, licensed under the **GNU General Public License, version 3 or (at your option) any later version** (GPL-3.0-or-later). You may use, study, share and modify it under those terms. The full licence text is in the source repository linked below.

The libraries (tf-lib, cairn-tf, mudlet-lua) each come with their own licence, shown in the Libraries dialog before you download them.

## Open-source software used

| Project             | Used for                             |
| ------------------- | ------------------------------------ |
| Wails               | the desktop application framework (the desktop client) |
| React               | the user interface                   |
| TypeScript and Vite | building the interface               |
| Zustand             | interface state                      |
| TanStack Virtual    | the virtualised output pane          |
| marked              | rendering this help                  |
| DOMPurify           | sanitising rendered help             |
| gtfparser           | the TinyFugue-compatible language    |
| gopher-lua          | the Lua interpreter                  |
| QuickJS             | the JavaScript interpreter           |
| zalando/go-keyring  | storing passwords in the OS keychain |

Thanks to the authors and maintainers of all of them.

## Source code

- The WaypointMU Client: <https://github.com/waypointmu/waypointmu-client>
- The waypointmu engine: <https://github.com/waypointmu/waypointmu>
- wpmu, the terminal client: <https://github.com/waypointmu/wpmu>

Bug reports and contributions are welcome in those repositories.

## What next

Back to the [Home](help:home) page.
