import { describe, expect, test } from 'vitest';
import { MAX_REGEX_LENGTH, catastrophicReason, compileRules, exportRules, importRules, testRules, validateRule } from '../../src/a11y/speechfilter';
import type { UserRule } from '../../src/a11y/speechfilter';
import { runLines } from './helpers';

const rule = (o: Partial<UserRule> & { regex?: string }): UserRule => ({
  id: o.id ?? 'r1',
  match: { regex: o.regex ?? '^ping', ...(o.match ?? {}) },
  action: o.action ?? 'ignore',
  ...(o.speak !== undefined ? { speak: o.speak } : {}),
  ...(o.replace !== undefined ? { replace: o.replace } : {}),
  ...(o.sound !== undefined ? { sound: o.sound } : {}),
  ...(o.category !== undefined ? { category: o.category } : {}),
  ...(o.scope !== undefined ? { scope: o.scope } : {}),
  ...(o.priority !== undefined ? { priority: o.priority } : {}),
  ...(o.continue !== undefined ? { continue: o.continue } : {}),
  ...(o.name !== undefined ? { name: o.name } : {}),
  ...(o.enabled !== undefined ? { enabled: o.enabled } : {}),
});

describe('rule validation', () => {
  test('a good rule passes', () => {
    expect(validateRule(rule({}))).toEqual([]);
    expect(validateRule(rule({ action: 'speak', speak: 'ping received' }))).toEqual([]);
    expect(validateRule(rule({ action: 'sound', sound: 'ding-1.v2' }))).toEqual([]);
  });
  test('catastrophic patterns are refused', () => {
    for (const re of ['(a+)+$', '(a*)*b', '(.*a){5}x*', '(\\d+,)+x', '(a|aa)+$', '(x+x+)+y', '^(\\w+\\s?)*$', '(a|b|ab)*c', '(.+)\\1+', 'a*a*a*a*a*a*a*b']) {
      const errs = validateRule(rule({ regex: re }));
      expect(errs.join(), re).toMatch(/freeze|valid|every line/);
    }
    expect(catastrophicReason('(a+)+')).toMatch(/nested/);
    expect(catastrophicReason('^You hit (the )?\\w+ for (\\d+)\\.$')).toBeNull();
    expect(catastrophicReason('^\\[(Public|Trade)\\] ')).toBeNull();
  });
  test('length, flags, syntax', () => {
    expect(validateRule(rule({ regex: 'a'.repeat(MAX_REGEX_LENGTH + 1) })).join()).toMatch(/longer/);
    expect(validateRule({ ...rule({}), match: { regex: 'a', flags: 'gg' } }).join()).toMatch(/flags/);
    expect(validateRule({ ...rule({}), match: { regex: 'a', flags: 'x' } }).join()).toMatch(/flags/);
    expect(validateRule(rule({ regex: '(' })).join()).toMatch(/not a valid expression/);
    expect(validateRule(rule({ regex: '' })).join()).toMatch(/non-empty/);
  });
  test('a rule that matches every line cannot be saved', () => {
    for (const re of ['.*', '', '^', '$', '\\s*', '[\\s\\S]*', '(?:)']) expect(validateRule(rule({ regex: re })).length, re).toBeGreaterThan(0);
    expect(validateRule(rule({ regex: 'x' })).length).toBe(0);
  });
  test('action fields', () => {
    expect(validateRule(rule({ action: 'speak' })).join()).toMatch(/speak/);
    expect(validateRule(rule({ action: 'replace' })).join()).toMatch(/replace/);
    expect(validateRule(rule({ action: 'sound', sound: '../etc/x' })).join()).toMatch(/sound/);
    expect(validateRule(rule({ action: 'sound', sound: '/tmp/a.wav' })).join()).toMatch(/sound/);
    expect(validateRule(rule({ action: 'sound', sound: 'C:\\x.wav' })).join()).toMatch(/sound/);
    expect(validateRule(rule({ action: 'category', category: 'has space' })).join()).toMatch(/category/);
    expect(validateRule({ ...rule({}), action: 'explode' }).join()).toMatch(/action/);
    expect(validateRule({ ...rule({}), scope: 'planet:x' }).join()).toMatch(/scope/);
    expect(validateRule({ ...rule({}), priority: Infinity }).join()).toMatch(/priority/);
    expect(validateRule(null)).toEqual(['not an object']);
    expect(validateRule({ id: 'x' }).join()).toMatch(/match/);
  });
});

describe('applying rules', () => {
  const run = (lines: string[], rules: UserRule[], world?: string) => runLines(lines, { rules, world });
  test('ignore silences the speech but keeps the review text and the raw', () => {
    const o = run(['ping from the server', 'other'], [rule({})])[0];
    expect(o.speech).toBeNull();
    expect(o.review).toBe('ping from the server');
    expect(o.raw).toBe('ping from the server');
    expect(o.changes[0].rule).toBe('user:r1');
  });
  test('speak replaces the speech (with $1)', () => {
    const o = run(['Aria tells you: hi'], [rule({ regex: '^(\\w+) tells you', action: 'speak', speak: 'Tell from $1' })])[0];
    expect(o.speech).toBe('Tell from Aria');
  });
  test('replace edits the speech text', () => {
    const o = run(['You hit the rat for 12 damage.'], [rule({ regex: ' for (\\d+) damage', action: 'replace', replace: ', $1', flags: undefined } as never)])[0];
    expect(o.speech).toBe('You hit the rat, 12.');
    const p = run(['aaa bbb aaa'], [{ id: 'g', match: { regex: 'aaa', flags: 'g' }, action: 'replace', replace: 'x' }])[0];
    expect(p.speech).toBe('x bbb x');
  });
  test('sound and category are set without changing the speech', () => {
    const o = run(['A bell rings'], [rule({ regex: 'bell', action: 'sound', sound: 'bell' }), rule({ id: 'c', regex: 'bell', action: 'category', category: 'ambient' })])[0];
    expect(o.speech).toBe('A bell rings');
    expect(o.sound).toBe('bell');
    expect(o.category).toBe('ambient');
  });
  test('a sound rule may also speak', () => {
    const o = run(['Mail arrived'], [{ id: 'm', match: { regex: 'Mail' }, action: 'sound', sound: 'mail', speak: 'New mail' }])[0];
    expect(o.speech).toBe('New mail');
    expect(o.sound).toBe('mail');
  });
  test('order: priority first, then as listed; ignore and speak stop, others continue', () => {
    const rs = [
      rule({ id: 'low', regex: 'x', action: 'speak', speak: 'low' }),
      rule({ id: 'high', regex: 'x', action: 'speak', speak: 'high', priority: 5 }),
    ];
    expect(run(['x'], rs)[0].speech).toBe('high');
    const chain = [rule({ id: 'a', regex: 'cat', action: 'replace', replace: 'dog' }), rule({ id: 'b', regex: 'dog', action: 'replace', replace: 'fox' })];
    expect(run(['a cat'], chain)[0].speech).toBe('a fox');
    const stopped = [{ ...chain[0], continue: false }, chain[1]];
    expect(run(['a cat'], stopped)[0].speech).toBe('a dog');
    const go = [{ ...rule({ id: 'a', regex: 'x', action: 'speak', speak: 'one' }), continue: true }, rule({ id: 'b', regex: 'x', action: 'speak', speak: 'two' })];
    expect(run(['x'], go)[0].speech).toBe('two');
  });
  test('per world', () => {
    const rs = [rule({ scope: 'world:Cairn' }), rule({ id: 'all', regex: '^zzz', scope: 'all' })];
    expect(run(['ping'], rs, 'Cairn')[0].speech).toBeNull();
    expect(run(['ping'], rs, 'Other')[0].speech).toBe('ping');
    expect(run(['ping'], rs)[0].speech).toBe('ping');
    expect(run(['zzz'], rs, 'Other')[0].speech).toBeNull(); // the 'all' rule applies in every world
  });
  test('the world of the line wins over the world of the filter', () => {
    const f = runLines([{ text: 'ping', world: 'Cairn' }], { rules: [rule({ scope: 'world:Cairn' })], world: 'Other' });
    expect(f[0].speech).toBeNull();
  });
  test('disabled and invalid rules are skipped', () => {
    expect(run(['ping'], [rule({ enabled: false })])[0].speech).toBe('ping');
    expect(run(['ping'], [rule({ regex: '(a+)+$' })])[0].speech).toBe('ping');
    expect(compileRules([rule({ regex: '(' })]).length).toBe(0);
  });
  test('match on category and colour', () => {
    const f = runLines(
      [
        { text: 'hello', category: 'chat' },
        { text: 'hello', category: 'combat' },
        { text: 'hello', spans: [{ text: 'hello', fg: 'Red' }] },
      ],
      { rules: [{ id: 'c', match: { regex: 'hello', category: 'chat' }, action: 'ignore' }, { id: 'k', match: { regex: 'hello', colour: 'red' }, action: 'ignore' }] },
    );
    expect(f.map((o) => o.speech)).toEqual([null, 'hello', null]);
  });
  test('user rules see the line without markup and control characters', () => {
    const o = run(['<B>ping</B>!'], [rule({ regex: '^ping!$' })])[0];
    expect(o.speech).toBeNull();
  });
  test('lines over 2000 characters are not given to user rules', () => {
    const o = run(['ping ' + 'x'.repeat(2500)], [rule({})])[0];
    expect(o.speech).not.toBeNull();
  });
});

describe('import and export', () => {
  const good: UserRule[] = [
    { id: 'a', name: 'ping', match: { regex: '^ping', flags: 'i' }, action: 'ignore', comment: 'noisy', priority: 2 },
    { id: 'b', match: { regex: 'bell' }, action: 'sound', sound: 'bell', scope: 'world:Cairn' },
    { id: 'c', match: { regex: '^(\\w+) says' }, action: 'speak', speak: '$1 says' },
  ];
  test('round trip', () => {
    const json = exportRules(good, { name: 'My pack', game: 'Cairn' });
    const back = importRules(json);
    expect(back.errors).toEqual([]);
    expect(back.rejected).toEqual([]);
    expect(back.rules).toEqual(good);
    expect(back.meta.name).toBe('My pack');
    expect(back.summary).toEqual({ total: 3, accepted: 3, withSounds: 1, ignoring: 1 });
    expect(JSON.parse(json).format).toBe('waypointmu-speech-rules');
  });
  test('export keeps data only', () => {
    const json = exportRules([{ ...good[0], evil: () => 1, __proto__: { x: 1 } } as never]);
    expect(Object.keys(JSON.parse(json).rules[0]).sort()).toEqual(['action', 'comment', 'id', 'match', 'name', 'priority']);
  });
  test('a bare array is accepted', () => {
    expect(importRules(JSON.stringify(good)).rules).toHaveLength(3);
  });
  test('bad rules are rejected one by one, the good ones kept', () => {
    const pack = JSON.stringify({ rules: [good[0], { id: 'bad', match: { regex: '(a+)+$' }, action: 'ignore' }, { id: 'a', match: { regex: 'z' }, action: 'ignore' }, 42, good[1]] });
    const r = importRules(pack);
    expect(r.rules.map((x) => x.id)).toEqual(['a', 'b']);
    expect(r.rejected.map((x) => x.index)).toEqual([1, 2, 3]);
    expect(r.rejected[0].errors.join()).toMatch(/freeze/);
    expect(r.rejected[1].errors).toEqual(['duplicate id']);
    expect(r.summary.total).toBe(5);
  });
  test('whole-pack problems import nothing', () => {
    expect(importRules('not json').errors[0]).toMatch(/not valid JSON/);
    expect(importRules('{}').errors).toEqual(['there is no list of rules']);
    expect(importRules('null').errors).toEqual(['there is no list of rules']);
    expect(importRules(JSON.stringify({ dialect: 'pcre', rules: good })).rules).toEqual([]);
    expect(importRules(JSON.stringify({ format: 'other', rules: good })).errors[0]).toMatch(/unknown format/);
    expect(importRules('x'.repeat(1_000_001)).errors[0]).toMatch(/too large/);
    expect(importRules(JSON.stringify(Array.from({ length: 501 }, (_x, i) => ({ ...good[0], id: `r${i}` })))).errors[0]).toMatch(/more than 500/);
  });
  test('a pack cannot carry code or a sound path', () => {
    const evil = JSON.stringify([{ id: 'x', match: { regex: 'a' }, action: 'sound', sound: '../../secret.wav' }, { id: 'y', match: { regex: 'a' }, action: 'speak', speak: 'ok', run: 'rm -rf /' }]);
    const r = importRules(evil);
    expect(r.rejected.map((x) => x.id)).toEqual(['x']);
    expect(JSON.stringify(r.rules)).not.toContain('rm -rf');
  });
});

describe('the test pane', () => {
  test('shows speech, sound, category and the rules that matched for each line', () => {
    const rules: UserRule[] = [
      { id: 'quiet', match: { regex: '^ping' }, action: 'ignore' },
      { id: 'bell', match: { regex: 'bell' }, action: 'sound', sound: 'bell' },
    ];
    const res = testRules('ping now\nA bell rings\n===== Title =====\n', rules);
    expect(res.invalid).toEqual([]);
    expect(res.lines.map((l) => l.speech)).toEqual([null, 'A bell rings', 'Title', null]);
    expect(res.lines[0].matched).toEqual(['quiet']);
    expect(res.lines[1]).toMatchObject({ sound: 'bell', matched: ['bell'] });
    expect(res.lines[2].trace).toEqual(['T0-4']);
  });
  test('invalid rules are reported and skipped', () => {
    const res = testRules('hello', [{ id: 'bad', match: { regex: '(' }, action: 'ignore' }, { id: 'all', match: { regex: '.*' }, action: 'ignore' }]);
    expect(res.invalid.map((i) => i.id)).toEqual(['bad', 'all']);
    expect(res.lines[0].speech).toBe('hello');
  });
  test('can show tier 1 and map behaviour too', () => {
    const res = testRules('HP [#######---]', [], { tier1: true });
    expect(res.lines[0].speech).toBe('HP 70 percent');
  });
});
