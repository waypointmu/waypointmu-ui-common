import type { Line } from '../api/types';

/** How far after the newest line one without a number of its own is put: far from the next whole one. */
const LOCAL_STEP = 1e-6;

/**
 * Per-session line buffer: seq-ordered, de-duplicated by seq, capped (oldest dropped).
 * Mutable on purpose (100k+ lines); `version` changes on every mutation so views can re-render.
 */
export class LineBuffer {
  lines: Line[] = [];
  version = 0;
  /** True once scrollback() returned nothing older than lines[0]. */
  exhausted = false;
  /** Number of lines dropped from the front because of the cap (for scroll anchoring). */
  droppedFront = 0;

  constructor(public cap = 20000) {}

  get first(): number {
    return this.lines.length ? this.lines[0].seq : 0;
  }
  /** The smallest number held (earlier history is numbered below zero), 0 when it holds nothing. */
  get lowest(): number {
    return this.lines.length ? Math.min(0, this.lines[0].seq) : 0;
  }
  get last(): number {
    return this.lines.length ? this.lines[this.lines.length - 1].seq : 0;
  }

  setCap(cap: number): void {
    this.cap = Math.max(100, cap);
    this.trim();
  }

  /** Merge lines in (live or history). Returns the number of lines actually added. */
  merge(incoming: readonly Line[]): number {
    if (incoming.length === 0) return 0;
    // a line without a number (seq 0: what this computer prints in a relay's tab) goes after the
    // newest line: by number it would sit at the top, and every one after the first be dropped
    let after = this.last;
    incoming = incoming.map((l) => {
      if (l.seq > 0) {
        after = Math.max(after, l.seq);
        return l;
      }
      // restored scrollback carries negative numbers: history sits before the live lines
      if (l.seq < 0) return l;
      return { ...l, seq: (after += LOCAL_STEP) };
    });
    const last = this.last;
    let added = 0;
    if (incoming[0].seq > last && isAscending(incoming)) {
      for (const l of incoming) this.lines.push(l);
      added = incoming.length;
    } else {
      const bySeq = new Map<number, Line>();
      for (const l of this.lines) bySeq.set(l.seq, l);
      const before = bySeq.size;
      for (const l of incoming) if (!bySeq.has(l.seq)) bySeq.set(l.seq, l);
      added = bySeq.size - before;
      if (added === 0) return 0;
      this.lines = [...bySeq.values()].sort((a, b) => a.seq - b.seq);
    }
    this.trim();
    this.version++;
    return added;
  }

  /** An MXP <EXPIRE name>: the links of that group stop being links. Returns the number of lines changed. */
  expire(name: string): number {
    return this.dropLinks((s) => s.expire === name);
  }

  /** Pueblo's <xch_page clear=links>: every send and prompt link stops being a link (web links stay). */
  expireAll(): number {
    return this.dropLinks((s) => s.linkKind === 'send' || s.linkKind === 'prompt');
  }

  private dropLinks(match: (s: Line['spans'][number]) => boolean): number {
    let changed = 0;
    for (let i = 0; i < this.lines.length; i++) {
      const line = this.lines[i];
      if (!line.spans.some(match)) continue;
      const spans = line.spans.map((s) => {
        if (!match(s)) return s;
        const { link: _l, linkKind: _k, hint: _h, expire: _e, ...rest } = s;
        return rest;
      });
      this.lines[i] = { ...line, spans };
      changed++;
    }
    if (changed) this.version++;
    return changed;
  }

  /** Add a client-side (local) system line right after the newest line, with a fractional seq. */
  addLocal(session: string, text: string, ts = Date.now()): Line {
    const seq = this.last + LOCAL_STEP;
    const line: Line = { session, seq, ts, kind: 'system', spans: [{ s: text }] };
    this.lines.push(line);
    this.trim();
    this.version++;
    return line;
  }

  private trim(): void {
    const max = Math.ceil(this.cap * 1.05); // small hysteresis: avoid trimming on every line
    if (this.lines.length <= max) return;
    const drop = this.lines.length - this.cap;
    this.lines.splice(0, drop);
    this.droppedFront += drop;
    this.exhausted = false;
  }

  clear(): void {
    this.lines = [];
    this.version++;
  }
}

function isAscending(ls: readonly Line[]): boolean {
  for (let i = 1; i < ls.length; i++) if (ls[i].seq <= ls[i - 1].seq) return false;
  return true;
}
