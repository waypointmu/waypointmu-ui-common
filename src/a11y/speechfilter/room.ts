/**
 * T2-3 room summary: a room look (a divider or name with the room id, a title, a description, an area banner, a "Contents"
 * section of indented entries, an "Exits" section of exit lines) is spoken as a few short sentences instead of 30 lines.
 * The lines themselves are not changed: the review pane has the whole block, "Read the room in full" speaks it.
 *
 * Pure. The detector works on held lines (blocks.ts / stream.ts); anything it cannot parse is released as it came (Tier 0 only).
 * Wording of the section headers, the start of a block, and the sentence layout are options (docs/speech-filter.md, "Room summary").
 */
import type { Decision, Item } from './blocks';
import type { LineResult } from './line';

export type RoomDetail = 'brief' | 'normal' | 'detailed';
export const ROOM_DETAILS: readonly RoomDetail[] = ['brief', 'normal', 'detailed'];

export interface RoomOptions {
  /** brief: name, people, object count, exit codes. normal: also object and exit names. detailed: also destinations, area, whole description. */
  detail?: RoomDetail;
  /** sentences of the description that are read (0 = none); more is "description continues, review to read" */
  descriptionSentences?: number;
  /** people named before "and N more" */
  maxPeople?: number;
  /** objects named before "and N more" (normal and detailed; brief only counts) */
  maxObjects?: number;
  /** section header words for the contents, comma separated */
  contentsWords?: string;
  /** section header words for the exits, comma separated */
  exitsWords?: string;
  /** the sentence layout: {name} {area} {description} {here} {exits} */
  template?: string;
  /** extra regular expressions (one per row) for the line that starts a room block */
  startPatterns?: string;
  /** how long a recognised room block may be held while its lines arrive, in ms */
  holdMs?: number;
}

export const ROOM_DEFAULTS = {
  detail: 'brief' as RoomDetail,
  descriptionSentences: 1,
  maxPeople: 3,
  maxObjects: 3,
  contentsWords: 'Room Contents, Contents, You see, You can see, Things here, Also here',
  exitsWords: 'Possible Routes, Obvious Exits, Exits, Routes, Paths, Ways out',
  template: '{name} {area} {description} {here} {exits}',
  startPatterns: '',
  holdMs: 700,
};

export const ROOM_TEMPLATE_FIELDS = ['name', 'area', 'description', 'here', 'exits'] as const;
export const ROOM_TEMPLATE_MAX = 200;

/** null when the layout is usable, otherwise why not (said next to the field). */
export function validateRoomTemplate(t: string): string | null {
  const s = t.trim();
  if (s === '') return 'The layout cannot be empty.';
  if (s.length > ROOM_TEMPLATE_MAX) return `The layout is longer than ${ROOM_TEMPLATE_MAX} characters.`;
  const re = /\{([^}]*)\}/g;
  for (let m = re.exec(s); m; m = re.exec(s)) if (!(ROOM_TEMPLATE_FIELDS as readonly string[]).includes(m[1])) return `Unknown field {${m[1]}}. Use ${ROOM_TEMPLATE_FIELDS.map((f) => `{${f}}`).join(', ')}.`;
  if (/[{}]/.test(s.replace(/\{[a-z]+\}/g, ''))) return 'A brace is not part of a field.';
  return null;
}

export interface RoomConfig {
  on: boolean;
  detail: RoomDetail;
  descriptionSentences: number;
  maxPeople: number;
  maxObjects: number;
  contents: string[];
  exits: string[];
  template: string;
  start: RegExp[];
  holdMs: number;
  /** most lines of one room block */
  maxLines: number;
}

const words = (s: string): string[] =>
  s
    .split(/[\n,]/)
    .map((x) => x.trim().toLowerCase().replace(/:$/, ''))
    .filter((x) => x !== '');

const int = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d);

export function resolveRoom(on: boolean, o: RoomOptions = {}): RoomConfig {
  const start: RegExp[] = [];
  for (const row of (o.startPatterns ?? '').split('\n').slice(0, 20)) {
    const t = row.trim();
    if (!t || t.length > 200) continue;
    try {
      start.push(new RegExp(t, 'i'));
    } catch {
      /* a pattern that is not an expression is skipped */
    }
  }
  const cw = words(o.contentsWords ?? ROOM_DEFAULTS.contentsWords);
  const ew = words(o.exitsWords ?? ROOM_DEFAULTS.exitsWords);
  return {
    on,
    detail: ROOM_DETAILS.includes(o.detail as RoomDetail) ? (o.detail as RoomDetail) : ROOM_DEFAULTS.detail,
    descriptionSentences: int(o.descriptionSentences, 0, 20, ROOM_DEFAULTS.descriptionSentences),
    maxPeople: int(o.maxPeople, 1, 50, ROOM_DEFAULTS.maxPeople),
    maxObjects: int(o.maxObjects, 0, 100, ROOM_DEFAULTS.maxObjects),
    contents: cw.length ? cw : words(ROOM_DEFAULTS.contentsWords),
    exits: ew.length ? ew : words(ROOM_DEFAULTS.exitsWords),
    template: validateRoomTemplate(o.template ?? ROOM_DEFAULTS.template) === null ? (o.template ?? ROOM_DEFAULTS.template).trim() : ROOM_DEFAULTS.template,
    start,
    holdMs: int(o.holdMs, 100, 5000, ROOM_DEFAULTS.holdMs),
    maxLines: 80,
  };
}

// ---------------------------------------------------------------- reading the lines

const DBREF = /\(?#\d+[A-Za-z]*\)?/;
const DBREF_ONLY = /^\(?#\d+[A-Za-z]*\)?$/;
const TRAILING_DBREF = /\s*\(#\d+[A-Za-z]*\)\s*$/;
const BANNER = /^\s*[-=_*~<>#+.\u2500-\u257f\s]{2,}\s*(.*?)\s*[-=_*~<>#+.\u2500-\u257f\s]{2,}$/u;
const DECOR_ONLY = /^[\s\-=_*~#<>()[\]{}|.:+^\u2500-\u257f]*$/u;

/** The text between the decoration at both ends of a banner line, or null when the line is not a banner. */
export function bannerInner(line: string): string | null {
  const t = line.trim();
  if (t.length < 5) return null;
  const m = BANNER.exec(t);
  if (!m) return null;
  const lead = /^[-=_*~<>#+.\u2500-\u257f\s]*/u.exec(t)?.[0] ?? '';
  const trail = /[-=_*~<>#+.\u2500-\u257f\s]*$/u.exec(t)?.[0] ?? '';
  if (lead.replace(/\s/g, '').length < 2 || trail.replace(/\s/g, '').length < 2) return null;
  return m[1].trim();
}

type Header = { kind: 'contents' | 'exits'; rest: string };

function headerOf(line: string, cfg: RoomConfig): Header | null {
  const t = line.trim().replace(/^[[<(]\s*/, '');
  const m = /^([A-Za-z][A-Za-z' ]{1,24}?)\s*(?::|\]|>|\)|$)\s*(.*)$/.exec(t);
  if (!m) return null;
  const w = m[1].trim().toLowerCase();
  const rest = m[2].replace(/[\]>)]\s*$/, '').trim();
  if (cfg.contents.includes(w) && (t.includes(':') || rest === '')) return { kind: 'contents', rest };
  if (cfg.exits.includes(w) && (t.includes(':') || rest === '')) return { kind: 'exits', rest };
  return null;
}

const EXIT_CODE_FIRST = /^\s*[<[(]([^>\])\s]{1,10})[>\])]\s+(.+)$/;
const EXIT_CODE_LAST = /^\s*(.+?)\s+<([^>]{1,10})>\s*(.*)$/;
const EXIT_PLAIN = /^\s*([A-Za-z]{1,8})\s+[-\u2013]\s+(.+)$/;
const DASH = /\s+[-\u2013>]+\s+/;

export interface RoomExit {
  code: string;
  name: string;
  dest: string;
}

/** One exit line, or null when the line does not look like one. */
export function parseExit(line: string): RoomExit | null {
  const t = line.trim();
  if (t === '') return null;
  let m = EXIT_CODE_FIRST.exec(t);
  if (m) {
    const i = m[2].search(DASH);
    const name = (i < 0 ? m[2] : m[2].slice(0, i)).trim();
    const dest = i < 0 ? '' : m[2].slice(i).replace(/^\s*[-\u2013>]+\s*/, '').trim();
    return { code: m[1], name, dest };
  }
  m = EXIT_CODE_LAST.exec(t);
  if (m) return { code: m[2], name: m[1].trim(), dest: m[3].replace(/^[-\u2013>\s]+/, '').trim() };
  m = EXIT_PLAIN.exec(t);
  if (m) return { code: m[1], name: m[2].trim(), dest: '' };
  if (/\S {2,}\S/.test(t)) {
    const parts = t.split(/ {2,}/);
    return { code: '', name: parts[0].trim(), dest: parts.slice(1).join(' ').replace(/^[-\u2013>\s]+/, '').trim() };
  }
  return null;
}

interface Scan {
  contentsAt: number;
  exitsAt: number;
  /** the block cannot take more lines */
  closed: boolean;
  exitLines: number;
}

function scan(lines: readonly string[], cfg: RoomConfig): Scan {
  const s: Scan = { contentsAt: -1, exitsAt: -1, closed: false, exitLines: 0 };
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (s.exitsAt < 0) {
      const h = headerOf(t, cfg);
      if (h?.kind === 'contents' && s.contentsAt < 0) s.contentsAt = i;
      else if (h?.kind === 'exits') {
        s.exitsAt = i;
        if (h.rest !== '') s.closed = true; // "Exits: n, e" is the whole section
      }
    } else if (i > s.exitsAt) {
      if (t === '') {
        if (s.exitLines > 0) s.closed = true;
      } else if (parseExit(t)) s.exitLines++;
      else if (!DECOR_ONLY.test(t)) s.closed = true;
    }
    if (s.closed) break;
  }
  return s;
}

// ---------------------------------------------------------------- the detector

/** 'confirmed': a line that only a room look starts with (a divider with a room id, a name with an id). 'tentative': a titled banner. */
export function roomStart(r: LineResult, cfg: RoomConfig): 'confirmed' | 'tentative' | null {
  const t = r.plain.trim();
  if (t === '' || t.length > 160) return null;
  for (const re of cfg.start) if (re.test(t)) return 'confirmed';
  const inner = bannerInner(t);
  if (inner !== null) {
    if (DBREF_ONLY.test(inner)) return 'confirmed';
    if (DBREF.test(inner) && /[A-Za-z]/.test(inner.replace(DBREF, ''))) return 'confirmed';
    if (/[A-Za-z]/.test(inner) && t.length <= 80) return 'tentative';
    return null;
  }
  if (/^\S.{0,78}?\(#\d+[A-Za-z]*\)\s*$/.test(t) && /[A-Za-z]/.test(t.replace(DBREF, ''))) return 'confirmed';
  return null;
}

/** Has the block shown a section header (so that it is surely a room and may be held longer)? */
export function roomConfirmed(items: readonly Item[], cfg: RoomConfig): boolean {
  const first = items[0] ? roomStart(items[0].r, cfg) : null;
  if (first === 'confirmed') return true;
  const s = scan(items.map((i) => i.r.plain), cfg);
  return s.contentsAt >= 0 || s.exitsAt >= 0;
}

export function roomAccepts(items: readonly Item[], r: LineResult, cfg: RoomConfig): boolean {
  if (items.length >= cfg.maxLines) return false;
  const lines = items.map((i) => i.r.plain);
  const s = scan(lines, cfg);
  if (s.closed) return false;
  const t = r.plain.trim();
  if (s.exitsAt >= 0) {
    if (t === '') return true;
    return !!parseExit(t) || DECOR_ONLY.test(t);
  }
  if (s.contentsAt < 0 && items.length >= 24) return false; // no section by now: it is not a room look
  return true;
}

// ---------------------------------------------------------------- the summary

const OBJECT_FLAGS = new Set(['unmanned', 'manned', 'locked', 'open', 'closed', 'broken', 'empty', 'dark', 'lit']);
const FLAG_WORDS: Record<string, string> = { ooc: 'out of character', afk: 'away', dnd: 'do not disturb', ic: 'in character' };

const flagWord = (f: string): string => {
  const k = f.trim().toLowerCase();
  return FLAG_WORDS[k] ?? k;
};

export interface Entry {
  name: string;
  flags: string[];
  person: boolean;
}

/** "Eliza (OOC) (Asleep)" to name and flags. */
export function parseEntry(line: string): Entry {
  const t = line.trim();
  const m = /^(.*?)((?:\s*[([][^()[\]]{1,20}[)\]])+)\s*$/.exec(t);
  if (!m || m[1].trim() === '') return { name: t, flags: [], person: false };
  const flags = [...m[2].matchAll(/[([]([^()[\]]{1,20})[)\]]/g)].map((x) => x[1].trim()).filter((x) => x !== '');
  return { name: m[1].trim(), flags, person: flags.some((f) => !OBJECT_FLAGS.has(f.toLowerCase())) };
}

const sentences = (s: string): string[] => s.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter((x) => x !== '');
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const end = (s: string): string => (/[.!?]$/.test(s) ? s : `${s}.`);

/** Short codes are letters said one by one ("AN" is "A N"), longer ones as they are. */
export const spellCode = (c: string): string => (/^[A-Z]{2,3}$/.test(c) ? c.split('').join(' ') : c);

export interface RoomFacts {
  name: string;
  area: string;
  description: string;
  people: Entry[];
  objects: Entry[];
  exits: RoomExit[];
  /** an unparseable block has neither contents nor exits */
  ok: boolean;
}

export function parseRoom(lines: readonly string[], cfg: RoomConfig): RoomFacts {
  const s = scan(lines, cfg);
  const head = lines.slice(0, s.contentsAt >= 0 ? s.contentsAt : s.exitsAt >= 0 ? s.exitsAt : lines.length);
  let name = '';
  let area = '';
  const desc: string[] = [];
  head.forEach((raw, i) => {
    const t = raw.trim();
    if (t === '' || DECOR_ONLY.test(t)) return;
    const inner = bannerInner(t);
    if (inner !== null) {
      const clean = inner.replace(DBREF, '').trim();
      if (clean === '') return;
      if (i === 0 && !name) name = clean;
      else if (!area) area = clean;
      return;
    }
    if (!name) name = t.replace(TRAILING_DBREF, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.!?)']+$/gu, '').trim();
    else desc.push(t);
  });
  const entries: Entry[] = [];
  if (s.contentsAt >= 0) {
    const stop = s.exitsAt >= 0 ? s.exitsAt : lines.length;
    const h = headerOf(lines[s.contentsAt], cfg);
    const raw: string[] = [];
    if (h?.rest) raw.push(...h.rest.split(/\s*,\s*|\s+and\s+/).filter((x) => x.trim() !== ''));
    for (let i = s.contentsAt + 1; i < stop; i++) {
      const t = lines[i].trim();
      if (t !== '' && !DECOR_ONLY.test(t)) raw.push(t);
    }
    for (const x of raw) entries.push(parseEntry(x));
  }
  const exits: RoomExit[] = [];
  if (s.exitsAt >= 0) {
    const h = headerOf(lines[s.exitsAt], cfg);
    if (h?.rest) for (const x of h.rest.split(/\s*,\s*|\s+and\s+/)) if (x.trim()) exits.push({ code: '', name: x.trim().replace(/\.$/, ''), dest: '' });
    for (let i = s.exitsAt + 1; i < lines.length; i++) {
      const e = parseExit(lines[i]);
      if (e) exits.push(e);
    }
  }
  return {
    name,
    area,
    description: desc.join(' '),
    people: entries.filter((e) => e.person),
    objects: entries.filter((e) => !e.person),
    exits,
    ok: s.contentsAt >= 0 || s.exitsAt >= 0,
  };
}

function hereText(f: RoomFacts, cfg: RoomConfig): string {
  const parts: string[] = [];
  if (f.people.length > 0) {
    const flagsOf = f.people.map((p) => p.flags.map((x) => flagWord(x)));
    let common: string[] = [];
    if (f.people.length >= 2) common = flagsOf[0].filter((w) => flagsOf.every((fl) => fl.includes(w)));
    const shown = f.people.slice(0, cfg.maxPeople);
    const segs = shown.map((p, i) => [p.name, ...flagsOf[i].filter((w) => !common.includes(w))].join(', '));
    const more = f.people.length - shown.length;
    let s = segs.join(segs.some((x) => x.includes(',')) ? '; ' : ', ');
    if (more > 0) s += ` and ${more} more`;
    if (common.length > 0) s += `; all ${common.join(', ')}`;
    parts.push(s);
  }
  if (f.objects.length > 0) {
    const n = f.objects.length;
    if (cfg.detail === 'brief' && n > 2) parts.push(plural(n, 'object'));
    else {
      const cap = cfg.detail === 'brief' ? 2 : cfg.detail === 'detailed' ? Math.max(cfg.maxObjects, 12) : cfg.maxObjects;
      const shown = f.objects.slice(0, cap);
      let s = shown.map((o) => [o.name, ...o.flags.map(flagWord)].join(', ')).join(shown.some((o) => o.flags.length) ? '; ' : ', ');
      if (n > shown.length) s += `${shown.length ? ' and ' : ''}${n - shown.length} more${shown.length ? '' : n === 1 ? ' object' : ' objects'}`;
      parts.push(s);
    }
  }
  return parts.length ? end(`Here: ${parts.join('; ')}`) : '';
}

function exitsText(f: RoomFacts, cfg: RoomConfig): string {
  const n = f.exits.length;
  if (n === 0) return '';
  const cap = cfg.detail === 'brief' ? 8 : 12;
  const shown = f.exits.slice(0, cap);
  const one = (e: RoomExit): string => {
    if (cfg.detail === 'brief') return e.code ? spellCode(e.code) : e.name;
    const base = e.code ? `${e.name}, ${spellCode(e.code)}` : e.name;
    return cfg.detail === 'detailed' && e.dest && e.dest !== e.name ? `${base}, to ${e.dest}` : base;
  };
  const texts = shown.map(one);
  let s = texts.join(texts.some((x) => x.includes(',')) ? '; ' : ', ');
  if (n > shown.length) s += ` and ${n - shown.length} more`;
  return end(`Exits, ${n}: ${s}`);
}

function descriptionText(f: RoomFacts, cfg: RoomConfig): string {
  if (!f.description) return '';
  const all = sentences(f.description);
  const k = cfg.detail === 'detailed' ? all.length : cfg.descriptionSentences;
  if (k <= 0) return all.length ? 'Description, review to read.' : '';
  if (all.length <= k) return end(all.join(' '));
  return `${end(all.slice(0, k).join(' '))} More description in review.`;
}

/** The spoken summary of a parsed room, or null when there is nothing to say. */
export function roomSpeech(f: RoomFacts, cfg: RoomConfig): string | null {
  const fill: Record<string, string> = {
    name: f.name ? end(f.name) : '',
    area: cfg.detail === 'detailed' && f.area ? end(`Area: ${f.area}`) : '',
    description: descriptionText(f, cfg),
    here: hereText(f, cfg),
    exits: exitsText(f, cfg),
  };
  const out = cfg.template.replace(/\{([a-z]+)\}/g, (_m, k: string) => fill[k] ?? '').replace(/\s+/g, ' ').replace(/\s+([.,;])/g, '$1').replace(/^[.\s]+/, '').trim();
  return out === '' ? null : out;
}

/** One decision per held line (the first carries the summary), or null when the lines are not a room look. */
export function resolveRoomBlock(items: readonly Item[], cfg: RoomConfig): Decision[] | null {
  const lines = items.map((i) => i.r.plain);
  const f = parseRoom(lines, cfg);
  if (!f.ok || (f.people.length + f.objects.length + f.exits.length === 0 && !f.description)) return null;
  const sp = roomSpeech(f, cfg);
  if (sp === null) return null;
  const full = items.map((i) => i.r.review).filter((x) => x.trim() !== '' && x !== '[divider]').join('\n');
  return items.map((it, index): Decision => ({
    speech: index === 0 ? sp : null,
    ...(index === 0 ? { full } : {}),
    block: { kind: 'room', index, size: items.length },
    steps: [{ rule: 'T2-3', before: it.r.raw, after: index === 0 ? sp : '' }],
    exclusive: true,
  }));
}
