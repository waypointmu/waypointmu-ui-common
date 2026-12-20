/**
 * The built-in rule catalogue: id, tier, one-line reason (this is the text of "why was this changed"), the confidence the rule reports,
 * and one example each. The tests run every example through the filter, so the documentation cannot drift from the code.
 */

export interface RuleInfo {
  id: string;
  tier: 0 | 1 | 2;
  title: string;
  reason: string;
  /** confidence reported when the rule fires, 0..1 */
  confidence: number;
  /** speechOnly: the review text keeps the original form (the screen reader's own review reads it as it likes) */
  speechOnly?: boolean;
  /** the lines pushed, and the speech expected for each (null = silent), in the default options of the tier */
  example: { before: string[]; after: (string | null)[] };
}

export const CATALOGUE: readonly RuleInfo[] = [
  {
    id: 'T0-0',
    tier: 0,
    title: 'control characters',
    reason: 'Terminal control sequences (colour codes, bell, backspace overstrike) are not text.',
    confidence: 1,
    example: { before: ['\u001b[1;31mYou are hit.\u001b[0m\u0007'], after: ['You are hit.'] },
  },
  {
    id: 'T0-1',
    tier: 0,
    title: 'divider line',
    reason: 'A line that is only decoration characters carries nothing to read.',
    confidence: 0.95,
    example: { before: ['=============================='], after: [null] },
  },
  {
    id: 'T0-2',
    tier: 0,
    title: 'decoration run',
    reason: 'A run of four or more identical decoration characters inside a line is a divider, not text.',
    confidence: 0.95,
    example: { before: ['Name ---- Level ---- Class'], after: ['Name, Level, Class'] },
  },
  {
    id: 'T0-3',
    tier: 0,
    title: 'border run at one end',
    reason: 'A border at the start or end of a line, with no letters or digits in it, is not read.',
    confidence: 0.95,
    example: { before: ['***** Welcome to Foo'], after: ['Welcome to Foo'] },
  },
  {
    id: 'T0-4',
    tier: 0,
    title: 'banner title',
    reason: 'A title framed by decoration on both sides: only the title is read.',
    confidence: 0.9,
    example: { before: ['=====< Deck 1 - Pathfinder >======', '--- Unread Postings ---'], after: ['Deck 1 - Pathfinder', 'Unread Postings'] },
  },
  {
    id: 'T0-5',
    tier: 0,
    title: 'table borders',
    reason: 'Pipe and box edges of a table row or box line are removed; the words stay, cell by cell.',
    confidence: 0.95,
    example: { before: ['| Sword   | 12 |'], after: ['Sword, 12'] },
  },
  {
    id: 'T0-6',
    tier: 0,
    title: 'border-only line',
    reason: 'A line of table or box border characters (+----+, box corners) carries nothing to read.',
    confidence: 0.95,
    example: { before: ['+------+----+'], after: [null] },
  },
  {
    id: 'T0-7',
    tier: 0,
    title: 'alignment spaces',
    reason: 'Runs of spaces or tabs that only align columns become a pause (a comma) or one space, so numbers and words are not merged.',
    confidence: 0.9,
    example: { before: ['HP:   120/150     MP:  40/60'], after: ['HP: 120/150, MP: 40/60'] },
  },
  {
    id: 'T0-8',
    tier: 0,
    title: 'invisible characters',
    reason: 'Zero-width, bidirectional and other formatting characters are not spoken but can break words or add pauses.',
    confidence: 1,
    example: { before: ['Hel\u200blo'], after: ['Hello'] },
  },
  {
    id: 'T0-9',
    tier: 0,
    title: 'spinner frame',
    reason: 'A lone | / - \\ frame of a progress spinner is noise.',
    confidence: 0.95,
    example: { before: ['|', '/', '-', '\\'], after: [null, null, null, null] },
  },
  {
    id: 'T0-10',
    tier: 0,
    title: 'markup leftovers',
    reason: 'Markup tags (<SAMP>, <A>, <B>, ...) that reached the text are decoration; the text inside is kept.',
    confidence: 0.95,
    example: { before: ['<SAMP>Exits: n, e</SAMP>'], after: ['Exits: n, e'] },
  },
  {
    id: 'T0-11',
    tier: 0,
    title: 'blank line',
    reason: 'Blank lines are not announced.',
    confidence: 1,
    example: { before: ['   '], after: [null] },
  },
  {
    id: 'T1-1',
    tier: 1,
    title: 'table rows',
    reason: 'Rows of a table (aligned columns or pipe cells) are read as "cell, cell, cell".',
    confidence: 0.8,
    example: { before: ['Sword    12    5g', 'Shield   7     9g'], after: ['Sword, 12, 5g', 'Shield, 7, 9g'] },
  },
  {
    id: 'T1-2',
    tier: 1,
    title: 'table with header',
    reason: 'A header row (found by a separator line under it) is read once, then each row as "Header value" pairs.',
    confidence: 0.95,
    example: {
      before: ['Item   Qty   Price', '----   ---   -----', 'Sword  12    5g', 'Shield  7    9g'],
      after: ['Columns: Item, Qty, Price', null, 'Item Sword, Qty 12, Price 5g', 'Item Shield, Qty 7, Price 9g'],
    },
  },
  {
    id: 'T1-3',
    tier: 1,
    title: 'bar as percent',
    reason: 'A bar such as [#######---] is read as the percentage it shows (dropped when a number is next to it).',
    confidence: 0.85,
    example: { before: ['HP [#######---]', 'MP [########--] 80%'], after: ['HP 70 percent', 'MP 80%'] },
  },
  {
    id: 'T1-4',
    tier: 1,
    title: 'repeated lines',
    reason: 'Identical lines in a row: the first is read, the run is then summarised once.',
    confidence: 0.9,
    example: { before: ['You hit the rat.', 'You hit the rat.', 'You hit the rat.', 'You hit the rat.', 'You hit the rat.', 'The rat dies.'], after: ['You hit the rat.', null, null, null, 'previous line, 4 more times', 'The rat dies.'] },
  },
  {
    id: 'T1-5',
    tier: 1,
    title: 'numbered lines',
    reason: 'Eight or more numbered lines counting up by one are summarised (count, range, first three); the review view has every line.',
    confidence: 0.8,
    example: {
      before: ['1. Foo', '2. Bar', '3. Baz', '4. Qux', '5. Quux', '6. Corge', '7. Grault', '8. Garply', 'Done.'],
      after: ['8 items, 1 to 8. First: Foo. Second: Bar. Third: Baz. Review to read all.', null, null, null, null, null, null, null, 'Done.'],
    },
  },
  {
    id: 'T1-6',
    tier: 1,
    title: 'counted number list',
    reason: 'A count word and a counting-up list ("47 unread: 1, 2, 3, ..., 47") is read as the count and the range.',
    confidence: 0.85,
    example: { before: ['47 unread: 1, 2, 3, ..., 47'], after: ['47 unread (1 to 47)'] },
  },
  {
    id: 'T1-7',
    tier: 1,
    title: 'emoji and symbols',
    reason: 'Emoji and symbols are read by a short name (unknown ones as "symbol").',
    confidence: 0.9,
    speechOnly: true,
    example: { before: ['You win! \u{1F389}', 'Well ;)'], after: ['You win! party popper', 'Well wink'] },
  },
  {
    id: 'T1-8',
    tier: 1,
    title: 'arrows and bullets',
    reason: 'Arrows are read as "to" or "from"; a leading bullet is not read.',
    confidence: 0.9,
    speechOnly: true,
    example: { before: ['-> north door', '* a rusty key'], after: ['to north door', 'a rusty key'] },
  },
  {
    id: 'T1-9',
    tier: 1,
    title: 'exit legend',
    reason: 'Direction letters in a recognised exits line are spelled out.',
    confidence: 0.9,
    speechOnly: true,
    example: { before: ['[Exits: n s u]'], after: ['Exits: north, south, up'] },
  },
  {
    id: 'T1-10',
    tier: 1,
    title: 'alternating ruler',
    reason: 'A repeating -=-=- pattern is a divider like any other run.',
    confidence: 0.9,
    example: { before: ['Mail -=-=-=-=- Inbox'], after: ['Mail, Inbox'] },
  },
  {
    id: 'T1-11',
    tier: 1,
    title: 'same block again',
    reason: 'A table, list, map or room look identical to the one before it is not read again: "Same as before." (a room: "Room unchanged."). The review view has every line.',
    confidence: 0.9,
    example: { before: [], after: [] },
  },
  {
    id: 'T1-12',
    tier: 1,
    title: 'declared table',
    reason:
      'A table the game declares ("Table:", "Columns:", rows, "End table.") is read from its own structure: its name, how many rows and columns, the column names once, then each row as its values. The review view and the Table dialog (Alt+Shift+D) show it as a real table for your screen reader\'s table keys.',
    confidence: 1,
    example: {
      before: ['Table: Who', 'Columns: Name | Status', 'Zia | role-play', 'Nveid | out of character', 'End table.'],
      after: ['Who table, 2 rows, 2 columns. Columns: name, status. Zia, role-play. Nveid, out of character.', null, null, null, null],
    },
  },
  {
    id: 'T2-1',
    tier: 2,
    title: 'colour word',
    reason: 'A line in a colour you gave a word for is read with that word first.',
    confidence: 1,
    example: { before: [], after: [] },
  },
  {
    id: 'T2-2',
    tier: 2,
    title: 'map or art block',
    reason: 'Three or more lines that are mostly symbols and look like one picture are announced once; the review view has them verbatim.',
    confidence: 0.7,
    example: {
      before: ['#########', '#..@....#', '#.......#', '#########', 'You see a wall.'],
      after: ['map, 4 lines, review to read', null, null, null, 'You see a wall.'],
    },
  },
  {
    id: 'T2-3',
    tier: 2,
    title: 'room summary',
    reason: 'A room look (title, description, contents, exits) is read as a short summary: name, who is here, how many objects, the exits. The review view has every line; "Read the room in full" speaks it all.',
    confidence: 0.75,
    example: { before: [], after: [] },
  },
  {
    id: 'T2-4',
    tier: 2,
    title: 'timestamp',
    reason: 'The time of the line is read first.',
    confidence: 1,
    example: { before: [], after: [] },
  },
  {
    id: 'T2-8',
    tier: 2,
    title: 'ASCII art lettering',
    reason:
      'Big letters drawn with symbols (FIGlet banners, such as a game logo) are matched against a set of known fonts and read as the word they spell, or named from the line next to them. Anything not recognised keeps the plain art summary.',
    confidence: 0.9,
    example: {
      before: ['  ____  _____ __  __  ___', ' |  _ \\| ____|  \\/  |/ _ \\', ' | | | |  _| | |\\/| | | | |', ' | |_| | |___| |  | | |_| |', ' |____/|_____|_|  |_|\\___/'],
      after: ['Art: DEMO, 5 lines, review to read', null, null, null, null],
    },
  },
  {
    id: 'R-user',
    tier: 2,
    title: 'user rule',
    reason: 'One of your own rules matched.',
    confidence: 1,
    example: { before: [], after: [] },
  },
  {
    id: 'R-fallback',
    tier: 0,
    title: 'fallback',
    reason: 'A rule failed, so the line is spoken unfiltered (control characters removed).',
    confidence: 0,
    example: { before: [], after: [] },
  },
];

const BY_ID = new Map(CATALOGUE.map((r) => [r.id, r]));
export const ruleInfo = (id: string): RuleInfo | undefined => BY_ID.get(id);
