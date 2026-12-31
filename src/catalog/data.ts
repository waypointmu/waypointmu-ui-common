/**
 * The World Catalog's data: the calls to the site's API (api.ts, set by each client), and how a catalog
 * entry becomes a world.
 * A followed world is an ordinary saved world with one extra field, `catalog`; a world sent to the
 * catalog remembers its entry in `catalogSubmission`.
 */
import { useSyncExternalStore } from 'react';
import { GAME_TYPES } from '../lib/modules';
import type { WorldConfig } from '../api/types';
import { rpc, rows } from './api';

export interface Entry {
  id: string;
  name: string;
  tagline: string;
  description: string;
  host: string;
  port: number;
  tls: boolean;
  tls_port: number | null;
  websocket_url: string;
  encoding: string;
  codebase: string;
  codebase_version: string;
  protocols: string[];
  genres: string[];
  /** One for each genre, in the same order ('' where there is none). */
  subgenres?: string[];
  /** A game with screens of its own, said only with evidence; {} when not. */
  gui?: { kind?: string; evidence?: string };
  intel?: Intel;
  aliases?: string[];
  tags: string[];
  language: string;
  rating: string;
  roleplay: string;
  website: string;
  discord: string;
  registration: string;
  packages: unknown[];
  state: 'pending' | 'listed' | 'rejected' | 'delisted';
  featured: boolean;
  followers: number;
  players_online?: number | null;
  /** Percent of them idle under 30 minutes at that check. */
  active_percent?: number | null;
  /** The usual count around that hour; typical_weekly: around that hour on that weekday. */
  typical_online?: number | null;
  typical_weekly?: boolean;
  average_online?: number | null;
  /** UTC hours, busiest first. */
  busy_hours?: number[];
  /** Every way into the game the catalog knows, TLS first. */
  endpoints?: Endpoint[];
  last_seen_up?: string | null;
  /** Whether the latest status check reached the game. */
  last_check_up?: boolean | null;
  /** A research count and its date, only until a status check has visited the game. */
  seed_online?: number;
  seed_online_at?: string;
  since_year?: number | null;
  version: number;
  review_note?: string;
  /** Only in api.catalog_submissions, for the entry's submitter, owner and the catalog editors. */
  submitter?: string;
  owner?: string | null;
  pending_address?: Partial<Entry> | null;
}

/** What a game is like beyond its genre. Written by strangers or read off websites: shown as text. */
export interface Intel {
  features?: string[];
  pvp?: string;
  application?: string;
  cost?: string;
  newcomers?: string;
  links?: { label: string; url: string }[];
  website_updated?: string;
  /** What the game offers to play it with: a client or package of its own, a web terminal. */
  clients?: { kind: string; url?: string; licence?: string; note?: string }[];
}

export interface QueueItem extends Entry {
  pending_address: Partial<Entry> | null;
  possible_duplicates: { id: string; name: string; state: string }[];
}

/** A row of api.catalog_report_queue: open reports of one kind on one world. */
export interface ReportCount {
  world: string;
  name: string;
  kind: ReportKind;
  reports: number;
  latest: string;
}

export type ReportKind = 'inappropriate' | 'closed' | 'information' | 'broken_link' | 'address' | 'owner' | 'duplicate' | 'other';

export const REPORT_KINDS: readonly (readonly [ReportKind, string])[] = [
  ['inappropriate', 'Inappropriate content'],
  ['closed', 'The game has closed'],
  ['information', 'Wrong information'],
  ['broken_link', 'Broken link'],
  ['address', 'Wrong address or offline'],
  ['owner', 'I run this game: claim or remove it'],
  ['duplicate', 'Duplicate'],
  ['other', 'Something else'],
];

export type Sort = 'relevance' | 'popular' | 'newest' | 'name' | 'activity' | 'measured' | 'active' | 'checked' | 'since';

export interface Filters {
  codebase?: string;
  language?: string;
  /** Omitted: every rating. */
  rating?: 'general' | 'adult';
  roleplay?: string;
  registration?: string;
  genres?: string[];
  /** Within the genre in `genres`. */
  subgenre?: string;
  gui?: boolean;
  protocols?: string[];
  /** Any of these; games whose language is not known are kept. */
  languages?: string[];
  featured?: boolean;
  online_lately?: boolean;
  min_online?: number;
  has_count?: boolean;
}

export interface Page {
  items: Entry[];
  next: string | null;
}

export const PAGE_SIZE = 50;

export function search(q: string, filters: Filters, sort: Sort, after: string | null, limit = PAGE_SIZE): Promise<Page> {
  return rpc<Page>('catalog_search', { q, filters, sort, after, limit });
}

export const getListed = (id: string) => rpc<Entry>('catalog_get', { p_id: id });

/** An entry in any state, for its submitter or a moderator. */
export async function getAny(id: string): Promise<Entry | null> {
  const r = await rows<Entry>('/catalog_submissions?id=eq.' + encodeURIComponent(id));
  return r[0] ?? null;
}

/** The entries an account sent in or owns, newest first, in any state. */
export function mine(account: string): Promise<Entry[]> {
  const u = encodeURIComponent(account);
  return rows<Entry>(`/catalog_submissions?or=(submitter.eq.${u},owner.eq.${u})&order=created_at.desc&limit=200`);
}

/** Whether `account` may edit this entry, as api.catalog_edit decides it (catalog.submit aside). */
export const editableBy = (e: Entry, account: string): boolean =>
  (e.owner ?? e.submitter) === account && (e.state === 'pending' || e.state === 'listed');

/** The fields of a listed entry whose changes wait for a catalog editor. */
export const ADDRESS_FIELDS = ['host', 'port', 'tls', 'tls_port'] as const;

// ---- the catalog's recommended packages. Written by strangers: only a package's name or an
// https link is offered, never a path on this device or another kind of address.

export function packageOffers(e: Pick<Entry, 'packages'>): string[] {
  const out = new Set<string>();
  for (const p of e.packages ?? []) {
    if (typeof p !== 'string') continue;
    const s = p.trim();
    if (s.length > 500 || s.split('/').includes('..')) continue;
    if (/^[a-z0-9][a-z0-9._@-]*(\/[a-z0-9][a-z0-9._@-]*)*$/i.test(s)) out.add(s);
    else if (/^https:\/\//i.test(s) && safeUrl(s)) out.add(safeUrl(s));
  }
  return [...out].slice(0, 50);
}

// ---- codebases and game types

export const CODEBASES = [
  'pennmush', 'tinymux', 'rhostmush', 'cobramush', 'tinymush', 'mux2', 'dikumud', 'circlemud',
  'tbamud', 'rom', 'smaug', 'merc', 'lpmud', 'evennia', 'ranvier', 'other',
] as const;

const CODEBASE_NAMES: Record<string, string> = {
  pennmush: 'PennMUSH', tinymux: 'TinyMUX', rhostmush: 'RhostMUSH', cobramush: 'CobraMUSH', tinymush: 'TinyMUSH',
  mux2: 'MUX2', dikumud: 'DikuMUD', circlemud: 'CircleMUD', tbamud: 'tbaMUD', rom: 'ROM', smaug: 'SMAUG',
  merc: 'Merc', lpmud: 'LPmud', evennia: 'Evennia', ranvier: 'Ranvier', other: 'Other',
};

export const codebaseName = (c: string): string => CODEBASE_NAMES[c] ?? c;

const GAME_TYPE_OF: Record<string, string> = {
  mux2: 'tinymux', dikumud: 'diku', tbamud: 'circlemud', merc: 'rom', ranvier: 'custom', other: '',
};

/** The world editor's game type for a catalog codebase; undefined = detect automatically. */
export function gameTypeOf(codebase: string): string | undefined {
  const t = GAME_TYPE_OF[codebase] ?? codebase;
  return GAME_TYPES.some((g) => g.type === t) ? t : undefined;
}

function codebaseOf(gameType: string | undefined): string {
  if (gameType === 'diku') return 'dikumud';
  return (CODEBASES as readonly string[]).includes(gameType ?? '') ? gameType! : 'other';
}

// ---- entries and worlds

export interface Endpoint {
  kind: 'plain' | 'tls' | 'ws' | 'wss';
  host: string;
  port: number;
  url: string;
  /** When a status bot last got through, and why it did not. */
  last_ok: string | null;
  error: string;
}

const KIND_NAMES: Record<Endpoint['kind'], string> = { tls: 'TLS', plain: 'Plain', wss: 'Secure WebSocket', ws: 'WebSocket' };

export function endpointText(list: Endpoint[] | undefined): string {
  return (list ?? [])
    .map((p) => `${KIND_NAMES[p.kind] ?? p.kind} ${p.url || `${p.host}:${p.port}`}${p.error ? ` (${p.error})` : ''}`)
    .join(' · ');
}

/** The fields the catalog owns in a followed world. TLS is used when the game offers it. */
export function endpointsOf(e: Pick<Entry, 'endpoints'>): { endpoints?: Pick<Endpoint, 'kind' | 'host' | 'port' | 'url'>[]; connect?: 'auto' } {
  // a certificate the bots saw refused is not offered: the engine never falls back past one
  const list = (e.endpoints ?? []).filter((p) => !p.error.startsWith('certificate')).map(({ kind, host, port, url }) => ({ kind, host, port, url }));
  return list.length ? { endpoints: list, connect: 'auto' } : {};
}

/** Whether the bots saw the certificate refused on the game's own TLS port. */
function badCertificate(e: Pick<Entry, 'tls_port' | 'endpoints'>): boolean {
  return (e.endpoints ?? []).some((p) => p.kind === 'tls' && p.port === e.tls_port && p.error.startsWith('certificate'));
}

/** Whether TLS on a port of its own can be offered, beside the plain port. */
export function separateTls(e: Pick<Entry, 'port' | 'tls' | 'tls_port' | 'endpoints'>): boolean {
  return e.tls_port != null && !e.tls && e.tls_port !== e.port && !badCertificate(e);
}

/** A catalog entry's encoding as a world's setting: any name the engine knows ('KOI8-R', 'GBK') stays. */
export function encodingOf(name: string): string {
  const n = (name ?? '').trim();
  if (!n || /^(utf-?8|auto|(us-)?ascii)$/i.test(n)) return 'utf-8';
  return /^(latin-?1|iso[-_ ]?8859-1)$/i.test(n) ? 'latin1' : n;
}

export function connectionOf(e: Entry): Pick<WorldConfig, 'host' | 'port' | 'tls' | 'encoding' | 'gameType'> {
  // a refused certificate is not a way in: the plain port then, where there is one
  const tlsPort = e.tls_port != null && !(badCertificate(e) && !e.tls && e.tls_port !== e.port) ? e.tls_port : null;
  return {
    host: e.host,
    port: tlsPort ?? e.port,
    tls: tlsPort != null || e.tls,
    encoding: encodingOf(e.encoding),
    gameType: gameTypeOf(e.codebase),
  };
}

export const encodingName = (e: WorldConfig['encoding']): string => (e === 'latin1' ? 'Latin-1' : !e || e === 'utf-8' ? 'UTF-8' : e);

export function sameConnection(w: WorldConfig, e: Entry): boolean {
  const c = connectionOf(e);
  return (
    w.host.toLowerCase() === c.host.toLowerCase() &&
    Number(w.port) === c.port &&
    !!w.tls === c.tls &&
    (w.encoding || 'utf-8') === c.encoding &&
    (w.gameType || undefined) === c.gameType
  );
}

/** What a world remembers of the catalog entry it came from. Unfollowed, only the id is used (to report it). */
export interface Link {
  id: string;
  version: number;
  following: boolean;
}

export function linkOf(w: WorldConfig): Link | null {
  const l = (w as { catalog?: unknown }).catalog;
  return l && typeof l === 'object' && typeof (l as Link).id === 'string' ? (l as Link) : null;
}

export function submissionOf(w: WorldConfig): string {
  const s = (w as { catalogSubmission?: unknown }).catalogSubmission;
  return typeof s === 'string' ? s : '';
}

const tfName = (n: string) => n.trim().replace(/[\s%$\\;"'`]/g, '_').toLowerCase();

/** A name no saved world has yet, starting from the catalog's. */
export function freeName(name: string, worlds: readonly WorldConfig[]): string {
  let base = name.replace(/[\x00-\x1f\x7f]/g, ' ').trim().replace(/^\(+/, '') || 'World';
  if (base.toLowerCase() === 'default') base = 'Default world';
  const taken = (n: string) => worlds.some((w) => tfName(w.name) === tfName(n));
  let n = base;
  for (let i = 2; taken(n); i++) n = `${base} ${i}`;
  return n;
}

// ---- activity, as the status checks saw it

/** The latest count of players while it is fresh (30 hours, as on the website), else null. */
export function onlineNow(e: Pick<Entry, 'players_online' | 'last_seen_up'>): number | null {
  if (e.players_online == null || !e.last_seen_up) return null;
  return Date.now() - Date.parse(e.last_seen_up) < 30 * 3600_000 ? e.players_online : null;
}

const players = (n: number): string => `${n} ${n === 1 ? 'player' : 'players'}`;

/** How long ago a count was taken: null while it is still "now" (5 minutes), '' within the past hour. */
const countAge = (seen: string): string | null => {
  const ms = Date.now() - Date.parse(seen);
  return ms < 5 * 60_000 ? null : ms <= 75 * 60_000 ? '' : `${Math.max(1, Math.floor(ms / 3600_000))}h ago`;
};

/** The first part of statusText, for a row of results: the website's words for who was counted and when. */
export function playersText(e: Parameters<typeof statusText>[0]): string {
  const n = onlineNow(e);
  if (n == null) return statusText(e);
  const age = countAge(e.last_seen_up!);
  return `${players(n)} ${age == null ? 'online now' : `seen online ${age || 'in the past hour'}`}`;
}

/** What the card says about players: a fresh count with its age, else whether the last check reached the game. */
export function statusText(e: Pick<Entry, 'players_online' | 'active_percent' | 'typical_online' | 'typical_weekly' | 'average_online' | 'last_seen_up' | 'last_check_up' | 'seed_online' | 'seed_online_at'>): string {
  const n = onlineNow(e);
  if (n != null) {
    const day = e.typical_weekly ? ` on ${new Date(e.last_seen_up!).toLocaleDateString('en-US', { weekday: 'long' })}s` : '';
    return [
      playersText(e),
      n > 0 && e.active_percent != null && `${e.active_percent}% active`,
      e.typical_online != null
        ? `usually ${players(e.typical_online)} at this time${day}`
        : e.average_online != null && `currently average ${players(Math.round(e.average_online))} online`,
    ].filter(Boolean).join(' · ');
  }
  if (!e.last_seen_up)
    return e.seed_online != null ? `${e.seed_online} online at last check (${e.seed_online_at})` : 'Players unknown';
  const seen = Date.parse(e.last_seen_up);
  if (e.last_check_up && Date.now() - seen < 7 * 86400_000) return 'Active · players unknown';
  return `Last seen ${new Date(seen).toLocaleDateString()}`;
}

// ---- languages

/** "en,de" as "English, German". */
export function languageText(codes: string | undefined): string {
  const names = new Intl.DisplayNames(['en'], { type: 'language' });
  return (codes ?? '')
    .split(',')
    .filter(Boolean)
    .map((c) => (/^[a-z]{2,3}$/.test(c) ? (names.of(c) ?? c) : c))
    .join(', ');
}

const LANGUAGE_KEY = 'wpc.language';

/** What a player reads unless they say otherwise: the browser's languages, and English. */
export function ownLanguages(): string[] {
  const mine = (navigator.languages ?? [navigator.language]).map((l) => String(l ?? '').split('-')[0].toLowerCase());
  return [...new Set([...mine.filter((l) => /^[a-z]{2,3}$/.test(l)), 'en'])];
}

/** The remembered choice: '' is their own languages, 'all', or one code. */
export function languageChoice(): string {
  try {
    return localStorage.getItem(LANGUAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function keepLanguageChoice(v: string): void {
  try {
    localStorage.setItem(LANGUAGE_KEY, v);
  } catch {
    // private windows: it is only not remembered
  }
}

// ---- protocols and enhancements, as a game offered them when a client connected

export const ENHANCEMENTS: readonly (readonly [string, string])[] = [
  ['gmcp', 'GMCP'], ['mssp', 'MSSP'], ['msdp', 'MSDP'], ['mccp', 'MCCP'], ['mxp', 'MXP'], ['msp', 'MSP'], ['tls', 'TLS'],
  ['pueblo', 'Pueblo'], ['atcp', 'ATCP'], ['charset', 'CHARSET'],
];
// colour and character sets are only what a game says about itself over MSSP, so their absence means nothing
const SELF_REPORTED = ['utf-8', 'ansi256', 'xterm256', 'truecolor'];

export function enhancements(e: Pick<Entry, 'protocols' | 'tls' | 'tls_port' | 'endpoints'>): string[] {
  const has = new Set((e.protocols ?? []).map((p) => p.toLowerCase()));
  if (e.tls || e.tls_port) has.add('tls');
  for (const k of SELF_REPORTED) has.delete(k);
  const known = ENHANCEMENTS.filter(([k]) => has.delete(k)).map(([, label]) => label);
  const socket = e.endpoints?.some((p) => p.kind === 'ws' || p.kind === 'wss') ? ['WebSocket'] : [];
  return [...known, ...[...has].map((p) => p.toUpperCase()), ...socket];
}

export const NONE_OFFERED = 'none offered at connect';

/** "5.12.1" beside RhostMUSH; a server the catalog has no name for is called by what it said. */
export function codebaseText(e: Pick<Entry, 'codebase' | 'codebase_version'>): string {
  const name = codebaseName(e.codebase);
  const version = (e.codebase_version ?? '').trim();
  if (!version) return name;
  if (e.codebase === 'other' || version.toLowerCase().startsWith(name.toLowerCase())) return version;
  return `${name} ${version}`;
}

/** What api.catalog_facets counts: every value the filters can take. */
export type Facets = { total?: number } & Partial<
  Record<'protocols' | 'codebase' | 'genres' | 'subgenres' | 'language' | 'rating' | 'audience' | 'gui' | 'roleplay' | 'registration', Record<string, number>>
>;

/** The database's sub-genres (core.subgenres_of). */
export const SUBGENRES: Record<string, readonly string[]> = {
  'Science Fiction': ['Star Trek', 'Star Wars', 'Cyberpunk', 'Space', 'Original', 'Other'],
  Fantasy: ['Tolkien', 'Dragonlance', 'Forgotten Realms', 'Wheel of Time', 'Pern', 'Original', 'Other'],
  Horror: ['World of Darkness', 'Buffy', 'Lovecraft', 'Original', 'Other'],
  Anime: ['Dragon Ball', 'Naruto', 'Original', 'Other'],
  Superhero: ['Marvel', 'DC', 'Original', 'Other'],
};

export const GUI_KINDS = ['gmcp+', 'mudlet package', 'web client', 'other'] as const;

export const ADULT = 'Adult 18+';
export const GENERAL_NOTE = 'Not marked adult; content not reviewed';
export const isAdult = (e: Pick<Entry, 'rating'>): boolean => e.rating === '18+';

/** api.catalog_activity: the last checks of one game. */
export interface Activity {
  status_checks: boolean;
  summary?: { checks: number; uptime: number; average_online: number | null; peak_online: number | null; active_share: number | null } | null;
  unique_players_30d?: number;
  collecting?: boolean;
  by_hour?: { weekday: number }[];
  /** how many days the figures cover */
  days?: number;
  /** the busiest hours (UTC) and weekday (0 = Sunday); null until there is enough to say */
  busy?: { from: number | null; to: number | null; weekday: number | null } | null;
}

/** When the game is busiest, in the reader's own time. */
function busyFacts(busy: Activity['busy'], now = new Date()): [string, string][] {
  if (!busy) return [];
  const at = (hour: number, weekday?: number) => {
    const ahead = weekday === undefined ? 0 : (weekday - now.getUTCDay() + 7) % 7;
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + ahead, hour));
  };
  const clock = (h: number) => at(h).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const zone = (h: number) => new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(at(h)).find((p) => p.type === 'timeZoneName')?.value;
  const facts: [string, string][] = [
    busy.from == null || busy.to == null
      ? ['Usually busiest', 'About the same all day']
      : [`Usually busiest (your time${zone(busy.from) ? `, ${zone(busy.from)}` : ''})`, `${clock(busy.from)} to ${clock(busy.to)}`],
  ];
  if (busy.weekday != null) {
    const middle = busy.from == null ? 12 : (busy.from + 1) % 24;
    facts.push(['Busiest day', at(middle, busy.weekday).toLocaleDateString([], { weekday: 'long' })]);
  }
  return facts;
}

/** The website's labels and its rule for when there is enough to say (data/labels.mjs activityRows). */
export function activityFacts(a: Activity | null): [string, string][] {
  const s = a?.summary;
  if (a?.collecting || (s && (s.checks < 10 || (a?.by_hour != null && new Set(a.by_hour.map((h) => h.weekday)).size < 3)))) {
    return [['Activity figures', 'Still collecting']];
  }
  if (!s) return [];
  const percent = (v: number) => `${Math.round(v * 100)}%`;
  return [
    ['Uptime', `${percent(s.uptime)}${!a?.days ? '' : a.days >= 30 ? ' over the last 30 days' : a.days === 1 ? ' over the last day' : ` over the last ${a.days} days`}`],
    ['Average online', s.average_online == null ? '' : String(s.average_online)],
    ['Peak online', s.peak_online == null ? '' : String(s.peak_online)],
    ['Share of players active (idle under 30 minutes)', s.active_share == null ? '' : percent(s.active_share)],
    ['Different players, 30 days', a?.unique_players_30d ? String(a.unique_players_30d) : ''],
    ...busyFacts(a?.busy),
  ];
}

/** The busiest hours in the reader's own time. */
export function busyText(e: Pick<Entry, 'busy_hours'>): string {
  const hours = (e.busy_hours ?? []).map((h) => {
    const d = new Date();
    d.setUTCHours(h, 0, 0, 0);
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  });
  return hours.length ? `Busiest around ${hours.join(', ')} your time` : '';
}

// ---- links out. Catalog text is written by strangers: only plain http(s) addresses become links.

export function safeUrl(s: string | undefined): string {
  if (!s) return '';
  try {
    const u = new URL(s);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password ? u.href : '';
  } catch {
    return '';
  }
}

// ---- the form for catalog fields (submitting, and a moderator's editing)

export interface FormValues {
  name: string;
  host: string;
  port: string;
  tls: boolean;
  tls_port: string;
  encoding: string;
  codebase: string;
  tagline: string;
  description: string;
  genres: string;
  tags: string;
  language: string;
  rating: string;
  roleplay: string;
  registration: string;
  website: string;
  discord: string;
  protocols: string;
  packages: string;
}

const list = (s: string) => [...new Set(s.split(',').map((x) => x.trim()).filter(Boolean))];

export function formOfEntry(e: Entry): FormValues {
  return {
    name: e.name, host: e.host, port: String(e.port), tls: e.tls, tls_port: e.tls_port == null ? '' : String(e.tls_port),
    encoding: e.encoding, codebase: e.codebase, tagline: e.tagline, description: e.description,
    genres: e.genres.join(', '), tags: e.tags.join(', '), language: e.language, rating: e.rating,
    roleplay: e.roleplay, registration: e.registration, website: e.website, discord: e.discord,
    protocols: e.protocols.join(', '),
    packages: (e.packages ?? []).map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(', '),
  };
}

/** A new submission starts from the world's own fields. Never its login. */
export function formOfWorld(w: WorldConfig): FormValues {
  return {
    name: w.name, host: w.host, port: String(w.port), tls: !!w.tls, tls_port: '',
    encoding: w.encoding || 'utf-8', codebase: codebaseOf(w.gameType),
    tagline: '', description: '', genres: '', tags: '', language: '', rating: '', roleplay: '',
    registration: '', website: '', discord: '', protocols: '', packages: '',
  };
}

/** The form for suggesting a world that is not saved anywhere. */
export function blankForm(): FormValues {
  return {
    name: '', host: '', port: '', tls: false, tls_port: '', encoding: 'utf-8', codebase: 'other',
    tagline: '', description: '', genres: '', tags: '', language: '', rating: '', roleplay: '',
    registration: '', website: '', discord: '', protocols: '', packages: '',
  };
}

export function entryOfForm(f: FormValues): Record<string, unknown> {
  return {
    name: f.name.trim(), host: f.host.trim().toLowerCase(), port: Number(f.port), tls: f.tls,
    tls_port: f.tls_port.trim() ? Number(f.tls_port) : null,
    encoding: f.encoding.trim(), codebase: f.codebase, tagline: f.tagline.trim(), description: f.description.trim(),
    genres: list(f.genres), tags: list(f.tags), language: f.language.trim(), rating: f.rating.trim(),
    roleplay: f.roleplay.trim(), registration: f.registration.trim(), website: f.website.trim(),
    discord: f.discord.trim(), protocols: list(f.protocols), packages: list(f.packages),
  };
}

export function checkForm(f: FormValues): string {
  if (!f.name.trim()) return 'Give the world a name.';
  const host = f.host.trim();
  if (!host || /[\s/@]/.test(host)) return 'Give the host name only.';
  const port = (s: string) => /^\d+$/.test(s.trim()) && Number(s) >= 1 && Number(s) <= 65535;
  if (!port(f.port)) return 'The port is a number from 1 to 65535.';
  if (f.tls_port.trim() && !port(f.tls_port)) return 'The TLS port is a number from 1 to 65535.';
  if (f.website.trim() && !/^https?:\/\//i.test(f.website.trim())) return 'The website starts with https:// or http://.';
  if (f.discord.trim() && !/^https:\/\//i.test(f.discord.trim())) return 'The Discord link starts with https://.';
  return '';
}

/** Only the fields the moderator changed, so a save does not undo someone else's edit. */
export function patchOf(before: FormValues, after: FormValues): Record<string, unknown> {
  const a = entryOfForm(before);
  const b = entryOfForm(after);
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(b)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = b[k];
  return out;
}

// ---- which catalog screen is up, and what the list knows

export type Screen =
  | { view: 'browse'; sort?: Sort; featured?: boolean; id?: string }
  | { view: 'submissions' }
  | { view: 'reports' }
  | { view: 'submit'; world?: WorldConfig }
  | { view: 'addworld' }
  | { view: 'mine'; id?: string }
  | { view: 'report'; id: string; name: string };

interface State {
  screen: Screen | null;
  /** Followed entries whose connection changed in the catalog, waiting for the player's answer. */
  changed: Record<string, Entry>;
  /** Followed entries that are no longer listed. */
  gone: Record<string, true>;
  /** Bumped when the lists in the World Catalog group should be read again. */
  rev: number;
}

let state: State = { screen: null, changed: {}, gone: {}, rev: 0 };
const listeners = new Set<() => void>();

function set(patch: Partial<State>): void {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

export function useCatalog(): State {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => state,
  );
}

export const show = (screen: Screen | null): void => set({ screen });
export const refreshLists = (): void => set({ rev: state.rev + 1 });

export function settle(id: string): void {
  const changed = { ...state.changed };
  delete changed[id];
  set({ changed });
}

/**
 * Asks the catalog what changed about the followed worlds. A change to anything but the connection
 * is taken quietly; a new address waits until the player says yes.
 */
export async function checkFollowed(
  worlds: readonly WorldConfig[],
  update: (id: string, patch: Partial<WorldConfig>) => Promise<void>,
): Promise<void> {
  const followed = worlds.flatMap((w) => {
    const l = linkOf(w);
    return l?.following ? [{ w, l }] : [];
  });
  if (!followed.length) return;
  const changed: Record<string, Entry> = {};
  const gone: Record<string, true> = {};
  for (let i = 0; i < followed.length; i += 1000) {
    const part = followed.slice(i, i + 1000);
    const out = await rpc<(Entry | { id: string; state: 'gone' })[]>('catalog_changes', {
      ids: part.map((x) => x.l.id),
      versions: part.map((x) => Number(x.l.version) || 0),
    });
    for (const e of out) {
      if ((e as { state: string }).state === 'gone') {
        gone[e.id] = true;
        continue;
      }
      const entry = e as Entry;
      for (const { w, l } of part) {
        if (l.id !== entry.id) continue;
        if (sameConnection(w, entry)) await update(w.id, { catalog: { ...l, version: entry.version } } as Partial<WorldConfig>);
        else changed[entry.id] = entry;
      }
    }
  }
  set({ changed, gone });
}
