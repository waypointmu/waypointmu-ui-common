/*
 * What the player chose about the speech filter. Overrides only: the store never holds a copy of the built-in rules or of
 * their defaults, so a newer app's recommended set applies by itself (docs/accessibility-manager.md).
 *
 *   mode         'follow': the recommended rules of the installed version apply. 'custom': only the player's choices;
 *                a rule added by a later version waits, marked new, until the player turns it on.
 *   customBase   the catalogue version whose defaults a custom player started from (rules newer than that are 'new').
 *   enabled      per-rule on/off choices (built-in ids, pack ids, own ids); a rule not listed follows its default.
 *   userRules    the player's own filters.
 *   filtering    false: no built-in rule runs ("Turn off all filtering"); own filters still do.
 *   seen         the catalogue version the player has been told about (the "N new rules" notice).
 *   migrated     the older settings (silenceDecoration, mutePatterns of wpmu.a11y.v1) were carried over.
 * Key: wpmu.a11y.filters.v1, next to the other wpmu.a11y.* keys.
 */
import { create } from 'zustand';
import { CATALOGUE_VERSION, BUILTIN_RULES, onByDefault, isBuiltinId } from './catalog';
import type { BuiltinRule } from './catalog';
import { sourcedRules } from './sources';
import { MAX_RULES, ROOM_DEFAULTS, ROOM_DETAILS, TABLE_MODES, TABLE_SPEAK, validateRoomTemplate, validateRule } from '../speechfilter';
import type { RoomDetail, SpeechFilterOptions, TableMode, TableSpeak, UserRule } from '../speechfilter';

export const FILTERS_KEY = 'wpmu.a11y.filters.v1';
export type FilterMode = 'follow' | 'custom';

export interface FilterPrefs {
  mode: FilterMode;
  customBase: number;
  enabled: Record<string, boolean>;
  userRules: UserRule[];
  filtering: boolean;
  seen: number;
  migrated: boolean;
  /** the room summary's wording and detail (T2-3) */
  room: RoomPrefs;
  /** how a declared table is spoken (T1-12) */
  table: TablePrefs;
  /** suggested filters (src/a11y/filter/suggest.ts): the master switch, and the shapes the player dismissed (hashes only, never text) */
  suggest: SuggestPrefs;
}

export interface SuggestPrefs {
  on: boolean;
  dismissed: string[];
}
export const MAX_DISMISSED = 500;
export const DEFAULT_SUGGEST: SuggestPrefs = { on: true, dismissed: [] };

function sanitizeSuggest(raw: unknown): SuggestPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const list = Array.isArray(r.dismissed) ? r.dismissed.filter((x): x is string => typeof x === 'string' && /^[a-z]-[0-9a-f]{8}$/.test(x)).slice(-MAX_DISMISSED) : [];
  return { on: r.on !== false, dismissed: [...new Set(list)] };
}

/** Declared tables: what each row says, and how many rows are spoken before "N more rows". */
export interface TablePrefs {
  mode: TableMode;
  /** which rows are spoken (default auto: up to 12 rows in full, a longer table its first 5) */
  speak: TableSpeak;
  /** the N of 'first' (default 5) */
  rows: number;
}
/** The words of the choice in the manager. */
export const TABLE_MODE_LABEL: Record<TableMode, string> = { values: 'Values only', names: 'With column names', rowheader: 'Row header and values' };
export const DEFAULT_TABLE: TablePrefs = { mode: 'values', speak: 'auto', rows: 5 };
/** The words of the Rows spoken choice. */
export const TABLE_SPEAK_LABEL: Record<TableSpeak, string> = { auto: 'Auto', all: 'All rows', first: 'First N rows', none: 'None (announce only)' };
export const TABLE_ROWS_LIMITS: readonly [number, number] = [1, 100];

function sanitizeTable(raw: unknown): TablePrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const n = r.rows;
  const num = typeof n === 'number' && Number.isFinite(n) ? Math.min(TABLE_ROWS_LIMITS[1], Math.max(TABLE_ROWS_LIMITS[0], Math.round(n))) : undefined;
  // stored before the choice existed: a number other than the old default (25) was set on purpose and stays "first N"; the rest is auto
  const speak = TABLE_SPEAK.includes(r.speak as TableSpeak) ? (r.speak as TableSpeak) : num !== undefined && num !== 25 ? 'first' : DEFAULT_TABLE.speak;
  return {
    mode: TABLE_MODES.includes(r.mode as TableMode) ? (r.mode as TableMode) : DEFAULT_TABLE.mode,
    speak,
    rows: num === undefined || (num === 25 && r.speak === undefined) ? DEFAULT_TABLE.rows : num,
  };
}

/** What the player can change about the room summary; the rule itself is switched on and off like any other. */
export interface RoomPrefs {
  detail: RoomDetail;
  descriptionSentences: number;
  contentsWords: string;
  exitsWords: string;
  template: string;
  startPatterns: string;
}
export const DEFAULT_ROOM: RoomPrefs = {
  detail: ROOM_DEFAULTS.detail,
  descriptionSentences: ROOM_DEFAULTS.descriptionSentences,
  contentsWords: ROOM_DEFAULTS.contentsWords,
  exitsWords: ROOM_DEFAULTS.exitsWords,
  template: ROOM_DEFAULTS.template,
  startPatterns: '',
};

function sanitizeRoom(raw: unknown): RoomPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (k: keyof RoomPrefs, max: number): string => (typeof r[k] === 'string' && (r[k] as string).trim() !== '' ? (r[k] as string).slice(0, max) : (DEFAULT_ROOM[k] as string));
  const n = r.descriptionSentences;
  const tpl = str('template', 200);
  return {
    detail: ROOM_DETAILS.includes(r.detail as RoomDetail) ? (r.detail as RoomDetail) : DEFAULT_ROOM.detail,
    descriptionSentences: typeof n === 'number' && Number.isFinite(n) ? Math.min(20, Math.max(0, Math.round(n))) : DEFAULT_ROOM.descriptionSentences,
    contentsWords: str('contentsWords', 400),
    exitsWords: str('exitsWords', 400),
    template: validateRoomTemplate(tpl) === null ? tpl.trim() : DEFAULT_ROOM.template,
    startPatterns: typeof r.startPatterns === 'string' ? r.startPatterns.slice(0, 1000) : '',
  };
}

const fresh = (): FilterPrefs => ({ mode: 'follow', customBase: CATALOGUE_VERSION, enabled: {}, userRules: [], filtering: true, seen: CATALOGUE_VERSION, migrated: false, room: { ...DEFAULT_ROOM }, table: { ...DEFAULT_TABLE }, suggest: { on: true, dismissed: [] } });
export const DEFAULT_FILTERS: FilterPrefs = fresh();

const MAX_ENABLED = 1000;

/** Stored text made safe: unknown keys dropped, wrong types back to the default, invalid rules dropped. */
export function sanitizeFilters(raw: unknown): FilterPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const enabled: Record<string, boolean> = {};
  if (r.enabled && typeof r.enabled === 'object')
    for (const [k, v] of Object.entries(r.enabled as Record<string, unknown>).slice(0, MAX_ENABLED)) if (typeof v === 'boolean' && k.length <= 100) enabled[k] = v;
  const rules: UserRule[] = [];
  const ids = new Set<string>();
  if (Array.isArray(r.userRules))
    for (const x of r.userRules.slice(0, MAX_RULES)) {
      if (validateRule(x).length > 0) continue;
      const id = (x as UserRule).id;
      if (ids.has(id)) continue;
      ids.add(id);
      rules.push(x as UserRule);
    }
  const ver = (v: unknown, def: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10000 ? v : def);
  return {
    mode: r.mode === 'custom' ? 'custom' : 'follow',
    customBase: ver(r.customBase, CATALOGUE_VERSION),
    enabled,
    userRules: rules,
    filtering: r.filtering !== false,
    seen: ver(r.seen, CATALOGUE_VERSION),
    migrated: r.migrated === true,
    room: sanitizeRoom(r.room),
    table: sanitizeTable(r.table),
    suggest: sanitizeSuggest(r.suggest),
  };
}

/** Is a built-in rule on? The player's choice, else its default (in custom mode only for rules the player already knew). */
export function ruleOn(p: FilterPrefs, r: BuiltinRule): boolean {
  const own = p.enabled[r.id];
  if (own !== undefined) return own;
  if (p.mode === 'custom' && r.since > p.customBase) return false;
  return onByDefault(r);
}

/** Rules of the installed catalogue the player has not been told about (by id). */
export function newRuleIds(p: FilterPrefs): string[] {
  return BUILTIN_RULES.filter((r) => r.since > p.seen).map((r) => r.id);
}

/** Custom mode: rules added since the player chose it, not decided yet. They wait (off) and are marked new. */
export function waitingRuleIds(p: FilterPrefs): string[] {
  return p.mode === 'custom' ? BUILTIN_RULES.filter((r) => r.since > p.customBase && p.enabled[r.id] === undefined).map((r) => r.id) : [];
}

/** ANSI colours 1 to 6 (and their bright forms) as the word spoken before a line, when the colour-word rule is on. */
export const COLOUR_WORDS: Readonly<Record<string, string>> = {
  '1': 'red', '9': 'red', '2': 'green', '10': 'green', '3': 'yellow', '11': 'yellow', '4': 'blue', '12': 'blue', '5': 'magenta', '13': 'magenta', '6': 'cyan', '14': 'cyan',
};

/** The speech filter's options for these choices. `world` scopes the player's own rules. */
export function filterOptions(p: FilterPrefs, world?: string): SpeechFilterOptions {
  const enabled: Record<string, boolean> = {};
  for (const r of BUILTIN_RULES) enabled[r.id] = p.filtering && ruleOn(p, r);
  return {
    tier0: BUILTIN_RULES.some((r) => r.tier === 0 && enabled[r.id]),
    tier1: false,
    tier2: { colourWords: enabled['T2-1'] ? COLOUR_WORDS : null, timestamps: !!enabled['T2-4'], room: { ...p.room } },
    table: { ...p.table },
    enabled,
    rules: sourcedRules(p.userRules, p.enabled).map((s) => s.rule),
    world,
  };
}

/** A stable text for "are the choices the same?" (a world's filter is rebuilt only when this changes). */
export const optionsKey = (p: FilterPrefs): string => JSON.stringify([p.filtering, p.mode, p.customBase, p.enabled, p.userRules, p.room, p.table]);

function read(): { prefs: FilterPrefs; stored: boolean } {
  try {
    const raw = window.localStorage.getItem(FILTERS_KEY);
    if (raw) return { prefs: sanitizeFilters(JSON.parse(raw)), stored: true };
  } catch {
    /* storage missing or refused: the defaults */
  }
  return { prefs: fresh(), stored: false };
}

function write(p: FilterPrefs): void {
  try {
    window.localStorage.setItem(FILTERS_KEY, JSON.stringify(p));
  } catch {
    /* not remembered; the choices still work for this run */
  }
}

export interface FiltersState extends FilterPrefs {
  stored: boolean;
  /** bumped on every change */
  rev: number;
  patch(p: Partial<FilterPrefs>): void;
  setMode(m: FilterMode): void;
  /** on/off for a built-in, pack or own rule; null forgets the choice (back to the default) */
  setRule(id: string, on: boolean | null): void;
  setFiltering(on: boolean): void;
  addUserRule(r: UserRule): string[];
  updateUserRule(id: string, r: UserRule): string[];
  removeUserRule(id: string): void;
  /** returns how many were added (ids are made unique) */
  addUserRules(rs: readonly UserRule[]): number;
  markSeen(): void;
  reset(): void;
}

const prefsOf = (s: FilterPrefs): FilterPrefs => ({
  mode: s.mode, customBase: s.customBase, enabled: s.enabled, userRules: s.userRules, filtering: s.filtering, seen: s.seen, migrated: s.migrated, room: s.room, table: s.table, suggest: s.suggest,
});

const initial = read();

export const useFilters = create<FiltersState>((set, get) => {
  const commit = (patch: Partial<FilterPrefs>): void => {
    const next = sanitizeFilters({ ...prefsOf(get()), ...patch });
    write(next);
    set({ ...next, stored: true, rev: get().rev + 1 });
  };
  return {
    ...initial.prefs,
    stored: initial.stored,
    rev: 0,
    patch: commit,
    setMode: (mode) => {
      if (mode === get().mode) return;
      // switching to custom keeps today's defaults for the rules known now; later ones wait
      commit({ mode, customBase: mode === 'custom' ? CATALOGUE_VERSION : get().customBase });
    },
    setRule: (id, on) => {
      const enabled = { ...get().enabled };
      if (on === null) delete enabled[id];
      else enabled[id] = on;
      commit({ enabled });
    },
    setFiltering: (filtering) => commit({ filtering }),
    addUserRule: (r) => {
      const errors = validateRule(r);
      if (errors.length === 0 && (isBuiltinId(r.id) || get().userRules.some((x) => x.id === r.id))) errors.push('a filter with this id exists');
      if (errors.length === 0) commit({ userRules: [...get().userRules, r] });
      return errors;
    },
    updateUserRule: (id, r) => {
      const errors = validateRule(r);
      if (errors.length === 0) commit({ userRules: get().userRules.map((x) => (x.id === id ? r : x)) });
      return errors;
    },
    removeUserRule: (id) => {
      const enabled = { ...get().enabled };
      delete enabled[id];
      commit({ userRules: get().userRules.filter((x) => x.id !== id), enabled });
    },
    addUserRules: (rs) => {
      const have = new Set(get().userRules.map((x) => x.id));
      const add: UserRule[] = [];
      for (const r of rs) {
        let id = r.id;
        for (let n = 2; have.has(id) || isBuiltinId(id); n++) id = `${r.id}-${n}`;
        have.add(id);
        add.push({ ...r, id });
      }
      commit({ userRules: [...get().userRules, ...add] });
      return add.length;
    },
    markSeen: () => {
      if (get().seen !== CATALOGUE_VERSION) commit({ seen: CATALOGUE_VERSION });
    },
    reset: () => {
      const p = { ...fresh(), migrated: true };
      write(p);
      set({ ...p, stored: true, rev: get().rev + 1 });
    },
  };
});

/** Test support: forget everything stored. */
export function resetFilters(): void {
  try {
    window.localStorage.removeItem(FILTERS_KEY);
  } catch {
    /* nothing to forget */
  }
  useFilters.setState({ ...fresh(), stored: false, rev: useFilters.getState().rev + 1 });
}

// ---------------------------------------------------------------- the move from the older settings

/**
 * The older Accessibility settings (wpmu.a11y.v1) had "Skip box drawing, rules and runs of punctuation" and a list of lines to
 * keep quiet. They become overrides here: decoration off turns the decoration rules off; each row of the quiet list becomes
 * an "ignore" filter of your own. Safe to run again: it does nothing once `migrated` is set.
 */
export function migrateFilters(legacy: { silenceDecoration: boolean; mutePatterns: string }): boolean {
  const s = useFilters.getState();
  if (s.migrated) return false;
  const enabled = { ...s.enabled };
  if (!legacy.silenceDecoration) for (const id of ['T0-1', 'T0-2', 'T0-3', 'T0-4', 'T0-5', 'T0-6']) enabled[id] = false;
  const rules: UserRule[] = [...s.userRules];
  let n = 0;
  for (const raw of legacy.mutePatterns.split('\n')) {
    const row = raw.trim();
    if (!row) continue;
    const m = /^\/(.+)\/([a-z]*)$/.exec(row);
    const rule: UserRule = {
      id: `quiet-${++n}`,
      name: `Quiet: ${row.slice(0, 40)}`,
      match: m ? { regex: m[1], flags: m[2].includes('i') ? m[2] : m[2] + 'i' } : { regex: row.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags: 'i' },
      action: 'ignore',
      comment: 'moved from the old list of lines to keep quiet',
    };
    if (validateRule(rule).length === 0 && !rules.some((x) => x.id === rule.id)) rules.push(rule);
  }
  s.patch({ enabled, userRules: rules, migrated: true });
  return true;
}
