/** Public types of the screen reader speech filter. Pure data, no DOM. */
import type { RoomOptions } from './room';
import type { DeclaredTable, TableMode, TableSpeak } from './table';

/** One styled run of a line (the same idea as the output pane's runs; only what the filter needs). */
export interface Span {
  text: string;
  /** foreground colour as the display model has it (a name, a hex string or a palette index); compared as lower case text */
  fg?: string | number;
  bg?: string | number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

/** A line handed to the filter. A plain string is the same as `{ text }`. */
export interface LineInput {
  text: string;
  /** styled runs, when known (colour words, rules that match a colour) */
  spans?: readonly Span[];
  /** what the display calls the line ('output', 'system', 'echo', ...); passed through, never interpreted */
  kind?: string;
  /** a category the caller already knows (channel, tell, combat, ...); user rules may match it, and may set one */
  category?: string;
  world?: string;
  /** arrival time, milliseconds since the epoch; used by the timestamp option */
  time?: number;
}

/** What the caller knows about the lines before this one (for the one-line API `filterLine`). */
export interface LineContext {
  /** the raw text of the previous lines, oldest first (a few are enough: the table and list detectors read them) */
  previous?: readonly string[];
}

/** One thing a rule did to a line, for "why was this changed". */
export interface Change {
  rule: string;
  before: string;
  after: string;
  reason: string;
}

export type BlockKind = 'map' | 'table' | 'list' | 'repeat' | 'room' | 'dtable';

export interface FilterOutput {
  /** index of the input line this output belongs to (0 based, per filter instance). Every input line gets exactly one output. */
  seq: number;
  /** what to speak; null says nothing */
  speech: string | null;
  /** clean text for the review view ('' for a blank line, a short marker such as `[divider]` for a silenced decoration line) */
  review: string;
  /** the input text, exactly as it came in */
  raw: string;
  changes: Change[];
  /** 1 = the line was left alone or only trivially cleaned; lower when a rule that guesses (tables, bars, maps) was applied. Min over the applied rules. */
  confidence: number;
  kind?: string;
  /** set by user rules, or taken from the input */
  category?: string;
  /** an earcon id requested by a user rule */
  sound?: string;
  world?: string;
  /** set when the line belongs to a multi-line summary (map, table, numbered list) or stands for a collapsed repeat */
  block?: { kind: BlockKind; index: number; size: number };
  /** a room look: every line of the block (clean text), on its first line, for "read the room in full" */
  full?: string;
  /** a declared table (T1-12), on the first line of its block: the parsed table, and the part of the speech that comes before the first row */
  table?: { data: DeclaredTable; head: string };
  /** rule errors that made the filter fall back to the unfiltered line */
  errors?: string[];
}

export interface Tier1Flags {
  /** T1-1, T1-2: table rows as cells, or header and value pairs */
  tables: boolean;
  /** T1-3: bars as percentages */
  bars: boolean;
  /** T1-4: repeated lines */
  repeats: boolean;
  /** T1-6: '47 unread: 1, 2, 3, ..., 47' */
  rangeLists: boolean;
  /** T1-5: runs of numbered lines */
  numberedLists: boolean;
  /** T1-7: emoji and symbols by name */
  emoji: boolean;
  /** T1-8: arrows and leading bullets */
  arrows: boolean;
  /** T1-9: exit legends */
  exits: boolean;
  /** T1-10: alternating rulers */
  rulers: boolean;
  /** T1-11: a block identical to the one before it is "Same as before" */
  blockRepeats: boolean;
  /** T1-12: a table the game declares (`Table:` / `Columns:` ... `End table.`) is read from its own structure */
  declaredTables: boolean;
  /** table detector threshold, 0..1 */
  minTableConfidence: number;
  /** shortest run of numbered lines that is summarised */
  minNumberedRun: number;
}

export interface MapOptions {
  /** fewest consecutive lines that make a block (default 3) */
  minLines?: number;
  /** word spoken for a block that looks like a map or a box (default 'map') */
  label?: string;
  /** word spoken for a block that looks like a picture or lettering (default 'art') */
  artLabel?: string;
  /** mean share of symbols among non-blank characters (default 0.6) */
  minSymbolRatio?: number;
  /** mean share of letters and digits among non-blank characters (default 0.25) */
  maxLetterRatio?: number;
  /** largest width spread, as a share of the mean width, for "the same shape" (default 0.25) */
  maxWidthSpread?: number;
}

export interface Tier2Options {
  /** ASCII map and art blocks: 'map, N lines, review to read' or 'art, N lines, review to read' */
  map?: boolean | MapOptions;
  /** T2-3: a room look as a short summary */
  room?: boolean | RoomOptions;
  /**
   * Read FIGlet-style lettering as the word it spells (T2-8), when a bundled font explains the block almost cell for cell; a name
   * on the line next to the art is the second choice. Off by default; implies the art summary. Needs the font data: `loadArtFonts()`.
   */
  artDecode?: boolean;
  /** colour (as written in a span's fg, case ignored) to the word spoken before the line; e.g. { red: 'danger' } */
  colourWords?: Readonly<Record<string, string>> | null;
  /** speak the time before the line: 'HH:MM' */
  timestamps?: boolean | { utc?: boolean; seconds?: boolean };
}

/** How a declared table is spoken (T1-12). */
export interface TableOptions {
  /** values only (default), with column names, or the row header then the values */
  mode?: TableMode;
  /** which rows are spoken: 'auto' (default: up to 12 rows in full, a longer table its first 5 and a note), 'all', 'first' (`rows`) or 'none' */
  speak?: TableSpeak;
  /** with `speak: 'first'`: rows spoken before "N more rows" (default 5; given alone, without `speak`, it means 'first') */
  rows?: number;
  /** how long a table with no end marker is held while its rows arrive, in ms (default 3000) */
  holdMs?: number;
}

export interface SpeechFilterOptions {
  /** decoration removal (default true) */
  tier0?: boolean;
  /** structure summaries: false (default), true (all of them) or a partial set of flags */
  tier1?: boolean | Partial<Tier1Flags>;
  tier2?: Tier2Options;
  /** how declared tables are spoken */
  table?: TableOptions;
  /** user rules (ordered; higher priority first) */
  rules?: readonly UserRule[];
  /** switch single built-in rules off (or on) by id, e.g. { 'T0-3': false } */
  enabled?: Readonly<Record<string, boolean>>;
  /** most lines a block detector holds back (default 40) */
  maxHold?: number;
  /** longest time, in milliseconds, a block detector holds a line back (default 150) */
  maxHoldMs?: number;
  /** identical lines within this many milliseconds belong to one run (default 1000) */
  repeatGapMs?: number;
  /** the world the lines belong to (user rules with scope 'world:NAME' match it) */
  world?: string;
  /** milliseconds, any origin; inject a fake one in tests (default: performance.now or Date.now) */
  clock?: () => number;
  /** extension hooks run on every line after the built-in line rules; a throwing hook makes the line fall back to unfiltered text */
  hooks?: readonly LineHook[];
}

export type LineHook = (line: { text: string; speech: string | null; review: string }) => { speech?: string | null; review?: string } | void;

export type RuleAction = 'ignore' | 'speak' | 'replace' | 'sound' | 'category';

export interface UserRule {
  id: string;
  name?: string;
  /** default true */
  enabled?: boolean;
  /** 'all' (default) or 'world:NAME' */
  scope?: string;
  match: {
    /** JavaScript regular expression source, tried on the line's text with ANSI, invisible characters and markup removed */
    regex: string;
    /** subset of 'gimsu' */
    flags?: string;
    /** only lines the caller has put in this category */
    category?: string;
    /** only lines with a span of this colour */
    colour?: string;
  };
  action: RuleAction;
  /** for 'speak': the text spoken instead of the line ($1.. and $& allowed) */
  speak?: string;
  /** for 'replace': the replacement applied to the speech text ($1.. allowed) */
  replace?: string;
  /** for 'sound': the earcon id (a name, never a path) */
  sound?: string;
  /** for 'category': the category set on the line */
  category?: string;
  /** higher first; default 0 */
  priority?: number;
  /** keep matching later rules after this one (default: 'ignore' and 'speak' stop, the others continue) */
  continue?: boolean;
  comment?: string;
}

export type { RoomOptions } from './room';
