# Speech filter (screen reader output filter)

Status: the core is built and tested; it is **not wired into the client yet**. Code: `src/a11y/speechfilter/`. Tests: `tests/speechfilter/`.
Design: Part 3B of [accessibility-mode-review.md](accessibility-mode-review.md) (cited here as "the design", with its rule ids).

**Nothing in this module has been verified with a real screen reader** (NVDA, JAWS, Narrator, VoiceOver, Orca) or with a blind
player. Every rule, threshold and phrasing below is a design value checked against invented text only. Treat them as starting points
to tune with a tester, and expect some to change.

## What it is

A pure TypeScript layer between the line buffer and the announcer / review pane. It takes a line (plus optional extras) and returns
two forms of it:

- `speech`: what to speak (`null` says nothing), with decoration removed and, if switched on, structure summarised;
- `review`: clean text for the review view;
- `raw`: the input, exactly as it came in. **The filter never changes the stored line.**

No DOM, no Node-only APIs (it runs in the web view), no network, no randomness. The same input and options give the same output.
Every input line produces exactly one output (`seq` is the index of the input line), even when the filter holds a line back for
block detection; a block that is summarised (a map, a numbered list, a run of repeats) is spread over the outputs of its lines, the
summary in one of them and `speech: null` in the others, while each line keeps its own `review` text.

## API

```ts
import { createSpeechFilter, filterLine, createLineFilter, explain, testRules, importRules, exportRules } from '@common/a11y/speechfilter';

const f = createSpeechFilter({ tier0: true, tier1: false, tier2: {}, rules: [], maxHold: 40, maxHoldMs: 150 });
const ready = f.push({ text, spans, kind, category, world, time }); // FilterOutput[]: zero, one or several, in input order
f.tick();   // from a timer (50 ms is enough) while f.held > 0: releases lines held longer than maxHoldMs, closes repeat runs
f.flush();  // release everything now (prompt, GA/EOR, end of burst, tab switch)
f.reset();
```

`push` also accepts a plain string. `filterLine(line, options, { previous })` filters one line without state (the `previous` lines
only give the table, list and repeat detectors context). `createLineFilter(options)` does the same with the options resolved once.

### Output

```ts
interface FilterOutput {
  seq: number; speech: string | null; review: string; raw: string;
  changes: { rule, before, after, reason }[];   // for "why was this changed"
  confidence: number;                           // 1 = untouched; min over the rules applied (see the catalogue)
  kind?, category?, sound?, world?;             // passed through, or set by user rules
  block?: { kind: 'map' | 'table' | 'list' | 'repeat' | 'room' | 'dtable'; index: number; size: number };
  table?: { data: DeclaredTable; head: string }; // T1-12, on the first line of the block
  errors?: string[];                            // a rule failed: the line was spoken unfiltered
}
```

`explain(output)` gives a plain sentence per change ("T0-4: A title framed by decoration ... "), `ruleIds(output)` the ids.

`review` is the Tier 0 text (plus the information-keeping Tier 1 rules: bars, number lists, rulers). It is `''` for a blank line and a
short marker for a silenced decoration line (`[divider]`; a spinner frame gives `''`). Speech-only Tier 1 rules (emoji names, arrows,
exit expansion) leave `review` alone, because the screen reader's own review reads emoji and arrows its own way.

### Options

| Option | Default | Meaning |
|---|---|---|
| `tier0` | `true` | decoration removal. `false` still removes control sequences and silences blank lines (`T0-0`, `T0-11`) |
| `tier1` | `false` | `true` for all Tier 1 rules, or `{ tables, bars, repeats, rangeLists, numberedLists, emoji, arrows, exits, rulers, blockRepeats, declaredTables, minTableConfidence (0.8), minNumberedRun (8) }` |
| `table` | `{}` | how a declared table (T1-12) is spoken: `mode` (`'values'` default, `'names'`, `'rowheader'`), `speak` (`'auto'` default: up to 12 rows in full, a longer table its first 5; `'all'`; `'first'` = `rows`; `'none'`: the lead only), `rows` (5, with `speak: 'first'`; given alone, without `speak`, it means `'first'`: rows spoken before the "more rows" note), `holdMs` (3000: how long a table that has its `Columns:` line but no end marker is held) |
| `tier2.map` | off | `true` or `{ minLines (3), label ('map'), artLabel ('art'), minSymbolRatio (0.6), maxLetterRatio (0.25), maxWidthSpread (0.25) }` |
| `tier2.artDecode` | off | `true`: read lettering aloud when a bundled font explains it (T2-8); implies the art detector. Needs the font data: call `loadArtFonts()` once (the first block that arrives earlier gets the plain summary). `enabled: { 'T2-8': true }` does the same |
| `tier2.colourWords` | none | `{ red: 'danger' }`: the colour of the first non-blank span (`fg`, case ignored) gives a spoken prefix |
| `tier2.timestamps` | off | `true` or `{ utc, seconds }`: `13:05, text`; uses `line.time` (milliseconds since the epoch), no prefix when the line has none |
| `rules` | `[]` | user rules (below) |
| `enabled` | `{}` | `{ 'T0-4': false }` switches one built-in rule off; `{ 'T1-7': true }` switches a Tier 1 rule on without the tier flag |
| `maxHold`, `maxHoldMs` | 40, 150 | the most lines, and the longest time, a block detector or a repeat run holds lines back |
| `repeatGapMs` | 1000 | identical lines further apart than this are two runs; `tick()` closes a run after the gap |
| `world` | none | the world user rules with `scope: 'world:NAME'` apply to (a line's own `world` wins) |
| `clock` | `performance.now` | injectable, milliseconds, any origin |
| `hooks` | `[]` | extra line functions `({ text, speech, review }) => { speech?, review? } | void`; a throwing hook falls back |

## Rule catalogue

Each example is run by `tests/speechfilter/tier0.test.ts` (the catalogue in `catalogue.ts` is the single source), so this table cannot
drift. `conf` is the confidence reported when the rule fires. Ids follow the design; differences are listed below.

### Tier 0 (on by default): only unambiguous decoration

**Guarantee (tested with seeded random input and the corpus):** the letters and digits of a line are never dropped. The exceptions are
characters inside things that are not text by definition: terminal control sequences (`T0-0`: ANSI, BEL, backspace overstrikes and
`[0m`-style leftovers) and markup tags (`T0-10`). Words in banner titles stay. Output is never longer than input (a tab turned into a
comma and a space can add one character). Filtering the output again changes nothing.

| Id | What | Before | After (speech) | conf |
|---|---|---|---|---|
| T0-0 | control sequences, BEL, backspace overstrike, SGR leftovers | `ESC[1;31mYou are hit.ESC[0m BEL` | `You are hit.` | 1 |
| T0-1 | a line of only decoration is silent (review `[divider]`) | `==============================` | silent | .95 |
| T0-2 | 4+ identical decoration characters inside a line: a pause (nothing at an edge); bracketed bars `[####--]` with such a run go away | `Name ---- Level ---- Class` | `Name, Level, Class` | .95 |
| T0-3 | a border at one end (4+ identical, or a padded `*  text  *` box) | `***** Welcome to Foo` | `Welcome to Foo` | .95 |
| T0-4 | a title framed on both sides (3+ identical, or box characters; dots need 4) | `=====< Deck 1 - Pathfinder >======` | `Deck 1 - Pathfinder` | .9 |
| T0-4 | | `--- Unread Postings ---` | `Unread Postings` | |
| T0-5 | pipe and box edges: words stay, cell by cell | `\| Sword   \| 12 \|` | `Sword, 12` | .95 |
| T0-6 | a border-only line (`+--+--+`, box corners) | `+------+----+` | silent | .95 |
| T0-7 | runs of spaces or tabs: a comma pause when they are alignment (a tab, 3+ spaces, or three 2-space gaps), else one space; never after `, ; : . ! ?`; trims the ends | `HP:   120/150     MP:  40/60` | `HP: 120/150, MP: 40/60` | .9 |
| T0-8 | zero-width, bidi, soft hyphen, variation selectors, odd spaces, lone surrogates | `Hel<ZWSP>lo` | `Hello` | 1 |
| T0-9 | spinner frames: `\| / - \` alone, `.` `..` `...` | `\|` `/` `-` `\` | silent | .95 |
| T0-10 | markup tags (`SAMP A B I U FONT COLOR SEND BR ...`): tags go, text stays | `<SAMP>Exits: n, e</SAMP>` | `Exits: n, e` | .95 |
| T0-11 | blank lines are silent (review `''`) | `   ` | silent | 1 |

What is deliberately left alone: `!!!`, `???`, `...` inside text, `:)`, `<3`, `a | b` (one lone pipe), `-- More --` (two characters
are not a frame), a lone `...` aside from a spinner line, `<100hp 50m>` prompts, numbers with separators (`1,234,567`, `12.50`), CJK, Arabic, Thai, accents,
the zero width non-joiner between letters of Persian and other joining scripts, and zero width joiners inside emoji sequences.

### Tier 1 (off by default in this module; the integration task decides the default)

| Id | What | Before | After (speech) | conf |
|---|---|---|---|---|
| T1-1 | table rows as "cell, cell, cell". Needs 2+ rows of the same cell count (aligned columns, or pipes); confidence .7 for two rows, .9 for three or more, +.1 when columns line up; acts at >= `minTableConfidence` (.8) | `Sword    12    5g` / `Shield   7     9g` | `Sword, 12, 5g` / `Shield, 7, 9g` | .8 |
| T1-2 | table with a header (a separator line under the first row, or words above rows with numbers): `Columns: ...` once, then "Header value" pairs | `Item   Qty   Price` / `----   ---   -----` / `Sword  12    5g` | `Columns: Item, Qty, Price` / silent / `Item Sword, Qty 12, Price 5g` | .95 |
| T1-3 | bars `[#######---]`, `[====>   ]`, `████░░░░` as a percentage; dropped when a number is next to them. A full bar needs a label before it | `HP [#######---]` / `MP [########--] 80%` | `HP 70 percent` / `MP 80%` | .85 |
| T1-4 | identical consecutive lines: first spoken, the rest held until the run ends (a different line, `flush`, or `repeatGapMs` with `tick`), then one summary | `You hit the rat.` x5 | `You hit the rat.` ... `previous line, 4 more times` | .9 |
| T1-5 | 8+ numbered lines counting up by one (`1.`, `1)`, `[1]`, `(1)`): count, range, first three; every line stays in review | `1. Foo` ... `8. Garply` | `8 items, 1 to 8. First: Foo. Second: Bar. Third: Baz. Review to read all.` | .8 |
| T1-6 | a count word and a counting-up list on one line, only when the count matches the range | `47 unread: 1, 2, 3, ..., 47` | `47 unread (1 to 47)` | .85 |
| T1-7 | emoji and symbols by name (~120 named, others `symbol`, flags `flag`), standalone emoticons | `You win! 🎉` / `Well ;)` | `You win! party popper` / `Well wink` | .9 |
| T1-8 | arrows `-> => →` as `to`, `<- ←` as `from`; a leading bullet is dropped (not `- 5`, which could be a minus) | `-> north door` / `* a rusty key` | `to north door` / `a rusty key` | .9 |
| T1-9 | exit legends, direction letters spelled out, only when every word is a direction | `[Exits: n s u]` | `Exits: north, south, up` | .9 |
| T1-10 | alternating rulers (`-=-=-=-`, period 2 or 3) inside a line | `Mail -=-=-=-=- Inbox` | `Mail, Inbox` | .9 |
| T1-12 | a table the game declares: `Table: Who` / `Columns: A \| B` / rows / `End table.`. Nothing is guessed. Speech: `Who table, 9 rows, 7 columns. Columns: ...` once, then each row as its values, by default (`table.speak: 'auto'`) every row of a table of up to 12 rows, else the first 5 rows then `N more rows. Alt+Shift+D opens it.` (`all`, `first` with `table.rows`, and `none` are the other choices) The block is one unit: the first line has all the speech and `table` (the parsed table), the others are silent. Grammar: [screen-reader-friendly-games.md](screen-reader-friendly-games.md) section 5.1; design: [accessibility-tables.md](accessibility-tables.md) | `Table: Who` / `Columns: Name \| Status` / `Zia \| role-play` / `End table.` | `Who table, 1 row, 2 columns. Columns: name, status. Zia, role-play.` / silent x3 | 1 |
| T1-11 | a table, numbered list, map or room look identical to the previous block of the same kind (whitespace and colour ignored) | the same room look twice | `Room unchanged.` (others: `Same as before.`), the other lines silent; review keeps every line | .9 |

Columns of "Obvious Exits" over several lines are not touched.

### Tier 2 (opt-in, per world)

| Id | What | Example |
|---|---|---|
| T2-2 | ASCII map, box or art: 3+ consecutive picture rows. A row is a picture row when at most 30 percent of its visible characters sit in ordinary tokens (words of two or more letters, plain numbers, `a`, `A`, `I`); repeated-letter or repeated-digit tokens such as `OO` or `88` are strokes, not words. A blank line inside the picture belongs to it (two end it). The block needs symbols (>= .6 mean symbol share, <= .25 mean letter share) or, from four rows, hardly any ordinary words; at least two rows that are not a plain divider; at least three different characters (or a bitmap of one character with gaps); and a similar width, or at most six different characters, or most rows reaching over half the width. One announcement; the block is kept verbatim in `review`. Maps, boxes and framed blocks are `map`, lettering and logos are `art` | `#########` `#..@....#` ... -> `map, 5 lines, review to read`; big lettering -> `art, 6 lines, review to read` |
| T2-8 | ASCII art lettering (advanced, off by default): FIGlet-style lettering is matched against the bundled fonts and read as the word it spells; when it cannot be read, a short proper name on the line next to it (`Welcome to... X`, `You are in X`, a framed title) names it; otherwise T2-2's summary stays. See [ascii-art-decoding.md](ascii-art-decoding.md) | `Art: DEMO, 5 lines, review to read` |
| T2-1 | colour word prefix from a user map | red line `You are hit.` -> `danger: You are hit.` |
| T2-4 | timestamp prefix | `13:05, hello` |

| T2-3 | room summary, see "Room summary" below | a room look of 30 lines | `The Lantern Room. ... Here: Alma, Ben; all out of character, asleep; 3 objects. Exits, 2: S T, D K.` |

Not built (see the TODOs): important-word-first, number grouping, combat burst summary, verbosity routing.

### Room summary (T2-3)

Tier 2 by the number, but ON in "Follow recommended rules" (the client's catalogue lists it as Recommended). Why not opt-in: the
alternative is reading 30 lines every time you look, and a screen reader cannot be told to forget what it was handed (see
accessibility-voiceover-notes.md). Why it is safe to have on: a block it cannot parse is released line by line as Tier 0 would have
spoken it, the review pane keeps every line (the summary is speech only), and Alt+Shift+G or Alt+Shift+B reads the room in full.

What it recognises (a detector over held lines, `speechfilter/room.ts`):

- Start of a block: a divider with a room id (`-----< (#123RU) >-----`), a divider with name and id, a name that ends in an id
  (`The Nook(#77R)`), or a line that matches one of your own start expressions (confirmed: held up to `holdMs`, default 700 ms, while
  its lines arrive); or a titled banner (`===< The Old Library >===`, tentative: held only the usual 150 ms and kept only if a
  section header follows).
- Head: the first text line is the name, banner lines are the area, other text is the description.
- Contents: lines after a header word (default `Room Contents, Contents, You see, You can see, Things here, Also here`). An entry with a
  flag in brackets that is not an object flag (`unmanned, locked, open ...`) is a person; flags are words (`OOC` is "out of character",
  `Asleep` is "asleep"); a flag all people share is said once (`all out of character, asleep`).
- Exits: lines after a header word (default `Possible Routes, Obvious Exits, Exits, Routes, Paths, Ways out`): `<AN>  Name - Destination`,
  `Name <N> - Destination`, `n - Name`, or inline `Exits: north, south`. The block ends at a blank line after the exits, or at a line that
  is not an exit.
- Codes of two or three capital letters are spelled (`AN` is "A N") so that they are not read as words.

Output by detail (the setting in the Accessibility manager, Verbosity and speech, Room summary):

| Detail | Says |
|---|---|
| brief (default) | name; the first sentence of the description (`descriptionSentences`, default 1; more is "More description in review."); people by name (3, then "and N more"), objects counted ("5 objects", named when 2 or fewer); exits by code, counted ("Exits, 2: S T, D K.") |
| normal | also object names (3 then "and N more") and exit names with their codes |
| detailed | also where each exit leads, the area, every sentence of the description, up to 12 objects |

Before and after, with an invented room:

```
-----< (#412) >-----                     The Lantern Room. A round room with a brass lamp in the middle.
The Lantern Room                         More description in review. Here: Alma, Ben; all out of character,
A round room with a brass lamp ...       asleep; 3 objects. Exits, 2: S T, D K.
--- < Harbour Light > ---
(blank)
Room Contents:
  Alma (OOC) (Asleep)
  Ben (OOC) (Asleep)  (3 objects)
Possible Routes:
<ST>  The Stairs  - Lower Deck
<DK>  The Dock    - Pier Two
```

The words of the section headers, the start expressions and the layout (`{name} {area} {description} {here} {exits}`) are options
(`tier2.room`), edited in the manager, so other games' wording (`Contents`, `You see`, `Obvious exits`) works. A typical room comes to
about 25 spoken words; the fewer lines the reader has to speak, the less it can fall behind.

### Same block again (T1-11)

`blockrepeat.ts` keeps the last block of each kind (table, numbered list, map, room) as normalised text. The next block that is
identical is spoken as `Same as before.` (`Room unchanged.` for a room): its first spoken line carries the words and the others are
silent; each line's changes list rule T1-11 and the review pane has every line. On by default with the recommended rules; off by
the checkbox in the manager.

### User rules (no UI yet)

```json
{ "id": "ping", "name": "Silence pings", "enabled": true, "scope": "all | world:NAME",
  "match": { "regex": "^ping", "flags": "i", "category": "chat", "colour": "red" },
  "action": "ignore | speak | replace | sound | category",
  "speak": "Tell from $1", "replace": ", $1", "sound": "bell", "category": "tell",
  "priority": 0, "continue": false, "comment": "" }
```

- Tried in order: higher `priority` first, then the order in the list; per world through `scope`. `ignore` and `speak` stop the
  chain, the others continue (`continue` overrides either way). A `sound` rule may also carry `speak`.
- The regex is tried on the line with control characters, invisible characters and markup removed (what the person sees), not on the
  decoration-stripped text. `replace` edits the speech text. User rules run after the built-in line rules and beat them; a line a user
  rule changed or silenced is left alone by the block detectors. `ignore` silences speech only: `review` and `raw` keep the line.
- Only lines up to 2000 characters are given to user rules.
- `validateRule(rule)` returns the problems. It refuses: a regex over 200 characters, flags other than `gimsu`, a regex that does not
  compile, nested or alternation-repeated quantifiers (`(a+)+`, `(a|aa)*`), repeated back references, more than three open-ended repeats,
  a regex that matches every line (`.*`, `^`, empty), a `sound` that is not a plain name (no paths), a bad `category` or `scope`. The
  check is a cheap structural one and is conservative: it may refuse a harmless pattern.
- `exportRules(rules, meta)` writes a pack: `{ format: 'waypointmu-speech-rules', version, name, game, dialect: 'js-regexp', rules }`,
  data only. `importRules(json)` never throws; it returns the valid rules, the rejected ones with reasons and a summary (total,
  accepted, with sounds, ignoring); a wrong dialect or format, a file over 1,000,000 characters or more than 500 rules imports nothing.
  A bare array of rules is accepted.
- `testRules(sampleText, rules, options)` is the test pane: per line the speech, review, sound, category, the rule trace and the user
  rules that matched; invalid rules are reported and skipped.

## Safety

- Any exception in a rule or hook makes that line fall back to the unfiltered text with control characters removed (`R-fallback`,
  `confidence: 0`, `errors` set). The stream carries on with the next line.
- Guard: if the filter ends with nothing to say for a line that has letters or digits (and no user rule asked for silence), the line
  is spoken unfiltered (`R-fallback`).
- A block detector failing releases its lines as ordinary lines.
- Held lines are bounded: `maxHold` lines and `maxHoldMs` (checked on every `push` and `tick`); a repeat run is summarised in pieces at
  `maxHold`. Nothing is held when no block detector or repeat rule is on.
- Pathological input (100,000-character lines of `=`, spaces, bars, ANSI, unclosed tags) is tested; all regexes are fixed, linear and
  compiled once. The user-rule regex is the only free-form one and is guarded as above.

## Performance

Measured in the Vitest benchmark-style test `tests/speechfilter/perf.test.ts` on the development laptop (an M-series Mac, Node, jsdom
environment; numbers vary per run): 20,000 mixed corpus lines take about 110 ms with Tier 0 only and about 145 ms with Tier 1 and maps
(about 140,000 to 180,000 lines per second); 20,000 ordinary prose lines take about 80 ms (a fast path: one loop over the characters, no
regex). The test asserts a generous bound (under two seconds for 20,000 lines). This is the filter only: the live region, the DOM and
the screen reader are the real limit.

## Differences from the design, and why

1. **`--More--` is not turned into `more` (T0-12 left out).** It would add letters (a lower-case `m`), which breaks the Tier 0
   guarantee that letters and digits are never touched. `--More--` is spoken as it is (two dashes are not a frame). The pause
   announcer can recognise it from the raw line.
2. **No HTML entity decoding** (`&lt;` to `<`): it changes letters. **No Unicode NFC normalisation:** it would change the code points of
   letters; a screen reader treats composed and decomposed text alike.
3. **T0-7 is narrower:** a comma pause only for a tab, three or more spaces, or three or more 2-space gaps in one line (a double space in
   prose, `Hello  there`, becomes one space), and never after punctuation.
4. **T0-5 never makes a line longer:** a pipe with no space around it becomes a space, not a comma.
5. **T0-4 frames:** a frame is 3+ identical characters (4+ for dots), or box characters, on both sides; one side needs 4+. The design's
   `[DC]{2,}` would strip `-- More --`.
6. **Zero width joiner and non-joiner are kept where they belong** (emoji sequences; Persian and other joining scripts); the design
   removed both. Removing them breaks words in those scripts.
7. **T1-3 speaks `70 percent`** (the task's wording), not `HP 70%`; when a number is already next to the bar, the bar is dropped.
8. **T1-4 summary wording:** `previous line, N more times` (the design's), delivered when the run ends; the 300 ms hold of the design is
   `repeatGapMs` (1000 ms by default) because the filter has to decide at `tick`. The first line is spoken at once.
9. **T1-6 works on one line** (`47 unread: 1, 2, 3, ..., 47`). Combining a spoken header line with a following numbered list (design
   T1-5/T1-6 "header first") would mean holding the header; not done. Numbered lines get the T1-5 summary.
10. **T1-2 is spread over lines:** the header row says `Columns: ...`; each row says its own pairs; the separator line is silent.
    Verbosity "Minimal" (values only) is not implemented.
11. **Review text:** the review form is the Tier 0 text, not the Tier 1 speech, except for the information-keeping rules (bars, number
    lists, rulers). The design says "usually identical".
12. **Confidence:** the minimum of the per-rule confidences in the catalogue, which are design guesses; table detection reports its own.
13. **No fast-check:** it is not a dependency of this repo, so the property tests use a seeded generator (`mulberry32`) and fixed seeds;
    a failure is repeatable.
14. **User rules see the text with control characters, invisible characters and markup removed**, and the design's "lint for nested
    quantifiers" is the structural check described above (the design only said "a lint").
15. **Not in this task:** flood summary mode (B.7: more than 30 lines a second), speech queue cap, verbosity presets and category routing
    (B.3 stage 7), the `line.a11y` annotation from TF/Lua/JS (B.8), GMCP-first room blocks, the "noise / useful" keys, the misfire
    counter (B.9), T2-3, T2-5, T2-6, T2-7, "Minimal" table speech, and `Everything` verbosity. All of these belong to the announcer or
    to later work; the filter's output has the hooks they need (`category`, `sound`, `changes`, `confidence`).

## How the integration calls it

Done: see [accessibility-manager.md](accessibility-manager.md) ("How the filter is applied", "What is stored") and `src/a11y/filter/`. The notes below are the contract it follows.

1. **One filter per world session**, created with the world's options (`createSpeechFilter({ ...prefs, world })`). Feed it every line
   that reaches the display, in order, as `{ text, spans, kind, category, world, time }`, after the engine's own triggers and gags
   (a gagged line never arrives). Do not feed it the player's own echo (`kind === 'echo'`) unless the announcer speaks echoes.
2. **Announcer:** speak `output.speech` when it is not `null`, in the order of `seq`; keep the batching and flood summary of the
   announcer on top (the filter does no flood control). Honour `output.sound` and `output.category` (per-category speak / sound only /
   silent). Call `filter.tick()` from a timer (50 ms) while `filter.held > 0`, and `filter.flush()` at a prompt (GA/EOR), when the
   player types, and when the tab is hidden, so a held line is never late.
3. **Review pane:** show `output.review` for each line (the clean view), keyed by `seq`, and keep `output.raw` (it is the stored line
   already). Lines that belong to a block have `output.block`: a map's lines can be grouped under the announcement.
4. **Raw / clean toggle:** switch what the review pane shows between `review` and `raw` (per world); no refiltering needed.
5. **"Read raw line":** send `output.raw` (or the stored line) to the announcer.
6. **"Why was this changed":** `explain(output)` for the current review line; list `ruleIds(output)` in a status line.
7. **Per-line / world / global "filter off":** `{ tier0: false }` or `enabled: { id: false }` in the options for a new filter, and
   `raw` for the current line.
8. **Preferences:** map the Accessibility section's checkboxes to `tier1` flags, `tier2.map`, `colourWords`, `timestamps`; the rules
   page to `rules` (`validateRule` on save, `testRules` for the test pane, `importRules` / `exportRules` for packs). Changing options
   means creating a new filter (`flush` the old one first); the review pane keeps what it already holds.
9. **Persisting `output.review`** is not needed: it is a pure function of the raw line and the options; recompute for lines already in
   the review ring when the options change (use `filterLine` for single lines, or a fresh filter over the ring).

## Open integration TODOs

- Done: wired into the announcer and review pane; defaults decided (Follow recommended: Tier 0 and the recommended Tier 1 rules; map summary, colour words and
  times are opt-in).
- The flood summary and speech queue cap (B.7) belong in the announcer; they must count `speech !== null` outputs, not input lines.
- Engine annotation `line.a11y` (B.8) and a speech-mute that is not a gag.
- GMCP first for room, vitals and maps (the filter only has the text heuristics).
- Verbosity presets and per-category routing on top of `category`.
- "Noise / useful" feedback keys that create visible rules; the misfire counter.
- A rules UI (list, editor, test pane, import/export) over `validateRule`, `testRules`, `importRules`, `exportRules`.
- Tune thresholds with a blind tester and the real readers (table confidence, map ratios, hold times, `repeatGapMs`); a "speech log"
  export (`changes`) would help.
- Check whether bar and emoji names read better as the filter has them or left to the screen reader's own symbol level.
- Decide how a game that sends a real screen reader mode (MTTS bit 64) interacts with the filter: such a game may already omit art.
- jsx-a11y lint was not on `main` when this was written; the module has no JSX.
