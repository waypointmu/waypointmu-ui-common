/**
 * Offline FIGlet decoder: gives back the words of FIGlet-style lettering ("banner" art). Pure TypeScript, no DOM, no network.
 * See docs/ascii-art-decoding.md for the method, the measured accuracy and the limits.
 *
 * How it works. A FIGfont draws each character as a small block (height H rows). The renderer places the blocks side by side
 * and lets neighbours slide together (kerning) or merge (smushing) by the font's layout rules. This module is that renderer
 * (`renderFiglet`) and a search that runs it backwards: for each font whose height fits the block, a beam search chooses glyphs
 * left to right and keeps the candidates whose rendering agrees with the block. A cell of the rendering is final as soon as a
 * later glyph can no longer change it, which makes wrong candidates fail after one or two letters. A decoding is only returned
 * when almost every cell agrees; otherwise the answer is null and the caller falls back to the plain summary.
 */

export interface FigFontData {
  id: string;
  /** height in rows */
  h: number;
  /** the hardblank character (printed as a blank, but it blocks sliding and smushing) */
  hb: string;
  /** old layout parameter of the header */
  ol: number;
  /** full layout parameter, when the header has one */
  fl?: number;
  /** author line of the font header */
  by: string;
  /** glyphs for the alphabet, rows joined by newlines */
  g: string[];
}

export interface FigFontFile {
  alphabet: string;
  fonts: FigFontData[];
}

const FULL = 0;
const FITTING = 1;
const SMUSHING = 2;
const CONTROLLED = 3;

interface Layout {
  mode: number;
  r1: boolean;
  r2: boolean;
  r3: boolean;
  r4: boolean;
  r5: boolean;
  r6: boolean;
}

/** The horizontal layout of a header (FIGfont standard, "Interpreting the layout parameters"). */
export function layoutOf(oldLayout: number, fullLayout: number | undefined): Layout {
  let val = fullLayout !== undefined ? fullLayout : oldLayout;
  const L: Layout = { mode: -1, r1: false, r2: false, r3: false, r4: false, r5: false, r6: false };
  // vertical bits are skipped (one line of lettering has no vertical layout)
  for (const [code, name] of [[16384, ''], [8192, ''], [4096, ''], [2048, ''], [1024, ''], [512, ''], [256, ''], [128, 'smush'], [64, 'fit'], [32, 'r6'], [16, 'r5'], [8, 'r4'], [4, 'r3'], [2, 'r2'], [1, 'r1']] as const) {
    if (val >= code) {
      val -= code;
      if (name === 'smush') L.mode = SMUSHING;
      else if (name === 'fit') L.mode = L.mode === -1 ? FITTING : L.mode;
      else if (name !== '') L[name] = true;
    }
  }
  const anyRule = L.r1 || L.r2 || L.r3 || L.r4 || L.r5 || L.r6;
  if (L.mode === -1) L.mode = oldLayout === 0 ? FITTING : oldLayout === -1 ? FULL : anyRule ? CONTROLLED : SMUSHING;
  else if (L.mode === SMUSHING && anyRule) L.mode = CONTROLLED;
  return L;
}

export interface Font {
  id: string;
  by: string;
  height: number;
  hb: string;
  layout: Layout;
  /** char -> glyph rows */
  glyphs: Map<string, string[]>;
  /** decode order of the characters (likelier ones first, so ties go to them) */
  order: string[];
}

const PREFER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz0123456789.,!?\'-&:';

export function loadFonts(file: FigFontFile): Font[] {
  return file.fonts.map((d) => {
    const glyphs = new Map<string, string[]>();
    [...file.alphabet].forEach((ch, i) => glyphs.set(ch, d.g[i].split('\n')));
    const order = [...PREFER].filter((c) => glyphs.has(c));
    return { id: d.id, by: d.by, height: d.h, hb: d.hb, layout: layoutOf(d.ol, d.fl), glyphs, order };
  });
}

// ------------------------------------------------------------ smushing rules (FIGfont standard, horizontal rules 1 to 6)

const CLASS = ['|', '/\\', '[]', '{}', '()', '<>'];
const classOf = (c: string): number => CLASS.findIndex((k) => k.includes(c));

/** The smush of two touching characters by the rules in force, or null when the rules do not allow it. */
function smushem(a: string, b: string, L: Layout, hb: string): string | null {
  if (L.r1 && a === b && a !== hb) return a;
  if (L.r2) {
    const set = '|/\\[]{}()<>';
    if (a === '_' && set.includes(b)) return b;
    if (b === '_' && set.includes(a)) return a;
  }
  if (L.r3) {
    const ca = classOf(a);
    const cb = classOf(b);
    if (ca >= 0 && cb >= 0 && ca !== cb) return ca > cb ? a : b;
  }
  if (L.r4) {
    const pair = a + b;
    if (pair === '[]' || pair === '][' || pair === '{}' || pair === '}{' || pair === '()' || pair === ')(') return '|';
  }
  if (L.r5) {
    const pair = a + b;
    if (pair === '/\\') return '|';
    if (pair === '\\/') return 'Y';
    if (pair === '><') return 'X';
  }
  if (L.r6 && a === hb && b === hb) return hb;
  return null;
}

/** Universal smush: the later character wins, but a hardblank gives way to a visible one. */
function uni(a: string, b: string, hb: string): string {
  if (b === ' ' || b === '') return a;
  if (b === hb && a !== ' ') return a;
  return b;
}

/** How far the next glyph may slide into one row (figlet.js and figlet 2.2 agree: the cells before the first collision, plus one if they smush). */
function rowOverlap(row: string, g: string, font: Font): number {
  const len1 = row.length;
  if (len1 === 0) return 0;
  const L = font.layout;
  if (L.mode === FULL) return 0;
  let pLast = -1;
  for (let i = len1 - 1; i >= 0; i--) {
    if (row[i] !== ' ') {
      pLast = i;
      break;
    }
  }
  let qFirst = -1;
  for (let i = 0; i < g.length; i++) {
    if (g[i] !== ' ') {
      qFirst = i;
      break;
    }
  }
  if (pLast < 0 || qFirst < 0) return len1; // nothing can collide in this row
  const d1 = len1 - pLast + qFirst; // the first distance with two visible cells on top of each other
  if (d1 > len1) return len1;
  const a = row[pLast];
  const b = g[qFirst];
  if (L.mode === FITTING) return d1 - 1;
  if (L.mode === SMUSHING) return a === font.hb || b === font.hb ? d1 - 1 : d1;
  return smushem(a, b, L, font.hb) !== null ? d1 : d1 - 1;
}

function mergeRow(row: string, g: string, overlap: number, font: Font): string {
  const len1 = row.length;
  const start = Math.max(0, len1 - overlap);
  let out = row.slice(0, start);
  const L = font.layout;
  for (let j = 0; j < overlap; j++) {
    const a = start + j < len1 ? row[start + j] : ' ';
    const b = j < g.length ? g[j] : ' ';
    if (a !== ' ' && b !== ' ') {
      if (L.mode === FITTING || L.mode === SMUSHING) out += uni(a, b, font.hb);
      else out += smushem(a, b, L, font.hb) ?? uni(a, b, font.hb);
    } else out += uni(a, b, font.hb);
  }
  return out + (overlap < g.length ? g.slice(overlap) : '');
}

/** Place one glyph after the rows so far (the rows are built left to right; a hardblank stays a hardblank until the end). */
export function addGlyph(rows: readonly string[], g: readonly string[], font: Font): string[] {
  let overlap = 1e4;
  for (let i = 0; i < font.height; i++) overlap = Math.min(overlap, rowOverlap(rows[i], g[i], font));
  if (overlap === 1e4) overlap = 0;
  return rows.map((r, i) => mergeRow(r, g[i], overlap, font));
}

/** Render a line of text in a font (hardblanks become blanks). Characters the font data does not hold are skipped. Used by the decoder's tests and the search itself. */
export function renderFiglet(text: string, font: Font): string[] {
  let rows: string[] = new Array<string>(font.height).fill('');
  for (const ch of text) {
    const g = font.glyphs.get(ch);
    if (g) rows = addGlyph(rows, g, font);
  }
  return rows.map((r) => r.split(font.hb).join(' '));
}

// ------------------------------------------------------------ decoding

export interface Decoded {
  text: string;
  font: string;
  /** 0..1; 1 means every cell of the block agrees with the rendering */
  confidence: number;
}

export interface DecodeOptions {
  /** least confidence for an answer (default 0.9) */
  minConfidence?: number;
  /** candidates kept per step (default 48) */
  beam?: number;
  /** most characters in the text (default 24) */
  maxChars?: number;
  /** most disagreeing cells tolerated, apart from the confidence rule (default 4) */
  maxMismatch?: number;
  /** give up after this many milliseconds and answer with what has been found (default 600; a block takes 10 to 100 ms) */
  maxMs?: number;
}

// eslint-disable-next-line no-control-regex -- escape sequences are what this removes
const ANSI = /\u001b\[[0-9;:?]*[ -/]*[@-~]|\u001b[@-Z\\-_]/g;

/** The block as the decoder wants it: no colour codes, no tabs, no blank margins, rows padded to one width. */
export function normaliseBlock(lines: readonly string[]): { rows: string[]; width: number } | null {
  let rows = lines.map((l) => l.replace(ANSI, '').replace(/\t/g, '    ').replace(/[\r\u00a0]/g, (c) => (c === '\r' ? '' : ' ')).trimEnd());
  while (rows.length > 0 && rows[0].trim() === '') rows.shift();
  while (rows.length > 0 && rows[rows.length - 1].trim() === '') rows.pop();
  if (rows.length < 2) return null;
  let indent = Infinity;
  for (const r of rows) if (r.trim() !== '') indent = Math.min(indent, r.length - r.trimStart().length);
  rows = rows.map((r) => r.slice(indent));
  const width = Math.max(...rows.map((r) => r.length));
  if (width > 400) return null;
  return { rows: rows.map((r) => r.padEnd(width)), width };
}

interface State {
  text: string;
  rows: string[];
  /** disagreeing cells among the final ones */
  cost: number;
  /** per row, the number of cells already compared (those left of the last visible cell) */
  done: number[];
  shift: number;
}

const leadOf = (g: readonly string[], hb: string): number => {
  let lead = Infinity;
  for (const r of g) {
    let k = 0;
    while (k < r.length && (r[k] === ' ' || r[k] === hb)) k++;
    if (k < r.length) lead = Math.min(lead, k);
  }
  return lead === Infinity ? 0 : lead;
};

interface Best {
  text: string;
  mismatch: number;
}

function searchFont(font: Font, block: readonly string[], width: number, opt: Required<DecodeOptions>, ink: number, deadline: number): Best | null {
  const H = font.height;
  const hb = font.hb;
  // cell compare helper: B at (row, col) with the shift applied
  const cellB = (i: number, c: number, shift: number): string => {
    const k = c - shift;
    return k < 0 || k >= width ? ' ' : block[i][k];
  };
  // a hardblank counts as ink here: it blocks sliding, so the cells before it are final
  const lastVisible = (r: string): number => {
    for (let i = r.length - 1; i >= 0; i--) if (r[i] !== ' ') return i;
    return -1;
  };
  /** compare the cells of row i in [from, to) */
  const compare = (rows: readonly string[], i: number, from: number, to: number, shift: number): number => {
    let bad = 0;
    const r = rows[i];
    for (let c = from; c < to; c++) {
      let a = r[c];
      if (a === hb) a = ' ';
      if (a !== cellB(i, c, shift)) bad++;
    }
    return bad;
  };
  let states: State[] = [];
  let best: Best | null = null;
  const empty = new Array<string>(H).fill('');
  const consider = (s: State): void => {
    // total disagreement of the whole rendering against the block (cells that are not final count too)
    let bad = s.cost;
    for (let i = 0; i < H; i++) {
      const r = s.rows[i];
      const to = Math.max(r.length, width + s.shift);
      bad += compare(s.rows, i, s.done[i], to, s.shift);
      if (bad > opt.maxMismatch) return;
    }
    if (best === null || bad < best.mismatch || (bad === best.mismatch && s.text.length < best.text.length)) best = { text: s.text, mismatch: bad };
  };
  // the first glyph
  for (const ch of font.order) {
    if (ch === ' ') continue;
    const g = font.glyphs.get(ch)!;
    const rows = addGlyph(empty, g, font);
    const shift = leadOf(g, hb);
    const done = rows.map((r) => lastVisible(r));
    // the last visible cell of a row may still change when the next glyph smushes into it; the cells before it are final
    let cost = 0;
    for (let i = 0; i < H; i++) cost += compare(rows, i, 0, Math.max(0, done[i]), shift);
    if (cost > opt.maxMismatch) continue;
    states.push({ text: ch, rows, cost, done: done.map((d) => Math.max(0, d)), shift });
  }
  for (let step = 0; step < opt.maxChars && states.length > 0; step++) {
    for (const s of states) consider(s);
    if (Date.now() > deadline) break;
    const next: State[] = [];
    for (const s of states) {
      // a rendering wider than the block (plus a margin) cannot come back
      if (Math.max(...s.rows.map((r) => r.length)) > width + s.shift + 2) continue;
      for (const ch of font.order) {
        const g = font.glyphs.get(ch)!;
        const rows = addGlyph(s.rows, g, font);
        // a later glyph that pushes ink to the left of the first one would change the margin: not supported (rare)
        let cost = s.cost;
        const done = new Array<number>(H);
        let ok = true;
        for (let i = 0; i < H; i++) {
          const vis = lastVisible(rows[i]);
          const to = Math.max(s.done[i], vis);
          cost += compare(rows, i, s.done[i], to, s.shift);
          // a changed cell inside the old final region means the rule above was wrong for this font: drop the candidate
          done[i] = to;
          if (cost > opt.maxMismatch) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        next.push({ text: s.text + ch, rows, cost, done, shift: s.shift });
      }
    }
    // identical renderings are one candidate (letters that look alike in a font would otherwise fill the beam); the first, in the
    // order of likelier characters, is kept. Then the best: fewest disagreements, then the more complete rendering (wider).
    const seen = new Set<string>();
    const unique: State[] = [];
    for (const c of next) {
      const key = c.rows.join('\n');
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(c);
    }
    unique.sort((a, b) => a.cost - b.cost || b.rows[0].length - a.rows[0].length || a.text.length - b.text.length);
    states = unique.slice(0, opt.beam);
  }
  void ink;
  return best;
}

/** Counts calls, so tests can show that the decoder only ever runs on blocks the art detector has flagged. */
export const DECODER_STATS = { calls: 0 };

/** Decode a block of lines that is lettering in one of `fonts`; null when no font explains it well enough. */
export function decodeBlock(lines: readonly string[], fonts: readonly Font[], options: DecodeOptions = {}): Decoded | null {
  DECODER_STATS.calls++;
  const opt: Required<DecodeOptions> = { minConfidence: 0.9, beam: 48, maxChars: 24, maxMismatch: 4, maxMs: 600, ...options };
  const deadline = Date.now() + opt.maxMs;
  const norm = normaliseBlock(lines);
  if (!norm) return null;
  const n = norm.rows.length;
  let ink = 0;
  for (const r of norm.rows) for (const c of r) if (c !== ' ') ink++;
  if (ink < 16 || norm.width < 6) return null;
  let winner: { text: string; font: string; mismatch: number } | null = null;
  // fonts whose height is the number of rows come first (a banner is usually shown whole), then the ones that would need blank rows
  // that the display trimmed at the top or the bottom; the first perfect match ends the search
  const tries: { font: Font; top: number }[] = [];
  for (const font of fonts) {
    if (font.height < n || font.height > n + 4) continue;
    for (let top = 0; top <= font.height - n; top++) tries.push({ font, top });
  }
  tries.sort((x, y) => x.font.height - n - (y.font.height - n) || x.top - y.top);
  for (const { font, top } of tries) {
    const pad = (k: number): string[] => new Array<string>(k).fill(''.padEnd(norm.width));
    const padded = [...pad(top), ...norm.rows, ...pad(font.height - n - top)];
    const r = searchFont(font, padded, norm.width, opt, ink, deadline);
    if (r && (winner === null || r.mismatch < winner.mismatch)) winner = { text: r.text, font: font.id, mismatch: r.mismatch };
    if ((winner && winner.mismatch === 0) || Date.now() > deadline) break;
  }
  if (!winner) return null;
  // every disagreeing cell costs 4 / ink: one stray character needs a block of at least 40 ink cells, two need 80
  const confidence = Math.max(0, 1 - (winner.mismatch / ink) * 4);
  const text = winner.text.trim();
  if (confidence < opt.minConfidence) return null;
  if (text.replace(/ /g, '').length < (winner.mismatch > 0 ? 3 : 2)) return null; // a damaged block must be long enough to be sure
  return { text, font: winner.font, confidence: Math.round(confidence * 100) / 100 };
}
