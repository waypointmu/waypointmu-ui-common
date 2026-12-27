# Platform chrome (decided 2026-12-23)

One design for the window's top on every platform. The pieces live in `src/components/chrome/` (shared) and, for the desktop shell, `waypointmu-ui-desktop/src/components/chrome/DesktopHeader.tsx`.

## Layout

* macOS: the single header row stays (brand button, Quick, Home and the world pills, +, Worlds, Object Editor, icons, status) under the native menu bar. Only the brand button changed: it opens the launcher.
* Windows, Linux, web: two rows. The toolbar row has the brand button, Worlds, Quick (Ctrl K), then labelled buttons (Packages, Widgets, Layouts, Files, Settings, Help) that fold into a `»` menu from the right as the window narrows. The session row has Home, the world pills, +, Object Editor, mute, search and the status pill.
* Menu: Windows and KDE show the menu bar (File Edit View Tools Window Help, Alt mnemonics, F10) in the title strip with the window buttons; below 720 px it folds into the hamburger. GNOME and the web have no menu bar: the hamburger sits at the right end of the toolbar row. Setting: Menu style, Auto | Menu bar | Hamburger (in the hamburger's own menu; kept in local storage as `wpmu.chrome.menuStyle`). `chromeStyle.ts` has the rule (`resolveMenuStyle`).
* The three title bar modes (system, themed, integrated) still work: integrated puts the window buttons in the strip, or in the toolbar row when there is no strip.

## The launcher (`Launcher.tsx`)

The brand button opens it everywhere: app name, version and relay, THIS WORLD, Connect and Worlds, RECENT worlds, a package-update strip, package items, Settings, Help, About. macOS adds the manager tiles and the Developer Mode switch (`MacLauncherExtras`). Recent worlds come from `recentWorlds.ts`; `setRecentWorldSource` swaps the data source (to move it to the Quick access bar, say).

What packages contribute has no heading of its own: items look like built-in rows (no source name; the package is the tooltip), a section's `group` is the only heading, and built-in blocks (RECENT 10, the update strip 15) sort with them by `order`. It is programmable (tiers: `ui:client` adds a package's own block after the built-in ones; `ui:chrome.arrange` orders among and hides built-ins; c/waypointmu/*-signed packages also replace built-ins; see `waypointmu/docs/guide/abi/chrome.md`): `wpmu.ui.menu.section.set` (script) and the manifest `launcher` list (declarative); see `waypointmu/docs/guide/abi/chrome.md`.

### Hidden items (`launcherHidden.ts`)

"Hide this item" is an engine setting, not browser storage: `useLauncherHidden()` reads `Engine.launcherHidden()`, writes `setLauncherHidden(ids)` and follows the `launcher-hidden` event, so every window, the Package Manager's "In the app's menus" list (a hidden item shows as hidden with Unhide) and the native macOS Window menu agree. The id of an item is `<package>/<section>/<item>` (`launcherItemKey`). An older `wpmu.launcher.hidden` list in local storage is moved into the engine once and removed. Hosts whose engine lacks the methods (the browser build) keep the list in local storage. Contract: `waypointmu/docs/guide/abi/chrome.md`.

## World names display with spaces

A saved world is often named with underscores because TinyFugue names cannot hold spaces (`Typhon_Accords`). Everywhere the UI shows a world name to the player it shows `Typhon Accords`: `displayWorldName` in `src/lib/worldName.ts` (underscores become spaces, repeats collapse, the ends are trimmed). It is display only. The stored name, the saved world's id, session keys, file names, `/connect` arguments, remote-control and package ABI values keep their underscores, and a search still matches the stored name. The native menus (Tools > world, the Window list) do the same in `internal/app/worldname.go` in the client. New UI that prints a world name should call the helper at the point of display; never pass its result back to the engine.

## One command registry (`commands.ts`)

Toolbar buttons, menu entries and palette commands come from one list (`mergeCommands`): the built-ins, plus what packages register with `wpmu.ui.commands.set`, minus the built-in ids a package hides. `where` says toolbar, menu, palette.
