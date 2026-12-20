# Accessibility and privacy

Rules for everything accessibility-related in the client. Owner decision, 2026-12-19.

1. **What the game may learn.** Only the standard MTTS "screen reader" capability bit (bit 64, sent in the
   TTYPE `MTTS <bits>` reply and the NEW-ENVIRON `MTTS` variable), and only according to the player's setting
   "Tell games I use a screen reader" (Automatic, Always, Never). It means "a screen reader is in use" and
   nothing more, so a game can prepare plainer content.
2. **What never leaves the player's computer.** Which screen reader is in use (name, version, vendor), any
   "screen reader profile" setting, the result of operating-system detection, the Accessibility mode
   setting itself, announcement rules, and the speech filter's settings. These are never sent to a game, a
   relay, a server, a bug report or a shared diagnostics log, and never stored in a world or project file.
   Which assistive technology someone uses reveals a disability.
3. **Detection is advisory.** Operating-system detection (a screen reader seems to be running, or which one)
   only picks a default and offers Accessibility mode; the player can always override it.
   **Detection.** The desktop shell's `AssistiveTechnologies()` binding reports, best effort, the screen reader
   kind (NVDA, JAWS, Narrator, VoiceOver, Orca and others), voice control, switch access, high contrast, reduced
   motion and text scale, each with a confidence (certain, likely, guess). It is read from process names and
   operating-system settings, cached for a few seconds, and used only to adapt the local UI. It is never logged
   (a log may only say that detection ran), sent, or stored. Magnifiers are not detected: the OS handles them.
4. **The accessibility debug log** ([accessibility-debug-log.md](accessibility-debug-log.md)) holds game text, so it is off at every start, kept in
   memory only, never sent, never part of a bug report or diagnostics, empty again on quit, and saved to a file only when the player chooses. It
   never records which screen reader is in use. (A bug report option for it was left out on purpose.)
5. **Local storage.** Accessibility settings live in the app's local settings on that computer.
6. **Suggested filters** ([accessibility-manager.md](accessibility-manager.md)) read the lines of the review buffer in memory, on this computer, and send them nowhere. Nothing
   about them is stored except the hash of a shape the player dismissed (never the text), and nothing is applied until the player accepts it.

Anyone adding a screen-reader profile, detection of a specific reader, or any telemetry must follow these rules.
