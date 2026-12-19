/**
 * "Add a filter" in plain words: contains / starts with / wildcard come first, a regular expression (JavaScript dialect) last.
 * A draft is what the form holds; `draftToRule` turns it into a speech-filter rule, `warnings` says what is wrong with a pattern
 * before it is saved (PCRE-only syntax, which a JavaScript regular expression does not understand).
 */
import type { RuleAction, UserRule } from '../speechfilter';
import { MAX_REGEX_LENGTH } from '../speechfilter';

export type MatchKind = 'contains' | 'starts' | 'wildcard' | 'regex';

export interface FilterDraft {
  name: string;
  kind: MatchKind;
  text: string;
  /** regex flags, for the regular expression kind: i = ignore case */
  ignoreCase: boolean;
  action: RuleAction;
  /** for replace: what is spoken instead of the matched text; for speak: what is spoken instead of the line */
  with: string;
  sound: string;
  category: string;
  /** 'all' or a world's name */
  world: 'all' | string;
}

export const emptyDraft = (): FilterDraft => ({ name: '', kind: 'contains', text: '', ignoreCase: true, action: 'ignore', with: '', sound: 'beep', category: 'other', world: 'all' });

export const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The JavaScript regular expression source for the text of a draft. */
export function sourceOf(kind: MatchKind, text: string): string {
  switch (kind) {
    case 'contains':
      return escapeRegex(text);
    case 'starts':
      return `^\\s*${escapeRegex(text)}`;
    case 'wildcard':
      return `^${text.split('*').map((part) => part.split('?').map(escapeRegex).join('.')).join('.*')}$`;
    case 'regex':
      return text;
  }
}

export const KIND_LABEL: Record<MatchKind, string> = {
  contains: 'the line contains',
  starts: 'the line starts with',
  wildcard: 'the line matches a pattern with * and ?',
  regex: 'a regular expression (JavaScript)',
};

/** A short id from the name, unique among `taken`. */
export function ruleId(name: string, taken: ReadonlySet<string>): string {
  const base = 'my-' + (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'filter');
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

export function draftToRule(d: FilterDraft, id: string): UserRule {
  let regex = sourceOf(d.kind, d.text);
  // "speak the line as it is": the match is the whole line, and $& says it
  if (d.action === 'speak' && d.with === '') {
    if (d.kind === 'starts') regex += '.*';
    else if (d.kind === 'contains') regex = `^.*${regex}.*$`;
  }
  const rule: UserRule = {
    id,
    name: d.name.trim() || undefined,
    scope: d.world === 'all' ? 'all' : `world:${d.world}`,
    match: { regex, flags: d.ignoreCase ? 'i' : '' },
    action: d.action,
  };
  if (d.action === 'replace') rule.replace = d.with;
  if (d.action === 'speak') rule.speak = d.with || '$&';
  if (d.action === 'speak') rule.priority = 100;
  if (d.action === 'sound') rule.sound = d.sound || 'beep';
  if (d.action === 'category') rule.category = d.category;
  return rule;
}

/** Best effort the other way round, to edit a rule: the original words when the pattern is one of the simple kinds, else a regular expression. */
export function ruleToDraft(r: UserRule): FilterDraft {
  const unescape = (s: string): string => s.replace(/\\(.)/g, '$1');
  const src = r.match.regex;
  let kind: MatchKind = 'regex';
  let text = src;
  if (!/[.*+?^${}()|[\]]/.test(src.replace(/\\./g, ''))) {
    kind = 'contains';
    text = unescape(src);
  } else if (/^\^\\s\*/.test(src) && !/[.*+?^${}()|[\]]/.test(src.slice(5).replace(/\\./g, ''))) {
    kind = 'starts';
    text = unescape(src.slice(5));
  }
  return {
    name: r.name ?? '',
    kind,
    text,
    ignoreCase: (r.match.flags ?? '').includes('i'),
    action: r.action,
    with: r.replace ?? r.speak ?? '',
    sound: r.sound ?? 'beep',
    category: r.category ?? 'other',
    world: r.scope && r.scope.startsWith('world:') ? r.scope.slice(6) : 'all',
  };
}

/** Syntax that PCRE (what TinyFugue rules use) has and a JavaScript regular expression does not, in words. */
export function pcreWarnings(src: string): string[] {
  const out: string[] = [];
  const t = src.replace(/\\\\/g, '');
  const add = (re: RegExp, msg: string): void => {
    if (re.test(t)) out.push(msg);
  };
  add(/\(\?[imsxUJ]+[:)]/, 'Inline flags such as (?i) are not JavaScript: use the "ignore case" box.');
  add(/\(\?>/, 'Atomic groups (?>...) are PCRE only.');
  add(/[*+?}]\+/, 'Possessive quantifiers (a*+) are PCRE only.');
  add(/\\[AZzGKRXhHvV]/, 'Escapes such as \\A, \\Z, \\z, \\G, \\K, \\h are PCRE only: use ^ and $.');
  add(/\\Q|\\E/, '\\Q...\\E is PCRE only: put a backslash before special characters.');
  add(/\(\?P[<=>]/, '(?P<name>...) is PCRE: JavaScript writes (?<name>...).');
  add(/\(\?[|R&0-9]/, 'Branch reset and recursion groups are PCRE only.');
  add(/\[\[:[a-z]+:\]\]/, 'POSIX classes such as [[:alpha:]] are not JavaScript: use \\p{L} or [a-z].');
  if (src.length > MAX_REGEX_LENGTH) out.push(`The pattern is longer than ${MAX_REGEX_LENGTH} characters.`);
  return out;
}

/** A starting point for "Stop speaking lines like this" and "Always speak lines like this", from the text of a line. */
export function suggestDraft(text: string, action: 'ignore' | 'speak'): FilterDraft {
  const clean = text.replace(/\s+/g, ' ').trim();
  const words = clean.split(' ');
  // numbers, times and names change from line to line: the start of the line, up to the first digit, is what repeats
  const upToDigit = clean.search(/\d/);
  let lead = upToDigit > 3 ? clean.slice(0, upToDigit).trim() : words.slice(0, 3).join(' ');
  lead = lead.replace(/[\s,:;"'(\[]+$/, '');
  const short = lead.length >= 3 ? lead : clean.slice(0, 40);
  return {
    ...emptyDraft(),
    name: action === 'ignore' ? `Quiet: ${short.slice(0, 30)}` : `Always speak: ${short.slice(0, 30)}`,
    kind: 'starts',
    text: short,
    action: action === 'ignore' ? 'ignore' : 'speak',
    // "speak" with no text says the line itself, which is what "always speak" means; a rule that stops here keeps it spoken
    with: '',
  };
}
