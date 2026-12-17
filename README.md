# waypointmu-ui-common

The WaypointMU user interface that desktop and phones share: the game text, the input line, dialogs,
settings, the widget model and the 3D renderer, themes, and the `EngineAPI` contract with the engine.

It has no layout of its own for a particular kind of screen. Where it needs something only one form
of the app draws, it asks `src/parts.ts`, and each app registers the parts it ships.

```
waypointmu-ui-common   this repository
├── waypointmu-ui-desktop   the large-screen layout          (public)
└── waypointmu-ui-mobile    the phone layout                 (private)
```

## Rules

- This repository never imports `waypointmu-ui-desktop` or `waypointmu-ui-mobile` (a test checks).
- Screens ask `can('localFiles')`, `can('adaptiveLayout')`... (`src/lib/caps.ts`), never whether they are
  "the website".
- `src/api/local.ts` is the engine base for apps without Wails: it holds the window's own state and
  says "not available in this app" for the rest. `src/api/mock.ts` is for tests and demos only.

## Working on it

```sh
npm ci            # the other two UI repositories use this one's node_modules
npm test
npm run typecheck
```

The apps that build from it keep their checkouts side by side:
`waypointmu`, `waypointmu-ui-common`, `waypointmu-ui-desktop`, `waypointmu-client`.
