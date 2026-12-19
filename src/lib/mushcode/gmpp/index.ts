export * from "./classes";
export { Highlighter, highlight, DEFAULT_MAX_BYTES } from "./engine";
export type { Options, Result, Dialect } from "./engine";
export { stateEqual, cloneState, initialState } from "./state";
export type { State, Checkpoint } from "./state";
export {
  buildCache,
  applyEdit,
  allTokens,
  eachToken,
  BLOCK_LINES,
} from "./incremental";
export type { TokenCache, Block, EditSpan } from "./incremental";
export {
  mushSyntax,
  syntaxCache,
  syntaxField,
  engineOptions,
  SYNTAX_LIMIT,
} from "./cm";
export type { MushSyntaxOptions, OverlayOptions, SyntaxMode } from "./cm";
export {
  OverlayController,
  OverlayModel,
  highlightDebug,
  fromWire,
  lineStarts,
  wireStateEqual,
} from "./overlay";
export type {
  HighlightHost,
  HighlightRequest,
  LinesRequest,
  WireResult,
  WireToken,
  WireCheckpoint,
} from "./overlay";
export {
  BRACKET_COLORS,
  GROUPS,
  GROUP_LABELS,
  applyPalette,
  colorOf,
  groupOf,
  syntaxCss,
  textColors,
} from "./palette";
export type { Group, Scheme } from "./palette";
