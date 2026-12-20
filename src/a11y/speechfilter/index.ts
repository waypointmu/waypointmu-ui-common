/**
 * The screen reader speech filter: a pure TypeScript layer between the line buffer and the announcer / review pane.
 * It never changes the stored line. See docs/speech-filter.md. Not wired into the client yet.
 */
export { createSpeechFilter, createLineFilter, filterLine } from './stream';
export type { SpeechFilter } from './stream';
export { explain, ruleIds } from './explain';
export { CATALOGUE, ruleInfo } from './catalogue';
export type { RuleInfo } from './catalogue';
export { testRules } from './testpane';
export type { TestLine, TestResult } from './testpane';
export { MAX_LINE_FOR_RULES, MAX_REGEX_LENGTH, MAX_RULES, applyRules, catastrophicReason, compileRules, exportRules, importRules, validateRule, RULES_FORMAT } from './userrules';
export type { ImportResult, RulesPackMeta } from './userrules';
export { controlsOnly } from './tier0';
export type {
  Change,
  FilterOutput,
  LineContext,
  LineHook,
  LineInput,
  MapOptions,
  RuleAction,
  Span,
  SpeechFilterOptions,
  Tier1Flags,
  Tier2Options,
  TableOptions,
  UserRule,
  BlockKind,
} from './types';
export { ROOM_DEFAULTS, ROOM_DETAILS, ROOM_TEMPLATE_FIELDS, parseRoom, roomSpeech, validateRoomTemplate } from './room';
export type { RoomConfig, RoomDetail, RoomOptions } from './room';
export { TABLE_AUTO_ALL, TABLE_AUTO_FIRST, TABLE_OPEN_KEY, TABLE_SPEAK, TABLE_MAX_ROWS, TABLE_MODES, parseTable, rowSpeech, sameTable, tableAccepts, tableClosed, tableHead, tableLead, tableName, tableReview, tableSpeech, tableStartTitle, tableTsv, splitRow } from './table';
export type { DeclaredTable, TableMode, TableSpeak } from './table';
export { loadArtFonts, setArtFonts, artFontsLoaded } from './artfonts';
export { decodeBlock, renderFiglet, loadFonts as loadFigletFonts } from './figlet';
export type { Decoded, DecodeOptions, Font as FigletFont } from './figlet';
