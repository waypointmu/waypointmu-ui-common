import { resolveRoom } from './room';
import type { RoomConfig } from './room';
import { TABLE_MODES, TABLE_SPEAK } from './table';
import type { TableMode, TableSpeak } from './table';
import type { LineHook, MapOptions, SpeechFilterOptions, Tier1Flags, UserRule } from './types';

export const TIER1_OFF: Tier1Flags = {
  tables: false,
  bars: false,
  repeats: false,
  rangeLists: false,
  numberedLists: false,
  emoji: false,
  arrows: false,
  exits: false,
  rulers: false,
  blockRepeats: false,
  declaredTables: false,
  minTableConfidence: 0.8,
  minNumberedRun: 8,
};

export const TIER1_ALL: Tier1Flags = {
  ...TIER1_OFF,
  tables: true,
  bars: true,
  repeats: true,
  rangeLists: true,
  numberedLists: true,
  emoji: true,
  arrows: true,
  exits: true,
  rulers: true,
  blockRepeats: true,
  declaredTables: true,
};

export interface ResolvedMap extends Required<MapOptions> {
  on: boolean;
}

export interface Resolved {
  tier0: boolean;
  /** T2-8: read lettering aloud when a font explains it */
  artDecode: boolean;
  tier1: Tier1Flags;
  map: ResolvedMap;
  room: RoomConfig;
  /** T1-12: how a declared table is spoken */
  table: { mode: TableMode; speak: TableSpeak; rows: number; holdMs: number };
  colourWords: ReadonlyMap<string, string> | null;
  timestamps: { on: boolean; utc: boolean; seconds: boolean };
  rules: readonly UserRule[];
  enabled: Readonly<Record<string, boolean>>;
  maxHold: number;
  maxHoldMs: number;
  repeatGapMs: number;
  world: string | undefined;
  clock: () => number;
  hooks: readonly LineHook[];
  /** a block detector is in use at all: lines may be held back */
  blocks: boolean;
}

const defaultClock = (): number => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

export function resolve(o: SpeechFilterOptions = {}): Resolved {
  const t1: Tier1Flags = { ...(o.tier1 === true ? TIER1_ALL : o.tier1 === false || o.tier1 === undefined ? TIER1_OFF : { ...TIER1_OFF, ...o.tier1 }) };
  // a single rule can be switched on or off by id, whatever the tier flag says
  const en = o.enabled ?? {};
  const byId: ReadonlyArray<readonly [keyof Tier1Flags, readonly string[]]> = [
    ['tables', ['T1-1', 'T1-2']],
    ['bars', ['T1-3']],
    ['repeats', ['T1-4']],
    ['numberedLists', ['T1-5']],
    ['rangeLists', ['T1-6']],
    ['emoji', ['T1-7']],
    ['arrows', ['T1-8']],
    ['exits', ['T1-9']],
    ['rulers', ['T1-10']],
    ['blockRepeats', ['T1-11']],
    ['declaredTables', ['T1-12']],
  ];
  for (const [flag, ids] of byId) {
    if (ids.some((id) => en[id] === true)) (t1[flag] as boolean) = true;
    else if (ids.every((id) => en[id] === false)) (t1[flag] as boolean) = false;
  }
  const m = o.tier2?.map;
  const artDecode = en['T2-8'] === true ? true : en['T2-8'] === false ? false : !!o.tier2?.artDecode;
  const map: ResolvedMap = {
    // decoding lettering needs the art detector, so asking for it switches the detector on (T2-2 off by id still wins)
    on: en['T2-2'] === true ? true : en['T2-2'] === false ? false : !!m || artDecode,
    minLines: 3,
    label: 'map',
    artLabel: 'art',
    minSymbolRatio: 0.6,
    maxLetterRatio: 0.25,
    maxWidthSpread: 0.25,
    ...(typeof m === 'object' ? m : {}),
  };
  const rm = o.tier2?.room;
  const room = resolveRoom(en['T2-3'] === true ? true : en['T2-3'] === false ? false : !!rm, typeof rm === 'object' ? rm : {});
  const cw = o.tier2?.colourWords;
  const ts = o.tier2?.timestamps;
  const hold = Math.max(1, Math.floor(o.maxHold ?? 40));
  return {
    tier0: o.tier0 !== false,
    artDecode: artDecode && map.on,
    tier1: t1,
    map,
    room,
    table: {
      mode: TABLE_MODES.includes(o.table?.mode as TableMode) ? (o.table!.mode as TableMode) : 'values',
      speak: TABLE_SPEAK.includes(o.table?.speak as TableSpeak) ? (o.table!.speak as TableSpeak) : o.table?.rows !== undefined ? 'first' : 'auto',
      rows: Math.min(500, Math.max(1, Math.floor(o.table?.rows ?? 5))),
      holdMs: Math.min(30000, Math.max(100, Math.floor(o.table?.holdMs ?? 3000))),
    },
    colourWords: cw ? new Map(Object.entries(cw).map(([k, v]) => [k.toLowerCase(), v])) : null,
    timestamps: { on: !!ts, utc: typeof ts === 'object' && !!ts.utc, seconds: typeof ts === 'object' && !!ts.seconds },
    rules: [...(o.rules ?? [])].filter((r) => r.enabled !== false),
    enabled: o.enabled ?? {},
    maxHold: hold,
    maxHoldMs: Math.max(0, o.maxHoldMs ?? 150),
    repeatGapMs: Math.max(0, o.repeatGapMs ?? 1000),
    world: o.world,
    clock: o.clock ?? defaultClock,
    hooks: o.hooks ?? [],
    blocks: t1.tables || t1.declaredTables || t1.numberedLists || map.on || room.on,
  };
}
