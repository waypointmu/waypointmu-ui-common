/*
 * The accessibility debug log: a ring buffer of what the app hands to the screen reader and why, as text, so a tester can
 * compare it with what the reader actually says. Memory only, never sent anywhere, never stored; off until the player turns it
 * on, and while it is off every call here returns at once and records nothing. See docs/accessibility-debug-log.md.
 *
 * This file is pure (it imports only zustand): the things that need the app (the world's name, focus, the DOM) are in
 * DebugLogTaps.tsx and reach this file through setWorldProvider and the log functions. Announcer, batcher and annotations call
 * logAnnounce / logDrop; they cost one boolean test when the log is off.
 *
 * "Pacer state": what the announcer's own pacer reports when there is one (setPacerProvider). The log also keeps a model of
 * the reader's queue of its own: an item handed over is expected to take `estimateSeconds(text)` to speak, after what was
 * handed before it; the model says how many items and how many seconds are still waiting. It is an estimate, not the reader.
 */
import { create } from 'zustand';

export type LogKind = 'announce' | 'filter' | 'focus' | 'key' | 'dialog' | 'world' | 'connection' | 'dom' | 'mark' | 'drop' | 'log';
/** live region polite (status), live region alert, the game text region, the browser's ariaNotify, a native announcement of the host */
export type LogChannel = 'polite' | 'alert' | 'game' | 'ariaNotify' | 'native';

export interface PacerState {
  /** items handed over that the model says are still waiting to be spoken */
  queue: number;
  /** estimated seconds of speech still waiting (before this item) */
  queuedSeconds: number;
  /** estimated seconds of speech handed over in total, since the log was cleared or started */
  handedSeconds: number;
  /** items dropped or skipped so far, all reasons */
  dropped: number;
  droppedBy: Record<string, number>;
  /** fields of the announcer's own pacer, when it has one (epoch, budget...) */
  extra?: Record<string, number | string | boolean>;
}

export interface LogEntry {
  /** 1, 2, 3...: the order of recording, never reused (a cleared log goes on counting) */
  n: number;
  /** milliseconds since the log started (monotonic: it does not jump when the clock is set) */
  t: number;
  /** wall clock, ms since 1970 */
  wall: number;
  kind: LogKind;
  channel?: LogChannel;
  /** where the text came from: game line, status transition, activity, TF /a11y say, command: read last lines, filter summary... */
  source?: string;
  /** polite or assertive (alert) */
  priority?: 'polite' | 'assertive';
  world?: string;
  /** the exact text handed over, or the event described */
  text: string;
  /** what a screen reader would hear of it: white space collapsed; a focus change as "name, role" */
  heard: string;
  /** announce: handed over to the reader; drop: it was not */
  handed?: boolean;
  /** why it was not handed over (stale, epoch change, flood cap, filter muted, quiet command) */
  reason?: string;
  /** a live region node of this text was seen added to the page (the DOM change happened) */
  inDom?: boolean;
  pacer?: PacerState;
  /** kind-specific extras: focus { role, name, path, cause }, filter { raw, spoken, rules, explain } */
  detail?: Record<string, unknown>;
}

export const DEFAULT_CAPACITY = 2000;
export const CAPACITY_LIMITS = [100, 50000] as const;
const PREFS_KEY = 'wpmu.a11y.debuglog.v1';
/** Estimated speech rate: words per second (about 180 a minute, a screen reader's usual default). */
export const WORDS_PER_SECOND = 3;

const clampCap = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(CAPACITY_LIMITS[1], Math.max(CAPACITY_LIMITS[0], Math.round(v))) : DEFAULT_CAPACITY;

function readPrefs(): { caption: boolean; capacity: number } {
  try {
    const raw = JSON.parse(window.localStorage.getItem(PREFS_KEY) ?? '{}') as Record<string, unknown>;
    return { caption: raw.caption === true, capacity: clampCap(raw.capacity ?? DEFAULT_CAPACITY) };
  } catch {
    return { caption: false, capacity: DEFAULT_CAPACITY };
  }
}

interface LogState {
  /** recording (not remembered: the log is off at every start) */
  enabled: boolean;
  /** show the caption strip (remembered: it holds no history) */
  caption: boolean;
  capacity: number;
  /** changes with every recorded entry: what the viewer watches */
  rev: number;
  /** the last announcement's text, for the caption strip */
  lastText: string;
  /** the manager scrolls to the section when this is set (the command "show") */
  showRequested: boolean;
}

const prefs = readPrefs();
export const useDebugLog = create<LogState>(() => ({ enabled: false, caption: prefs.caption, capacity: prefs.capacity, rev: 0, lastText: '', showRequested: false }));

const savePrefs = (): void => {
  try {
    const s = useDebugLog.getState();
    window.localStorage.setItem(PREFS_KEY, JSON.stringify({ caption: s.caption, capacity: s.capacity }));
  } catch {
    /* not remembered */
  }
};

// ---- the clock (a test can move it) ----
let monoNow: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
let wallNow: () => number = () => Date.now();
let t0 = monoNow();
/** The monotonic clock the log uses (milliseconds). */
export const nowMs = (): number => monoNow();
export function setClock(mono: () => number, wall: () => number): void {
  monoNow = mono;
  wallNow = wall;
  t0 = mono();
}

// ---- the ring ----
let ring: LogEntry[] = [];
let counter = 0;
let handedSeconds = 0;
let droppedBy: Record<string, number> = {};
/** the model of the reader's queue: when each handed-over item is expected to finish, in ms on the monotonic clock */
let ends: number[] = [];

/** Recording, or only the caption wanting the text. */
export const isLogOn = (): boolean => useDebugLog.getState().enabled;
const wantsText = (): boolean => {
  const s = useDebugLog.getState();
  return s.enabled || s.caption;
};

export const getEntries = (): readonly LogEntry[] => ring;
export const entryCount = (): number => ring.length;

export function setLogOn(on: boolean): void {
  if (useDebugLog.getState().enabled === on) return;
  useDebugLog.setState({ enabled: on });
  if (on) {
    // a new recording starts its own clock, unless there is something kept from before
    if (ring.length === 0) t0 = monoNow();
    add({ kind: 'log', text: 'Accessibility log started.', heard: '' }, true);
  } else {
    add({ kind: 'log', text: 'Accessibility log stopped.', heard: '' }, true);
  }
}

export function setCapacity(n: number): void {
  const capacity = clampCap(n);
  useDebugLog.setState({ capacity });
  if (ring.length > capacity) ring = ring.slice(-capacity);
  savePrefs();
  bump();
}

export function setCaption(on: boolean): void {
  useDebugLog.setState({ caption: on });
  savePrefs();
}

/** Empty the log and start the counts again. */
export function clearLog(): void {
  ring = [];
  handedSeconds = 0;
  droppedBy = {};
  ends = [];
  t0 = monoNow();
  bump();
}

/** Forget everything, recording off (tests, quit). */
export function resetDebugLog(): void {
  ring = [];
  counter = 0;
  handedSeconds = 0;
  droppedBy = {};
  ends = [];
  sources.length = 0;
  worldProvider = () => undefined;
  pacerProvider = null;
  t0 = monoNow();
  useDebugLog.setState({ enabled: false, caption: false, capacity: DEFAULT_CAPACITY, rev: 0, lastText: '', showRequested: false });
}

function bump(): void {
  useDebugLog.setState((s) => ({ rev: s.rev + 1 }));
}

// ---- providers ----
let worldProvider: () => string | undefined = () => undefined;
/** The app says which world is in front (DebugLogTaps). */
export const setWorldProvider = (f: () => string | undefined): void => void (worldProvider = f);
let pacerProvider: (() => Record<string, number | string | boolean> | null) | null = null;
/** The announcer's pacer, when it has one, says its own state; it is recorded with each announcement. */
export const setPacerProvider = (f: (() => Record<string, number | string | boolean> | null) | null): void => void (pacerProvider = f);

// ---- the source of an announcement ----
const sources: string[] = [];
/** Run `fn` with announcements it causes tagged `source` (nests: the innermost wins). */
export function withSource<T>(source: string, fn: () => T): T {
  sources.push(source);
  try {
    return fn();
  } finally {
    sources.pop();
  }
}
export const currentSource = (): string | undefined => sources[sources.length - 1];

// ---- recording ----
export const collapse = (t: string): string => t.replace(/\s+/g, ' ').trim();

/** Estimated seconds a screen reader takes to say `text` (a little for every item, then by the word). */
export function estimateSeconds(text: string): number {
  const words = collapse(text) === '' ? 0 : collapse(text).split(' ').length;
  return Math.round((0.15 + words / WORDS_PER_SECOND) * 100) / 100;
}

function pacerNow(now: number): PacerState {
  ends = ends.filter((e) => e > now);
  const tail = ends.length ? ends[ends.length - 1] : now;
  const dropped = Object.values(droppedBy).reduce((a, b) => a + b, 0);
  const extra = pacerProvider?.() ?? undefined;
  return {
    queue: ends.length,
    queuedSeconds: Math.round(((tail - now) / 1000) * 100) / 100,
    handedSeconds: Math.round(handedSeconds * 100) / 100,
    dropped,
    droppedBy: { ...droppedBy },
    ...(extra ? { extra } : {}),
  };
}

function add(e: Omit<LogEntry, 'n' | 't' | 'wall'>, force = false): LogEntry | null {
  if (!force && !useDebugLog.getState().enabled) return null;
  const mono = monoNow();
  const { world, ...rest } = e;
  const entry: LogEntry = { n: ++counter, t: Math.max(0, Math.round((mono - t0) * 10) / 10), wall: wallNow(), world: world ?? worldProvider(), ...rest };
  ring.push(entry);
  const cap = useDebugLog.getState().capacity;
  if (ring.length > cap) ring.splice(0, ring.length - cap);
  bump();
  return entry;
}

/** Something was handed to the reader. `texts`: one entry each. Returns nothing; costs one test when the log is off. */
export function logAnnounce(channel: LogChannel, texts: readonly string[], opts: { priority?: 'polite' | 'assertive'; source?: string } = {}): void {
  if (!wantsText()) return;
  const priority = opts.priority ?? (channel === 'alert' ? 'assertive' : 'polite');
  const source = opts.source ?? currentSource() ?? (channel === 'game' ? 'game line' : 'status');
  const last = texts[texts.length - 1];
  if (last !== undefined) useDebugLog.setState({ lastText: last });
  if (!useDebugLog.getState().enabled) return;
  for (const text of texts) {
    const now = monoNow();
    // the model of the reader: an assertive item cuts what waits; a polite one waits for it
    if (priority === 'assertive') ends = [];
    const pacer = pacerNow(now);
    const secs = estimateSeconds(text);
    const start = Math.max(now, ends.length ? ends[ends.length - 1] : now);
    ends.push(start + secs * 1000);
    handedSeconds += secs;
    add({ kind: 'announce', channel, source, priority, text, heard: collapse(text), handed: true, pacer });
  }
}

/** Something was not handed over (or was cut): a reason such as stale, epoch change, flood cap, filter muted, quiet command. */
export function logDrop(reason: string, count = 1, text = '', source?: string): void {
  if (!isLogOn()) return;
  droppedBy[reason] = (droppedBy[reason] ?? 0) + count;
  add({
    kind: 'drop',
    source: source ?? currentSource(),
    text: text !== '' ? text : `${count} ${count === 1 ? 'item' : 'items'} not handed over`,
    heard: '',
    handed: false,
    reason,
    pacer: pacerNow(monoNow()),
    detail: { count },
  });
}

export interface FilterLog {
  world?: string;
  /** the line as the game sent it */
  raw: string;
  /** what was handed on to speech ('' when nothing) */
  spoken: string;
  /** rule ids that changed it */
  rules: string[];
  /** the filter's own account (explain()) */
  explain: string;
  /** muted or silent */
  silenced: boolean;
  category?: string;
}

export function logFilter(f: FilterLog): void {
  if (!isLogOn()) return;
  add({
    kind: 'filter',
    source: 'speech filter',
    world: f.world,
    text: f.silenced ? `silenced: ${f.raw}` : `${f.raw} => ${f.spoken}`,
    heard: f.silenced ? '(silent)' : collapse(f.spoken),
    handed: !f.silenced,
    reason: f.silenced ? 'filter muted' : undefined,
    detail: { raw: f.raw, spoken: f.spoken, rules: f.rules, explain: f.explain, category: f.category },
  });
}

export interface FocusLog {
  role: string;
  name: string;
  path: string;
  /** user key, user pointer, programmatic (with a short stack tag), or unknown */
  cause: string;
}

export function logFocus(f: FocusLog): void {
  if (!isLogOn()) return;
  add({
    kind: 'focus',
    source: f.cause,
    text: `focus: ${f.role} "${f.name}"${f.path ? ` in ${f.path}` : ''}`,
    heard: collapse(`${f.name}, ${f.role}`),
    detail: { ...f },
  });
}

/** A kind of event that is only described (key, dialog, world, connection). */
export function logEvent(kind: 'key' | 'dialog' | 'world' | 'connection', text: string, world?: string): void {
  if (!isLogOn()) return;
  add({ kind, text, heard: '', world });
}

/** A live region node of this text was added to the page. Marks the matching announcement as seen in the DOM. */
export function logDom(region: string, text: string): void {
  if (!isLogOn()) return;
  const t = collapse(text);
  for (let i = ring.length - 1; i >= 0 && i >= ring.length - 40; i--) {
    const e = ring[i];
    if (e.kind === 'announce' && !e.inDom && e.channel !== 'ariaNotify' && e.channel !== 'native' && collapse(e.text) === t) {
      e.inDom = true;
      break;
    }
  }
  add({ kind: 'dom', text: `${region}: added "${t}"`, heard: '', detail: { region } });
}

/** The tester's marker, to line the log up with what they heard. */
export function logMark(note = ''): LogEntry | null {
  const n = collapse(note);
  return add({ kind: 'mark', text: n === '' ? 'MARK:' : `MARK: ${n}`, heard: '' });
}

export function requestShow(): void {
  useDebugLog.setState({ showRequested: true });
}

// ---- reading ----
export interface EntryFilter {
  channel?: LogChannel | 'all';
  world?: string;
  onlyDropped?: boolean;
  onlyFocus?: boolean;
  query?: string;
}

export function filterEntries(entries: readonly LogEntry[], f: EntryFilter): LogEntry[] {
  const q = (f.query ?? '').trim().toLowerCase();
  return entries.filter((e) => {
    if (f.channel && f.channel !== 'all' && e.channel !== f.channel) return false;
    if (f.world && f.world !== 'all' && e.world !== f.world) return false;
    if (f.onlyDropped && e.kind !== 'drop' && !(e.kind === 'filter' && e.handed === false)) return false;
    if (f.onlyFocus && e.kind !== 'focus') return false;
    if (q && !`${e.text}\n${e.heard}\n${e.source ?? ''}\n${e.reason ?? ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

/** "+12.345s" */
export const stamp = (e: LogEntry): string => `+${(e.t / 1000).toFixed(3)}s`;

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');
export function clock(wall: number): string {
  const d = new Date(wall);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** What the reader is expected to say, in a few words, for the viewer's column. */
export function heardColumn(e: LogEntry): string {
  switch (e.kind) {
    case 'announce':
    case 'filter':
    case 'focus':
      return e.heard;
    case 'mark':
      return e.text;
    default:
      return '';
  }
}

/** Whether it was actually handed over, in words. */
export function handedColumn(e: LogEntry): string {
  if (e.kind === 'announce') {
    const via = e.channel === 'ariaNotify' ? 'ariaNotify' : e.channel === 'native' ? 'native announcement' : 'live region';
    if (e.channel === 'ariaNotify' || e.channel === 'native') return `handed over (${via})`;
    return e.inDom ? `handed over (${via}), seen in the page` : `handed over (${via}), not seen in the page yet`;
  }
  if (e.kind === 'drop') return `not handed over: ${e.reason ?? 'unknown'}`;
  if (e.kind === 'filter') return e.handed === false ? `silenced: ${e.reason ?? 'filter'}` : 'changed by the filter';
  return '';
}

export function pacerText(p?: PacerState): string {
  if (!p) return '';
  const extra = p.extra ? ` ${Object.entries(p.extra).map(([k, v]) => `${k}=${String(v)}`).join(' ')}` : '';
  const by = Object.entries(p.droppedBy)
    .map(([k, v]) => `${k}:${v}`)
    .join(',');
  return `queue=${p.queue} waiting=${p.queuedSeconds}s handed=${p.handedSeconds}s dropped=${p.dropped}${by ? `(${by})` : ''}${extra}`;
}

const PRIVACY_HEADER = [
  'WaypointMU accessibility log',
  'This file contains text from the games you played. It was made on this computer and was not sent anywhere.',
  'It does not say which screen reader is in use.',
];

/** The entries as plain text, one block per entry, with a header. */
export function toText(entries: readonly LogEntry[] = ring): string {
  const out = [...PRIVACY_HEADER, `Entries: ${entries.length}. Times: +seconds since the log started, then the clock.`, ''];
  for (const e of entries) {
    const head = `#${e.n} ${stamp(e)} ${clock(e.wall)} ${e.kind.toUpperCase()}${e.channel ? ` ${e.channel}` : ''}${e.priority === 'assertive' ? ' assertive' : ''}${e.world ? ` world=${e.world}` : ''}${e.source ? ` source=${e.source}` : ''}`;
    out.push(head);
    out.push(`  ${e.text.replace(/\n/g, '\n  ')}`);
    if (e.kind === 'announce' || e.kind === 'filter' || e.kind === 'focus') out.push(`  would hear: ${e.heard === '' ? '(nothing)' : e.heard}`);
    const h = handedColumn(e);
    if (h) out.push(`  state: ${h}`);
    if (e.pacer) out.push(`  pacer: ${pacerText(e.pacer)}`);
    if (e.kind === 'filter' && e.detail?.explain) out.push(`  filter: ${String(e.detail.explain).replace(/\n/g, '\n  ')}`);
    if (e.kind === 'focus' && e.detail) out.push(`  cause: ${String(e.detail.cause)}${e.detail.path ? `; path: ${String(e.detail.path)}` : ''}`);
    out.push('');
  }
  return out.join('\n');
}

export function toJSON(entries: readonly LogEntry[] = ring): string {
  return JSON.stringify({ format: 'waypointmu-a11y-log', version: 1, note: PRIVACY_HEADER.slice(1).join(' '), started: wallNow() - (monoNow() - t0), entries }, null, 2);
}

export interface Bucket {
  /** whole seconds since the log started */
  second: number;
  /** items handed over in that second */
  items: number;
  /** the most estimated seconds of speech waiting at any item of that second */
  waiting: number;
  dropped: number;
}

/** One row per second that had something handed over or dropped: the pile-ups show as rising `waiting`. */
export function timeline(entries: readonly LogEntry[] = ring): Bucket[] {
  const by = new Map<number, Bucket>();
  for (const e of entries) {
    if (e.kind !== 'announce' && e.kind !== 'drop') continue;
    const second = Math.floor(e.t / 1000);
    const b = by.get(second) ?? { second, items: 0, waiting: 0, dropped: 0 };
    if (e.kind === 'announce') {
      b.items += 1;
      b.waiting = Math.max(b.waiting, e.pacer?.queuedSeconds ?? 0);
    } else b.dropped += (e.detail?.count as number | undefined) ?? 1;
    by.set(second, b);
  }
  return [...by.values()].sort((a, b) => a.second - b.second);
}

/** The worlds named in the log, for the viewer's filter. */
export const worldsOf = (entries: readonly LogEntry[] = ring): string[] => [...new Set(entries.map((e) => e.world).filter((w): w is string => !!w))].sort();
