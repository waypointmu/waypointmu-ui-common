# wp-screenreader

WaypointMU's accessible shell: the whole window while Accessibility mode is on, for people who cannot see the screen. A banner with the world's
name (the one `h1`), a toolbar, the list of open worlds, the output, the input line and a one-line status; the worlds finder and Quick Access;
Preferences and Worlds as single pages; the Accessibility manager (speech filter, filters of your own, verbosity, per-category speech, sounds).

* **In the repo, compiled into the app.** Not a downloadable package. The name follows `wp-mudart-render`; `waypoint-*` is for mudcpk packages.
* **App-neutral.** No Wails, no Go binding, no OS detection, nothing from `ui-desktop` or `ui-mobile`, nothing of the standard window. The app hands it
  a `ScreenReaderHost` (src/host.ts); a feature the host cannot do (`capabilities`) is left out.
* **Lazy.** `loadScreenReader(host)` is a dynamic import the app root makes only while the mode is on (`src/a11y/screenReader.tsx` in
  waypointmu-ui-common; the desktop app registers it through `parts.ts`).
* **Tests** (`tests/`, run with the shared UI's vitest): the architecture test fails if the package imports anything outside its folder except
  `react`, `react-dom`, `zustand` and `import type` of the host contract.

```ts
import { loadScreenReader } from 'wp-screenreader';
const { ScreenReaderShell, ScreenReaderDialog } = await loadScreenReader(host);
```

Design, boundary, host interface and the assistive technology matrix: `docs/accessibility-shell.md`.
