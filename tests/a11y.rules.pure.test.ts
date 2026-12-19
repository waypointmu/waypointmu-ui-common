import { describe, expect, it } from 'vitest';
import { blankDraft, bodyOf, defOf, draftOf, escapeRegex, nameFor, nextNumber, parseName, patternOf, regexOf, sayBody, testRule, validate } from '../src/a11y/rules/model';
import type { RuleDraft } from '../src/a11y/rules/model';
import { TEMPLATES, defaultValues, listOf, missingField, templateById } from '../src/a11y/rules/templates';
import type { Values } from '../src/a11y/rules/templates';
import { maySay, resetAnnotationLimits, sayText, spokenFor, SAY_LIMIT } from '../src/a11y/annotation';
import type { A11yRuleInfo, Line } from '../src/api/types';

const d = (p: Partial<RuleDraft>): RuleDraft => ({ ...blankDraft(), ...p });

describe('the TinyFugue text of a rule (golden)', () => {
  it('contains, starts with, wildcard and regular expression', () => {
    const say = { say: 'Heard {0}', important: true };
    expect(defOf(d({ match: 'contains', pattern: 'a.b', ...say }), 'a11y_1', 'moo')).toBe("/def -F -mregexp -t'a\\.b' -wmoo a11y_1 = /a11y say -i Heard %*");
    expect(defOf(d({ match: 'starts', pattern: '<Public>', mute: true, scope: 'all' }), 'a11y_2', 'moo')).toBe("/def -F -mregexp -t'^<Public>' a11y_2 = /a11y mute");
    expect(defOf(d({ match: 'wildcard', pattern: '* pages: *', say: 'Page from {1}', important: true, category: 'page' }), 'a11y_3', 'moo')).toBe(
      "/def -F -mregexp -t'^(.*) pages: (.*)$' -wmoo a11y_3 = /a11y category page %; /a11y say -i Page from %{P1}",
    );
    expect(defOf(d({ match: 'regex', pattern: '^(\\S+) pages', say: '{1}', caseless: true, sound: true }), 'a11y_4', 'moo')).toBe(
      "/def -F -mregexp -t'(?i)^(\\S+) pages' -wmoo a11y_4 = /a11y sound %; /a11y say %{P1}",
    );
  });
  it('a hook, a disabled rule, the line too, a percent sign, a pattern with a single quote', () => {
    expect(defOf(d({ hook: 'DISCONNECT', say: 'Connection lost', important: true, category: 'system' }), 'a11y_5_DISCONNECT', 'moo')).toBe(
      '/def -F -hDISCONNECT -wmoo a11y_5_DISCONNECT = /a11y category system %; /a11y say -i Connection lost',
    );
    expect(defOf(d({ pattern: 'x', say: '100% sure', also: true, scope: 'all' }), 'a11y_6', '', false)).toBe("/def -E0 -F -mregexp -t'x' a11y_6 = /a11y say -a 100%% sure");
    expect(defOf(d({ pattern: "it's", say: 'x' }), 'a11y_7', '')).toBe(`/def -F -mregexp -t"it's" a11y_7 = /a11y say x`);
  });
  it('escapes, converts and numbers', () => {
    expect(escapeRegex('a+b(c)')).toBe('a\\+b\\(c\\)');
    expect(regexOf('wildcard', 'a?b*')).toBe('^a(.)b(.*)$');
    expect(patternOf(d({ match: 'contains', pattern: 'Rowan', caseless: true }))).toBe('(?i)Rowan');
    expect(sayBody('{0} and {2} 50%\nnext')).toBe('%* and %{P2} 50%% next');
    expect(nextNumber([{ name: 'a11y_2' }, { name: 'a11y_9_CONNECT' }, { name: 'x' }])).toBe(10);
    expect(nameFor(3)).toBe('a11y_3');
    expect(parseName('a11y_3_DISCONNECT')).toEqual({ n: 3, hook: 'DISCONNECT' });
    expect(parseName('other')).toBeNull();
  });
  it('reads a rule back from what the engine reports', () => {
    const base = d({ match: 'regex', pattern: '^(\\S+) pages', say: 'Page from {1} (100%)', important: true, also: true, sound: true, category: 'page', caseless: true, scope: 'world' });
    const text = defOf(base, 'a11y_1', 'moo');
    const info: A11yRuleInfo = {
      name: 'a11y_1',
      pattern: patternOf(base),
      style: 'regexp',
      hook: false,
      body: text.split(' = ')[1],
      world: 'moo',
      enabled: true,
      priority: 1,
    };
    const back = draftOf(info);
    expect(back).toMatchObject({ match: 'regex', pattern: '^(\\S+) pages', say: 'Page from {1} (100%)', important: true, also: true, sound: true, category: 'page', caseless: true, scope: 'world' });
    expect(defOf(back, 'a11y_1', 'moo')).toBe(text);
  });
});

describe('validation', () => {
  it('rejects an empty pattern, a bad regular expression, both quotes, a rule that does nothing, a bad category', () => {
    expect(validate(d({ say: 'x' }))?.field).toBe('pattern');
    const bad = validate(d({ match: 'regex', pattern: '(unclosed', say: 'x' }));
    expect(bad?.field).toBe('pattern');
    expect(bad?.text).toMatch(/not a valid regular expression/);
    expect(validate(d({ pattern: `a'b"c`, say: 'x' }))?.text).toMatch(/both a single and a double quote/);
    expect(validate(d({ pattern: 'a' }))?.field).toBe('say');
    expect(validate(d({ pattern: 'a', say: 'x', category: 'Bad Cat' }))?.field).toBe('category');
    expect(validate(d({ pattern: 'a', mute: true }))).toBeNull();
    expect(validate(d({ hook: 'CONNECT', say: 'hi' }))).toBeNull();
  });
});

describe('the sample line test', () => {
  it('says what would be said, with captures', () => {
    const t = testRule(d({ match: 'regex', pattern: '^(\\S+) pages: (.*)$', say: 'Page from {1}', important: true }), 'Dana pages: hi');
    expect(t).toMatchObject({ matched: true, say: 'Page from Dana', important: true });
    expect(t.text).toBe('Would say: Page from Dana (important).');
    expect(testRule(d({ pattern: 'zzz', say: 'x' }), 'Dana pages: hi').matched).toBe(false);
    expect(testRule(d({ pattern: 'Rowan', caseless: true, say: '{0}', sound: true }), 'ROWAN waves').text).toBe('Would say: ROWAN waves. Would play a sound.');
    expect(testRule(d({ hook: 'CONNECT', say: 'x' }), 'x').matched).toBe(false);
  });
});

/** A sample line each template should catch, and who/what it should pick out. */
const SAMPLES: Record<string, { values?: Values; line: string; say: string; no?: string }[]> = {
  page: [
    { line: 'Dana pages: are you there?', say: 'Page from Dana' },
    { line: 'From afar, Dana pages: hello', say: 'Page from Dana' },
    { line: 'Dana pages (to you and Bob): hi both', say: 'Page from Dana', no: 'Dana says, "pages: hello"' },
  ],
  room: [
    { line: 'Dana says, "Hello everyone."', say: 'Dana says: Hello everyone.' },
    { line: 'Dana asks, "Anyone?"', say: 'Dana says: Anyone?' },
    { line: 'Dana exclaims, "Look out!"', say: 'Dana says: Look out!', no: 'You say, "hello"' },
  ],
  person: [{ values: { person: 'Dana', say: '{0}' }, line: 'Dana says, "Over here!"', say: 'Dana says, "Over here!"', no: 'Danaoth says, "x"' }],
  mention: [{ values: { words: 'Rowan, Ro', say: 'Mention: {0}', sound: true }, line: 'Someone mentioned rowan in the hall.', say: 'Mention: Someone mentioned rowan in the hall.', no: 'Rowanberry jam' }],
  channel: [
    { values: { channel: '<Public>', how: 'short', say: 'Channel: {1}' }, line: '<Public> Dana: anyone around?', say: 'Channel: Dana: anyone around?' },
    { values: { channel: '<Public>', how: 'mute' }, line: '<Public> Dana: anyone around?', say: '', no: '<Help> Dana: hi' },
  ],
  arrive: [{ line: 'Dana has arrived.', say: 'Dana arrived' }],
  combat: [{ values: { pattern: 'hits you', say: 'Hit: {0}' }, line: 'The goblin hits you for 7 damage.', say: 'Hit: The goblin hits you for 7 damage.', no: 'You hit the goblin.' }],
  custom: [{ values: { pattern: 'ding', say: '{0}' }, line: 'ding dong', say: 'ding dong' }],
};

describe('templates', () => {
  it('are a data table with unique ids and every field described', () => {
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    expect(TEMPLATES.map((t) => t.id)).toEqual(['page', 'room', 'person', 'mention', 'channel', 'arrive', 'combat', 'connection', 'custom']);
    for (const t of TEMPLATES) {
      expect(t.label && t.description).toBeTruthy();
      expect(templateById(t.id)).toBe(t);
      for (const f of t.fields) expect(f.label).toBeTruthy();
    }
  });
  it('the first template is the page one, ready to save with its defaults', () => {
    expect(TEMPLATES[0].id).toBe('page');
    expect(missingField(TEMPLATES[0], defaultValues(TEMPLATES[0]))).toBeNull();
    expect(defOf(TEMPLATES[0].build(defaultValues(TEMPLATES[0]))[0], 'a11y_1', 'moo')).toBe(
      "/def -F -mregexp -t'^(?:From afar, )?(.+?) pages(?: \\([^)]*\\))?: ' -wmoo a11y_1 = /a11y category page %; /a11y say -i Page from %{P1}",
    );
  });
  for (const [id, cases] of Object.entries(SAMPLES)) {
    it(`${id}: generates valid rules that match the sample lines`, () => {
      const t = templateById(id)!;
      for (const c of cases) {
        const v = { ...defaultValues(t), ...c.values };
        expect(missingField(t, v)).toBeNull();
        const drafts = t.build(v);
        expect(drafts.length).toBeGreaterThan(0);
        for (const x of drafts) expect(validate(x)).toBeNull();
        const r = testRule(drafts[0], c.line);
        expect(r.matched).toBe(true);
        expect(r.say).toBe(c.say);
        if (c.no) expect(testRule(drafts[0], c.no).matched).toBe(false);
        if (id !== 'custom') expect(t.sample).toBeTruthy();
      }
    });
  }
  it('arrivals and departures are two rules, "left" matching its own line only', () => {
    const t = templateById('arrive')!;
    const [a, l] = t.build(defaultValues(t));
    expect(testRule(l, 'Dana has left.').say).toBe('Dana left');
    expect(testRule(a, 'Dana has left.').matched).toBe(false);
    expect(t.build({ arrive: false, leave: true })).toHaveLength(1);
  });
  it('the room template can add poses from named people; the page one "looking for you"', () => {
    const r = templateById('room')!;
    expect(missingField(r, { ...defaultValues(r), poses: true })?.id).toBe('names');
    const both = r.build({ ...defaultValues(r), poses: true, names: 'Dana, Bob' });
    expect(both).toHaveLength(2);
    expect(testRule(both[1], 'Dana waves hello.').say).toBe('Dana waves hello.');
    expect(testRule(both[1], 'Danger ahead').matched).toBe(false);
    const p = templateById('page')!;
    const two = p.build({ ...defaultValues(p), looking: true });
    expect(testRule(two[1], 'You sense that Dana is looking for you in the Hall.').say).toBe('Dana is looking for you');
  });
  it('connection is two hooks, not text', () => {
    const t = templateById('connection')!;
    const ds = t.build(defaultValues(t));
    expect(ds.map((x) => x.hook)).toEqual(['DISCONNECT', 'CONNECT']);
    expect(ds.map((x, i) => defOf(x, nameFor(i + 1, x.hook), 'moo'))).toEqual([
      '/def -F -hDISCONNECT -wmoo a11y_1_DISCONNECT = /a11y category system %; /a11y say -i Connection lost',
      '/def -F -hCONNECT -wmoo a11y_2_CONNECT = /a11y category system %; /a11y say -i Connected',
    ]);
    expect(bodyOf(ds[0])).toBe('/a11y category system %; /a11y say -i Connection lost');
  });
  it('required fields are checked and lists split', () => {
    expect(missingField(templateById('person')!, defaultValues(templateById('person')!))?.id).toBe('person');
    expect(listOf('a, b\n c ,,')).toEqual(['a', 'b', 'c']);
  });
});

const line = (a11y?: Line['a11y']): Line => ({ session: 's', seq: 1, ts: 1, kind: 'game', spans: [{ s: 'x' }], a11y });

describe('what a line annotation changes in speech', () => {
  it('no annotation: the line; mute: nothing; say: the say instead; also: both; important: spoken elsewhere', () => {
    expect(spokenFor(line(), 'hi')).toEqual(['hi']);
    expect(spokenFor(line({ mute: true }), 'hi')).toEqual([]);
    expect(spokenFor(line({ say: 'Page from Dana' }), 'hi')).toEqual(['Page from Dana']);
    expect(spokenFor(line({ say: 'Page', also: true }), 'hi')).toEqual(['Page', 'hi']);
    expect(spokenFor(line({ say: 'Page', important: true }), 'hi')).toEqual([]);
    expect(spokenFor(line({ say: 'Page', important: true, also: true }), 'hi')).toEqual(['hi']);
    expect(spokenFor(line({ category: 'page', sound: 'beep' }), 'hi')).toEqual(['hi']);
    expect(spokenFor(line({ mute: true, say: 'Short' }), 'hi')).toEqual(['Short']);
  });
  it('a say is bounded and rate limited', () => {
    expect(sayText({ say: '  a \n b ' })).toBe('a b');
    expect(sayText({ say: 'x'.repeat(900) })).toHaveLength(500);
    resetAnnotationLimits();
    for (let i = 0; i < SAY_LIMIT.count; i++) expect(maySay(1000 + i)).toBe(true);
    expect(maySay(1100)).toBe(false);
    expect(maySay(1000 + SAY_LIMIT.windowMs + 10)).toBe(true);
  });
});
