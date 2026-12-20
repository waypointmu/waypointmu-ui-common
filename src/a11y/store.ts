/*
 * Accessibility mode: the setting and its preferences.
 *
 * Why this is not in the engine's Settings (api/types.ts): the engine saves only the fields its own
 * Settings struct knows, and a new field would be dropped on save. The mode and its preferences are
 * kept in this computer's local storage (like the editor prefs, lib/drafts.ts) and the on/off state is
 * also mirrored into the old `screenReader` engine setting, which this mode replaces: a profile whose
 * local storage was cleared still gets the mode back from it (adoptLegacy).
 * See docs/accessibility-mode.md.
 */
import { create } from 'zustand';
import { CUES, DEFAULT_TEMPLATE, FREQS, validateTemplate, WORLD_FREQS } from './activity';
import type { Cue, Freq, WorldFreq } from './activity';
import { resetFilters } from './filter/settings';
import { armHandoff } from '../lib/inputHandoff';

/** Things that keep state for the mode (the worlds' filters) forget it when the stored choice is reset. */
export const onResetA11y: Array<() => void> = [];

/** What to do when the operating system says a screen reader is running. */
export type DetectMode = 'off' | 'ask' | 'auto';
export type TimestampMode = 'request' | 'every' | 'off';
/** What a category of lines does: spoken, only a sound, or kept quiet (the text is always in the review pane). */
export type CategoryRoute = 'speak' | 'sound' | 'mute';
export const CATEGORIES = ['channel', 'page', 'combat', 'system', 'room', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];
export const ROUTES: readonly CategoryRoute[] = ['speak', 'sound', 'mute'];

export interface A11yPrefs {
  /** The mode itself. Off by default. */
  enabled: boolean;
  /** Screen-reader detection: off, ask once (default), or turn the mode on by itself. */
  detect: DetectMode;
  /** The first-run question was answered (or not needed): do not ask again until the setting is reset. */
  asked: boolean;
  speakNewLines: boolean;
  speakEcho: boolean;
  speakOtherWorlds: boolean;
  announceConnection: boolean;
  announcePause: boolean;
  /** Skip box drawing, rules and runs of punctuation when speaking. */
  silenceDecoration: boolean;
  timestamps: TimestampMode;
  /** Wait this long (ms) to batch lines into one announcement. */
  batchMs: number;
  /** At most this many lines in one announcement; the rest are counted ("12 more lines"). */
  maxLines: number;
  /** Lines the review pane keeps. */
  reviewLines: number;
  /** How many lines "read last lines" reads. */
  readLast: number;
  /** Per category of line: only the ones that are not "speak" are stored (a category not listed is spoken). */
  categories: Record<string, CategoryRoute>;
  /** Longest a burst of lines is collected before it is handed on, ms (the batching interval is how long the output must be quiet). */
  batchMaxMs: number;
  /** The most seconds of speech handed to the screen reader at once (the pacer, a11y/pacer.ts); the rest waits here, where it can be dropped. */
  paceSeconds: number;
  /** The speaking rate the pacer assumes, words per minute. */
  paceWpm: number;
  /** Waiting text older than this many seconds is dropped and counted (0: never). */
  staleSeconds: number;
  /** Sending a command drops what is still waiting to be spoken. */
  interruptOnSend: boolean;
  /** Speak through the system's own announcement call (macOS VoiceOver) instead of the live region; only where the host offers it. */
  nativeAnnounce: boolean;
  /** Use the browser's ariaNotify() where it exists (live regions otherwise). */
  nativeNotify: boolean;
  /** Game colours under 4.5:1 on the output ground are made readable (lightness only) while the mode is on. */
  readableColours: boolean;
  /** The same in the standard window, while the mode is off. */
  readableColoursStandard: boolean;
  /** Lines to keep quiet: one per row, text or /regular expression/. */
  mutePatterns: string;
  /** How often new text in another world is announced (a world can override it: worldFreq). */
  activityFreq: Freq;
  /** Seconds, for "At most once every N seconds". */
  activityEvery: number;
  /** Per-world choice, by world name; absent means inherit the global one. */
  worldFreq: Record<string, WorldFreq>;
  /** The sentence for activity elsewhere; {world} is replaced by the world's name. */
  activityTemplate: string;
  /** Words that make a line from another world important, one per row or comma separated. */
  importantWords: string;
  /** Speak the sentence, play a short sound, or both. */
  activityCue: Cue;
  /** Volume of the sound cue, 0 to 100. */
  cueVolume: number;
  /** After an unexpected disconnect: do nothing (off), announce and offer (ask), or reconnect by itself, a few tries (on). */
  autoReconnect: AutoReconnect;
}
export type AutoReconnect = 'off' | 'ask' | 'on';

export const DEFAULT_A11Y: A11yPrefs = {
  enabled: false,
  detect: 'ask',
  asked: false,
  speakNewLines: true,
  speakEcho: false,
  speakOtherWorlds: true,
  announceConnection: true,
  announcePause: true,
  silenceDecoration: true,
  timestamps: 'request',
  batchMs: 150,
  maxLines: 25,
  reviewLines: 2000,
  readLast: 10,
  batchMaxMs: 600,
  paceSeconds: 6,
  paceWpm: 210,
  staleSeconds: 10,
  interruptOnSend: true,
  nativeAnnounce: false,
  nativeNotify: true,
  readableColours: true,
  readableColoursStandard: false,
  categories: {},
  mutePatterns: '',
  activityFreq: 'once',
  activityEvery: 30,
  worldFreq: {},
  activityTemplate: DEFAULT_TEMPLATE,
  importantWords: '',
  activityCue: 'speak',
  cueVolume: 40,
  autoReconnect: 'ask',
};

export const LIMITS = {
  batchMs: [50, 2000],
  maxLines: [1, 200],
  reviewLines: [100, 20000],
  readLast: [1, 100],
  batchMaxMs: [100, 5000],
  paceSeconds: [1, 60],
  paceWpm: [60, 600],
  staleSeconds: [0, 300],
  activityEvery: [5, 600],
  cueVolume: [0, 100],
} as const;

export const STORAGE_KEY = 'wpmu.a11y.v1';

const clamp = (v: unknown, [lo, hi]: readonly [number, number], d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d;

function cleanCategories(raw: unknown): Record<string, CategoryRoute> {
  const out: Record<string, CategoryRoute> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const c of CATEGORIES) {
    const v = (raw as Record<string, unknown>)[c];
    if (v === 'sound' || v === 'mute') out[c] = v;
  }
  return out;
}

function cleanWorldFreq(raw: unknown): Record<string, WorldFreq> {
  const out: Record<string, WorldFreq> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 500))
    if (v !== 'inherit' && WORLD_FREQS.includes(v as WorldFreq)) out[k] = v as WorldFreq;
  return out;
}

/** What was stored, made safe: unknown keys dropped, wrong types back to the default. */
export function sanitize(raw: unknown): A11yPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_A11Y;
  const b = (k: keyof A11yPrefs): boolean => (typeof r[k] === 'boolean' ? (r[k] as boolean) : (d[k] as boolean));
  const pick = <T extends string>(k: keyof A11yPrefs, ok: readonly T[]): T =>
    ok.includes(r[k] as T) ? (r[k] as T) : (d[k] as T);
  return {
    enabled: b('enabled'),
    detect: pick('detect', ['off', 'ask', 'auto']),
    asked: b('asked'),
    speakNewLines: b('speakNewLines'),
    speakEcho: b('speakEcho'),
    speakOtherWorlds: b('speakOtherWorlds'),
    announceConnection: b('announceConnection'),
    announcePause: b('announcePause'),
    silenceDecoration: b('silenceDecoration'),
    timestamps: pick('timestamps', ['request', 'every', 'off']),
    batchMs: clamp(r.batchMs, LIMITS.batchMs, d.batchMs),
    maxLines: clamp(r.maxLines, LIMITS.maxLines, d.maxLines),
    reviewLines: clamp(r.reviewLines, LIMITS.reviewLines, d.reviewLines),
    readLast: clamp(r.readLast, LIMITS.readLast, d.readLast),
    batchMaxMs: clamp(r.batchMaxMs, LIMITS.batchMaxMs, d.batchMaxMs),
    paceSeconds: clamp(r.paceSeconds, LIMITS.paceSeconds, d.paceSeconds),
    paceWpm: clamp(r.paceWpm, LIMITS.paceWpm, d.paceWpm),
    staleSeconds: clamp(r.staleSeconds, LIMITS.staleSeconds, d.staleSeconds),
    interruptOnSend: b('interruptOnSend'),
    nativeAnnounce: b('nativeAnnounce'),
    nativeNotify: b('nativeNotify'),
    readableColours: b('readableColours'),
    readableColoursStandard: b('readableColoursStandard'),
    categories: cleanCategories(r.categories),
    mutePatterns: typeof r.mutePatterns === 'string' ? r.mutePatterns.slice(0, 4000) : d.mutePatterns,
    activityFreq: pick('activityFreq', FREQS),
    activityEvery: clamp(r.activityEvery, LIMITS.activityEvery, d.activityEvery),
    worldFreq: cleanWorldFreq(r.worldFreq),
    activityTemplate:
      typeof r.activityTemplate === 'string' && validateTemplate(r.activityTemplate) === null ? r.activityTemplate.trim() : d.activityTemplate,
    importantWords: typeof r.importantWords === 'string' ? r.importantWords.slice(0, 2000) : d.importantWords,
    activityCue: pick('activityCue', CUES),
    cueVolume: clamp(r.cueVolume, LIMITS.cueVolume, d.cueVolume),
    autoReconnect: pick('autoReconnect', ['off', 'ask', 'on']),
  };
}

function read(): { prefs: A11yPrefs; stored: boolean } {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return { prefs: sanitize(JSON.parse(raw)), stored: true };
  } catch {
    /* storage missing or refused: the defaults */
  }
  return { prefs: { ...DEFAULT_A11Y }, stored: false };
}

function write(p: A11yPrefs): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* not remembered; the mode still works for this run */
  }
}

export interface A11yState extends A11yPrefs {
  /** Something was stored before (false: a fresh profile, so the old screenReader setting may be adopted). */
  stored: boolean;
  /** The review pane is open (not remembered). */
  reviewOpen: boolean;
  /** The first-run question is showing (not remembered). */
  askOpen: boolean;
  /** The host can speak through the system's announcement call (macOS VoiceOver); not remembered. The setting is shown only then. */
  nativeAvailable: boolean;
  /** Called after the mode changes, so the host can mirror it (the old engine setting). */
  mirror: ((on: boolean) => void) | null;
  set(patch: Partial<A11yPrefs>): void;
  setEnabled(on: boolean): void;
  setReview(open: boolean): void;
  setAskOpen(open: boolean): void;
  /** A profile with no stored choice whose old Screen-reader mode setting was on starts with the mode on. */
  adoptLegacy(screenReader: boolean): void;
  reset(): void;
}

const initial = read();

export const useA11y = create<A11yState>((set, get) => ({
  ...initial.prefs,
  stored: initial.stored,
  reviewOpen: false,
  askOpen: false,
  nativeAvailable: false,
  mirror: null,
  set: (patch) => {
    const next = sanitize({ ...prefsOf(get()), ...patch });
    write(next);
    set({ ...next, stored: true });
  },
  setEnabled: (on) => {
    const was = get().enabled;
    if (was !== on) armHandoff(); // what is half typed goes across to the other shell's input line
    get().set({ enabled: on });
    if (!on) set({ reviewOpen: false });
    if (was !== on) get().mirror?.(on);
  },
  setReview: (reviewOpen) => set({ reviewOpen }),
  setAskOpen: (askOpen) => set({ askOpen }),
  adoptLegacy: (screenReader) => {
    if (get().stored || !screenReader) return;
    get().set({ enabled: true, asked: true });
  },
  reset: () => set({ ...DEFAULT_A11Y, stored: false, reviewOpen: false, askOpen: false }),
}));

export function prefsOf(s: A11yState | A11yPrefs): A11yPrefs {
  return {
    enabled: s.enabled,
    detect: s.detect,
    asked: s.asked,
    speakNewLines: s.speakNewLines,
    speakEcho: s.speakEcho,
    speakOtherWorlds: s.speakOtherWorlds,
    announceConnection: s.announceConnection,
    announcePause: s.announcePause,
    silenceDecoration: s.silenceDecoration,
    timestamps: s.timestamps,
    batchMs: s.batchMs,
    maxLines: s.maxLines,
    reviewLines: s.reviewLines,
    readLast: s.readLast,
    batchMaxMs: s.batchMaxMs,
    paceSeconds: s.paceSeconds,
    paceWpm: s.paceWpm,
    staleSeconds: s.staleSeconds,
    interruptOnSend: s.interruptOnSend,
    nativeAnnounce: s.nativeAnnounce,
    nativeNotify: s.nativeNotify,
    readableColours: s.readableColours,
    readableColoursStandard: s.readableColoursStandard,
    categories: s.categories,
    mutePatterns: s.mutePatterns,
    activityFreq: s.activityFreq,
    activityEvery: s.activityEvery,
    worldFreq: s.worldFreq,
    activityTemplate: s.activityTemplate,
    importantWords: s.importantWords,
    activityCue: s.activityCue,
    cueVolume: s.cueVolume,
    autoReconnect: s.autoReconnect,
  };
}

/** Is Accessibility mode on? (For code outside React.) */
export const a11yOn = (): boolean => useA11y.getState().enabled;
/** Hook: the mode, re-rendering when it changes. */
export const useA11yOn = (): boolean => useA11y((s) => s.enabled);

/** Test and "reset the stored choice" support: forget everything stored, back to a fresh profile. */
export function resetA11y(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nothing to forget */
  }
  useA11y.getState().reset();
  resetFilters();
  for (const f of onResetA11y) f();
}
