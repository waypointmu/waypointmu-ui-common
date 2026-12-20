# Readable game colours

A game picks its colours for a dark terminal. On a light theme, or with dim colours (dark blue, dark red), text can fall under the 4.5 to 1
contrast that WCAG 1.4.3 asks for. **Make game colours readable** moves the lightness of such a colour, and only the lightness: the hue and the
saturation stay, so red stays red and blue stays blue, and it moves as little as it takes to pass. It changes how a colour is *drawn*. The text, the raw
buffer, the review text and the logs are never touched, and the setting does not change what is spoken.

| Part | Where |
|---|---|
| The move (pure, cached per colour and ground) | `src/themes/readable.ts` (`readableOn`) |
| Where it is used | `resolveStyle` in `src/lib/runs.ts`, for an explicit game foreground, against the span's own background or the theme's; `useRenderOptions` (`src/state/hooks.ts`) chooses the switch |
| Settings | `readableColours` (default on, used while Accessibility mode is on), `readableColoursStandard` (default off, used in the standard window while the mode is off); in the shell: Preferences > Text and contrast; in the standard Preferences: Accessibility |
| Tests | `tests/themes.readable.test.ts` (the 16 ANSI colours of each of the 7 built-in themes, all 240 xterm colours, 300 seeded true colours: result at least 4.5 to 1, a colour that passed is unchanged, hue kept within 8 degrees for colourful colours, saturation within 0.12), `tests/a11y.readable.test.tsx` |

How it relates to the older **Minimum contrast of game colours** (default 3 to 1, `palette.ts`): that setting blends toward white or black and loses the hue;
it stays as it was and runs after this one, so when readable colours are on it has nothing left to do for ratios up to 4.5.
The default text colour of the theme is not a game colour and is never moved. The review pane and the shell's other text have no game colours.

The algorithm: if the colour already has 4.5 to 1 against its ground, it is returned as it is. Otherwise its HSL lightness moves toward lighter when the ground
is dark and toward darker when the ground is light (the other way only when that cannot reach 4.5), and a bisection finds the smallest move that passes. A
mid-tone ground that neither direction can serve gets the better of black and white. A pure grey has no hue to keep.

## Before and after

The sheets are SVG text on each theme's own ground, with the contrast ratio written next to each line, and the same numbers are in the tables
(so the page is readable without the pictures). They are written by `WRITE_READABLE_SHEET=1 npx vitest run tests/themes.readable.sheet.test.ts`.

| Theme | Ground | ANSI colours changed |
|---|---|---|
| WaypointMU (default) | `#0b1020` | 4 of 16 |
| Dark | `#14161a` | 5 of 16 |
| Light | `#fbfbfa` | 7 of 16 |
| High contrast | `#000000` | 1 of 16 |
| Dungeon | `#171210` | 1 of 16 |
| Sci-fi | `#0a0a16` | 1 of 16 |
| Parchment | `#f6eedb` | 0 of 16 |

### WaypointMU (default)

![WaypointMU (default): sixteen ANSI colours before and after](images/readable-waypointmu.svg)

Ground `#0b1020`.

| Colour | Before | Contrast | After | Contrast |
|---|---|---|---|---|
| black | `#000000` | 1.1 | `#7c7c7c` | 4.5 |
| red | `#e8391c` | 4.5 | unchanged | 4.5 |
| green | `#00ca00` | 8.5 | unchanged | 8.5 |
| yellow | `#b8b700` | 8.8 | unchanged | 8.8 |
| blue | `#3a21d6` | 2.1 | `#7a69e8` | 4.5 |
| magenta | `#cc33cc` | 4.4 | `#cd36cd` | 4.5 |
| cyan | `#00c8d4` | 9.2 | unchanged | 9.2 |
| white | `#cccccc` | 11.8 | unchanged | 11.8 |
| bright black | `#909090` | 5.9 | unchanged | 5.9 |
| bright red | `#ff5638` | 6.0 | unchanged | 6.0 |
| bright green | `#00f100` | 12.2 | unchanged | 12.2 |
| bright yellow | `#f2f200` | 15.8 | unchanged | 15.8 |
| bright blue | `#7e43ff` | 3.7 | `#8d59ff` | 4.5 |
| bright magenta | `#ff33ff` | 6.5 | unchanged | 6.5 |
| bright cyan | `#00f8f6` | 14.2 | unchanged | 14.2 |
| bright white | `#ededed` | 16.2 | unchanged | 16.2 |

### Dark

![Dark: sixteen ANSI colours before and after](images/readable-dark.svg)

Ground `#14161a`.

| Colour | Before | Contrast | After | Contrast |
|---|---|---|---|---|
| black | `#000000` | 1.2 | `#7f7f7f` | 4.5 |
| red | `#e8391c` | 4.3 | `#e94023` | 4.5 |
| green | `#00ca00` | 8.1 | unchanged | 8.1 |
| yellow | `#b8b700` | 8.5 | unchanged | 8.5 |
| blue | `#3a21d6` | 2.0 | `#7e6de8` | 4.5 |
| magenta | `#cc33cc` | 4.2 | `#cf3dcf` | 4.5 |
| cyan | `#00c8d4` | 8.8 | unchanged | 8.8 |
| white | `#cccccc` | 11.3 | unchanged | 11.3 |
| bright black | `#909090` | 5.7 | unchanged | 5.7 |
| bright red | `#ff5638` | 5.7 | unchanged | 5.7 |
| bright green | `#00f100` | 11.7 | unchanged | 11.7 |
| bright yellow | `#f2f200` | 15.1 | unchanged | 15.1 |
| bright blue | `#7e43ff` | 3.6 | `#905eff` | 4.5 |
| bright magenta | `#ff33ff` | 6.2 | unchanged | 6.2 |
| bright cyan | `#00f8f6` | 13.6 | unchanged | 13.6 |
| bright white | `#ededed` | 15.5 | unchanged | 15.5 |

### Light

![Light: sixteen ANSI colours before and after](images/readable-light.svg)

Ground `#fbfbfa`.

| Colour | Before | Contrast | After | Contrast |
|---|---|---|---|---|
| black | `#24292f` | 14.2 | unchanged | 14.2 |
| red | `#c4262e` | 5.5 | unchanged | 5.5 |
| green | `#1a7f37` | 4.9 | unchanged | 4.9 |
| yellow | `#8a5a00` | 5.7 | unchanged | 5.7 |
| blue | `#0550ae` | 7.3 | unchanged | 7.3 |
| magenta | `#8250df` | 4.9 | unchanged | 4.9 |
| cyan | `#0a7c8c` | 4.7 | unchanged | 4.7 |
| white | `#6e7781` | 4.4 | `#6d757f` | 4.5 |
| bright black | `#57606a` | 6.2 | unchanged | 6.2 |
| bright red | `#e5484d` | 3.8 | `#e0272d` | 4.5 |
| bright green | `#2da44e` | 3.1 | `#25853f` | 4.5 |
| bright yellow | `#b08800` | 3.2 | `#907000` | 4.5 |
| bright blue | `#2b6fdc` | 4.6 | unchanged | 4.6 |
| bright magenta | `#a475f9` | 3.1 | `#8a4df7` | 4.5 |
| bright cyan | `#1b9aa8` | 3.3 | `#17808c` | 4.5 |
| bright white | `#8c959f` | 2.9 | `#6b7581` | 4.5 |

### High contrast

![High contrast: sixteen ANSI colours before and after](images/readable-high-contrast.svg)

Ground `#000000`.

| Colour | Before | Contrast | After | Contrast |
|---|---|---|---|---|
| black | `#000000` | 1.0 | `#757575` | 4.6 |
| red | `#ff5555` | 6.7 | unchanged | 6.7 |
| green | `#55ff55` | 15.8 | unchanged | 15.8 |
| yellow | `#ffff55` | 19.7 | unchanged | 19.7 |
| blue | `#6e9bff` | 7.8 | unchanged | 7.8 |
| magenta | `#ff77ff` | 9.3 | unchanged | 9.3 |
| cyan | `#55ffff` | 17.1 | unchanged | 17.1 |
| white | `#e6e6e6` | 16.8 | unchanged | 16.8 |
| bright black | `#9a9a9a` | 7.5 | unchanged | 7.5 |
| bright red | `#ff8080` | 8.7 | unchanged | 8.7 |
| bright green | `#80ff80` | 16.5 | unchanged | 16.5 |
| bright yellow | `#ffff80` | 19.9 | unchanged | 19.9 |
| bright blue | `#9dbbff` | 11.0 | unchanged | 11.0 |
| bright magenta | `#ff99ff` | 11.3 | unchanged | 11.3 |
| bright cyan | `#80ffff` | 17.7 | unchanged | 17.7 |
| bright white | `#ffffff` | 21.0 | unchanged | 21.0 |

### Dungeon

![Dungeon: sixteen ANSI colours before and after](images/readable-dungeon.svg)

Ground `#171210`.

| Colour | Before | Contrast | After | Contrast |
|---|---|---|---|---|
| black | `#2b221d` | 1.2 | `#967765` | 4.5 |
| red | `#e2513f` | 4.8 | unchanged | 4.8 |
| green | `#8fb35a` | 7.8 | unchanged | 7.8 |
| yellow | `#d9a441` | 8.3 | unchanged | 8.3 |
| blue | `#6f8fc7` | 5.7 | unchanged | 5.7 |
| magenta | `#c0709f` | 5.4 | unchanged | 5.4 |
| cyan | `#5fa89b` | 6.7 | unchanged | 6.7 |
| white | `#cfc0ad` | 10.4 | unchanged | 10.4 |
| bright black | `#8d7a69` | 4.5 | unchanged | 4.5 |
| bright red | `#ff7a62` | 7.3 | unchanged | 7.3 |
| bright green | `#b3d477` | 11.1 | unchanged | 11.1 |
| bright yellow | `#f4c866` | 11.8 | unchanged | 11.8 |
| bright blue | `#93b0e6` | 8.5 | unchanged | 8.5 |
| bright magenta | `#e292bf` | 8.0 | unchanged | 8.0 |
| bright cyan | `#83cdbf` | 10.1 | unchanged | 10.1 |
| bright white | `#f7ecdc` | 15.9 | unchanged | 15.9 |

### Sci-fi

![Sci-fi: sixteen ANSI colours before and after](images/readable-sci-fi.svg)

Ground `#0a0a16`.

| Colour | Before | Contrast | After | Contrast |
|---|---|---|---|---|
| black | `#1d1c38` | 1.2 | `#7472b8` | 4.5 |
| red | `#ff5c7a` | 6.6 | unchanged | 6.6 |
| green | `#34e0a1` | 11.5 | unchanged | 11.5 |
| yellow | `#f5c451` | 12.1 | unchanged | 12.1 |
| blue | `#6d83ff` | 5.9 | unchanged | 5.9 |
| magenta | `#d16bff` | 6.8 | unchanged | 6.8 |
| cyan | `#22d3ee` | 10.9 | unchanged | 10.9 |
| white | `#c9c7e8` | 12.0 | unchanged | 12.0 |
| bright black | `#7d7aa8` | 4.9 | unchanged | 4.9 |
| bright red | `#ff8aa0` | 8.8 | unchanged | 8.8 |
| bright green | `#7df0c4` | 14.2 | unchanged | 14.2 |
| bright yellow | `#ffdf8a` | 15.1 | unchanged | 15.1 |
| bright blue | `#9db0ff` | 9.4 | unchanged | 9.4 |
| bright magenta | `#e6a1ff` | 10.2 | unchanged | 10.2 |
| bright cyan | `#8af0ff` | 15.0 | unchanged | 15.0 |
| bright white | `#f4f3ff` | 17.9 | unchanged | 17.9 |

### Parchment

![Parchment: sixteen ANSI colours before and after](images/readable-parchment.svg)

Ground `#f6eedb`.

| Colour | Before | Contrast | After | Contrast |
|---|---|---|---|---|
| black | `#2b2419` | 13.3 | unchanged | 13.3 |
| red | `#a3231f` | 6.4 | unchanged | 6.4 |
| green | `#3d6312` | 6.1 | unchanged | 6.1 |
| yellow | `#7d4e00` | 6.1 | unchanged | 6.1 |
| blue | `#1f4e8c` | 7.2 | unchanged | 7.2 |
| magenta | `#8b2f7a` | 6.5 | unchanged | 6.5 |
| cyan | `#0b6661` | 5.9 | unchanged | 5.9 |
| white | `#655a47` | 5.8 | unchanged | 5.8 |
| bright black | `#5e5341` | 6.5 | unchanged | 6.5 |
| bright red | `#b93a22` | 4.9 | unchanged | 4.9 |
| bright green | `#4b7318` | 4.8 | unchanged | 4.8 |
| bright yellow | `#8c5a06` | 5.1 | unchanged | 5.1 |
| bright blue | `#2c5fa3` | 5.6 | unchanged | 5.6 |
| bright magenta | `#9d3f8c` | 5.2 | unchanged | 5.2 |
| bright cyan | `#0d716c` | 5.1 | unchanged | 5.1 |
| bright white | `#4a4031` | 8.8 | unchanged | 8.8 |
