# Making your MUD or MUSH work well for screen reader players

A short, practical guide for game developers and builders. Plain words, small steps, before and after examples (all invented). Written 2026-12-19. Every claim is tagged with how sure we are.

Tags: **[verified]** read on the primary page this session; **[community]** from a secondary source or a search summary (page not read in full); **[background]** general knowledge, please double check before relying on it.

---

## Quick tips (card version, 10 lines)

1. Play your game once with a screen reader and your eyes closed. What you hear is what blind players hear, in order, every time.
2. Do not print lines that are only decoration (`=====`, `-----`, `*****`).
3. Put the important word first: `Gossip, Bob: hello` beats `<<< Gossip >>> Bob: hello`.
4. Never let colour be the only meaning. Add a word: `Warning:`, `You are poisoned`.
5. Offer a plain text version of tables and maps (`Name: Bob, Level: 12`; `Exits: north, east`).
6. Do not use spaces or tabs to line things up.
7. Put each prompt on its own line and end it with GA or EOR so clients know the output is finished.
8. Give channels, combat and system messages a short, consistent prefix.
9. Read the client's screen reader flag (MTTS bit 64) and give players an on/off option for plain output.
10. Test with a free screen reader (NVDA on Windows, VoiceOver on Mac), and ask blind players for feedback with thanks and respect.

---

## 1. What screen reader players experience

- **One line at a time, in order.** A screen reader turns text into speech and sometimes braille. It reads what arrives, in the order it arrives. Sighted players scan a screen at a glance. A blind player hears every character you send. [background]
- **Fast listening.** Experienced users often run speech very fast and like to control speed and interruption. This is why short, predictable text matters. [community; a game's help page for screen reader players recommends brief combat modes, https://www.avalon-rpg.com/help/pages/reader , read 2026-12-19: verified that it lists `ANSI OFF`, prompt customisation and combat text reduction options]
- **Noise costs time.** A line of 70 equal signs may be read as "equals equals equals ..." or silently skipped depending on the reader's punctuation setting. Either way it costs time, and in combat time matters. ASCII boxes, maps and tables can be gibberish when read. [community: a client's manual advises owners with heavy ASCII art to offer a toggleable blind/screen reader mode, https://wiki.mudlet.org/w/Screen_Readers , page could not be fetched; seen through a search summary]
- **Colour is invisible.** If red means danger and green means safe, a blind player does not get that. [verified: Game Accessibility Guidelines, "Ensure no essential information is conveyed by a fixed colour alone", https://gameaccessibilityguidelines.com/full-list/]
- **Output keeps coming while they are reading.** Short lines, one idea per line and consistent prefixes make it possible to keep up.
- **Re-reading matters.** Good clients let players review recent lines. You help by not hard-wrapping mid-sentence and by not splitting one thought over many lines.
- **Different readers, different behaviour.** NVDA and JAWS are the most used on Windows, VoiceOver on Mac and iPhone. In the WebAIM survey (Dec 2023 to Jan 2024) 71.6% of respondents used more than one desktop screen reader. [verified: https://webaim.org/projects/screenreadersurvey10/]

---

## 2. What the client can tell your game

You do not have to guess. Many clients can say they are used with a screen reader, using standard telnet protocols.

### 2.1 MTTS (the screen reader bit)

- MTTS (MUD Terminal Type Standard) extends the TERMINAL-TYPE telnet option. On the third answer the client sends `MTTS <n>`. [verified: https://tintin.mudhalla.net/protocols/mtts/ , read 2026-12-19]
- `n` is the sum of capability bits: 1 ANSI, 2 VT100, 4 UTF-8, 8 256 colors, 16 mouse tracking, 32 OSC color palette, **64 SCREEN READER ("Client is using a screen reader.")**, 128 proxy, 256 truecolor, 512 MNES, 1024 MSLP, 2048 SSL. [verified: same page]
- The page's example: ANSI + UTF-8 + 256 colors is `MTTS 13` (1 + 4 + 8). [verified]
- Test the bit with `(n & 64) != 0`. For example `MTTS 77` is 64 + 8 + 4 + 1: screen reader, 256 colors, UTF-8, ANSI.
- It is a report, not a command: what to do with it is up to your game. [our reading of the spec]
- Caveats: it says what the client claims. Some clients set it only when the user asks, some never set it. Always give players a manual switch (section 5). [background]
- Privacy: a screen reader flag tells your game something about the player's disability. A client's manual warns that detecting visually impaired players without consent can single people out. Use the flag only to adapt output for that player; do not show it to others or use it for anything else. [community: Mudlet wiki via search summary]

### 2.2 NEW-ENVIRON and MNES

- MNES (MUD New Environment Standard) uses the NEW-ENVIRON telnet option. The client can report `CLIENT_NAME`, `CLIENT_VERSION`, `CHARSET`, `TERMINAL_TYPE` and **`MTTS`, which carries the same bitvector**. [verified: https://tintin.mudhalla.net/protocols/mnes/ , read 2026-12-19]
- Exchange: the server sends `IAC DO NEW-ENVIRON`, the client answers WILL or WONT, the server asks with `SEND` for variables, the client answers with `IS` pairs and may send updates later with `INFO`. Clients should not start the exchange. After a copyover or reconnect the server renegotiates. [verified: same page]
- Benefit over plain TTYPE: you can ask for `MTTS` directly and get updates later. [our summary]

### 2.3 GMCP and MSDP: data a client can turn into text

Both send structured data beside the normal text. A good client can read it aloud on request ("health 120 of 150, exits north and east") without parsing your decorated screens.

- **GMCP** is telnet option 201. Messages are `Package.Sub.Command` followed by an optional JSON body in UTF-8. Package names are case insensitive, JSON keys are case sensitive. The GMCP page does not define a standard package set: each game documents its own. After a reconnect the state is renegotiated. [verified: https://tintin.mudhalla.net/protocols/gmcp/]
- A MOO server's accessibility documentation sends `Char.Name` and `Room.Info` at login and on movement, `Comm.Channel.Text` for communication and `Char.Vitals` for vitals. [verified: https://django-moo.readthedocs.io/en/latest/how-to/accessibility.html , read 2026-12-19] Field names differ by game: document yours. Other widely used package names (for example `Char.Status`) were not confirmed here. [background]
- **MSDP** is telnet option 69. The client can ask for named variables (`SEND`, `REPORT`). The page suggests standard variables such as `HEALTH`, `HEALTH_MAX`, `MANA`, `MANA_MAX`, `MOVEMENT`, `LEVEL`, `EXPERIENCE`, `MONEY`, `AFFECTS`, `OPPONENT_NAME`, `OPPONENT_HEALTH`, and a `ROOM` table with `VNUM`, `NAME`, `AREA`, `COORDS`, `TERRAIN`, `EXITS`. [verified: https://tintin.mudhalla.net/protocols/msdp/]
- Why it matters: when a client can read room name, exits and vitals directly, you do not need to print a drawing of them in every message.
- Tip: send room name and exits as separate fields, use strings for directions (`"north"`), and keep one definition of each field.

### 2.4 End of prompt: GA and EOR

- The telnet END-OF-RECORD option (option number 25, `IAC EOR` = 239) lets a server mark where a record ends. It is negotiated per direction. [verified: RFC 885, https://www.rfc-editor.org/rfc/rfc885 , read 2026-12-19; the RFC describes records in general, not prompts specifically]
- Many MUDs use EOR or the older GA (go-ahead) to mark the end of a prompt. [background]
- Why it helps: a MOO server's accessibility doc says the end-of-prompt signal tells the client the server is done talking, so the client can treat the block as finished or move focus to input. [verified: django-moo doc; that project's own statement]

---

## 3. Detecting it on your server

Any server:
1. Offer TERMINAL-TYPE and read three answers. If the third is `MTTS <n>`, test bit 64. Offer NEW-ENVIRON and ask for `MTTS` too. Keep the result with the connection.
2. Let the player's saved choice (a flag or setting) beat the client's report once logged in, in both directions: on even if the client never says so, off even if it does.
3. Re-read the capability when a client reconnects or after a restart/copyover. [verified for MNES and GMCP: state is renegotiated]

MUSH-family servers (generic notes):
- Your server may or may not decode MTTS or expose the client's capabilities to softcode. Check its telnet code and help files. We did not verify this for any specific server in this research. [unverified]
- If it does not, you can still add a player flag or attribute (for example a `SCREENREADER` flag or an `ACCESSIBLE` attribute) that your format and notice code reads, and let players set it themselves. [recommendation]
- A search for a documented screen reader flag in the best-known MUSH servers found none; the nearest was a `TERSE` flag, which is about brevity, not accessibility. [community/negative: search 2026-12-19, not authoritative]

---

## 4. The checklist: do and don't

Examples are invented.

### 4.1 Decoration-only lines
**Don't** send lines made only of symbols. They carry no meaning and cost listening time. [community: client manuals and MUD community guides]

Before:
```
==============================================
You are in the Town Square.
==============================================
```
After (plain mode):
```
You are in the Town Square.
```

### 4.2 Banners and boxed titles
**Do** send a title as plain text.

Before: `=====< Inventory >=====`
After: `Inventory:`

### 4.3 ASCII art and maps
**Don't** make a drawing the only way to get information. Offer a text alternative.

Before:
```
   [#]-[#]
    |   |
   [#]-[@]
```
After:
```
You are in the Market. Exits: north (Smithy), west (Bank).
```
Why: an ASCII map is read character by character or skipped. One community guide suggests a command that swaps the map for a list of exits. [community: search summary; not verified]

### 4.4 Tables
**Do** offer a row-by-row form with the column name beside each value.

Before:
```
+--------+-----+-------+
| Item   | Qty | Price |
+--------+-----+-------+
| Sword  |  12 |    5g |
+--------+-----+-------+
```
After:
```
Sword: 12 in stock, 5 gold.
```

**Better still, trial:** declare the table so the client can offer the reader's own table keys: section 5.1.

### 4.5 Colour-only meaning
**Do** add text for anything colour tells you.

Before: (red) `You are hit for 12.`
After: `Warning: you are hit for 12.` (colour can still decorate)

Why: Game Accessibility Guidelines basic item. [verified: https://gameaccessibilityguidelines.com/full-list/] An accessible MOO server also adds severity words (`[ERROR]`, `[WARN]`, `[INFO]`), noting that without them "severity is carried by colour alone". [verified: django-moo doc]

### 4.6 Column alignment, tabs and runs of spaces
**Don't** use spaces to line things up. Readers say them as nothing or as a pause, and wrapping on narrow windows breaks the alignment anyway.

Before: `HP:    120/150      MP:   40/60`
After: `HP 120 of 150. MP 40 of 60.`

### 4.7 Repeated lines
**Do** summarise bursts where you can, or give players a brief combat mode. One game's players use `BRIEF` and `CONCENTRATE` for this. [verified: Avalon help page]

Before: three lines `You hit the rat.`
After (brief mode): `You hit the rat three times.`

### 4.8 Prompts on their own line, with GA or EOR
**Do** put the prompt alone on a line and end it with EOR or GA (section 2.4). Keep it short and stable.

Before: `You are in a dark cave.HP:120> The wind howls.`
After:
```
You are in a dark cave.
The wind howls.
HP 120 >
```

### 4.9 Consistent prefixes for channels, combat and system lines
**Do** start each kind of line with a short, consistent label, so the first word tells the listener what it is.

```
Gossip, Bob: anyone around?
Tell from Anna: see you at the gate.
Combat: you hit the goblin.
System: the server will restart in 5 minutes.
```
Prefer words to symbols (`<<<`, `***`, `>>`).

### 4.10 Important word first
**Do** put what matters first, then details. Accessible-app guidance says the same: put the most important information first, since users may skip the rest. [verified: https://github.com/microsoft/vscode/wiki/Accessibility-Guidelines]

Before: `A large, ancient door made of wood opens to the north.`
After: `North: a wooden door, open.`

### 4.11 Long numbered lists
**Do** give a count first and let players page or filter.

Before: 47 lines, `1. ...` to `47. ...`
After: `47 unread messages. Showing 1 to 10. Type MORE for the next page.`

### 4.12 Spinners, animation, redrawn prompts
**Don't** draw progress with `\r` rewrites, rotating `| / - \` characters or prompts that redraw. Each frame becomes a new line for a reader, and redrawing makes readers read everything again. [community: terminal accessibility issue reports via search summary]

Before: `Loading |`, `Loading /`, `Loading -`
After: `Loading... done.`

### 4.13 Sound cues
**Do** use sound as extra information, never as the only information, and make it optional. Give players separate volume or mutes for effects and speech if the client supports it. [verified: Game Accessibility Guidelines: "Ensure no essential information is conveyed by sounds alone"; "Provide separate volume controls or mutes for effects, speech and background / music"] Short event sounds (a ding for a tell) help players keep up without reading every line. [background]

### 4.14 Emoji and symbols
**Do** use words first; if you use emoji or symbols, put a word next to them. Readers may say a name or nothing.

Before: `✔`
After: `OK`

### 4.15 Raw markup
**Don't** send unparsed markup (`<SAMP>`, `<A href=...>`) to clients that did not negotiate MXP or Pueblo; it is read out literally.

### 4.16 Wrapping
**Do** let the client wrap lines. Do not hard-wrap mid-sentence for a fixed width. [verified: an accessible MOO server defaults to automatic wrapping, django-moo doc]

### 4.17 Blank lines
**Do** keep blank lines to a minimum. Some readers handle them badly in some clients (reported blank-line and repeated-line problems in one popular client on Windows). [community: Mudlet wiki via search summary]

---

## 5. An "accessibility mode" pattern for your game

Offer one clear player option that switches the game to plain output. Name it plainly ("screenreader", "plain", "accessible").

**How a player gets it**
1. Automatically before login, from the client's MTTS bit 64.
2. By hand with a command or flag saved on the character. Real games do this with names like `CONFIG SCREENREADER ON` [community: a game forum via search summary] or `ANSI OFF` plus prompt and brief options [verified: Avalon help].
3. The saved choice beats the client's report, both ways. Mention the option on your login screen in one sentence.

**What it should change**
- No decoration-only lines, no banner frames or boxes.
- Tables become "label: value" lines.
- Maps become exits and landmarks in words.
- Nothing is carried by colour alone; important states have words.
- Combat is brief; repeated lines are summarised.
- Prompts are on their own line with EOR or GA.
- Consistent prefixes for channels and system messages.
- No animation or redrawing.
- Descriptions keep their full text. The goal is to remove noise, not content.

**What it must not do**
- Reduce what a blind player can do or learn compared with a sighted player.
- Hide behind a hard-to-find setting.
- Be forced on without a way to turn it off.

**GMCP companion (recommended)**: when the client has GMCP, also send the structured data (room, exits, vitals, channel text) so a client can speak status on demand.

### 5.1 Declared tables (a trial convention)

**Status: trial.** This convention is being tried with blind players, starting with WaypointMU. It may change after their feedback. Nothing in it is a standard; a client that does not know it shows plain text that still reads well (see "Fallback" below).

**Why.** A client can guess that a few aligned lines are a table, but a guess is sometimes wrong. If the game *says* it is a table, the client can show a real table that NVDA, JAWS, VoiceOver, Narrator and Orca move through with their own table keys (cell by cell, with the column name spoken), and can speak it as the player prefers (values only, or with column names).

**When to send it.** Only to a player whose client reports a screen reader (MTTS bit 64, section 2.1) or who set your own screen reader flag (section 5). Sighted players keep your normal table. The saved choice of the player beats the client's report.

#### Grammar

```
Table: <title>
Columns: <name> | <name> | <name>
<cell> | <cell> | <cell>
<cell> | <cell> | <cell>
End table.
```

| Part | Rule |
|---|---|
| Start line | `Table:` then the title (`Who`, `Inventory`). Case does not matter. Spaces before and after are ignored. Colour codes (ANSI) are ignored. The client says "Who table", so do not write "Who table" yourself (if you do, it is not said twice). |
| `Columns:` line | Required. The names of the columns, separated by `\|` (a pipe). It must come before the first row. A table without it is not a table to the client, and its lines are shown as plain text. |
| Rows | One row per line. Cells in the same order as the columns, separated by the same separator. Spaces around a cell are trimmed. Write numbers as text (`007`, `1,250`); nothing is converted. |
| Empty cell | Leave it empty: `Zia | | role-play`. Never use a placeholder like `-` or `N/A` unless it means something to the player. |
| Pipe inside a cell | Write `\|`. `a \| b | c` is two cells: `a | b` and `c`. No other escape exists (a backslash that is not before a pipe is an ordinary character). |
| Tabs instead | If the `Columns:` line contains a tab, the table is tab separated: the names and every row are cut at tabs (and pipes are ordinary text). Use it when your text has many pipes. Do not mix. |
| End | `End table.` (the full stop is optional) on its own line. |
| No end line | A table still ends at the first blank line, at a prompt (GA or EOR), or when more than three seconds pass without a line. Do not rely on it; always send `End table.`. A blank line inside a table ends it, so never send blank rows. |
| New `Table:` inside a table | Closes the first one, and starts another. |
| Rows that do not fit | Too few cells: padded with empty cells. Too many: the extra cells are joined into the last column. The client counts these rows and says so in the Table dialog. |
| Size | The client keeps at most 500 rows; more are counted, not kept. Keep tables shorter than that. With the default (Auto) it reads a table of up to 12 rows in full; a longer one it reads the first 5 rows of, then says how many more there are, and the rest is in the Table dialog (Alt+Shift+D). The player can choose all rows, the first N, or none. |

Optional lines, any order, after `Table:` and before the first row (a later line is a row):

| Line | Meaning |
|---|---|
| `Rowheader: <n>` | Which column names the row (1 = the first column, the default). `Rowheader: 0` or `none`: no row header. The reader says this cell when it moves along a row, so choose the column that identifies the row (the player's name, the item). |
| `Caption: <text>` | A longer name for the table shown above it (default: the title). |
| `Summary: <text>` | One sentence that is spoken once, before the rows ("Eleven players are online."). |

Lines between `Table:` and `Columns:` that the client does not know are ignored, so a game can add its own fields later.

#### Examples

The who list:

```
Table: Who
Columns: Name | Alias | Status | On for | Idle | Class | Empire
Zia | PSI | role-play | 1 hour 3 minutes | 57 minutes | Lt Commander | Federation
Nveid | Nv | out of character | 6 hours 42 minutes | not idle | Ghost->Machine | The System
End table.
```

What a WaypointMU player hears (default "values only"): `Who table, 2 rows, 7 columns. Columns: name, alias, status, on for, idle, class, empire. Alt+Shift+D opens it. Zia, PSI, role-play, 1 hour 3 minutes, 57 minutes, Lt Commander, Federation. Nveid, Nv, out of character, 6 hours 42 minutes, not idle, Ghost->Machine, The System.` Alt+Shift+D opens the table; the reader's own table keys then say, for example, "Idle, 57 minutes" on the cell.

An inventory, with a summary and an empty cell:

```
Table: Inventory
Summary: You carry 3 things.
Columns: Item | Qty | Worn
Rowheader: 1
rusty key | 1 |
bread \| cheese | 4 |
cloak | 1 | yes
End table.
```

Two more complete files, with the plain text fallback, are in [samples/declared-tables-sample-output.txt](samples/declared-tables-sample-output.txt).

#### Fallback for clients that do not know it

The lines are readable as they are: `Table: Who`, `Columns: Name | Alias | ...`, then `Zia | PSI | ...`, then `End table.`. A screen reader reads them in order; the pipe is read as "bar" or skipped. Players on such clients lose nothing but the table keys. Send the declared form only to players whose client reports the screen reader flag; do not send it to everyone.

#### What the client does with it

Speech: the name, the rows and columns, the column names once, then each row as its values (the player can choose "with column names" in the Accessibility manager). Review pane and the Table dialog (Alt+Shift+D, the toolbar button "Last table", `/accessibility table`): a real HTML table with the title as caption, column headers, and the row header column as row headers. Details and the manual test script: [accessibility-tables.md](accessibility-tables.md).

---

## 6. Testing your game

### Try it yourself (30 minutes)
1. **Windows**: install NVDA (free, https://www.nvaccess.org/) and play with your eyes closed or the monitor off for 10 minutes. [background]
2. **Mac**: turn on VoiceOver with Cmd+F5. [background]
3. **Linux**: Orca on GNOME. [background]
4. Listen for: lines you want to skip; symbols being read; tables that make no sense; prompts mixed into text; repeats; long lists.
5. Raise the speech rate step by step: what is hard to follow at normal speed is harder faster.
6. Try with and without your plain mode. Can a new player find the option from the login screen alone?

### Testing with players, respectfully
- **Ask, do not assume.** Invite blind players through accessibility-minded MUD communities and audiogame forums. Say clearly what you ask and how long it takes. [background]
- **Pay or thank** testers; they give expert time. If you cannot pay, offer credit if they want it and priority for their reports. [background]
- **Ask open questions**: What do you do first in the game? Which lines do you skip? What would you turn off? Which commands give you status? What can you not do at all?
- **Use more than one tester**: different readers, speeds and clients. 71.6% of surveyed desktop screen reader users use more than one reader. [verified: WebAIM survey 10]
- **Keep a loop**: one named contact, a changelog line for each accessibility fix, say thanks when it ships.
- **Do not record disability** beyond what a person offers (see the privacy note in 2.1).
- The same advice applies to any service: combine automated checks with manual tests and test with disabled users. [verified: GOV.UK Service Manual, https://www.gov.uk/service-manual/helping-people-to-use-your-service/testing-for-accessibility]

---

## 7. Resources

Protocols
- MTTS: https://tintin.mudhalla.net/protocols/mtts/ [verified]
- MNES: https://tintin.mudhalla.net/protocols/mnes/ [verified]
- GMCP: https://tintin.mudhalla.net/protocols/gmcp/ [verified]
- MSDP: https://tintin.mudhalla.net/protocols/msdp/ [verified]
- RFC 885, telnet end-of-record: https://www.rfc-editor.org/rfc/rfc885 [verified]

MUD and game accessibility
- Accessibility how-to for a MOO server (prefixes, quiet mode, GA/EOR, GMCP, wrapping): https://django-moo.readthedocs.io/en/latest/how-to/accessibility.html [verified]
- A game's help page for screen reader players: https://www.avalon-rpg.com/help/pages/reader [verified]
- A client's manual, Screen Readers: https://wiki.mudlet.org/w/Screen_Readers [community; page returned 403]
- Classic MUD client accessibility thread: https://gammon.com.au/forum/threads/14343.html [community]
- Game Accessibility Guidelines: https://gameaccessibilityguidelines.com/ (full list: https://gameaccessibilityguidelines.com/full-list/) [verified]

Screen readers and general accessibility
- WebAIM screen reader survey 10: https://webaim.org/projects/screenreadersurvey10/ [verified]
- NVDA (free screen reader): https://www.nvaccess.org/ [background]
- WCAG 2.2 Understanding documents: https://www.w3.org/WAI/WCAG22/Understanding/ [background; two pages read]
- GOV.UK testing for accessibility: https://www.gov.uk/service-manual/helping-people-to-use-your-service/testing-for-accessibility [verified]
- VS Code accessibility guidelines for contributors: https://github.com/microsoft/vscode/wiki/Accessibility-Guidelines [verified]

---

## 8. Honesty notes

- No survey of blind MUD players on exactly these rules was found. This list combines the verified sources above with community write-ups; have blind players review it before you publish it as "best practice".
- Whether a given client sets MTTS bit 64 varies by client. Always provide a manual switch.
- Pages that could not be fetched (a client's wiki, a game forum thread, a community guide site) are marked [community]; open them yourself before quoting them.
- MUSH-family softcode access to the client's capabilities is not verified for any specific server here; check your server's own documentation.
