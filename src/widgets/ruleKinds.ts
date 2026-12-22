// The kinds of condition a widget's suggestion rules are made of, their recipes, the facts a test
// runs against and the plain-words summary. The expression builder (components/expr) is generic;
// this is what a widget gives it.
import type { WidgetChoice } from '../api/types';
import type { ConditionKind, ExprCondition, ExprNode, ExprRecipe, Tri } from '../components/expr/types';
import { describe, evalTree } from '../components/expr/tree';

export interface WidgetFacts {
  worldId?: string;
  /** the game kind (cobramush...), '' when not settled */
  kind: string;
  /** TinyFugue world type from the world record (tiny.mush...) */
  tfType: string;
  /** the game messages seen (GMCP/MSDP names) */
  oob: string[];
  /** sample lines of text */
  lines: string[];
}

export interface WorldFact {
  id: string;
  name: string;
  gameType?: string;
  type?: string;
}

const typeOk = /^[a-z0-9][a-z0-9._-]{0,31}$/;
const MAX_PATTERN = 200;

export function widgetKinds(choices: WidgetChoice[], worlds: { id: string; name: string }[]): ConditionKind<WidgetFacts>[] {
  const byValue = new Map(choices.map((c) => [c.value, c]));
  const short = (v: string): string => byValue.get(v)?.short ?? v;
  const familyOf = (kind: string): string => byValue.get(kind)?.family ?? '';
  const names = new Map(worlds.map((w) => [w.id, w.name]));
  const list = (v: string[]): string => `${v.length > 1 ? 'any of ' : ''}${v.join(', ')}`;
  const group = (g: WidgetChoice['group']): string => (g === 'family' ? 'Families' : g === 'kind' ? 'Game types' : 'TinyFugue world types');
  const isKnownKind = (v: string): boolean => byValue.get(v)?.group !== 'tf' && byValue.has(v);
  return [
    {
      kind: 'oob',
      label: 'The game sends a message',
      editor: 'tags',
      placeholder: 'Room.Info, Char.Vitals',
      phrase: (c) => `the game ${c.not ? 'does not send' : 'sends'} ${list(c.values)}`,
      problem: (c) => (c.values.some((v) => v.length > 100) ? 'A message name is up to 100 characters.' : ''),
      test: (c, f) => (c.values.some((v) => f.oob.some((n) => n.toLowerCase() === v.toLowerCase() || n.toLowerCase().startsWith(`${v.toLowerCase()}.`))) ? 'yes' : 'no'),
    },
    {
      kind: 'game',
      label: 'The game is (kind, family or TinyFugue type)',
      editor: 'multi',
      options: choices.map((c) => ({ value: c.value, label: c.label, short: c.short, group: group(c.group) })),
      allowCustom: true,
      placeholder: 'tiny.mush',
      phrase: (c) => `the game is ${c.not ? 'not ' : ''}${list(c.values.map(short))}`,
      problem: (c) => (c.values.some((v) => !typeOk.test(v)) ? 'Choose game types from the list, or type a TinyFugue world type like tiny.mush.' : ''),
      test: (c, f) => {
        let unknown = false;
        for (const v of c.values) {
          if (isKnownKind(v)) {
            if (!f.kind) unknown = true;
            else if (v === f.kind || v === familyOf(f.kind) || (byValue.get(v)?.group === 'family' && familyOf(f.kind) === v)) return 'yes';
          } else if (f.tfType && (f.tfType === v || f.tfType.startsWith(`${v}.`))) return 'yes';
        }
        return unknown ? 'unknown' : 'no';
      },
    },
    {
      kind: 'world',
      label: 'The world is (from my worlds)',
      editor: 'multi',
      options: worlds.map((w) => ({ value: w.id, label: w.name, group: 'My worlds' })),
      explicit: true,
      phrase: (c) => `the world is ${c.not ? 'not ' : ''}${list(c.values.map((v, i) => names.get(v) ?? c.labels?.[i] ?? v))}`,
      test: (c, f) => (f.worldId && c.values.includes(f.worldId) ? 'yes' : 'no'),
    },
    {
      kind: 'text',
      label: 'A line of text',
      editor: 'lines',
      operators: [
        { id: 'is', label: 'contains' },
        { id: 'regex', label: 'matches a pattern' },
      ],
      noNot: true,
      placeholder: 'one per line',
      phrase: (c) => (c.regex ? `a line of text matches ${c.values.length > 1 ? 'any of the patterns ' : 'the pattern '}${c.values.join(', ')}` : `a line of text contains ${c.values.length > 1 ? 'any of ' : ''}${c.values.map((v) => `"${v}"`).join(', ')}`),
      problem: (c) => {
        for (const v of c.values) {
          if (v.length > MAX_PATTERN) return `Up to ${MAX_PATTERN} characters.`;
          if (c.regex) {
            try {
              new RegExp(v);
            } catch {
              return `"${v}" is not a valid pattern.`;
            }
          }
        }
        return '';
      },
      test: (c, f) => {
        const hit = c.values.some((v) => {
          if (c.regex) {
            try {
              return f.lines.some((l) => new RegExp(v).test(l));
            } catch {
              return false;
            }
          }
          return f.lines.some((l) => l.toLowerCase().includes(v.toLowerCase()));
        });
        return hit ? 'yes' : 'no';
      },
    },
  ];
}

const cond = (c: ExprCondition): ExprNode => c;
const ROOM = ['diku', 'lp', 'moo', 'evennia', 'cold', 'coffeemud', 'ironrealms'];

export const widgetRecipes: ExprRecipe[] = [
  { id: 'room', label: 'Games that send room data (Room.Info)', build: () => cond({ kind: 'oob', values: ['Room.Info'] }) },
  { id: 'vitals', label: 'Games that send vitals (Char.Vitals)', build: () => cond({ kind: 'oob', values: ['Char.Vitals'] }) },
  { id: 'channels', label: 'Games with channels (Comm.Channel)', build: () => cond({ kind: 'oob', values: ['Comm.Channel'] }) },
  { id: 'combat', label: 'Text-based combat games (Diku-style, LPmud, MOO...)', build: () => cond({ kind: 'game', values: ROOM }) },
  { id: 'rp', label: 'Role-playing MUSH-type games', build: () => cond({ kind: 'game', values: ['mush'] }) },
  { id: 'worlds', label: 'Only these worlds (pick from my worlds)', build: () => cond({ kind: 'world', values: [] }) },
  { id: 'text', label: 'When a line of text matches...', build: () => cond({ kind: 'text', values: [], regex: true }) },
];

/** The two trees in one plain-words sentence. */
export function widgetSummary(when: ExprNode | null | undefined, never: ExprNode | null | undefined, kinds: ConditionKind<WidgetFacts>[]): string {
  const w = describe(when ?? null, kinds);
  const n = describe(never ?? null, kinds);
  const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
  if (!w) return 'Never suggested: there is nothing it is suggested for.';
  return `Suggested when ${w}.${n ? ` Never suggested when ${n}.` : ''}`.replace(/^./, (c) => cap(c));
}

export interface Verdict {
  suggested: boolean;
  text: string;
  whenMarks: Map<ExprNode, Tri>;
  neverMarks: Map<ExprNode, Tri>;
}

/** Whether the widget would be suggested for the facts, and why, the way the engine decides it: when must hold, never must not, and an exact-world condition in when wins over never. */
export function verdictFor(when: ExprNode | null, never: ExprNode | null, kinds: ConditionKind<WidgetFacts>[], facts: WidgetFacts): Verdict {
  const w = evalTree(when, kinds, facts);
  const n = evalTree(never, kinds, facts);
  const base = { whenMarks: w.marks, neverMarks: n.marks };
  if (!when) return { ...base, suggested: false, text: 'Would not be suggested: there is no "suggest when" rule.' };
  if (w.t !== 'yes') return { ...base, suggested: false, text: `Would not be suggested: the "suggest when" rule ${w.t === 'unknown' ? 'cannot be judged yet (the game type is not set)' : 'did not match'}.` };
  if (w.explicit) return { ...base, suggested: true, text: 'Would be suggested: a world you named matched, which wins over "never".' };
  if (never && n.t === 'yes') return { ...base, suggested: false, text: 'Would not be suggested: the "never suggest when" rule matched.' };
  if (never && n.t === 'unknown') return { ...base, suggested: false, text: 'Would wait: the game type is not known yet, and a "never" rule depends on it.' };
  return { ...base, suggested: true, text: 'Would be suggested: the "suggest when" rule matched and the "never" rule did not.' };
}
