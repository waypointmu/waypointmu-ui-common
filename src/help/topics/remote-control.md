---
title: Remote control for Claude Code
order: 15
keywords: remote, remote control, inspect, claude, mcp, screenshot, debugging
aliases: /remote, remote control
---

<!-- web -->
Remote control is a feature of the desktop client; the web client does not have it.
<!-- end -->

A tool on this computer, such as Claude Code, can look into the running window when you allow it. It is off by default and off again at the next start.

| Command            | Meaning                                                                |
| ------------------ | ---------------------------------------------------------------------- |
| `/remote`          | say whether it is on, the port, and the command that adds it to Claude |
| `/remote inspect`  | allow reading: worlds, text, traffic, screens, packages, a screenshot  |
| `/remote act`      | also allow sending lines, connecting, and operating views and widgets  |
| `/remote off`      | stop it                                                                |

`/remote` works only as a line you type in the input box, and asks in a system dialog before it turns anything on. Macros, triggers, scripts, packages and games cannot use it. You can also start the app with `--remote-inspect` or `--remote-act` (and `--remote-port N`; the default port is 47700).

Two reading tools are for protocol problems. `network` returns a world's raw frames as Developer Tools' Network tab shows them (telnet negotiation, subnegotiations, and the text frames with line endings and markup exact, `←` from the game and `→` to it), and can filter by direction, kind and text and page back through the history. `session_info` says which telnet options are on, the charset, and whether MXP or Pueblo is active. `read_scrollback` is what the window shows after decoding. Frames are recorded while remote control is on, whether or not Developer Tools is open.

While it is on a marker stays at the top of the window. It listens only on this computer and needs a secret token kept in your data folder. Passwords are removed from what it returns. Every request is logged in the `remote-control` folder.
