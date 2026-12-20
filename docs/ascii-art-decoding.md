# ASCII art in the screen reader layer: recognising it, reading the lettering, summarising the rest

Written 2026-12-19. All sample words in this document and in the tests are invented. A real game's banner is never copied into the repository.

Games greet players with ASCII art: a logo, a box, a map, and very often big lettering in a FIGlet font (the game's name in letters five to twelve lines high). A screen reader reads it symbol by symbol (or not at all), which is noise. The speech filter (see [speech-filter.md](speech-filter.md)) has three tools for this, in this order:

1. **Recognise art** (T2-2, `tier2.map`): several lines that are pictures, not text, are announced once: `art, 12 lines, review to read`. The lines stay, untouched, in the review view.
2. **Read the lettering** (T2-8, `tier2.artDecode`, advanced, off by default): when the block is FIGlet lettering in one of the bundled fonts, say the word: `Art: DEMO, 5 lines, review to read`.
3. **Name it from the neighbour** (also T2-8): when the lettering cannot be read but the line next to it holds a short proper name (`Welcome to... Dark Tower`), say that: `Art: Dark Tower, 11 lines, review to read`.

Nothing is guessed. When decoding is not sure, the plain summary (1) is what is spoken.

## 1. Recognising art (T2-2, improved)

The old detector looked at each line for a high share of symbols. That missed a lot of real lettering and mistook other things for it. The new one works in two stages.

**Row test (one pass over the characters, no allocation).** A line is a picture row when at most 30 percent of its visible characters sit in *ordinary tokens*. Ordinary tokens are words of two or more letters, plain numbers (digits with `. , : / % -`), and the one-letter words `a`, `A`, `I`. Tokens made of one repeated letter or digit (`OO`, `mmm`, `88`, `8888888`) are strokes of lettering, not words. This is why block lettering made of digits and letters (some FIGlet fonts draw with `8`, `d`, `b`, `Y`) is found, while a line of prose, a table of numbers, a who list or a key and value line is not.

**Block test.** Consecutive picture rows form a block. A blank line inside the block belongs to it (some fonts have a blank row in the middle; two blanks in a row end the block; blank lines after the last row are released as ordinary lines). The block must then:

- have at least `minLines` (3) picture rows and at least 8 visible characters;
- be symbols (mean symbol share at least 0.6, letter share at most 0.25, the old test), or, from four rows, have hardly any ordinary words (at most 20 percent of its characters);
- not be dividers: at least two rows, and at least half the rows, must be something other than one repeated character (so `====`, `----`, `****` one after the other are not art);
- have at least three different characters, or be a bitmap of one character with gaps in at least 60 percent of the rows (lettering made of `#` only);
- have a similar width (spread at most 25 percent), or at most six different characters (maps), or most rows must reach over half the width (slanted and isometric fonts).

**Label.** `map` for boxes, maps with a `@` or many `.`, and framed blocks (first and last row one unbroken run of `+-=#*~_|`); `art` for lettering and logos. Words: `tier2.map.label` (`map`) and `tier2.map.artLabel` (`art`).

A box with a sentence inside is not art: the sentence is a row of ordinary words, the block ends there, and the words are read as text. This is on purpose.

The tests (`tests/speechfilter/art/detect.test.ts`) generate banners with the `figlet` npm package (a dev-only dependency, MIT) in 24 fonts (standard, big, slant, banner3, small, block, doom, isometric1, isometric3, colossal, 3-D, graffiti, larry3d, ogre, shadow, speed, starwars, banner, bubble, epic, fuzzy, ghost, cybermedium, univers) for `DEMO`, `HELLO MUD` and `ARENA`, plus the same banners with trailing spaces, ANSI colour (also changing in the middle of a row), a blank row in the middle, blank lines around, and the neighbours of a real login screen (a welcome line, a version line, contact line, two rulers). All are flagged, the neighbours are not. Hand drawn logos, an ornate box and a room map are announced; prose, tables of numbers, bordered tables, who lists, dividers, key and value lines, bullets and boxes holding words are never flagged.

### Detector fixes (what was wrong before)

| Before | Now |
|---|---|
| Block lettering made of letters and digits (Colossal, Univers, Ghost, Bubble) had too many letters and digits: not found | rows are judged by ordinary words, not by letter share; repeated-character tokens are strokes |
| Lettering of one character (banner, banner3, block, drawn with `#` and gaps) failed "at least three characters" | a one-character bitmap with gaps passes |
| Fonts with a blank row inside broke the block in two | blank lines inside a block belong to it |
| Slanted and isometric fonts failed the width spread test | rows reaching over half the width pass |
| Three dividers of different characters in a row counted as art | dividers (one repeated character per row) are never art |
| `map` for everything | `art` for lettering and logos, `map` for maps and boxes |

## 2. Reading the lettering (T2-8)

### Method

A FIGfont draws every character as a small block of H rows. To print a word, a FIGlet renderer puts the blocks side by side and lets neighbours slide together (*kerning*) or merge (*smushing*, by up to six rules: equal characters, underscores, a hierarchy of `| / \ [ ] { } ( ) < >`, opposite pairs, big X, hardblanks). The decoder runs that backwards.

1. **Normalise** the block: no ANSI codes, tabs to spaces, trailing spaces and blank margins cut, the common left margin removed, rows padded to one width.
2. **Pick fonts** whose height is the number of rows (or up to four more: the display may have trimmed blank rows at the top or the bottom, which are tried as paddings).
3. **Search** (`figlet.ts`, `decodeBlock`). For each font a beam search chooses glyphs from left to right. The renderer (`renderFiglet`, a second implementation of the FIGlet layout: tested against figlet.js for every bundled font) places each candidate glyph. A key fact makes it exact and fast: a later glyph can only change the *last* visible cell of each row (that is where a smush happens), so every cell left of it is final and can be compared with the block at once. A wrong letter fails after one or two glyphs. Candidates that draw exactly the same picture (letters that look alike in a font) count once; the likelier character wins (capitals, space, small letters, digits, `. , ! ? ' - & :`).
4. **Score**. Disagreeing cells are counted over the whole block. Confidence is `1 - 4 x disagreements / ink cells`. An answer needs confidence of at least 0.9: a perfect match, one disagreeing cell in a block of at least 40 ink cells, two in 80. A damaged block must also spell at least three characters, and any answer at least two. Anything else is `null` and the caller uses the plain summary.
5. The first perfect match ends the search (fonts whose height equals the row count are tried first). A time limit of 600 ms ends it in any case (a block takes 10 to 100 ms; no work happens unless art was found and the person turned decoding on).

### What the person hears and sees

| | |
|---|---|
| speech | `Art: DEMO, 5 lines, review to read` (the first line of the block; the other lines say nothing) |
| review view | the block, line by line, exactly as it came (ANSI removed, trailing spaces cut) |
| "why was this changed" | `T2-8: ASCII art, decoded with font Standard (confidence 1) "<first line>" became "Art: DEMO, 5 lines, review to read"` |
| rule list | an *Advanced* rule `T2-8 ASCII art lettering`, off until the person turns it on, with the example above |

Turning T2-8 on also turns the art detector on (decoding needs it); turning T2-2 off by id wins.

### Names from the neighbouring line

If decoding gives nothing and the block is `art` (not `map`), the line right before or after the block is looked at. A name is taken from:

- `Welcome to... X`, `Welcome back to X` (the rest of the line after the first ` - `, `|`, `:`, `(` or `[` is dropped, so a host name and ports are ignored);
- `You are in X`, `You are at X`;
- a title framed by decoration (`=====< X >=====`, rule T0-4).

`X` must be a proper name: one to four words, at most 40 characters, letters (digits and `'`, `&` allowed inside a word), a capital first letter, with only `of the and in on at to a an for` allowed in lower case after the first word (a leading `the` is allowed), and no dots inside a word (host names are out). Stars between single letters (`M*U*S*H`) are removed. Sentences, lower case text, long lines and numbers are refused. It is tested with both accepted and refused lines.

### Turning it on in the client

`tier2.artDecode: true`, or the rule id `T2-8` in `enabled`. The Accessibility manager list is built from the catalogue (`speechfilter/catalogue.ts` plus the group table in `filter/catalog.ts`): the `T2-8` entry is in the *Advanced* group and shows its explanation and the before/after example. No manager UI file was changed.

The font data is a separate chunk (`import('./fonts/figlet-fonts.json')`), loaded by `loadArtFonts()` (also available as `requestArtFonts`, called by the filter itself the first time a block of art is found with decoding on). The filter is synchronous, so a first block that arrives before the data has loaded gets the plain summary; later blocks are decoded. A host that turns the rule on can call `loadArtFonts()` at once. If the chunk cannot be loaded, nothing breaks: the plain summary is used.

## 3. Measured accuracy

Corpus: for each bundled font, 200 random texts (3 to 12 characters of `A-Z a-z 0-9`, single spaces, a few of `. ! ? - &`), rendered with the `figlet` package (figlet.js 1.13), decoded against the **bundled** fonts only (`tests/speechfilter/art/eval.ts`). *Exact* is the same text. Many fonts draw some letters alike (`o` and `O`, `l` and `1`, small capitals), and then the picture cannot say which was meant; *same picture* counts a decoding whose rendering is identical to the block. A *wrong* answer would be a different picture: there were none.

| font | height | exact | same picture | not decoded | wrong | ms per block |
|---|---|---|---|---|---|---|
| Standard | 6 | 85.0% | 100.0% | 0 | 0 | 57 |
| Big | 8 | 100.0% | 100.0% | 0 | 0 | 100 |
| Slant | 6 | 93.5% | 100.0% | 0 | 0 | 93 |
| Small | 5 | 98.5% | 100.0% | 0 | 0 | 74 |
| Block | 8 | 100.0% | 100.0% | 0 | 0 | 33 |
| Shadow | 5 | 91.0% | 100.0% | 0 | 0 | 65 |
| Speed | 6 | 91.5% | 100.0% | 0 | 0 | 48 |
| Doom | 8 | 100.0% | 100.0% | 0 | 0 | 66 |
| Mini | 4 | 77.5% | 89.0% | 22 | 0 | 160 |
| Script | 7 | 100.0% | 100.0% | 0 | 0 | 376 |
| Small Slant | 5 | 100.0% | 100.0% | 0 | 0 | 569 |
| Small Shadow | 4 | 99.0% | 99.0% | 2 | 0 | 437 |
| Small Script | 5 | 100.0% | 100.0% | 0 | 0 | 389 |
| Lean | 8 | 98.0% | 98.0% | 4 | 0 | 71 |
| Bubble | 4 | 100.0% | 100.0% | 0 | 0 | 521 |
| Digital | 3 | 100.0% | 100.0% | 0 | 0 | 360 |
| Epic | 9 | 6.5% | 100.0% | 0 | 0 | 15 |
| Graceful | 4 | 8.5% | 100.0% | 0 | 0 | 219 |
| Wavy | 4 | 91.0% | 91.5% | 17 | 0 | 322 |
| **all 19** | | **86.3%** | **98.8%** | 45 of 3,800 | **0** | |

(`ms per block` was measured before the search tried exact-height fonts first, with an unoptimised build on a laptop; the order change and the 600 ms limit only make it faster. A real banner is decoded once per login.) The not decoded cases are very short words (three letters) in fonts with three or four rows: they have too little ink (under 16 cells) to be sure of, and get the plain summary. In `Epic` and `Graceful` the exact text is rarely recoverable (capitals and small letters have the same shapes); the word read is the same word.

### Robustness

20 texts in each of the 19 fonts, 380 blocks per row, with damage after rendering:

| damage | decoded right | not decoded | wrong |
|---|---|---|---|
| trailing spaces | 98.9% | 1.1% | 0 |
| ANSI colours (also changing in the middle of a row) | 98.9% | 1.1% | 0 |
| extra blank lines around | 98.9% | 1.1% | 0 |
| indented by 8 | 98.9% | 1.1% | 0 |
| one stray character (a cell changed) | 82.9% | 15.3% | 7 |
| three stray characters | 32.4% | 67.1% | 2 |

The 9 "wrong" are all in `Bubble` and `Digital`, where one stray letter in a glyph *is* another letter of that font (a stray `x` inside a bubble draws the bubble for `x`): the picture then truly spells the other text, so no decoder could know. Damage never produces a guess in the other 17 fonts. A block with more than a few damaged cells is refused (a test damages 12 percent of the cells in nine fonts: all refused).

### Fonts that are not bundled

The 313 other fonts of the figlet package were rendered (858 blocks) and run against the bundled data: 3 blocks were decoded, all of one font, `Ivrit` (right to left lettering that uses symmetrical letters, so its picture equals a bundled font's rendering of the reversed text; the answer reads in the wrong order). No block of any other font was decoded: unknown lettering gets the plain summary.

## 4. Limits

- **Only FIGlet-style lettering in a bundled font** is read. Hand drawn logos, pictures, any font that is not bundled (isometric, colossal, 3-D, graffiti, larry3d, star wars, banner3 ... all render fine and are *recognised as art*, but not *read*), figlet fonts made of the characters of the word itself, and heavy smushing that destroys letters are announced as art, with a name from the neighbouring line when there is one.
- **Colour art, braille and block graphics, images**: summarised only.
- **Short words in short fonts** (under 16 ink cells; three letters in a 3 or 4 row font) are not read.
- **Look-alike letters** (`O` or `0`, `l`, `I` or `1`, case in small caps fonts) cannot be told apart by any decoder; the likelier character is chosen (capitals first). The speech is the same word.
- **Blocks the game sends with the lines reordered, wrapped (too wide for the display), or with lines in a different colour mid-letter** are fine for colour; wrapped lines are not.
- **Right to left fonts** are not supported (see Ivrit).
- The renderer follows figlet.js 1.13 and the FIGfont 2 standard (checked: every bundled font renders like figlet.js for five phrases, in the tests). Output of FIGlet 2.2.5 (C) and TOIlet is the same layout; TOIlet's own fonts (`.tlf`) and its colour filters are not handled.
- The first block that arrives before the font data has loaded is summarised, not read.

## 5. Cost

- The row test is a single loop over the characters of a line, no allocation, no regex. On 200,000 ordinary prose lines it takes about 100 ms (the old symbol-share test it replaced took about 620 ms: it counted letters with a Unicode regex per character), so the art detector is cheaper than before. With the detector on, 20,000 prose lines through the whole filter take the same time as with it off, within noise (the test `cost` in `tests/speechfilter/art/decode.test.ts` prints the numbers and asserts a generous bound).
- The decoder runs only on a block the detector has flagged as `art`, and only with `artDecode` on. A test counts the calls: tables, who lists, prose, dividers, maps, boxes and bullet lists make none; one banner makes one.

## 6. Size and loading

`src/a11y/speechfilter/fonts/figlet-fonts.json`: 19 fonts, **78.7 KB** (12.8 KB gzipped). Each font is the 71 characters the decoder can name (space, A-Z, a-z, 0-9, `. , ! ? ' - & :`). It is built from the `figlet` package fonts by `scripts/build-figlet-fonts.mjs` (`node scripts/build-figlet-fonts.mjs`), which refuses any font without the permission line and without a named author. The data is a dynamic import (a separate chunk when bundled), never loaded unless art decoding is switched on and a block of art has been found. The 17 further fonts listed below would add about 120 KB (about 200 KB in all, which is inside the 300 KB budget for about 36 fonts).

## 7. Licences

The `figlet` npm package (dev dependency, used to generate test banners and to build the data) is MIT licensed, Copyright (C) 2014-present Patrick Gillespie and other contributors. It is not shipped.

The bundled fonts. Each font file header of these 19 carries this permission line, which was checked in the file: *"Permission is hereby given to modify this font, as long as the modifier's name is placed on a comment line."* The fonts belong to the FIGlet 2.x distribution and the fonts contributed to it; the header names the author. The data file keeps the author line of each header.

| font | author named in the header |
|---|---|
| Standard | Glenn Chappell & Ian Chai (1993); modified by John Cowan, Paul Burton, patorjk |
| Big, Small, Block, Mini, Script, Bubble, Lean | Glenn Chappell (1993) |
| Slant, Shadow | Glenn Chappell (1993) |
| Small Slant, Small Shadow, Small Script | Glenn Chappell (1993) |
| Digital | Glenn Chappell (1994), based on Bubble |
| Speed | Claude Martins (1995) |
| Epic | Claude Martins (1994) |
| Doom | Frans P. de Vries (1996) |
| Graceful | Mikhael Goikhman (2002) |
| Wavy | Brian Krog (2005) |

The permission line allows modification with the modifier's name in a comment; the data file is a transformation of the glyph rows (end marks removed, other characters dropped) that keeps the author line. **A note for the owner.** The line is a permission to modify, and these fonts were distributed freely with FIGlet (whose own code is under the New BSD licence); it does not say "redistribute" in as many words. If that is not enough for the project, the decoder works with no bundled font data at all (it then never decodes) and the rest of the filter is unaffected; the build script is the single place to remove a font from.

**Not bundled** (the header carries the same permission line, but the author is a pseudonym of a font collection and the origin is not clear enough): Chiseled, Cola, Diet Cola, Soft, Rammstein, Varsity, Twisted, Train, Star Strips, Swamp Land, Muzzle, Impossible, Braced, Puzzle, Sweet, Lil Devil, Modular, and Thorned (no author). Also not bundled: every font whose header has no permission line (Banner3, Banner, Isometric1 to 4, Colossal, 3-D, Graffiti, Larry 3D, Ogre, Star Wars, and so on), because their licence is unclear. They are used in the tests as *unknown* fonts: the decoder must not read them.

## 8. For game developers

Do not rely on a client decoding your banner. The kindest thing for players who use a screen reader:

- **Put the name of the game in a plain line next to the banner**: `Welcome to... Dark Tower`, before or after the art. The client reads that line, and uses it to name the art.
- Keep the banner lines together, with no text lines in between, and do not wrap it (80 columns at most).
- Offer a plain text option (a player setting, or read the screen reader flag, MTTS bit 64) and send no art when it is on. See [screen-reader-friendly-games.md](screen-reader-friendly-games.md).
- Maps: send an `Exits:` line and a description with the map; the client announces the map block and does not read it.

## 9. Where things are

| | |
|---|---|
| detector | `src/a11y/speechfilter/line.ts` (`artFeatures`, `ordinaryCount`), `blocks.ts` (`accepts`, `resolveArt`), `stream.ts` (the neighbouring lines) |
| decoder | `src/a11y/speechfilter/figlet.ts` (`decodeBlock`, `renderFiglet`, `loadFonts`) |
| font data and loading | `src/a11y/speechfilter/fonts/figlet-fonts.json`, `artfonts.ts` (`loadArtFonts`, `setArtFonts`), `scripts/build-figlet-fonts.mjs` |
| names | `src/a11y/speechfilter/artname.ts` |
| rule | `catalogue.ts` (`T2-8`), `filter/catalog.ts` (group *Advanced*) |
| tests | `tests/speechfilter/art/` (`detect`, `figlet`, `decode`), `eval.ts` (the accuracy tables: `npx vite-node tests/speechfilter/art/eval.ts 200`, with `ROBUST=20 ... 0` for the damage table) |
