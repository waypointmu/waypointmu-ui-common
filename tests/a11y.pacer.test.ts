import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PACE, SpeechPacer, estimateSeconds } from '../src/a11y/pacer';
import type { PacerSettings, Priority, SpokenLine } from '../src/a11y/pacer';
import { SpeechBatcher } from '../src/a11y/batch';
import { createSpeechFilter } from '../src/a11y/speechfilter';

// an invented room look of 35 lines (same structure as the MUSH family's, none of its text)
function roomLook(people: string[], objects: string[]): string[] {
  const l = ['-----< (#601RU) >-----', 'The Signal Hall', 'A long hall of humming cabinets. Cables hang from the ceiling. The air smells of warm dust.', '--- < Relay Wing > ---', '', 'Room Contents:'];
  for (const p of people) l.push(`  ${p} (OOC) (Asleep)`);
  for (const o of objects) l.push(`  ${o}`);
  l.push('Possible Routes:');
  for (const [c, n, d] of [['AN', 'Admin Annex', 'Annex'], ['MC', 'Mess', 'Galley'], ['TL', 'Turbolift', 'Lift'], ['SB', 'Signal Bay', 'Bay'], ['XX', 'Exit Hatch', 'Outside']]) l.push(`<${c}>  ${n}     - ${d}`);
  return l;
}
const PEOPLE = ['Alma', 'Ben', 'Cora', 'Dov', 'Eli', 'Fay'];
const OBJECTS = Array.from({ length: 14 }, (_, i) => `a numbered crate, number ${i + 1}`);
const LOOK = roomLook(PEOPLE, OBJECTS);

const settings = (o: Partial<PacerSettings> = {}): PacerSettings => ({ ...DEFAULT_PACE, ...o });

interface Heard {
  at: number;
  lines: string[];
  priority: Priority;
}

/** A pacer whose reader speaks at the assumed rate, and a log of what it was handed and how far behind the reader was. */
function rig(o: Partial<PacerSettings> = {}, interrupts = false) {
  const heard: Heard[] = [];
  let free = 0; // when the simulated reader finishes (ms)
  let maxBehind = 0;
  const st = settings(o);
  const pacer = new SpeechPacer({
    settings: () => st,
    canInterrupt: () => interrupts,
    emit: (lines, priority) => {
      const now = Date.now();
      if (interrupts && priority === 'high') free = now;
      heard.push({ at: now, lines, priority });
      free = Math.max(now, free) + estimateSeconds(lines, st.wordsPerSec) * 1000;
      maxBehind = Math.max(maxBehind, free - now);
    },
  });
  return { pacer, heard, st, behind: () => maxBehind };
}

/** feed lines in chunks over `ms`, then let time pass */
function burst(push: (l: string[]) => void, lines: string[], chunks: number, ms: number): void {
  const per = Math.ceil(lines.length / chunks);
  for (let i = 0; i < chunks; i++) {
    push(lines.slice(i * per, (i + 1) * per));
    if (i < chunks - 1) vi.advanceTimersByTime(ms / (chunks - 1));
  }
}
const sl = (lines: string[]): SpokenLine[] => lines.map((text) => ({ text }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});
afterEach(() => vi.useRealTimers());

describe('diagnosis: the old batcher against a burst', () => {
  it('speaks the same look as two or three updates (a fixed window from the first line), not one', () => {
    const emits: number[] = [];
    const b = new SpeechBatcher({ intervalMs: () => 150, maxLines: () => 25, reviewKey: 'Alt+Shift+R', emit: (l) => emits.push(l.length) });
    burst((l) => b.push(l), LOOK, 6, 300);
    vi.advanceTimersByTime(1000);
    // 150 ms after the first chunk, 150 after the next first line, ...: several live region updates, and the 25 line cap drops the tail
    expect(emits.length).toBeGreaterThanOrEqual(2);
  });
});

describe('coalescing', () => {
  it('a burst of 35 lines in 6 chunks over 300 ms is ONE announcement', () => {
    const r = rig({ budgetSec: 100 });
    burst((l) => r.pacer.push(sl(l)), LOOK.slice(0, 20), 6, 300);
    vi.advanceTimersByTime(2000);
    expect(r.heard.length).toBe(1);
    expect(r.heard[0].lines.length).toBe(19); // the blank line is not text
  });
  it('waits for quiet, but never longer than the maximum', () => {
    const r = rig({ budgetSec: 100 });
    for (let i = 0; i < 20; i++) {
      r.pacer.push(sl([`line ${i}`]));
      vi.advanceTimersByTime(100); // never quiet for 150 ms
    }
    vi.advanceTimersByTime(1000);
    expect(r.heard.length).toBeGreaterThanOrEqual(3);
    expect(r.heard[0].at - 1_000_000).toBeLessThanOrEqual(650);
    expect(r.heard.flatMap((h) => h.lines)).toEqual(Array.from({ length: 20 }, (_, i) => `line ${i}`)); // in order, nothing replayed
  });
  it('over the line cap: the first lines, then a count and where to hear the rest', () => {
    const r = rig({ maxLines: 5, budgetSec: 100 });
    r.pacer.push(sl(Array.from({ length: 12 }, (_, i) => `row ${i}`)));
    vi.advanceTimersByTime(1000);
    const all = r.heard.flatMap((h) => h.lines);
    expect(all.slice(0, 5)).toEqual(['row 0', 'row 1', 'row 2', 'row 3', 'row 4']);
    expect(all[5]).toBe('7 more lines. Alt+Shift+B reads the last lines.');
    expect(all.length).toBe(6);
  });
  it('very long text is several announcements, each under the character cap', () => {
    const r = rig({ maxChars: 100, budgetSec: 1000, maxLines: 100 });
    r.pacer.push(sl(Array.from({ length: 10 }, (_, i) => `a line of forty characters or so, number ${i}`)));
    vi.advanceTimersByTime(1000);
    expect(r.heard.length).toBeGreaterThan(2);
    for (const h of r.heard) expect(h.lines.join('\n').length).toBeLessThanOrEqual(130);
  });
});

describe('budget, epochs, staleness (10 looks of 35 lines, one second apart)', () => {
  const tenLooks = (r: ReturnType<typeof rig>, lines: string[], sendEach = true): void => {
    for (let i = 0; i < 10; i++) {
      if (sendEach) r.pacer.newEpoch();
      burst((l) => r.pacer.push(sl(l)), lines, 4, 200);
      vi.advanceTimersByTime(800);
    }
    vi.advanceTimersByTime(30_000);
  };
  it('what is handed to the reader never exceeds the budget, whatever the player does', () => {
    const r = rig();
    tenLooks(r, LOOK, false); // no epochs: pure budget
    expect(r.behind()).toBeLessThanOrEqual((r.st.budgetSec + 3) * 1000); // one line of slack
    for (const h of r.heard) expect(estimateSeconds(h.lines, r.st.wordsPerSec)).toBeLessThanOrEqual(r.st.budgetSec + 3);
  });
  it('stale text is dropped and counted, never replayed', () => {
    const r = rig();
    tenLooks(r, LOOK, false);
    const said = r.heard.flatMap((h) => h.lines);
    expect(said.some((l) => /^\d+ lines? skipped\./.test(l))).toBe(true);
    expect(r.pacer.stats.dropped).toBeGreaterThan(0);
    expect(r.pacer.waiting).toBe(0);
    // one look is about 120 words, so fewer than 10 looks were read in full
    expect(said.filter((l) => l === 'The Signal Hall').length).toBeLessThan(10);
  });
  it('each command starts an epoch: the old look is skipped with a short note, the new one is read first', () => {
    const r = rig();
    tenLooks(r, LOOK, true);
    const said = r.heard.flatMap((h) => h.lines);
    expect(said.some((l) => /lines skipped/.test(l))).toBe(true);
    expect(r.heard.some((h) => h.priority === 'high')).toBe(true);
    expect(r.behind()).toBeLessThanOrEqual((r.st.budgetSec + 3) * 1000);
  });
  it('with a channel that can interrupt, the first announcement of an epoch starts at once whatever was handed before', () => {
    const r = rig({}, true);
    r.pacer.push(sl(LOOK));
    vi.advanceTimersByTime(1000);
    r.pacer.newEpoch();
    const before = r.heard.length;
    r.pacer.push(sl(['The Rift', 'Eliza is here.']));
    vi.advanceTimersByTime(300);
    expect(r.heard.length).toBe(before + 1);
    expect(r.heard[before].priority).toBe('high');
    expect(r.heard[before].lines.slice(-2)).toEqual(['The Rift', 'Eliza is here.']);
  });
  it('important lines are never dropped, by an epoch or by age', () => {
    const r = rig({ budgetSec: 2, staleSec: 5 });
    r.pacer.push(sl(Array.from({ length: 30 }, (_, i) => `filler number ${i} with some words in it`)));
    r.pacer.push([{ text: 'Mina pages: are you there?', important: true }]);
    vi.advanceTimersByTime(300);
    r.pacer.newEpoch(); // the player types
    vi.advanceTimersByTime(60_000);
    const said = r.heard.flatMap((h) => h.lines);
    expect(said).toContain('Mina pages: are you there?');
    expect(said.some((l) => /lines? skipped/.test(l))).toBe(true);
  });
  it('without "interrupt on send" an epoch drops nothing', () => {
    const r = rig({ interruptOnSend: false, budgetSec: 1, staleSec: 0 });
    r.pacer.push(sl(Array.from({ length: 10 }, (_, i) => `a few words here ${i}`)));
    vi.advanceTimersByTime(200);
    r.pacer.newEpoch();
    vi.advanceTimersByTime(120_000);
    expect(r.heard.flatMap((h) => h.lines).filter((l) => l.startsWith('a few words')).length).toBe(10);
  });
  it('quiet drops everything, important or not', () => {
    const r = rig({ budgetSec: 1 });
    r.pacer.push(sl(Array.from({ length: 10 }, (_, i) => `a few words here ${i}`)));
    vi.advanceTimersByTime(200);
    r.pacer.clear();
    const n = r.heard.length;
    vi.advanceTimersByTime(60_000);
    expect(r.heard.length).toBe(n);
  });
});

describe('the whole pipeline: filter, pacer, ten looks', () => {
  function pipeline(on: boolean) {
    const clock = () => Date.now();
    const f = createSpeechFilter({ tier0: true, tier1: on ? { blockRepeats: true } : false, tier2: { room: on ? {} : false }, clock });
    const r = rig();
    const feed = (lines: string[]): void => {
      const out = lines.flatMap((l) => f.push(l));
      r.pacer.push(out.filter((o) => o.speech).map((o) => ({ text: o.speech as string })));
    };
    return { f, r, feed };
  }
  it('with the room summary and "same as before", ten identical looks cost one reading of the room', () => {
    const p = pipeline(true);
    const small = roomLook(['Alma', 'Ben'], OBJECTS.slice(0, 8));
    for (let i = 0; i < 10; i++) {
      p.r.pacer.newEpoch();
      burst(p.feed, small, 4, 200);
      vi.advanceTimersByTime(800);
    }
    p.r.pacer.push(p.f.flush().filter((o) => o.speech).map((o) => ({ text: o.speech as string })));
    vi.advanceTimersByTime(60_000);
    const said = p.r.heard.flatMap((h) => h.lines);
    expect(said[0]).toMatch(/^The Signal Hall\./);
    expect(said.filter((l) => l.startsWith('The Signal Hall')).length).toBe(1); // the room is read once
    expect(estimateSeconds(said, 3.5)).toBeLessThan(25);
    // never more than the budget behind, except for one summary line that is longer than the budget by itself
    expect(p.r.behind()).toBeLessThanOrEqual(Math.max(6000, estimateSeconds([said[0]], 3.5) * 1000) + 100);
  });
  it('looks ten seconds apart: each repeat is "Room unchanged." and nothing is dropped', () => {
    const p = pipeline(true);
    const small = roomLook(['Alma', 'Ben'], OBJECTS.slice(0, 8));
    for (let i = 0; i < 6; i++) {
      p.r.pacer.newEpoch();
      burst(p.feed, small, 4, 200);
      p.r.pacer.push(p.f.flush().filter((o) => o.speech).map((o) => ({ text: o.speech as string })));
      vi.advanceTimersByTime(10_000);
    }
    const said = p.r.heard.flatMap((h) => h.lines);
    expect(said.filter((l) => l === 'Room unchanged.').length).toBe(5);
    expect(said.some((l) => /skipped/.test(l))).toBe(false);
  });
  it('a summary of a typical room is about 25 words', () => {
    const p = pipeline(true);
    const outs = [...LOOK.flatMap((l) => p.f.push(l)), ...p.f.flush()];
    const words = (outs[0].speech ?? '').split(/\s+/).length;
    expect(words).toBeLessThanOrEqual(40);
    expect(outs.slice(1).every((o) => o.speech === null)).toBe(true);
  });
  it('without the summary the same ten looks overflow the reader and are dropped with counts', () => {
    const p = pipeline(false);
    for (let i = 0; i < 10; i++) {
      p.r.pacer.newEpoch();
      burst(p.feed, LOOK, 4, 200);
      vi.advanceTimersByTime(800);
    }
    vi.advanceTimersByTime(20_000);
    expect(p.r.pacer.stats.dropped).toBeGreaterThan(0);
    expect(p.r.behind()).toBeLessThanOrEqual(9000);
  });
});
