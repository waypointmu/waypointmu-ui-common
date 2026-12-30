---
title: What's new
order: 12
keywords: new, changes, changelog, release, recent, updates, features, waypointmu, phase 2, wpmu
aliases: whats new, what's new, news, changes, changelog, new features
---

The WaypointMU Client is the graphical client of WaypointMU, on the desktop and in the browser. It runs on the **waypointmu engine**, the one wpmu runs on, so its commands and scripting stay compatible with TinyFugue.

## The engine

- **TinyFugue-compatible commands** on the gtfparser2 engine, with its standard library built in. tf-lib and cairn-tf are no longer used: move your own changes to their files into `~/.wpmurc`. See [Commands](help:command-reference).
- **Lua and JavaScript** with the `wpmu` API: `/lua`, `/loadlua`, `/lua_reload`, `/js`, `/loadjs`, and `/scripts on|off` to switch scripts off for one world or all. Lua scripts written for the old `squat` table still run (it is a deprecated name for `wpmu`). See [Lua and JavaScript](help:lua).
- **MXP and Pueblo links**: a send link is sent as if you typed it, a prompt link fills the input line. See [Links in the output](help:using#links-in-the-output).

## Shared with wpmu

- **Libraries**: cairn-gtf and help are offered at the first start; mudlet-lua is offered when a world needs it. Each is signed and checked, and downloaded from the Libraries dialog (later: Tools > Libraries... or `/fetch_libs`). See [Getting started](help:getting-started#the-libraries).
- **One data folder**, `~/.wpmu`: the world list `worlds.tf`, the libraries and your scripts are the same in both clients. Startup files: the shared `~/.wpmurc`, then the client's own `~/.wpmu/clientrc`. See [Startup files](help:startup).

## Relays

- **Relays** are groups in the World manager: each paired relay lists the worlds defined on it, live, edited there by an admin device; pairing and the relay's settings live on its group (**New group...** > **Relay**). `/connect -r` opens a world on one, a relay group's **Open new worlds on** makes it the default for `/connect` and Quick connect, and `/connect -L` opens one here. Commands about this computer (`/connect`, `/quit`, `/help`, `/devtools`...) typed in a relay's world run here. A relayed world's packages and scripts run on this computer too: GUIFlex installed for a world on a relay draws in its tab here, and only game text and what your scripts send go to the relay. Reconnect works on a relay's ended world. See [Relays](help:squatter).
- **`/devtools`** opens, closes and switches the docked Developer Tools, as in wpmu.
- **Packages and Libraries** are in the Tools menu (Package Manager... on Windows and Linux, Packages... on macOS). The Mudlet repository is not in a menu: type `/mudletrepo` in a world, or use **Mudlet repository...** in the Package Manager. **Browse** in the Package Manager lists everything in the signed WaypointMU registry (widgets such as chat, the quick bar, the room, vitals and the map, libraries and extensions) with search and an **Install** button on each; it shows what is installed and where an update is waiting. Pick the world to install into; client-wide packages install once for every world.

## The window

- **Disconnects** keep the world's tab and command window, with a slim **Disconnected** strip and a Reconnect that continues in the same tab. See [When a connection ends](help:worlds-window#when-a-connection-ends).
- **Preferences** in a window of twelve tabs, and a **permission prompt** (Allow once, Always in this world, Deny) when a script asks for more. See [Preferences](help:settings).
- **History per world**, kept on disk, and **login templates** in the world editor.
- **Help in a window of its own** on the desktop, beside the game.
- **Accessibility mode** for screen readers (Alt+Shift+A); see [Accessibility mode](help:accessibility).
- **Object Editor** as a package for MU* worlds (`/objedit`, View > Object Editor); see [Editing objects](help:editing).
- **Updates**: the desktop client checks the releases page and updates itself (Check for Updates... in the menu, Preferences > General, `/update` and `/restart`).
- **The web client** runs the same window in a browser and reaches games through a relay.

## Not here yet

Scripted graphics scenes (`/gfx`, `/canvas`, `/lcars`) of the old client are not in the WaypointMU Client yet; see [Graphics and consoles](help:graphics).

## What next

Back to the [Home](help:home) page.
