/** Multi-line detectors: tables (T1-1, T1-2), numbered lists (T1-5), ASCII maps and art (T2-2). They work on held lines. */
import { counts } from './chars';
import type { Resolved } from './options';
import type { LineResult } from './line';
import type { Step } from './tier0';
import type { BlockKind } from './types';
import { roomAccepts, roomStart } from './room';

export type PendingKind = 'table' | 'art' | 'numbered' | 'room';

export interface Item {
  seq: number;
  r: LineResult;
}

/** What a block decided for one of its lines. */
export interface Decision {
  speech: string | null;
  review?: string;
  block: { kind: BlockKind; index: number; size: number };
  steps: Step[];
  /** the whole block as clean text, on the first line (a room look) */
  full?: string;
  /** the steps replace the line's own steps (the line is just a part of the block) */
  exclusive?: boolean;
}

const NUM_AT_START = /^\s*(?:\[\d{1,4}\]|\(\d{1,4}\)|\d{1,4}[.):])\s+(\S.*)$/;

export function startKind(r: LineResult, cfg: Resolved): PendingKind | null {
  if (r.touched) return null;
  if (cfg.room.on && roomStart(r, cfg.room)) return 'room';
  if (cfg.map.on && r.art) return 'art';
  if (cfg.tier1.numberedLists && r.num !== null) return 'numbered';
  if (cfg.tier1.tables && r.cells) return 'table';
  return null;
}

export function accepts(kind: PendingKind, items: readonly Item[], r: LineResult, cfg?: Resolved): boolean {
  if (r.touched) return false;
  switch (kind) {
    case 'room':
      return !!cfg && roomAccepts(items, r, cfg.room);
    case 'art':
      return r.art;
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

export function resolveArt(items: readonly Item[], cfg: Resolved): Decision[] | null {
  const m = cfg.map;
  if (items.length < m.minLines) return null;
  let sym = 0;
  let let_ = 0;
  const widths: number[] = [];
  const chars = new Set<string>();
  for (const it of items) {
    const t = it.r.plain.trimEnd();
    const c = counts(t);
    sym += (c.nonBlank - c.alnum) / Math.max(1, c.nonBlank);
    let_ += c.alnum / Math.max(1, c.nonBlank);
    widths.push(t.length);
    for (const ch of t) if (ch.trim() !== '') chars.add(ch);
  }
  const k = items.length;
  const mean = widths.reduce((a, b) => a + b, 0) / k;
  const sd = Math.sqrt(widths.reduce((a, b) => a + (b - mean) ** 2, 0) / k);
  const sameShape = mean > 0 && sd / mean <= m.maxWidthSpread;
  if (sym / k < m.minSymbolRatio || let_ / k > m.maxLetterRatio) return null;
  if (!sameShape && chars.size > 6) return null;
  if (chars.size < 3) return null; // a few dividers, not a picture
  const sp = `${m.label}, ${k} lines, review to read`;
  return items.map((it, index): Decision => ({
    speech: index === 0 ? sp : null,
    review: it.r.plain.trimEnd(),
    block: { kind: 'map', index, size: k },
    steps: [{ rule: 'T2-2', before: it.r.raw, after: index === 0 ? sp : '' }],
    exclusive: true,
  }));
}
