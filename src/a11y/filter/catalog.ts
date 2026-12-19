/**
 * The built-in speech rules as the client offers them: the filter's own catalogue (speechfilter/catalogue.ts) plus the
 * group each rule is in and the catalogue version that introduced it.
 *
 *   default      on, everything unambiguous decoration (Tier 0)
 *   recommended  on in "Follow recommended rules" (the useful structure rules of Tier 1)
 *   advanced     off until the player turns it on (rules that guess more, or leave text out of the speech)
 *   optin        off; never turned on by an update (map summary, colour words, timestamps)
 *
 * `since` is what makes "new rules" computable: the app ships CATALOGUE_VERSION, the player's store remembers the version
 * they have seen. A rule whose `since` is above that is new. Built-in rules ship in the app; docs/accessibility-manager.md
 * describes the rule sources (built-in < packs < yours) that a package delivery could add to later.
 */
import { CATALOGUE } from '../speechfilter';
import type { RuleInfo } from '../speechfilter';

export type RuleGroup = 'default' | 'recommended' | 'advanced' | 'optin';

/** Raise this when a release adds a rule (give the rule `since: CATALOGUE_VERSION`). */
export const CATALOGUE_VERSION = 1;

export const GROUP_TITLES: Record<RuleGroup, string> = {
  default: 'On by default',
  recommended: 'Recommended',
  advanced: 'Advanced',
  optin: 'Off unless you ask for it',
};
export const GROUP_ORDER: readonly RuleGroup[] = ['default', 'recommended', 'advanced', 'optin'];

const SPEC: Record<string, { group: RuleGroup; since: number; example?: { before: string[]; after: (string | null)[] } }> = {
  'T1-1': { group: 'advanced', since: 1 },
  'T1-2': { group: 'advanced', since: 1 },
  'T1-3': { group: 'recommended', since: 1 },
  'T1-4': { group: 'recommended', since: 1 },
  'T1-5': { group: 'advanced', since: 1 },
  'T1-6': { group: 'advanced', since: 1 },
  'T1-7': { group: 'recommended', since: 1 },
  'T1-8': { group: 'recommended', since: 1 },
  'T1-9': { group: 'recommended', since: 1 },
  'T1-10': { group: 'recommended', since: 1 },
  'T2-1': { group: 'optin', since: 1, example: { before: ['You are hit. (in red)'], after: ['red: You are hit.'] } },
  'T2-2': { group: 'optin', since: 1 },
  'T2-4': { group: 'optin', since: 1, example: { before: ['Bob arrives.'], after: ['14:05, Bob arrives.'] } },
};

export interface BuiltinRule {
  id: string;
  tier: 0 | 1 | 2;
  title: string;
  /** one line: what it does and why */
  explain: string;
  group: RuleGroup;
  since: number;
  source: 'built-in';
  example: { before: string[]; after: (string | null)[] };
}

const IGNORE = new Set(['R-user', 'R-fallback']);

export const BUILTIN_RULES: readonly BuiltinRule[] = CATALOGUE.filter((r: RuleInfo) => !IGNORE.has(r.id)).map((r) => {
  const s = SPEC[r.id];
  return {
    id: r.id,
    tier: r.tier,
    title: r.title,
    explain: r.reason,
    group: s?.group ?? 'default',
    since: s?.since ?? 1,
    source: 'built-in' as const,
    example: s?.example ?? r.example,
  };
});

export const builtinRule = (id: string): BuiltinRule | undefined => BUILTIN_RULES.find((r) => r.id === id);
export const isBuiltinId = (id: string): boolean => BUILTIN_RULES.some((r) => r.id === id);

/** Is the rule on when the player has not said anything about it (and, in custom mode, knew about it)? */
export const onByDefault = (r: BuiltinRule): boolean => r.group === 'default' || r.group === 'recommended';
