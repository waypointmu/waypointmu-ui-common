---
title: TfScript on a relay
parent: squatter
order: 2
keywords: tinyfugue, tfscript, tf-squatterd, remote, attach, wpmu, headless, relay
aliases: tf-squatterd
---

wpmu is the TinyFugue-compatible engine of WaypointMU: your TinyFugue scripts, worlds and triggers run in it. Start its relay with `/relay on` (or run `wpmu --headless` with `/set squatter=on` in its startup file) and pair it as a relay of type **wpmu**: see [Relays](help:squatter). Its triggers and macros keep running in wpmu whether this window is attached or not.

wpmu keeps TinyFugue's command language and scripting, so a world and its macros behave on a relay as they do in a terminal. The old TinyFugue bridge (tf-squatterd) and the stand-alone squatterd daemon belonged to the old client; this client attaches to wpmu.
