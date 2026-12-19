/** User rules: ordered ignore/speak/replace/sound/category rules, per world, with validation and JSON import/export. No UI. */
import type { Span, UserRule } from './types';

export const RULES_FORMAT = 'waypointmu-speech-rules';
export const MAX_REGEX_LENGTH = 200;
export const MAX_LINE_FOR_RULES = 2000;
export const MAX_RULES = 500;
export const MAX_PACK_CHARS = 1_000_000;

const ACTIONS = new Set(['ignore', 'speak', 'replace', 'sound', 'category']);
const SOUND_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const CATEGORY_ID = /^[A-Za-z0-9_-]{1,32}$/;
const SAMPLES = ['', 'a', 'The quick brown fox jumps', '12345', '!!!', 'x y z', '===='];

/** Cheap structural test for patterns that can take exponential or high polynomial time. Conservative: it may refuse safe patterns. */
export function catastrophicReason(src: string): string | null {
  // a group that contains + or * (or {n,}) and is itself repeated with + * {n,}: (a+)+  (.*a)*  (\d+,)+
  if (/\((?:[^()\\]|\\.)*(?:[+*]|\{\d+,\d*\})(?:[^()\\]|\\.)*\)(?:[+*]|\{\d+(?:,\d*)?\})/.test(src)) return 'nested quantifiers (a repeated group that repeats inside)';
  // alternation inside a group that is repeated without bound: (a|aa)+
  if (/\((?:[^()\\]|\\.)*\|(?:[^()\\]|\\.)*\)(?:[+*]|\{\d+,\d*\})/.test(src)) return 'a repeated group with alternatives';
  // a backreference to a group, repeated
  if (/\\[1-9](?:[+*]|\{\d+,\d*\})/.test(src)) return 'a repeated back reference';
  const unbounded = src.match(/(?<!\\)(?:[+*]|\{\d+,\d*\})/g);
  if (unbounded && unbounded.length > 3) return 'too many open-ended repeats (more than three)';
  return null;
}

/** Everything wrong with a rule (empty array: it can be used). */
export function validateRule(rule: unknown): string[] {
  const errs: string[] = [];
  if (!rule || typeof rule !== 'object') return ['not an object'];
  const r = rule as Partial<UserRule>;
  if (typeof r.id !== 'string' || r.id.trim() === '' || r.id.length > 64) errs.push('id must be a text of 1 to 64 characters');
  if (!r.match || typeof r.match !== 'object') {
    errs.push('match is missing');
    return errs;
  }
  const { regex, flags } = r.match;
  if (typeof regex !== 'string' || regex === '') errs.push('match.regex must be a non-empty text');
  else if (regex.length > MAX_REGEX_LENGTH) errs.push(`match.regex is longer than ${MAX_REGEX_LENGTH} characters`);
  if (flags !== undefined && (typeof flags !== 'string' || !/^[gimsu]*$/.test(flags) || new Set(flags).size !== flags.length)) errs.push("match.flags may only hold each of 'g', 'i', 'm', 's', 'u' once");
  if (typeof regex === 'string' && regex !== '' && regex.length <= MAX_REGEX_LENGTH && errs.length === 0) {
    let re: RegExp | null = null;
    try {
      re = new RegExp(regex, (flags ?? '').replace(/[gy]/g, ''));
    } catch (e) {
      errs.push(`match.regex is not a valid expression: ${(e as Error).message}`);
    }
    if (re) {
      const bad = catastrophicReason(regex);
      if (bad) errs.push(`match.regex could freeze the screen reader output (${bad})`);
      else if (SAMPLES.every((s) => re.test(s))) errs.push('match.regex matches every line');
    }
  }
  if (r.match.category !== undefined && (typeof r.match.category !== 'string' || !CATEGORY_ID.test(r.match.category))) errs.push('match.category is not a valid category name');
  if (r.match.colour !== undefined && (typeof r.match.colour !== 'string' || r.match.colour === '' || r.match.colour.length > 32)) errs.push('match.colour must be a short text');
  if (typeof r.action !== 'string' || !ACTIONS.has(r.action)) errs.push("action must be one of 'ignore', 'speak', 'replace', 'sound', 'category'");
  else {
    if (r.action === 'speak' && (typeof r.speak !== 'string' || r.speak === '' || r.speak.length > 500)) errs.push("action 'speak' needs speak: a text of 1 to 500 characters");
    if (r.action === 'replace' && (typeof r.replace !== 'string' || r.replace.length > 500)) errs.push("action 'replace' needs replace: a text of up to 500 characters");
    if (r.action === 'sound' && (typeof r.sound !== 'string' || !SOUND_ID.test(r.sound) || r.sound.includes('..'))) errs.push("action 'sound' needs sound: a sound name (letters, digits, . _ -), never a path");
    if (r.action === 'category' && (typeof r.category !== 'string' || !CATEGORY_ID.test(r.category))) errs.push("action 'category' needs category: a short name");
    if (r.action !== 'speak' && r.action !== 'sound' && r.speak !== undefined) errs.push("speak is only used by the actions 'speak' and 'sound'");
  }
  if (r.speak !== undefined && (typeof r.speak !== 'string' || r.speak.length > 500)) errs.push('speak must be a text of up to 500 characters');
  if (r.scope !== undefined && (typeof r.scope !== 'string' || !(r.scope === 'all' || /^world:.{1,64}$/.test(r.scope)))) errs.push("scope must be 'all' or 'world:NAME'");
  if (r.priority !== undefined && (typeof r.priority !== 'number' || !Number.isFinite(r.priority))) errs.push('priority must be a number');
  if (r.enabled !== undefined && typeof r.enabled !== 'boolean') errs.push('enabled must be true or false');
  if (r.continue !== undefined && typeof r.continue !== 'boolean') errs.push('continue must be true or false');
  return errs;
}

export interface CompiledRule {
  rule: UserRule;
  test: RegExp;
  /** global form, for 'replace' */
  all: RegExp;
}

/** The usable rules for a world, in the order they are tried: higher priority first, then as listed. Invalid rules are left out. */
export function compileRules(rules: readonly UserRule[], world?: string): CompiledRule[] {
  const out: { c: CompiledRule; i: number }[] = [];
  rules.forEach((rule, i) => {
    if (rule.enabled === false) return;
    const scope = rule.scope ?? 'all';
    if (scope !== 'all' && scope !== `world:${world ?? ''}`) return;
    if (validateRule(rule).length > 0) return;
    const f = (rule.match.flags ?? '').replace(/[gy]/g, '');
    out.push({ c: { rule, test: new RegExp(rule.match.regex, f), all: new RegExp(rule.match.regex, f + 'g') }, i });
  });
  out.sort((a, b) => (b.c.rule.priority ?? 0) - (a.c.rule.priority ?? 0) || a.i - b.i);
  return out.map((x) => x.c);
}

function expand(tpl: string, m: RegExpExecArray): string {
  return tpl.replace(/\$(\$|&|[1-9])/g, (_x, k: string) => (k === '$' ? '$' : k === '&' ? m[0] : (m[Number(k)] ?? '')));
}

export interface RuleEffect {
  speech: string | null;
  ignored: boolean;
  sound?: string;
  category?: string;
  /** ids of the rules that matched, in order */
  hits: string[];
  steps: { rule: string; before: string; after: string; reason: string }[];
}

const hasColour = (spans: readonly Span[] | undefined, colour: string): boolean => {
  if (!spans) return false;
  const want = colour.toLowerCase();
  return spans.some((s) => s.fg !== undefined && String(s.fg).toLowerCase() === want);
};

/** Apply the compiled rules to a line. `plain` is the line with control characters, invisible characters and markup removed. */
export function applyRules(rules: readonly CompiledRule[], plain: string, speech: string | null, category: string | undefined, spans: readonly Span[] | undefined): RuleEffect {
  const fx: RuleEffect = { speech, ignored: false, hits: [], steps: [] };
  if (rules.length === 0 || plain.length > MAX_LINE_FOR_RULES) return fx;
  for (const c of rules) {
    const r = c.rule;
    if (r.match.category !== undefined && r.match.category !== (fx.category ?? category)) continue;
    if (r.match.colour !== undefined && !hasColour(spans, r.match.colour)) continue;
    const before = fx.speech;
    let did = false;
    if (r.action === 'replace') {
      if (fx.speech === null) continue;
      const next = fx.speech.replace(c.all, r.replace ?? '');
      if (next === fx.speech) continue;
      fx.speech = next;
      did = true;
    } else {
      const m = c.test.exec(plain);
      if (!m) continue;
      did = true;
      if (r.action === 'ignore') {
        fx.speech = null;
        fx.ignored = true;
      } else if (r.action === 'speak') fx.speech = expand(r.speak ?? '', m);
      else if (r.action === 'sound') {
        fx.sound = r.sound;
        if (r.speak) fx.speech = expand(r.speak, m);
      } else if (r.action === 'category') fx.category = r.category;
    }
    if (!did) continue;
    fx.hits.push(r.id);
    fx.steps.push({ rule: `user:${r.id}`, before: before ?? '', after: fx.speech ?? '', reason: `your rule "${r.name ?? r.id}" (${r.action}) matched` });
    const stop = r.continue === undefined ? r.action === 'ignore' || r.action === 'speak' : !r.continue;
    if (stop) break;
  }
  return fx;
}

// ---------------------------------------------------------------- import and export

export interface RulesPackMeta {
  name?: string;
  game?: string;
  version?: number;
  dialect?: string;
}

export interface ImportResult {
  /** the rules that passed validation */
  rules: UserRule[];
  rejected: { index: number; id?: string; errors: string[] }[];
  /** problems with the pack as a whole (nothing is imported when there are any) */
  errors: string[];
  meta: RulesPackMeta;
  summary: { total: number; accepted: number; withSounds: number; ignoring: number };
}

const KEYS: ReadonlyArray<keyof UserRule> = ['id', 'name', 'enabled', 'scope', 'match', 'action', 'speak', 'replace', 'sound', 'category', 'priority', 'continue', 'comment'];

function pick(rule: UserRule): UserRule {
  const out: Record<string, unknown> = {};
  for (const k of KEYS) if (rule[k] !== undefined) out[k] = k === 'match' ? { ...rule.match } : rule[k];
  return out as unknown as UserRule;
}

/** A rules pack as JSON text (data only: no code, sounds are names). */
export function exportRules(rules: readonly UserRule[], meta: RulesPackMeta = {}): string {
  return JSON.stringify({ format: RULES_FORMAT, version: meta.version ?? 1, name: meta.name ?? '', game: meta.game ?? '', dialect: 'js-regexp', rules: rules.map(pick) }, null, 2);
}

/** Parse and validate a rules pack (or a bare array of rules). Never throws. */
export function importRules(json: string): ImportResult {
  const res: ImportResult = { rules: [], rejected: [], errors: [], meta: {}, summary: { total: 0, accepted: 0, withSounds: 0, ignoring: 0 } };
  if (typeof json !== 'string' || json.length > MAX_PACK_CHARS) {
    res.errors.push('the file is too large');
    return res;
  }
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch (e) {
    res.errors.push(`not valid JSON: ${(e as Error).message}`);
    return res;
  }
  let list: unknown;
  if (Array.isArray(data)) list = data;
  else if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>;
    if (d.format !== undefined && d.format !== RULES_FORMAT) res.errors.push(`unknown format "${String(d.format)}"`);
    if (d.dialect !== undefined && d.dialect !== 'js-regexp') res.errors.push(`unsupported regular expression dialect "${String(d.dialect)}" (this client reads js-regexp)`);
    res.meta = {
      name: typeof d.name === 'string' ? d.name.slice(0, 100) : undefined,
      game: typeof d.game === 'string' ? d.game.slice(0, 100) : undefined,
      version: typeof d.version === 'number' ? d.version : undefined,
      dialect: typeof d.dialect === 'string' ? d.dialect : undefined,
    };
    list = d.rules;
  }
  if (!Array.isArray(list)) {
    res.errors.push('there is no list of rules');
    return res;
  }
  if (list.length > MAX_RULES) res.errors.push(`more than ${MAX_RULES} rules`);
  if (res.errors.length > 0) return res;
  const seen = new Set<string>();
  list.forEach((item: unknown, index) => {
    const errors = validateRule(item);
    const id = item && typeof item === 'object' && typeof (item as UserRule).id === 'string' ? (item as UserRule).id : undefined;
    if (errors.length === 0 && id !== undefined) {
      if (seen.has(id)) errors.push('duplicate id');
      seen.add(id);
    }
    if (errors.length > 0) res.rejected.push({ index, id, errors });
    else res.rules.push(pick(item as UserRule));
  });
  res.summary = {
    total: list.length,
    accepted: res.rules.length,
    withSounds: res.rules.filter((r) => r.action === 'sound').length,
    ignoring: res.rules.filter((r) => r.action === 'ignore').length,
  };
  return res;
}
