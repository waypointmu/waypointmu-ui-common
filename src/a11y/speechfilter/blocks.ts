/** Multi-line detectors: tables (T1-1, T1-2), numbered lists (T1-5), ASCII maps and art (T2-2). They work on held lines. */
import { counts } from './chars';
import type { Resolved } from './options';
import { ORD, ordinaryCount } from './line';
import type { LineResult } from './line';
import { artNameOf } from './artname';
import { artFontsLoaded, requestArtFonts } from './artfonts';
import { decodeBlock } from './figlet';
import type { Step } from './tier0';
import type { BlockKind } from './types';
import { roomAccepts, roomStart } from './room';
import type { DeclaredTable } from './table';
import { parseTable, tableAccepts, tableReview, tableSpeech, tableStartTitle } from './table';

export type PendingKind = 'table' | 'art' | 'numbered' | 'room' | 'dtable';

export interface Item {
  seq: number;
  r: LineResult;
}

/** What a block decided for one of its lines. */
export interface Decision {
  speech: string | null;
  review?: string;
  block: { kind: BlockKind; index: number; size: number };
  steps: (Step & { reason?: string })[];
  /** the whole block as clean text, on the first line (a room look) */
  full?: string;
  /** the steps replace the line's own steps (the line is just a part of the block) */
  exclusive?: boolean;
  /** a declared table, on its first line */
  table?: { data: DeclaredTable; head: string };
}

const NUM_AT_START = /^\s*(?:\[\d{1,4}\]|\(\d{1,4}\)|\d{1,4}[.):])\s+(\S.*)$/;

export function startKind(r: LineResult, cfg: Resolved): PendingKind | null {
  if (r.touched) return null;
  if (cfg.tier1.declaredTables && tableStartTitle(r.plain) !== null) return 'dtable';
  if (cfg.room.on && roomStart(r, cfg.room)) return 'room';
  if (cfg.map.on && r.art) return 'art';
  if (cfg.tier1.numberedLists && r.num !== null) return 'numbered';
  if (cfg.tier1.tables && r.cells) return 'table';
  return null;
}

export function accepts(kind: PendingKind, items: readonly Item[], r: LineResult, cfg?: Resolved): boolean {
  if (r.touched) return false;
  switch (kind) {
    case 'dtable':
      return tableAccepts(items.map((i) => i.r.plain), r.plain);
    case 'room':
      return !!cfg && roomAccepts(items, r, cfg.room);
    case 'art': {
      if (r.art) return true;
      // a blank line inside the lettering (some fonts have blank rows) belongs to it; two in a row end it
      if (r.silent !== 'blank') return false;
      const n = items.length;
      return n > 0 && !(items[n - 1].r.silent === 'blank' && n > 1 && items[n - 2].r.silent === 'blank');
    }
    case 'numbered': {
      const last = items[items.length - 1].r.num;
      return r.num !== null && last !== null && r.num === last + 1;
    }
    case 'table':
      return r.cells !== null || r.sep;
  }
}

// ---------------------------------------------------------------- table

function positions(plain: string, cells: readonly string[]): { start: number[]; end: number[] } {
  const start: number[] = [];
  const end: number[] = [];
  let from = 0;
  const t = plain;
  for (const c of cells) {
    const i = t.indexOf(c, from);
    const s = i < 0 ? from : i;
    start.push(s);
    end.push(s + c.length);
    from = s + c.length;
  }
  return { start, end };
}

function aligned(rows: readonly Item[]): boolean {
  const pos = rows.map((x) => positions(x.r.plain, x.r.cells ?? []));
  const n = pos[0].start.length;
  let good = 0;
  for (let c = 1; c < n; c++) {
    const spread = (a: number[]): number => Math.max(...a) - Math.min(...a);
    if (spread(pos.map((p) => p.start[c])) <= 1 || spread(pos.map((p) => p.end[c])) <= 1) good++;
  }
  return n > 1 && good >= Math.ceil((n - 1) / 2);
}

const hasDigit = (s: string): boolean => /\d/.test(s);

/** Split held lines into runs of rows with the same cell count; separators stay with the run they follow. */
function segments(items: readonly Item[]): Item[][] {
  const segs: Item[][] = [];
  let cur: Item[] = [];
  let n = -1;
  let seps = 0;
  for (const it of items) {
    const k = it.r.cells?.length ?? -1;
    // a different cell count, or a row after the closing border of a boxed table, starts another table
    if (k >= 0 && n >= 0 && (k !== n || seps >= 2)) {
      segs.push(cur);
      cur = [];
      n = -1;
      seps = 0;
    }
    if (k >= 0) n = k;
    else if (it.r.sep) seps++;
    cur.push(it);
  }
  if (cur.length > 0) segs.push(cur);
  return segs;
}

function tableSegment(items: readonly Item[], cfg: Resolved, offset: number, total: number): Decision[] | null {
  const rows = items.filter((i) => i.r.cells !== null);
  if (rows.length < 2) return null;
  let conf = rows.length >= 3 ? 0.9 : 0.7;
  if (aligned(rows)) conf = Math.min(0.95, conf + 0.1);
  let header: Item | null = null;
  const firstSep = items.findIndex((i) => i.r.sep);
  if (firstSep === 1 && items[0].r.cells) {
    header = items[0];
    conf = Math.max(conf, 0.95);
  } else if (items[0].r.cells && !items[0].r.cells.some(hasDigit)) {
    const data = rows.slice(1);
    if (data.length > 0 && data.filter((x) => x.r.cells!.some(hasDigit)).length * 2 >= data.length) {
      header = items[0];
      conf = Math.max(conf, 0.8);
    }
  }
  if (cfg.enabled['T1-2'] === false) header = null;
  if (conf < cfg.tier1.minTableConfidence) return null;
  const hc = header?.r.cells ?? null;
  return items.map((it, index): Decision => {
    const block = { kind: 'table' as const, index: offset + index, size: total };
    const cells = it.r.cells;
    if (!cells) return { speech: null, block, steps: [] };
    if (it === header) return { speech: `Columns: ${cells.join(', ')}`, block, steps: [{ rule: 'T1-2', before: it.r.review, after: `Columns: ${cells.join(', ')}` }] };
    if (hc && hc.length === cells.length) {
      const sp = cells.map((c, i) => `${hc[i]} ${c}`).join(', ');
      return { speech: sp, block, steps: [{ rule: 'T1-2', before: it.r.review, after: sp }] };
    }
    const sp = cells.join(', ');
    return { speech: sp, block, steps: [{ rule: 'T1-1', before: it.r.review, after: sp }] };
  });
}

/** One decision per held line, undefined where a line is left as it is. */
export function resolveTable(items: readonly Item[], cfg: Resolved): (Decision | undefined)[] | null {
  const out: (Decision | undefined)[] = [];
  let any = false;
  for (const seg of segments(items)) {
    const d = tableSegment(seg, cfg, 0, seg.length);
    if (d) any = true;
    for (let i = 0; i < seg.length; i++) out.push(d?.[i]);
  }
  return any ? out : null;
}

// ---------------------------------------------------------------- declared table (T1-12)

/** One decision per held line: the first carries the table and everything that is spoken; the rest are silent and have no review text. Null: not a table. */
export function resolveDeclared(items: readonly Item[], cfg: Resolved): Decision[] | null {
  const t = parseTable(items.map((i) => i.r.plain));
  if (!t) return null;
  const { head, text } = tableSpeech(t, cfg.table);
  const reason = `a table the game declared: ${t.rows.length + t.droppedRows} rows, ${t.columns.length} columns${t.warnings > 0 ? `, ${t.warnings} row${t.warnings === 1 ? '' : 's'} with the wrong number of cells` : ''}`;
  return items.map((it, index): Decision => ({
    speech: index === 0 ? text : null,
    review: index === 0 ? tableReview(t) : '',
    block: { kind: 'dtable', index, size: items.length },
    steps: [{ rule: 'T1-12', before: it.r.raw, after: index === 0 ? text : '', reason }],
    exclusive: true,
    ...(index === 0 ? { table: { data: t, head } } : {}),
  }));
}

// ---------------------------------------------------------------- numbered lines

export function resolveNumbered(items: readonly Item[], cfg: Resolved): Decision[] | null {
  if (items.length < cfg.tier1.minNumberedRun) return null;
  const first = items[0].r.num!;
  const last = items[items.length - 1].r.num!;
  const text = (it: Item): string => NUM_AT_START.exec(it.r.review)?.[1] ?? it.r.review;
  const ord = ['First', 'Second', 'Third'];
  const sp = `${items.length} items, ${first} to ${last}. ${[0, 1, 2].map((k) => `${ord[k]}: ${text(items[k]).replace(/[.!?]+$/, '')}.`).join(' ')} Review to read all.`;
  return items.map((it, index): Decision => ({
    speech: index === 0 ? sp : null,
    block: { kind: 'list', index, size: items.length },
    steps: index === 0 ? [{ rule: 'T1-5', before: it.r.review, after: sp }] : [],
  }));
}

// ---------------------------------------------------------------- ASCII map and art

/** The lines next to a block: the decoder may use a name in them. */
export interface ArtContext {
  before: LineResult | null;
  after: LineResult | null;
}

const isRun = (t: string): boolean => {
  // one character repeated, nothing else
  for (let i = 1; i < t.length; i++) if (t[i] !== t[0]) return false;
  return t.length > 0;
};
const FRAME_CHARS = /^[+\-=#*~_|.\u2500-\u257f]+$/;

/** 'map' for boxes, maps with a player or floor, framed blocks; 'art' for lettering and logos. */
function artKind(rows: readonly string[]): 'map' | 'art' {
  let ink = 0;
  let dots = 0;
  let at = 0;
  for (const t of rows) {
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (c === ' ') continue;
      ink++;
      if (c === '.') dots++;
      else if (c === '@') at++;
    }
  }
  if (at > 0 || dots >= ink * 0.12) return 'map';
  const first = rows[0].trim();
  const last = rows[rows.length - 1].trim();
  const frame = (t: string): boolean => t.length >= 3 && !t.includes(' ') && FRAME_CHARS.test(t);
  return frame(first) && frame(last) ? 'map' : 'art';
}

/** Does the block look like a picture at all? (The lines are already candidates: very few ordinary words.) */
function pictureLike(rows: readonly string[], cfg: Resolved): { ok: boolean; kind: 'map' | 'art' } {
  const m = cfg.map;
  const k = rows.length;
  let sym = 0;
  let letters = 0;
  let nonBlank = 0;
  let ordinary = 0;
  let minIndent = Infinity;
  let maxEnd = 0;
  let uniform = 0;
  let gapped = 0;
  const widths: number[] = [];
  const chars = new Set<string>();
  for (const t of rows) {
    const c = counts(t);
    sym += (c.nonBlank - c.alnum) / Math.max(1, c.nonBlank);
    letters += c.alnum / Math.max(1, c.nonBlank);
    ordinaryCount(t);
    nonBlank += ORD.nonBlank;
    ordinary += ORD.ordinary;
    const lead = t.length - t.trimStart().length;
    minIndent = Math.min(minIndent, lead);
    maxEnd = Math.max(maxEnd, t.length);
    widths.push(t.length);
    const core = t.trim();
    if (isRun(core)) uniform++;
    if (/\S\s+\S/.test(core)) gapped++;
    for (const ch of t) if (ch.trim() !== '') chars.add(ch);
  }
  const no = { ok: false, kind: 'art' as const };
  const bbox = maxEnd - minIndent;
  if (nonBlank < 8 || bbox < 3) return no;
  const mean = widths.reduce((a, b) => a + b, 0) / k;
  const sd = Math.sqrt(widths.reduce((a, b) => a + (b - mean) ** 2, 0) / k);
  const sameShape = mean > 0 && sd / mean <= m.maxWidthSpread;
  // a picture is symbols (the classic test), or, for four lines and more, lines with hardly any ordinary words at all
  const symbols = sym / k >= m.minSymbolRatio && letters / k <= m.maxLetterRatio;
  const wordless = k >= 4 && ordinary * 5 <= nonBlank;
  if (!symbols && !wordless) return no;
  // dividers and rulers: lines that are one repeated character are not a picture
  const structured = k - uniform;
  if (structured < 2 || structured * 2 < k) return no;
  // fewer than three different characters: only a bitmap of blocks and gaps counts (block lettering drawn with one character)
  if (chars.size < 3 && !(k >= 4 && bbox >= 12 && gapped * 10 >= k * 6)) return no;
  // every row reaches over most of the block, or the picture is made of few characters (a map of any shape)
  let spans = 0;
  for (const t of rows) if (t.trimEnd().length - minIndent >= bbox * 0.5) spans++;
  if (!sameShape && chars.size > 6 && spans * 10 < k * 6) return no;
  return { ok: true, kind: artKind(rows) };
}

const cap = (s: string): string => (s === '' ? s : s[0].toUpperCase() + s.slice(1));

/** One decision per held line (undefined for blank lines after the picture, which are released as they are). */
export function resolveArt(items: readonly Item[], cfg: Resolved, ctx?: ArtContext): (Decision | undefined)[] | null {
  const m = cfg.map;
  let end = items.length;
  while (end > 0 && items[end - 1].r.silent === 'blank') end--;
  const body = items.slice(0, end);
  const body_rows = body.filter((it) => it.r.silent !== 'blank');
  if (body_rows.length < m.minLines) return null;
  const rows = body_rows.map((it) => it.r.plain.trimEnd());
  const pic = pictureLike(rows, cfg);
  if (!pic.ok) return null;
  const k = body.length;
  const label = pic.kind === 'map' ? m.label : m.artLabel;
  let sp = `${label}, ${k} lines, review to read`;
  let rule = 'T2-2';
  let reason: string | undefined;
  if (cfg.artDecode && pic.kind === 'art') {
    const fonts = artFontsLoaded();
    let said: string | null = null;
    if (!fonts) requestArtFonts();
    else {
      const d = decodeBlock(rows, fonts);
      if (d) {
        said = d.text;
        reason = `ASCII art, decoded with font ${d.font} (confidence ${d.confidence})`;
      }
    }
    if (said === null) {
      const name = artNameOf(ctx?.before) ?? artNameOf(ctx?.after);
      if (name) {
        said = name;
        reason = 'ASCII art, named by the line next to it';
      }
    }
    if (said !== null) {
      sp = `${cap(label)}: ${said}, ${k} lines, review to read`;
      rule = 'T2-8';
    }
  }
  return items.map((it, index): Decision | undefined => {
    if (index >= end) return undefined;
    const blank = it.r.silent === 'blank';
    return {
      speech: index === 0 ? sp : null,
      review: blank ? '' : it.r.plain.trimEnd(),
      block: { kind: 'map', index, size: k },
      steps: blank ? [] : [{ rule, before: it.r.raw, after: index === 0 ? sp : '', ...(reason ? { reason } : {}) }],
      exclusive: true,
    };
  });
}
