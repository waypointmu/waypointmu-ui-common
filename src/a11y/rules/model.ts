/*
 * Announcement rules: what the rule builder writes and reads. A rule is one real TinyFugue macro in the engine, named
 * a11y_<n> (a hook's: a11y_<n>_<EVENT>), whose body is /a11y commands (docs/accessibility-tf-hooks.md). Nothing here
 * matches text by itself except `testRule`, which only previews what the engine would do.
 *
 * Every pattern is written as a TinyFugue regular expression (-mregexp) even when the player chose "contains" or
 * "wildcard": a glob trigger gives a macro no %{P1}, a regular expression does, so {1}, {2} work in what is said.
 */
import type { A11yRuleInfo } from '../../api/types';

export type MatchKind = 'contains' | 'starts' | 'wildcard' | 'regex';
export const MATCH_LABEL: Record<MatchKind, string> = {
  contains: 'contains the text',
  starts: 'starts with the text',
  wildcard: 'matches a wildcard pattern (* and ?)',
  regex: 'matches a regular expression',
};
export const MATCH_KINDS = Object.keys(MATCH_LABEL) as MatchKind[];

export type Scope = 'world' | 'all';
export const HOOK_EVENTS = ['CONNECT', 'DISCONNECT'] as const;
export type HookEvent = (typeof HOOK_EVENTS)[number];

export const CATEGORIES = ['', 'channel', 'page', 'combat', 'system', 'room'] as const;

/** One rule as the form holds it. */
export interface RuleDraft {
  /** what the list calls it (the template's name, or what the pattern says) */
  label: string;
  /** a text trigger (match, pattern) or, when `hook` is set, a hook of that event and no pattern */
  match: MatchKind;
  pattern: string;
  hook?: HookEvent;
  /** the text to speak, with {0} the whole line (%* in TinyFugue) and {1}, {2} the captures ("" speaks nothing) */
  say: string;
  /** also speak the line itself */
  also: boolean;
  important: boolean;
  sound: boolean;
  mute: boolean;
  category: string;
  /** match without regard to case */
  caseless: boolean;
  scope: Scope;
}

export const blankDraft = (): RuleDraft => ({
  label: '',
  match: 'contains',
  pattern: '',
  say: '',
  also: false,
  important: false,
  sound: false,
  mute: false,
  category: '',
  caseless: false,
  scope: 'world',
});

const REGEX_SPECIAL = /[\\^$.|?*+()[\]{}]/g;
export const escapeRegex = (s: string): string => s.replace(REGEX_SPECIAL, '\\$&');

/** The regular expression a draft's match kind and text stand for (what -t gets), without the case flag. */
export function regexOf(match: MatchKind, text: string): string {
  switch (match) {
    case 'contains':
      return escapeRegex(text);
    case 'starts':
      return '^' + escapeRegex(text);
    case 'regex':
      return text;
    case 'wildcard': {
      let out = '^';
      for (const ch of text) out += ch === '*' ? '(.*)' : ch === '?' ? '(.)' : escapeRegex(ch);
      return out + '$';
    }
  }
}

/** The full pattern after case handling: PCRE's inline flag, which the engine's regular expressions understand. */
export const patternOf = (d: Pick<RuleDraft, 'match' | 'pattern' | 'caseless'>): string =>
  (d.caseless ? '(?i)' : '') + regexOf(d.match, d.pattern);

/** The body's say text: {n} becomes %{Pn}; a literal % is doubled; line breaks are spaces. */
export function sayBody(say: string): string {
  return say
    .replace(/[\r\n]+/g, ' ')
    .replace(/%/g, '%%')
    .replace(/\{0\}/g, '%*')
    .replace(/\{([1-9]\d?)\}/g, '%{P$1}')
    .trim();
}

/** The body of the macro: the /a11y commands a draft stands for, in the order the engine runs them. */
export function bodyOf(d: RuleDraft): string {
  const parts: string[] = [];
  if (d.category) parts.push(`/a11y category ${d.category}`);
  if (d.mute) parts.push('/a11y mute');
  if (d.sound) parts.push('/a11y sound');
  const say = sayBody(d.say);
  if (say) parts.push(`/a11y say${d.important ? ' -i' : ''}${d.also ? ' -a' : ''} ${say}`);
  return parts.join(' %; ');
}

/** What is wrong with a draft, as one sentence for the field it belongs to; null when it can be saved. */
export interface Problem {
  field: 'pattern' | 'say' | 'action' | 'category';
  text: string;
}

export function validate(d: RuleDraft): Problem | null {
  if (!d.hook) {
    if (d.pattern.trim() === '') return { field: 'pattern', text: 'Enter the text to look for.' };
    if (d.match === 'regex') {
      try {
        new RegExp(jsPattern(d.pattern, d.caseless).source);
      } catch (e) {
        return { field: 'pattern', text: `That is not a valid regular expression: ${(e as Error).message.replace(/^Invalid regular expression: /, '')}` };
      }
    }
    const q = patternOf(d);
    if (q.includes("'") && q.includes('"')) return { field: 'pattern', text: 'The text cannot contain both a single and a double quote.' };
    if (/[\r\n]/.test(d.pattern)) return { field: 'pattern', text: 'The text must be on one line.' };
  }
  if (d.category && !/^[a-z][a-z0-9_-]{0,31}$/.test(d.category)) {
    return { field: 'category', text: 'A category is lower case letters, digits, - and _, starting with a letter.' };
  }
  if (!bodyOf(d)) return { field: 'say', text: 'Choose what the rule does: say something, play a sound, mute the line or set a category.' };
  if (d.say.length > 500) return { field: 'say', text: 'What is said can be at most 500 characters.' };
  return null;
}

/** `-t'pattern'` with whichever quote the pattern does not contain. */
export function quoted(p: string): string {
  return p.includes("'") ? `"${p}"` : `'${p}'`;
}

/** The `/def` line for a draft under a macro name. `world` is the session id the rule is for ("this world"). */
export function defOf(d: RuleDraft, name: string, world: string, enabled = true): string {
  const parts = ['/def'];
  if (!enabled) parts.push('-E0');
  parts.push('-F');
  if (d.hook) parts.push(`-h${d.hook}`);
  else parts.push('-mregexp', `-t${quoted(patternOf(d))}`);
  if (d.scope === 'world' && world) parts.push(`-w${world}`);
  parts.push(name, '=', bodyOf(d));
  return parts.join(' ');
}

/** The next free macro name number among the engine's rules. */
export function nextNumber(rules: readonly Pick<A11yRuleInfo, 'name'>[]): number {
  let n = 0;
  for (const r of rules) {
    const m = /^a11y_(\d+)/.exec(r.name);
    if (m) n = Math.max(n, Number(m[1]));
  }
  return n + 1;
}

export function nameFor(n: number, hook?: HookEvent): string {
  return hook ? `a11y_${n}_${hook}` : `a11y_${n}`;
}

/** The rule number and hook event a macro name carries. */
export function parseName(name: string): { n: number; hook?: HookEvent } | null {
  const m = /^a11y_(\d+)(?:_(CONNECT|DISCONNECT))?$/.exec(name);
  return m ? { n: Number(m[1]), hook: m[2] as HookEvent | undefined } : null;
}

/** A rule of the engine as a draft the form can edit (the pattern is its regular expression). */
export function draftOf(r: A11yRuleInfo, label = ''): RuleDraft {
  const d = blankDraft();
  d.label = label;
  d.scope = r.world ? 'world' : 'all';
  const nm = parseName(r.name);
  if (nm?.hook) d.hook = nm.hook;
  else {
    d.match = 'regex';
    d.pattern = r.pattern;
    if (d.pattern.startsWith('(?i)')) {
      d.caseless = true;
      d.pattern = d.pattern.slice(4);
    }
  }
  for (const part of r.body.split(/\s+%;\s+/)) {
    let m: RegExpExecArray | null;
    if ((m = /^\/a11y category (\S+)$/.exec(part))) d.category = m[1];
    else if (part === '/a11y mute') d.mute = true;
    else if (/^\/a11y sound\b/.test(part)) d.sound = true;
    else if ((m = /^\/a11y say((?: -[ia]+)*) ([\s\S]*)$/.exec(part))) {
      d.important = m[1].includes('i');
      d.also = m[1].includes('a');
      d.say = m[2].replace(/%\{P(\d+)\}/g, '{$1}').replace(/%\*/g, '{0}').replace(/%%/g, '%');
    }
  }
  return d;
}

/** A short phrase for the list: what the rule does. */
export function actionSummary(d: RuleDraft): string {
  const bits: string[] = [];
  if (d.say) bits.push(`${d.important ? 'Say (important)' : 'Say'}: ${d.say}`);
  if (d.sound) bits.push('Play a sound');
  if (d.mute) bits.push('Do not speak the line');
  if (d.category) bits.push(`Category ${d.category}`);
  return bits.join('; ') || 'Does nothing';
}

export function triggerSummary(d: RuleDraft): string {
  if (d.hook) return d.hook === 'CONNECT' ? 'When the connection is made' : 'When the connection is lost';
  return `When a line ${MATCH_LABEL[d.match]} ${d.pattern}`;
}

// ---- a preview of what the engine would do with a sample line

/** A draft's pattern as a JavaScript regular expression (PCRE's inline (?i) becomes the flag). */
export function jsPattern(pattern: string, caseless: boolean): RegExp {
  let src = pattern;
  let flags = '';
  if (src.startsWith('(?i)')) {
    src = src.slice(4);
    flags = 'i';
  }
  if (caseless) flags = 'i';
  return new RegExp(src, flags);
}

export interface Preview {
  matched: boolean;
  /** what would be spoken instead of the line, "" when the rule says nothing */
  say: string;
  important: boolean;
  sound: boolean;
  /** the line itself is not spoken */
  mute: boolean;
  category: string;
  /** one sentence for the person testing */
  text: string;
}

/** What a rule would do with a line (the engine's regular expressions are PCRE: a rare pattern behaves differently there). */
export function testRule(d: RuleDraft, line: string): Preview {
  const none = (text: string): Preview => ({ matched: false, say: '', important: false, sound: false, mute: false, category: '', text });
  if (d.hook) return none('This rule runs when the connection changes, not for a line of text.');
  let m: RegExpExecArray | null;
  try {
    m = jsPattern(regexOf(d.match, d.pattern), d.caseless).exec(line);
  } catch {
    return none('The pattern is not valid.');
  }
  if (!m) return none('This line does not match: the rule does nothing.');
  const say = d.say.replace(/\{(\d{1,2})\}/g, (_, i: string) => (i === '0' ? line : (m![Number(i)] ?? ''))).trim();
  const bits: string[] = [];
  if (say) bits.push(`Would say: ${say}${d.important ? ' (important)' : ''}`);
  if (d.sound) bits.push('Would play a sound');
  if (d.mute) bits.push(say && !d.also ? 'The line itself is not spoken' : 'The line is not spoken');
  if (d.category) bits.push(`Category: ${d.category}`);
  return { matched: true, say, important: d.important, sound: d.sound, mute: d.mute, category: d.category, text: (bits.join('. ') || 'Matches, but the rule does nothing') + '.' };
}
