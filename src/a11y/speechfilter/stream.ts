/** The stateful speech filter: one output per input line, block detectors hold lines back (bounded), repeats are summarised. */
import { accepts, resolveArt, resolveDeclared, resolveNumbered, resolveTable, startKind } from './blocks';
import { tableClosed, tableConfirmed, TABLE_MAX_LINES } from './table';
import { repeatedBlock } from './blockrepeat';
import { resolveRoomBlock, roomConfirmed } from './room';
import type { Decision, Item, PendingKind } from './blocks';
import { analyzeLine, confidenceOf, toChanges, toOutput } from './line';
import type { LineResult } from './line';
import { resolve } from './options';
import type { Resolved } from './options';
import { compileRules } from './userrules';
import type { CompiledRule } from './userrules';
import type { FilterOutput, LineContext, LineInput, SpeechFilterOptions } from './types';

export interface SpeechFilter {
  /** Feed one line; returns the outputs that are ready (maybe none, maybe several, always in input order). */
  push(line: string | LineInput): FilterOutput[];
  /** Release what the time limits allow (call it from a timer, every 50 ms or so, while lines are held). */
  tick(): FilterOutput[];
  /** Release everything now (prompt, GA/EOR, end of a burst, switching away). */
  flush(): FilterOutput[];
  /** Forget all state (also the line counter). */
  reset(): void;
  /** Number of lines being held back right now. */
  readonly held: number;
}

interface Out {
  o: FilterOutput;
  colour?: string;
  time?: number;
}

interface Pending {
  kind: PendingKind;
  items: Item[];
  startedAt: number;
  /** the line before the first held line (the art decoder may find a name in it) */
  before: LineResult | null;
}

interface Run {
  speech: string;
  lastAt: number;
  held: Out[];
  count: number;
}

const pad = (n: number): string => (n < 10 ? '0' : '') + n;

function formatTime(t: number, utc: boolean, seconds: boolean): string {
  const d = new Date(t);
  const h = utc ? d.getUTCHours() : d.getHours();
  const m = utc ? d.getUTCMinutes() : d.getMinutes();
  const s = utc ? d.getUTCSeconds() : d.getSeconds();
  return `${pad(h)}:${pad(m)}${seconds ? ':' + pad(s) : ''}`;
}

/** Tier 2 prefixes (time, colour word) on the final speech. */
function prefix(x: Out, cfg: Resolved): FilterOutput {
  const o = x.o;
  if (o.speech === null) return o;
  let sp = o.speech;
  const before = sp;
  if (x.colour) {
    sp = `${x.colour}: ${sp}`;
    o.changes.push({ rule: 'T2-1', before, after: sp, reason: 'a line in a colour you gave a word for is read with that word first.' });
  }
  if (cfg.timestamps.on && x.time !== undefined) {
    const b = sp;
    sp = `${formatTime(x.time, cfg.timestamps.utc, cfg.timestamps.seconds)}, ${sp}`;
    o.changes.push({ rule: 'T2-4', before: b, after: sp, reason: 'the time of the line is read first.' });
  }
  o.speech = sp;
  return o;
}

export function createSpeechFilter(options?: SpeechFilterOptions): SpeechFilter {
  const cfg = resolve(options);
  const ruleCache = new Map<string, CompiledRule[]>();
  const rulesFor = (world: string | undefined): CompiledRule[] => {
    if (cfg.rules.length === 0) return [];
    const k = world ?? '';
    let c = ruleCache.get(k);
    if (!c) {
      c = compileRules(cfg.rules, world);
      ruleCache.set(k, c);
    }
    return c;
  };

  let seq = 0;
  let pending: Pending | null = null;
  let run: Run | null = null;
  /** the last block of each kind, for T1-11 ("same as before") */
  const lastBlock = new Map<string, string>();
  let prevLine: LineResult | null = null;

  function build(it: Item, d?: Decision): Out {
    const o = toOutput(it.r, it.seq, cfg.world);
    if (d) {
      o.speech = d.speech;
      if (d.review !== undefined) o.review = d.review;
      if (d.full !== undefined) o.full = d.full;
      if (d.table) o.table = d.table;
      o.block = d.block;
      if (d.exclusive) {
        o.changes = toChanges(d.steps);
        o.confidence = confidenceOf(d.steps);
      } else if (d.steps.length > 0) {
        o.changes.push(...toChanges(d.steps));
        o.confidence = Math.min(o.confidence, confidenceOf(d.steps));
      }
    }
    return { o, colour: it.r.colourWord, time: it.r.input.time };
  }

  function resolvePending(next?: LineResult): Out[] {
    const p = pending;
    pending = null;
    if (!p) return [];
    let ds: (Decision | undefined)[] | null = null;
    try {
      ds =
        p.kind === 'dtable'
          ? resolveDeclared(p.items, cfg)
          : p.kind === 'table'
          ? resolveTable(p.items, cfg)
          : p.kind === 'art'
            ? resolveArt(p.items, cfg, { before: p.before, after: next ?? null })
            : p.kind === 'room'
              ? resolveRoomBlock(p.items, cfg.room)
              : resolveNumbered(p.items, cfg);
      if (ds && cfg.tier1.blockRepeats) ds = repeatedBlock(p.kind, p.items, ds, lastBlock);
    } catch {
      ds = null; // a detector failure releases the lines as they are
    }
    return p.items.map((it, i) => build(it, ds?.[i]));
  }

  function closeRun(keep: boolean): Out[] {
    const r = run;
    if (!r) return [];
    if (r.held.length === 0) {
      if (!keep) run = null;
      return [];
    }
    let lastIdx = -1;
    r.held.forEach((h, i) => {
      if (h.o.speech !== null) lastIdx = i;
    });
    const n = r.count;
    const summary = `previous line, ${n} more time${n === 1 ? '' : 's'}`;
    r.held.forEach((h, i) => {
      const before = h.o.speech;
      if (before !== null) {
        const after = i === lastIdx ? summary : null;
        h.o.speech = after;
        h.o.changes.push({ rule: 'T1-4', before, after: after ?? '', reason: 'identical lines in a row: the first was read, the run is summarised once.' });
        h.o.confidence = Math.min(h.o.confidence, 0.9);
      }
      h.o.block = { kind: 'repeat', index: i, size: r.held.length };
    });
    const outs = r.held;
    run = keep ? { speech: r.speech, lastAt: r.lastAt, held: [], count: 0 } : null;
    return outs;
  }

  function repeatStage(x: Out, now: number): Out[] {
    if (!cfg.tier1.repeats) return [x];
    const res: Out[] = [];
    if (run && now - run.lastAt > cfg.repeatGapMs) res.push(...closeRun(false));
    if (x.o.block || x.o.sound !== undefined) {
      res.push(...closeRun(false), x);
      return res;
    }
    const sp = x.o.speech;
    if (sp !== null) {
      if (run && run.speech === sp) {
        run.held.push(x);
        run.count++;
        run.lastAt = now;
        if (run.held.length >= cfg.maxHold) res.push(...closeRun(true));
        return res;
      }
      res.push(...closeRun(false));
      run = { speech: sp, lastAt: now, held: [], count: 0 };
      res.push(x);
      return res;
    }
    if (run && run.held.length > 0) run.held.push(x); // keep the order behind the held repeats
    else res.push(x);
    return res;
  }

  function ingest(it: Item, now: number): Out[] {
    const r: LineResult = it.r;
    const ready: Out[] = [];
    const kind = cfg.blocks ? startKind(r, cfg) : null;
    const before = prevLine;
    prevLine = r;
    const p = pending;
    if (p) {
      if (accepts(p.kind, p.items, r, cfg)) {
        p.items.push(it);
        if (p.kind === 'dtable') {
          p.startedAt = now; // the time limit of a declared table counts from its last line: a slow table is not cut
          const lines = p.items.map((x) => x.r.plain);
          if (tableClosed(lines) || lines.length >= TABLE_MAX_LINES) ready.push(...resolvePending()); // the end marker: the table is complete now
        } else if (p.items.length >= (p.kind === 'room' ? cfg.room.maxLines : cfg.maxHold)) ready.push(...resolvePending());
        return ready;
      }
      ready.push(...resolvePending(r));
    }
    if (kind) {
      pending = { kind, items: [it], startedAt: now, before };
      return ready;
    }
    ready.push(build(it));
    return ready;
  }

  function releaseDue(now: number): Out[] {
    const res: Out[] = [];
    if (pending) {
      // a room look is held for as long as its lines take to arrive, once it has shown it is a room
      const limit =
        pending.kind === 'room' && roomConfirmed(pending.items, cfg.room)
          ? cfg.room.holdMs
          : pending.kind === 'dtable' && tableConfirmed(pending.items.map((x) => x.r.plain))
            ? cfg.table.holdMs // a declared table with its column line may be slow to arrive: it is held until its end marker, a blank line, a prompt or this
            : cfg.maxHoldMs;
      if (now - pending.startedAt >= limit) res.push(...resolvePending());
    }
    return res;
  }

  function finish(list: Out[], now: number): FilterOutput[] {
    const out: FilterOutput[] = [];
    for (const x of list) for (const y of repeatStage(x, now)) out.push(prefix(y, cfg));
    return out;
  }

  return {
    push(line) {
      const input: LineInput = typeof line === 'string' ? { text: line } : line;
      const now = cfg.clock();
      const ready = releaseDue(now);
      const it: Item = { seq: seq++, r: analyzeLine(input, cfg, rulesFor(input.world ?? cfg.world)) };
      ready.push(...ingest(it, now));
      return finish(ready, now);
    },
    tick() {
      const now = cfg.clock();
      const out = finish(releaseDue(now), now);
      if (run && now - run.lastAt > cfg.repeatGapMs) out.push(...closeRun(false).map((x) => prefix(x, cfg)));
      return out;
    },
    flush() {
      const now = cfg.clock();
      const out = finish(resolvePending(), now);
      out.push(...closeRun(false).map((x) => prefix(x, cfg)));
      return out;
    },
    reset() {
      seq = 0;
      pending = null;
      run = null;
      prevLine = null;
    },
    get held() {
      return (pending?.items.length ?? 0) + (run?.held.length ?? 0);
    },
  };
}

/** A one-line filter with the options resolved once. Block detectors and repeat summaries need `createSpeechFilter`. */
export function createLineFilter(options?: SpeechFilterOptions): (line: string | LineInput, context?: LineContext) => FilterOutput {
  const cfg = resolve(options);
  const cache = new Map<string, CompiledRule[]>();
  return (line, context) => {
    const input: LineInput = typeof line === 'string' ? { text: line } : line;
    if (context?.previous && context.previous.length > 0 && (cfg.blocks || cfg.tier1.repeats)) {
      const f = createSpeechFilter({ ...options, clock: () => 0 });
      for (const p of context.previous) f.push(p);
      const n = context.previous.length;
      const outs = [...f.push(input), ...f.flush()];
      const mine = outs.find((o) => o.seq === n);
      // `previous` lines only gave the detectors their context; only this line's output is returned
      if (mine) return mine;
    }
    const world = input.world ?? cfg.world;
    const k = world ?? '';
    let rules = cache.get(k);
    if (!rules) {
      rules = cfg.rules.length > 0 ? compileRules(cfg.rules, world) : [];
      cache.set(k, rules);
    }
    const r = analyzeLine(input, cfg, rules);
    return prefix({ o: toOutput(r, 0, cfg.world), colour: r.colourWord, time: input.time }, cfg);
  };
}

/** Filter one line (no state). With `context.previous` the table, list and repeat detectors can see the lines before it. */
export function filterLine(line: string | LineInput, options?: SpeechFilterOptions, context?: LineContext): FilterOutput {
  return createLineFilter(options)(line, context);
}
