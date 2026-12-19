import { describe, expect, it } from 'vitest';
import { QUIET_MS, settle, caughtUp, firstAfter, heldTop, moreFollow, moreKey, morePage, pageRows, pausedAria, pausedLabel, waitingRows } from '../src/lib/more';
import type { MoreState, Rows } from '../src/lib/more';
import { INITIAL_PAUSE, pauseReducer } from '../src/lib/pause';
import { applyTfVar, tfVars, useTfMore } from '../src/lib/tfvars';

const VIEW = 400;
const LH = 20;
/** rows seq 1..n; `tall` maps a seq to its height (a picture); every other row is one line */
const mk = (n: number, tall: Record<number, number> = {}): Rows & { heights: number[] } => {
  const heights = Array.from({ length: n }, (_, i) => tall[i + 1] ?? LH);
  return { count: n, seqAt: (i) => i + 1, heightAt: (i) => heights[i], heights };
};

describe('the pager (/more on), anchored by row', () => {
  it('follows until a screenful has arrived since the anchor row, then holds with the first unseen row on top', () => {
    const s: MoreState = caughtUp(10); // the player has seen rows 1..10
    expect(moreFollow(s, mk(25), VIEW).action).toEqual({ kind: 'follow' }); // 15 rows = 300px
    const r = moreFollow(s, mk(31), VIEW); // 21 rows = 420px
    expect(r.action).toEqual({ kind: 'hold', top: 10 }); // row index 10 = seq 11, the first unseen
    expect(r.state).toMatchObject({ held: true, topSeq: 11 });
  });

  it('a burst far larger than a screen holds at once at the anchor row, not where the pixels drifted to', () => {
    const s = caughtUp(1); // the welcome line was seen
    const rows = mk(123);
    const r = moreFollow(s, rows, VIEW);
    expect(r.action).toEqual({ kind: 'hold', top: 1 }); // seq 2 on top
    // 20 rows fit a 400px page: 121 rows after the welcome line, 20 shown, 102 waiting
    expect(pageRows(rows, 1, VIEW)).toBe(20);
    expect(waitingRows(rows, 1, VIEW)).toBe(102);
  });

  it('counts a tall row by its height, and waiting rows by index (a picture is one row)', () => {
    const s = caughtUp(5);
    expect(moreFollow(s, mk(6, { 6: 420 }), VIEW).action.kind).toBe('hold'); // one 420px picture fills the screen
    expect(moreFollow(s, mk(10), VIEW).action.kind).toBe('follow');
    const rows = mk(40, { 12: 300 });
    // from row 10: 2 lines + 300px picture + lines up to 400px: 40 + 300 + 3 lines... whole rows only
    const shown = pageRows(rows, 9, VIEW);
    expect(waitingRows(rows, 9, VIEW)).toBe(40 - 9 - shown);
    expect(shown).toBeLessThan(20);
  });

  it('does nothing more while held, and re-reads the same row after the sizes change', () => {
    const held: MoreState = { anchorSeq: 10, held: true, topSeq: 11 };
    expect(moreFollow(held, mk(200), VIEW).action.kind).toBe('none');
    const before = mk(60);
    expect(heldTop(held, before)).toBe(10);
    // the rows above are measured taller (wrapped): the held row is still the row, the count is still rows
    const after = mk(60, { 3: 90, 7: 120 });
    expect(heldTop(held, after)).toBe(10);
    expect(waitingRows(after, 10, VIEW)).toBe(60 - 10 - pageRows(after, 10, VIEW));
  });

  it('pages from the first row after the page shown, and catches up when what is left fits one screen', () => {
    const rows = mk(70);
    let s: MoreState = { anchorSeq: 10, held: true, topSeq: 11 };
    let p = morePage(s, rows, VIEW); // page 1 = rows 11..30
    expect(p).toMatchObject({ top: 30, caught: false });
    expect(p.state.topSeq).toBe(31);
    s = p.state;
    p = morePage(s, rows, VIEW); // page 2 = rows 31..50; 20 rows remain = exactly one screen: caught up
    expect(p.caught).toBe(true);
    expect(p.state).toEqual({ anchorSeq: 70, held: false, topSeq: 70 });
    // a new screen is counted from the new anchor
    expect(moreFollow(p.state, mk(85), VIEW).action.kind).toBe('follow');
    expect(moreFollow(p.state, mk(91), VIEW).action).toEqual({ kind: 'hold', top: 70 });
  });

  it('an anchor that has scrolled out of the buffer, or fractional local seqs, still work', () => {
    const rows: Rows = { count: 30, seqAt: (i) => 100 + i, heightAt: () => LH };
    expect(firstAfter(rows, 5)).toBe(0);
    expect(firstAfter(rows, 110)).toBe(11);
    expect(moreFollow(caughtUp(105), rows, VIEW).action).toEqual({ kind: 'hold', top: 6 }); // 24 rows = 480px
    expect(moreFollow(caughtUp(112.5), rows, VIEW).action).toEqual({ kind: 'follow' }); // a fractional anchor: rows after it only
  });
});

describe('a quiet spell', () => {
  it('counts what was on screen as read, so a burst after it starts at its own first row', () => {
    const s = caughtUp(10);
    expect(settle(s, 12, QUIET_MS)).toMatchObject({ anchorSeq: 12, topSeq: 12 });
    expect(settle(s, 12, QUIET_MS - 1)).toBe(s); // output still flowing: not read yet
    expect(settle({ ...s, held: true }, 12, 5000).anchorSeq).toBe(10);
    const r = moreFollow(settle(s, 12, 2000), mk(140), VIEW);
    expect(r.action).toEqual({ kind: 'hold', top: 12 }); // seq 13 first
  });
});

describe('pause state with the pager', () => {
  it('holds with a count, ignores line counts and scrolling inside the held text, and lets go at the live end', () => {
    let s = pauseReducer(INITIAL_PAUSE, { type: 'hold', unread: 7 });
    expect(s).toEqual({ paused: true, unread: 7, more: true });
    expect(pauseReducer(s, { type: 'lines', count: 3 })).toBe(s);
    expect(pauseReducer(s, { type: 'scroll', atBottom: false, movedUp: true, enabled: false })).toBe(s);
    expect(pauseReducer(s, { type: 'scroll', atBottom: false, movedUp: false, enabled: true })).toBe(s);
    s = pauseReducer(s, { type: 'hold', unread: 4 });
    expect(s.unread).toBe(4);
    expect(pauseReducer(s, { type: 'scroll', atBottom: true, movedUp: false, enabled: false })).toEqual(INITIAL_PAUSE);
    expect(pauseReducer(s, { type: 'jump' })).toEqual(INITIAL_PAUSE);
  });

  it('coexists with pause-on-scroll: scrolling up pauses as before, with or without the pager on', () => {
    const s = pauseReducer(INITIAL_PAUSE, { type: 'scroll', atBottom: false, movedUp: true, enabled: true });
    expect(s).toEqual({ paused: true, unread: 0 });
    expect(pauseReducer(s, { type: 'lines', count: 2 }).unread).toBe(2);
    expect(pauseReducer(s, { type: 'scroll', atBottom: true, movedUp: false, enabled: true })).toEqual(INITIAL_PAUSE);
    // the pager needs no pauseOnScroll: a hold works with the preference off
    expect(pauseReducer(INITIAL_PAUSE, { type: 'hold', unread: 1 }).paused).toBe(true);
  });
});

describe('the more variable', () => {
  it('turns the pager on and off, observably, and wrappunct is accepted', () => {
    const root = document.createElement('div');
    expect(tfVars.more).toBe(false);
    applyTfVar('more', 'on', root);
    expect(useTfMore.getState().more).toBe(true);
    applyTfVar('more', '0', root);
    expect(useTfMore.getState().more).toBe(false);
    applyTfVar('more', '1', root);
    expect(tfVars.more).toBe(true);
    applyTfVar('more', 'off', root);
    expect(tfVars.more).toBe(false);
    applyTfVar('wrappunct', '1', root);
  });
});

describe('keys and the indicator', () => {
  const key = (k: string, extra: Partial<KeyboardEventInit> = {}) => ({ key: k, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...extra });
  const tgt = { held: true, inOutput: false, inInput: false, inputEmpty: true, control: false };

  it('Space and Tab page only a held pane, and in the input only when it is empty', () => {
    expect(moreKey(key(' '), { ...tgt, inInput: true })).toBe(true);
    expect(moreKey(key('Tab'), { ...tgt, inInput: true })).toBe(true);
    expect(moreKey(key(' '), { ...tgt, inInput: true, inputEmpty: false })).toBe(false);
    expect(moreKey(key(' '), { ...tgt, inInput: true, held: false })).toBe(false);
    expect(moreKey(key(' ', { shiftKey: true }), tgt)).toBe(false);
    expect(moreKey(key(' ', { ctrlKey: true }), tgt)).toBe(false);
    expect(moreKey(key('a'), tgt)).toBe(false);
    expect(moreKey(key(' '), { ...tgt, control: true })).toBe(false); // Space on a button presses it
    expect(moreKey(key(' '), { ...tgt, inOutput: true, control: false })).toBe(true);
  });

  it('labels the pager and keeps the old text for pause-on-scroll', () => {
    expect(pausedLabel({ paused: true, unread: 12, more: true })).toBe('--More-- (12)');
    expect(pausedLabel({ paused: true, unread: 3 })).toBe('3 new lines \u00b7 jump to live (End)');
    expect(pausedLabel({ paused: true, unread: 0 })).toBe('Paused \u00b7 jump to live (End)');
    expect(pausedAria(1)).toBe('More: 1 line waiting, press Page Down');
    expect(pausedAria(5)).toBe('More: 5 lines waiting, press Page Down');
  });
});
