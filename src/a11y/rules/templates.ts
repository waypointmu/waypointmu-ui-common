/*
 * Rule templates: ready-made starting points for the rule builder. A small data table (id, label, description,
 * fields, build) so templates can be added or shared later. Each one fills the form, stays editable, and builds
 * one or more drafts (a rule each). Game wording differs: every template shows its pattern and a test result, and
 * says plainly that it may need adjusting.
 *
 * "In my room" needs no engine awareness here, only the say/pose patterns; GMCP Room.Info could later tell which
 * names are in the room and make the pose pattern exact.
 */
import { blankDraft, escapeRegex } from './model';
import type { RuleDraft } from './model';

export type FieldKind = 'text' | 'checkbox' | 'select';

export interface TemplateField {
  id: string;
  label: string;
  kind: FieldKind;
  /** read after the label: what to type, one sentence */
  hint?: string;
  default: string | boolean;
  options?: { value: string; label: string }[];
  required?: boolean;
}

export type Values = Record<string, string | boolean>;

export interface RuleTemplate {
  id: string;
  label: string;
  description: string;
  fields: TemplateField[];
  /** a line to try in "Test with a sample line" */
  sample: string;
  /** the drafts these values stand for (never empty for a template with valid values) */
  build(v: Values): RuleDraft[];
}

const str = (v: Values, k: string): string => String(v[k] ?? '').trim();
const on = (v: Values, k: string): boolean => v[k] === true;

/** The words of a comma or line separated list. */
export const listOf = (s: string): string[] =>
  s
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

function draft(p: Partial<RuleDraft>): RuleDraft {
  return { ...blankDraft(), match: 'regex', ...p };
}

export const SAY_WORDS = 'says|asks|exclaims';
const NAME = '(.+?)';

export const TEMPLATES: RuleTemplate[] = [
  {
    id: 'page',
    label: 'Someone pages me',
    description: 'Says who paged you, such as Page from Dana, for lines like Dana pages: hello.',
    sample: 'Dana pages: are you there?',
    fields: [
      { id: 'say', label: 'What to say', kind: 'text', hint: '{1} is the name of the person.', default: 'Page from {1}' },
      { id: 'looking', label: 'Also announce when someone is looking for me', kind: 'checkbox', default: false },
    ],
    build(v) {
      const out = [
        draft({
          label: 'Someone pages me',
          pattern: `^(?:From afar, )?${NAME} pages(?: \\([^)]*\\))?: `,
          say: str(v, 'say') || 'Page from {1}',
          important: true,
          category: 'page',
        }),
      ];
      if (on(v, 'looking'))
        out.push(draft({ label: 'Someone is looking for me', pattern: '^You sense that (.+?) is looking for you', say: '{1} is looking for you', important: true, category: 'page' }));
      return out;
    },
  },
  {
    id: 'room',
    label: 'Someone speaks in my room',
    description: 'Says who spoke and what, for lines like Dana says, "hello". Poses and emits are free text, so they are optional.',
    sample: 'Dana says, "Hello everyone."',
    fields: [
      { id: 'say', label: 'What to say', kind: 'text', hint: '{1} is the name and {2} what was said.', default: '{1} says: {2}' },
      { id: 'poses', label: 'Also announce poses from named people', kind: 'checkbox', default: false },
      { id: 'names', label: 'Names whose poses to announce', kind: 'text', hint: 'Separate the names with commas. Used only when the box above is checked.', default: '' },
    ],
    build(v) {
      const out = [
        draft({ label: 'Someone speaks in my room', pattern: `^${NAME} (?:${SAY_WORDS}),? "(.*)"$`, say: str(v, 'say') || '{1} says: {2}', category: 'room' }),
      ];
      const names = listOf(str(v, 'names'));
      if (on(v, 'poses') && names.length)
        out.push(draft({ label: 'A pose in my room', pattern: `^(?:${names.map(escapeRegex).join('|')})\\b`, say: '{0}', category: 'room' }));
      return out;
    },
  },
  {
    id: 'person',
    label: 'Someone I name speaks or pages',
    description: 'Announces only lines from one person: their pages, and what they say, ask or exclaim.',
    sample: 'Dana says, "Over here!"',
    fields: [
      { id: 'person', label: 'The name', kind: 'text', hint: 'As the game writes it, for example Dana.', default: '', required: true },
      { id: 'say', label: 'What to say', kind: 'text', hint: '{0} is the whole line.', default: '{0}' },
    ],
    build(v) {
      const who = escapeRegex(str(v, 'person'));
      return [
        draft({
          label: `${str(v, 'person')} speaks or pages`,
          pattern: `^(?:From afar, )?${who} (?:pages|${SAY_WORDS})\\b`,
          say: str(v, 'say') || '{0}',
          important: true,
        }),
      ];
    },
  },
  {
    id: 'mention',
    label: 'My name or a word is mentioned',
    description: 'Speaks, and optionally plays a sound, when a line contains your name or any word you list.',
    sample: 'Someone mentioned Rowan in the hall.',
    fields: [
      { id: 'words', label: 'Words', kind: 'text', hint: 'Separate the words with commas, for example your character name.', default: '', required: true },
      { id: 'say', label: 'What to say', kind: 'text', hint: '{0} is the whole line.', default: 'Mention: {0}' },
      { id: 'sound', label: 'Also play a sound', kind: 'checkbox', default: true },
    ],
    build(v) {
      const words = listOf(str(v, 'words'));
      return [
        draft({
          label: 'My name or a word is mentioned',
          pattern: `\\b(?:${words.map(escapeRegex).join('|')})\\b`,
          caseless: true,
          say: str(v, 'say') || '{0}',
          sound: on(v, 'sound'),
        }),
      ];
    },
  },
  {
    id: 'channel',
    label: 'Channel message',
    description: 'For one channel: keep it on screen but do not speak it, or speak a short form. Channel lines usually start with the channel name in brackets.',
    sample: '<Public> Dana: anyone around?',
    fields: [
      { id: 'channel', label: 'Channel prefix', kind: 'text', hint: 'The start of its lines as the game writes them, for example <Public>.', default: '<Public>', required: true },
      {
        id: 'how',
        label: 'What to do with it',
        kind: 'select',
        default: 'mute',
        options: [
          { value: 'mute', label: 'Do not speak it (it stays on screen)' },
          { value: 'short', label: 'Speak a short form' },
        ],
      },
      { id: 'say', label: 'Short form to speak', kind: 'text', hint: '{1} is what comes after the prefix. Used only for the short form.', default: 'Channel: {1}' },
    ],
    build(v) {
      const p = escapeRegex(str(v, 'channel'));
      if (str(v, 'how') === 'short')
        return [draft({ label: `Channel ${str(v, 'channel')} (short form)`, pattern: `^${p}\\s*(.*)$`, say: str(v, 'say') || 'Channel: {1}', category: 'channel' })];
      return [draft({ label: `Channel ${str(v, 'channel')} (not spoken)`, pattern: `^${p}`, mute: true, category: 'channel' })];
    },
  },
  {
    id: 'arrive',
    label: 'Someone arrives or leaves my room',
    description: 'Says who came or went, for lines like Dana has arrived. and Dana has left.',
    sample: 'Dana has arrived.',
    fields: [
      { id: 'arrive', label: 'Announce arrivals', kind: 'checkbox', default: true },
      { id: 'leave', label: 'Announce departures', kind: 'checkbox', default: true },
    ],
    build(v) {
      const out: RuleDraft[] = [];
      if (on(v, 'arrive')) out.push(draft({ label: 'Someone arrives', pattern: '^(.+?) has arrived\\.$', say: '{1} arrived', category: 'room' }));
      if (on(v, 'leave')) out.push(draft({ label: 'Someone leaves', pattern: '^(.+?) has left\\.$', say: '{1} left', category: 'room' }));
      return out;
    },
  },
  {
    id: 'combat',
    label: 'Combat or damage taken',
    description: 'Says a short message when a line shows you were hit. Games word this differently, so type what a hit looks like.',
    sample: 'The goblin hits you for 7 damage.',
    fields: [
      { id: 'pattern', label: 'Text a line contains', kind: 'text', hint: 'For example hits you or damage.', default: '', required: true },
      { id: 'say', label: 'What to say', kind: 'text', hint: '{0} is the whole line.', default: 'Hit: {0}' },
    ],
    build(v) {
      return [
        draft({
          label: 'Combat',
          match: 'contains',
          pattern: str(v, 'pattern'),
          say: str(v, 'say') || '{0}',
          important: true,
          category: 'combat',
        }),
      ];
    },
  },
  {
    id: 'connection',
    label: 'Connection lost or restored',
    description: 'Says when the connection to the game drops and when it comes back. This is not about text: it uses TinyFugue hooks.',
    sample: '',
    fields: [
      { id: 'lost', label: 'What to say when it is lost', kind: 'text', default: 'Connection lost' },
      { id: 'restored', label: 'What to say when it is made again', kind: 'text', default: 'Connected' },
    ],
    build(v) {
      return [
        { ...blankDraft(), label: 'Connection lost', hook: 'DISCONNECT', say: str(v, 'lost') || 'Connection lost', important: true, category: 'system' },
        { ...blankDraft(), label: 'Connection made', hook: 'CONNECT', say: str(v, 'restored') || 'Connected', important: true, category: 'system' },
      ];
    },
  },
  {
    id: 'custom',
    label: 'Custom',
    description: 'Start from nothing: you choose the text to look for and what to do.',
    sample: '',
    fields: [
      { id: 'pattern', label: 'When a line contains', kind: 'text', hint: 'The text to look for. Advanced options change how it is matched.', default: '', required: true },
      { id: 'say', label: 'What to say', kind: 'text', hint: '{0} is the whole line. Leave it empty to only play a sound or mute the line.', default: '{0}' },
    ],
    build(v) {
      return [draft({ label: 'Custom rule', match: 'contains', pattern: str(v, 'pattern'), say: str(v, 'say') })];
    },
  },
];

export const templateById = (id: string): RuleTemplate | undefined => TEMPLATES.find((t) => t.id === id);

export function defaultValues(t: RuleTemplate): Values {
  return Object.fromEntries(t.fields.map((f) => [f.id, f.default]));
}

/** The first required field that is empty, for the Details step. */
export function missingField(t: RuleTemplate, v: Values): TemplateField | null {
  for (const f of t.fields) if (f.required && str(v, f.id) === '') return f;
  if (t.id === 'room' && on(v, 'poses') && listOf(str(v, 'names')).length === 0) return t.fields.find((f) => f.id === 'names') ?? null;
  return null;
}
