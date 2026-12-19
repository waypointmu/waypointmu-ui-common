import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ActivityTracker,
  countsText,
  DEFAULT_TEMPLATE,
  effectiveFreq,
  IMPORTANT_GAP_MS,
  importantReason,
  renderTemplate,
  validateTemplate,
} from '../src/a11y/activity';
import type { ActivityPrefs, Cue } from '../src/a11y/activity';
import { A11Y_KEYS, a11yKeyAction } from '../src/a11y/keys';
import { DEFAULT_A11Y, sanitize } from '../src/a11y/store';
import { activityText, parseAccessibilityCommand } from '../src/a11y/commands';
import { resetStores, useSessions } from '../src/state/stores';
import type { SessionInfo } from '../src/api/types';

type P = ActivityPrefs & { activityCue: Cue };
const base = (o: Partial<P> = {}): P => ({
  activityFreq: 'once',
  activityEvery: 30,
  worldFreq: {},
  activityTemplate: DEFAULT_TEMPLATE,
  importantWords: '',
  activityCue: 'speak',
  ...o,
});

function rig(p: Partial<P> = {}) {
  const said: string[] = [];
  let cues = 0;
  let prefs = base(p);
  const t = new ActivityTracker({ say: (s) => said.push(s), cue: () => cues++ }, () => prefs);
  return { t, said, cues: () => cues, set: (o: Partial<P>) => (prefs = { ...prefs, ...o }) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});
afterEach(() => vi.useRealTimers());

describe('the sentence', () => {
  it('defaults to "Activity detected in {world}"', () => {
    expect(renderTemplate(DEFAULT_TEMPLATE, 'Trek')).toBe('Activity detected in Trek');
    expect(DEFAULT_A11Y.activityTemplate).toBe(DEFAULT_TEMPLATE);
  });
  it('is validated: needs {world}, no other placeholder, not empty, not huge', () => {
    expect(validateTemplate('Something in {world} happened')).toBeNull();
    expect(validateTemplate('')).toMatch(/empty/);
    expect(validateTemplate('   ')).toMatch(/empty/);
    expect(validateTemplate('Activity')).toMatch(/\{world\}/);
    expect(validateTemplate('{world} {user}')).toMatch(/Unknown placeholder \{user\}/);
    expect(validateTemplate('{world} {')).toMatch(/brace/);
    expect(validateTemplate(`{world}${'x'.repeat(300)}`)).toMatch(/longer/);
  });
  it('a stored invalid sentence falls back to the default; a valid one is kept', () => {
    expect(sanitize({ activityTemplate: 'nothing' }).activityTemplate).toBe(DEFAULT_TEMPLATE);
    expect(sanitize({ activityTemplate: '{world} is busy' }).activityTemplate).toBe('{world} is busy');
  });
  it('sanitize bounds the frequency settings', () => {
    const s = sanitize({ activityFreq: 'bogus', activityEvery: 1, cueVolume: 900, worldFreq: { A: 'important', B: 'x', C: 'inherit' }, activityCue: 'both' });
    expect(s.activityFreq).toBe('once');
    expect(s.activityEvery).toBe(5);
    expect(s.cueVolume).toBe(100);
    expect(s.worldFreq).toEqual({ A: 'important' });
    expect(s.activityCue).toBe('both');
    expect(sanitize({ activityEvery: 5000 }).activityEvery).toBe(600);
  });
  it('the defaults keep the current behaviour except the wording and once-until-visit', () => {
    expect(DEFAULT_A11Y.activityFreq).toBe('once');
    expect(DEFAULT_A11Y.speakOtherWorlds).toBe(true);
    expect(DEFAULT_A11Y.activityCue).toBe('speak');
  });
});

describe('frequency', () => {
  it('Every time: each batch', () => {
    const r = rig({ activityFreq: 'every' });
    r.t.text('b', 'Trek');
    r.t.text('b', 'Trek');
    expect(r.said).toEqual(['Activity detected in Trek', 'Activity detected in Trek']);
  });
  it('Once: until that world is visited', () => {
    const r = rig();
    r.t.text('b', 'Trek');
    vi.advanceTimersByTime(3_600_000);
    r.t.text('b', 'Trek');
    expect(r.said).toHaveLength(1);
    r.t.text('c', 'Home'); // another world has its own memory
    expect(r.said).toHaveLength(2);
    r.t.visit('b');
    r.t.text('b', 'Trek');
    expect(r.said).toHaveLength(3);
  });
  it('At most once every N seconds', () => {
    const r = rig({ activityFreq: 'interval', activityEvery: 10 });
    r.t.text('b', 'Trek');
    vi.advanceTimersByTime(9_000);
    r.t.text('b', 'Trek');
    expect(r.said).toHaveLength(1);
    vi.advanceTimersByTime(1_000);
    r.t.text('b', 'Trek');
    expect(r.said).toHaveLength(2);
  });
  it('Never', () => {
    const r = rig({ activityFreq: 'never' });
    r.t.text('b', 'Trek');
    expect(r.said).toEqual([]);
  });
  it('a per-world choice overrides the global one; inherit follows it', () => {
    const r = rig({ activityFreq: 'never', worldFreq: { Trek: 'every', Home: 'inherit', Quiet: 'important' } });
    r.t.text('b', 'Trek');
    r.t.text('c', 'Home');
    r.t.text('d', 'Quiet');
    expect(r.said).toEqual(['Activity detected in Trek']);
    expect(effectiveFreq(base({ worldFreq: { A: 'inherit' } }), 'A')).toBe('once');
    expect(effectiveFreq(base({ worldFreq: { A: 'important' } }), 'A')).toBe('important');
  });
  it('uses the custom sentence', () => {
    const r = rig({ activityTemplate: '{world} has news' });
    r.t.text('b', 'Trek');
    expect(r.said).toEqual(['Trek has news']);
  });
  it('the cue: Speak speaks, Sound only beeps, Both does both', () => {
    for (const [cue, said, beeps] of [['speak', 1, 0], ['sound', 0, 1], ['both', 1, 1]] as const) {
      const r = rig({ activityCue: cue });
      r.t.text('b', 'Trek');
      expect([r.said.length, r.cues()]).toEqual([said, beeps]);
    }
  });
});

describe('important lines', () => {
  it('are announced at once with the world name, even for Never, Once (already announced) and a quiet world', () => {
    for (const f of ['never', 'once'] as const) {
      const r = rig({ activityFreq: f, worldFreq: { Trek: 'important' } });
      r.t.text('b', 'Trek');
      r.t.important('b', 'Trek', 'Bob pages: hi');
      expect(r.said).toEqual(['Trek: Bob pages: hi']);
    }
    const r = rig();
    r.t.text('b', 'Trek');
    r.t.important('b', 'Trek', 'Bob whispers: psst'); // right after the previous announcement
    expect(r.said).toEqual(['Activity detected in Trek', 'Trek: Bob whispers: psst']);
  });
  it('are rate limited to one per 2 s per world, then summarised', () => {
    const r = rig();
    r.t.important('b', 'Trek', 'one');
    r.t.important('b', 'Trek', 'two');
    r.t.important('b', 'Trek', 'three');
    r.t.important('c', 'Home', 'other world is separate');
    expect(r.said).toEqual(['Trek: one', 'Home: other world is separate']);
    vi.advanceTimersByTime(IMPORTANT_GAP_MS);
    expect(r.said).toEqual(['Trek: one', 'Home: other world is separate', 'Trek: 2 more important lines']);
    vi.advanceTimersByTime(10_000);
    expect(r.said).toHaveLength(3); // nothing more is held
    r.t.important('b', 'Trek', 'later');
    expect(r.said[3]).toBe('Trek: later');
  });
  it('visiting the world drops what was held', () => {
    const r = rig();
    r.t.important('b', 'Trek', 'one');
    r.t.important('b', 'Trek', 'two');
    r.t.visit('b');
    vi.advanceTimersByTime(5000);
    expect(r.said).toEqual(['Trek: one']);
  });
  it('what counts: pages, whispers, my character name, my words, and not ordinary text', () => {
    const c = { charName: 'Zed', words: ['dragon', 'help me'] };
    expect(importantReason('Bob pages: hello', c)).toBe('page');
    expect(importantReason('From afar, Bob pages: hello', c)).toBe('page');
    expect(importantReason('Bob pages (to you and Al): hello', c)).toBe('page');
    expect(importantReason('Bob whispers: hello', c)).toBe('page');
    expect(importantReason('Bob whispers, "hello"', c)).toBe('page');
    expect(importantReason('Someone says, "zed, look"', c)).toBe('name');
    expect(importantReason('A Dragon roars.', c)).toBe('word');
    expect(importantReason('Please help me now', c)).toBe('word');
    expect(importantReason('The zedonk grazes.', c)).toBeNull(); // whole words only
    expect(importantReason('You see a plain room. Bob paged earlier.', c)).toBeNull();
    expect(importantReason('The pages of the book turn: a whisper.', { words: [] })).toBeNull();
  });
});

describe('the counts', () => {
  it('reads every world', () => {
    expect(countsText([{ name: 'Trek', unread: 12 }, { name: 'Home', unread: 0 }])).toBe('Trek 12 new lines; Home none');
    expect(countsText([{ name: 'Trek', unread: 1 }])).toBe('Trek 1 new line');
    expect(countsText([])).toBe('No worlds are open.');
  });
  it('/accessibility activity and Alt+Shift+W, from the sessions', () => {
    resetStores();
    for (const [id, name, unread] of [['a', 'Trek', 12], ['b', 'Home', 0]] as const)
      useSessions.getState().upsert({ id, name, host: 'h', port: 1, tls: false, state: 'connected', startedAt: 1, unread } as SessionInfo);
    expect(activityText()).toBe('Trek 12 new lines; Home none');
    expect(parseAccessibilityCommand('/accessibility activity')).toBe('activity');
    expect(a11yKeyAction({ key: 'w', code: 'KeyW', altKey: true, shiftKey: true }, true)).toBe('activity');
    expect(A11Y_KEYS.KeyW.label).toBe('Alt+Shift+W');
  });
});
