/*
 * The settings the accessible shell offers, as data: one row each, with the store it reads and writes. Every row uses the same
 * stores as the standard Preferences dialog (useSettings for the client's settings, saved through the engine; useA11y for the
 * Accessibility settings), so the two windows always agree. What is not here is not in the accessible shell on purpose:
 * docs/accessibility-shell.md lists every omitted group and why.
 */
import type { Settings } from '@common/api/types';
import type { A11yPrefs } from '@common/a11y/store';
import type { Preset } from '@common/a11y/verbosity';
import { ACTIVITY_TEMPLATE, CUES, DEFAULT_A11Y, DEFAULT_SETTINGS, FREQS, FREQ_LABEL, LIMITS, PRESETS, PRESET_TEXT, PRESET_VALUES, allThemes, capabilities, contrastRatio, presetOf, useA11y, useFilters, useSettings, useUi } from './deps';

export type SectionKey = 'accessibility' | 'worlds' | 'input' | 'output' | 'text' | 'connection' | 'sound' | 'updates' | 'privacy' | 'about';

export const SECTION_TITLES: Record<SectionKey, string> = {
  accessibility: 'Accessibility',
  worlds: 'Other worlds',
  input: 'Input',
  output: 'Output',
  text: 'Text and contrast',
  connection: 'Connection',
  sound: 'Sound',
  updates: 'Updates',
  privacy: 'Privacy',
  about: 'About',
};
export const SECTION_ORDER = Object.keys(SECTION_TITLES) as SectionKey[];

interface Base {
  id: string;
  section: SectionKey;
  /** the name (Normal and Minimal); Detailed uses `long` where there is one */
  label: string;
  /** the older, longer label (Detailed) */
  long?: string;
  /** the longer help (Detailed) */
  help: string;
  /** the short help (Normal); Minimal has none */
  tip?: string;
  /** extra words the search matches */
  words?: string;
}
export interface BoolRow extends Base {
  kind: 'bool';
  get(): boolean;
  set(v: boolean): void;
  /** said after a change: "Own commands are repeated." */
  said(v: boolean): string;
  reset(): void;
}
export interface NumRow extends Base {
  kind: 'number';
  min: number;
  max: number;
  unit: string;
  get(): number;
  set(v: number): void;
  reset(): void;
}
export interface SelectRow extends Base {
  kind: 'select';
  options(): [string, string][];
  get(): string;
  set(v: string): void;
  reset(): void;
}
export interface TextRow extends Base {
  kind: 'text';
  get(): string;
  set(v: string): void;
  reset(): void;
}
export interface ActionRow extends Base {
  kind: 'action';
  button: string;
  /** the older, longer button text (Detailed) */
  longButton?: string;
  run(): void;
}
export interface NoteRow extends Base {
  kind: 'note';
}
/** The sentence told when another world has new text: a text field with its own check ({world}) and Reset. */
export interface TemplateRow extends Base {
  kind: 'template';
  get(): string;
  set(v: string): void;
  reset(): void;
}
/** The choice of each saved world about activity (Inherit, Every time, Once until I visit, At most every N seconds, Never, Important only). */
export interface WorldsRow extends Base {
  kind: 'worlds';
  get(): Record<string, string>;
  set(v: Record<string, string>): void;
  reset(): void;
}
export type Row = BoolRow | NumRow | SelectRow | TextRow | TemplateRow | WorldsRow | ActionRow | NoteRow;

/** The client's settings are saved by the engine; the window keeps its copy at once (the same call the standard Preferences make). */
export function saveSetting(patch: Partial<Settings>): void {
  const st = useSettings.getState();
  const next = { ...st.settings, ...patch };
  st.set(next);
  void useUi
    .getState()
    .engine?.saveSettings(next)
    .catch((e: unknown) => useUi.getState().toast('error', String(e instanceof Error ? e.message : e)));
}

const S = (): Settings => useSettings.getState().settings;
const A = () => useA11y.getState();

const sBool = (id: string, section: SectionKey, key: 'localEcho' | 'timestamps' | 'soundMuted' | 'autoReconnectSquatters', label: string, help: string, said: (v: boolean) => string, words?: string): BoolRow => ({
  id, section, label, help, words, kind: 'bool', said,
  get: () => !!S()[key],
  set: (v) => saveSetting({ [key]: v }),
  reset: () => saveSetting({ [key]: DEFAULT_SETTINGS[key] }),
});
const sNum = (id: string, section: SectionKey, key: 'historyMax' | 'scrollbackLines' | 'wrapSize' | 'fontSize' | 'soundVolume', label: string, help: string, min: number, max: number, unit: string, words?: string): NumRow => ({
  id, section, label, help, words, kind: 'number', min, max, unit,
  get: () => S()[key],
  set: (v) => saveSetting({ [key]: Math.min(max, Math.max(min, Math.round(v))) }),
  reset: () => saveSetting({ [key]: DEFAULT_SETTINGS[key] }),
});
const aBool = (id: string, key: 'speakEcho' | 'speakOtherWorlds' | 'readableColours' | 'readableColoursStandard', label: string, help: string, said: (v: boolean) => string, section: SectionKey = 'accessibility'): BoolRow => ({
  id, section, label, help, kind: 'bool', said,
  get: () => A()[key],
  set: (v) => A().set({ [key]: v }),
  reset: () => A().set({ [key]: DEFAULT_A11Y[key] }),
});
const aNum = (id: string, key: 'batchMs' | 'reviewLines' | 'cueVolume', section: SectionKey, label: string, help: string, unit: string): NumRow => ({
  id, section, label, help, kind: 'number', min: LIMITS[key][0], max: LIMITS[key][1], unit,
  get: () => A()[key],
  set: (v) => A().set({ [key]: v }),
  reset: () => A().set({ [key]: DEFAULT_A11Y[key] }),
});

/** Themes whose text reaches 7:1 on their background, and the one in use (so the list never lies about what is set). */
export function readableThemes(): { id: string; name: string }[] {
  const cur = S().theme;
  return allThemes()
    .filter((t) => t.id === cur || contrastRatio(t.fg, t.bg) >= 7)
    .map((t) => ({ id: t.id, name: t.name ?? t.id }));
}

/**
 * The short wording (Normal): [label, tip, button]. Where the label changes, the old one stays as `long` for Detailed. A tip is the one
 * short sentence tied to the control; Minimal has none. Names are four to six words at most (docs/accessibility-brevity.md).
 */
const SHORT: Record<string, [label: string | null, tip: string, button?: string]> = {
  detect: [null, 'When a screen reader is running.'],
  tell: ['Screen reader flag to games', 'The MTTS bit only. New connections.'],
  verbosity: [null, 'Minimal, Normal or Detailed.'],
  batching: [null, 'Wait before speaking.'],
  review: [null, 'Lines the review pane keeps.'],
  echo: ['Repeat my commands', 'Speak what you type.'],
  others: [null, 'A short notice for new text.'],
  times: [null, 'Say the time before lines.'],
  suggest: [null, 'Offers filters for repeated noise.'],
  cue: [null, '0 is silent.'],
  manager: ['More speech settings', 'Filters, rules and speech.', 'Accessibility manager'],
  freq: ['Other worlds, how often', 'A world can override it.'],
  every: [null, 'For the "every N seconds" choice.'],
  activitycue: ['Activity alert', 'Speech, a beep or both.'],
  important: [null, 'Told at once. Separate with commas.'],
  template: ['The sentence', 'What is said. {world} is the name.'],
  perworld: ['Each world', 'Inherit, or choose for one world.'],
  history: [null, 'Per world.'],
  localecho: ['Show my commands in output', 'Print each command you send.'],
  scrollback: [null, 'Per world.'],
  wrap: [null, '0 uses the window width.'],
  timestamps: [null, 'Time before each line.'],
  fontsize: [null, 'Points. Follows the system text size.'],
  theme: [null, 'Only themes with 7 to 1 contrast.'],
  readable: [null, 'Lightness only. Hue stays.'],
  readablestd: [null, 'When the mode is off.'],
  mincontrast: ['Game colour contrast', 'Game colours are adjusted to it.'],
  encoding: [null, 'For worlds that do not say.'],
  autoreconnect: ['Reconnect automatically', 'After an unexpected disconnect.'],
  reconnect: ['Reconnect relay links', 'After sleep or network loss.'],
  mute: [null, 'The beep has its own volume.'],
  volume: [null, 'Percent.'],
  update: [null, 'From the releases page.'],
  privacy: [null, 'A game learns one bit: a screen reader is in use (MTTS), only if allowed. Nothing else leaves this computer.'],
  about: [null, 'Version and origin.'],
};

export function buildRows(extra: { checkForUpdates(): void; openAbout(): void; openManager(): void }): Row[] {
  const rows: Row[] = [
    // ---- Accessibility
    { id: 'detect', section: 'accessibility', label: 'Accessibility mode at start', help: 'When a screen reader is running: do nothing, ask once, or turn the mode on by itself.', words: 'screen reader detect automatic ask', kind: 'select',
      options: () => [['off', 'Do nothing'], ['ask', 'Ask me once'], ['auto', 'Turn it on automatically']],
      get: () => A().detect, set: (v) => A().set({ detect: v as A11yPrefs['detect'], ...(v === 'ask' ? { asked: false } : {}) }), reset: () => A().set({ detect: DEFAULT_A11Y.detect, asked: false }) },
    { id: 'tell', section: 'accessibility', label: 'Tell games I use a screen reader', help: 'Games hear one bit, the screen reader flag of the MTTS terminal type, and nothing else. Automatic follows Accessibility mode. It applies to new connections.', words: 'mtts privacy', kind: 'select',
      options: () => [['auto', 'Automatic (follows Accessibility mode)'], ['always', 'Always'], ['never', 'Never']],
      get: () => S().tellScreenReader ?? 'auto', set: (v) => saveSetting({ tellScreenReader: v as Settings['tellScreenReader'] }), reset: () => saveSetting({ tellScreenReader: 'auto' }) },
    { id: 'verbosity', section: 'accessibility', label: 'Verbosity', help: 'How much is spoken: Minimal, Normal or Detailed. They set batching, lines per announcement, your own commands, other worlds and times together.', kind: 'select',
      options: () => [...PRESETS.map((p): [string, string] => [p, PRESET_TEXT[p].label]), ...(presetOf(A()) === null ? ([['custom', 'Custom (set one by one)']] as [string, string][]) : [])],
      get: () => presetOf(A()) ?? 'custom', set: (v) => { if (v !== 'custom') A().set(PRESET_VALUES[v as Preset]); }, reset: () => A().set(PRESET_VALUES.normal) },
    aNum('batching', 'batchMs', 'accessibility', 'Batching interval', 'How long lines are gathered into one announcement.', 'milliseconds'),
    aNum('review', 'reviewLines', 'accessibility', 'Review buffer size', 'How many lines the review pane keeps.', 'lines'),
    aBool('echo', 'speakEcho', 'Repeat my own commands', 'Speak what you type after you send it.', (v) => (v ? 'Your own commands are repeated.' : 'Your own commands are not repeated.')),
    aBool('others', 'speakOtherWorlds', 'Tell me about other worlds', 'A short sentence when a world you are not looking at has new text.', (v) => (v ? 'New text in other worlds is announced.' : 'Other worlds are quiet.')),
    { id: 'suggest', section: 'accessibility', label: 'Suggest filters', help: 'Look at the recent lines of each world for noise and offer filters in the Accessibility manager. Worked out on this computer only; nothing is applied by itself.', words: 'noise spam repeated filters', kind: 'bool',
      said: (v) => (v ? 'Filter suggestions are on.' : 'Filter suggestions are off.'),
      get: () => useFilters.getState().suggest.on, set: (v) => useFilters.getState().patch({ suggest: { ...useFilters.getState().suggest, on: v } }), reset: () => useFilters.getState().patch({ suggest: { ...useFilters.getState().suggest, on: true } }) },
    { id: 'times', section: 'accessibility', label: 'Times on spoken lines', help: 'Say the time before every line, only when you ask, or never.', kind: 'select',
      options: () => [['request', 'Only when I ask'], ['every', 'Before every line'], ['off', 'Never']],
      get: () => A().timestamps, set: (v) => A().set({ timestamps: v as A11yPrefs['timestamps'] }), reset: () => A().set({ timestamps: DEFAULT_A11Y.timestamps }) },
    aNum('cue', 'cueVolume', 'accessibility', 'Beep volume', 'The loudness of the short beep for activity and sound rules. 0 is silent.', 'percent'),
    { id: 'manager', section: 'accessibility', label: 'More about what is spoken', help: 'Filters, announcement rules and per-category speech are in the Accessibility manager.', kind: 'action', button: 'Open the Accessibility manager', run: extra.openManager },
    // ---- Other worlds: how and when the activity in worlds you are not looking at is told
    { id: 'freq', section: 'worlds', label: 'How often to tell me about other worlds', help: 'A world can have its own choice in the Accessibility manager.', kind: 'select',
      options: () => FREQS.map((f): [string, string] => [f, FREQ_LABEL[f]]), get: () => A().activityFreq, set: (v) => A().set({ activityFreq: v as A11yPrefs['activityFreq'] }), reset: () => A().set({ activityFreq: DEFAULT_A11Y.activityFreq }) },
    { id: 'every', section: 'worlds', label: 'Seconds between announcements', help: 'Used when the choice above is "At most once every N seconds".', kind: 'number', min: LIMITS.activityEvery[0], max: LIMITS.activityEvery[1], unit: 'seconds',
      get: () => A().activityEvery, set: (v) => A().set({ activityEvery: v }), reset: () => A().set({ activityEvery: DEFAULT_A11Y.activityEvery }) },
    { id: 'activitycue', section: 'worlds', label: 'Activity is told by', help: 'A spoken sentence, a short beep, or both. A beep is always also written in the status line.', kind: 'select',
      options: () => CUES.map((c): [string, string] => [c, c === 'speak' ? 'Speaking' : c === 'sound' ? 'A beep' : 'Speaking and a beep']), get: () => A().activityCue, set: (v) => A().set({ activityCue: v as A11yPrefs['activityCue'] }), reset: () => A().set({ activityCue: DEFAULT_A11Y.activityCue }) },
    { id: 'important', section: 'worlds', label: 'Important words', help: 'A line with one of these words, or your character name, is told at once. Separate the words with commas.', kind: 'text',
      get: () => A().importantWords, set: (v) => A().set({ importantWords: v }), reset: () => A().set({ importantWords: DEFAULT_A11Y.importantWords }) },
    { id: 'template', section: 'worlds', label: 'The sentence told about activity', help: 'What is said when another world has new text. {world} is replaced by the name of the world. Only a valid sentence is kept.', words: 'activity detected template message', kind: 'template',
      get: () => A().activityTemplate, set: (v) => A().set({ activityTemplate: v }), reset: () => A().set({ activityTemplate: ACTIVITY_TEMPLATE }) },
    { id: 'perworld', section: 'worlds', label: 'Each world', help: 'The default is to inherit the choice above. "Important lines only" says nothing else about that world.', words: 'per world worldFreq inherit', kind: 'worlds',
      get: () => ({ ...A().worldFreq }), set: (v) => A().set({ worldFreq: v as A11yPrefs['worldFreq'] }), reset: () => A().set({ worldFreq: {} }) },
    // ---- Input
    sNum('history', 'input', 'historyMax', 'Commands kept in history', 'How many of your commands each world remembers.', 100, 100000, 'commands'),
    sBool('localecho', 'input', 'localEcho', 'Show what I type in the output', 'Print each command you send in the game text.', (v) => (v ? 'Your commands are shown in the output.' : 'Your commands are not shown in the output.'), 'echo'),
    // ---- Output
    sNum('scrollback', 'output', 'scrollbackLines', 'Lines kept in the output', 'How many lines of each world stay in memory.', 500, 200000, 'lines'),
    sNum('wrap', 'output', 'wrapSize', 'Wrap long lines at column', 'The column where long lines are cut. 0 uses the width of the window.', 0, 1000, 'columns'),
    sBool('timestamps', 'output', 'timestamps', 'Show times on output lines', 'Put the time in front of every line of the output.', (v) => (v ? 'Times are shown on output lines.' : 'Times are hidden on output lines.')),
    // ---- Text and contrast
    sNum('fontsize', 'text', 'fontSize', 'Text size', 'The size of the output text, in points. It also grows with the text size of the system.', 8, 48, 'points', 'font zoom low vision'),
    { id: 'theme', section: 'text', label: 'Colour theme', help: 'Only themes whose text reaches a contrast of 7 to 1 on its background are listed. Windows High Contrast and the system contrast setting always take over when they are on.', words: 'colours dark light high contrast', kind: 'select',
      options: () => readableThemes().map((t): [string, string] => [t.id, t.name]), get: () => S().theme, set: (v) => saveSetting({ theme: v }), reset: () => saveSetting({ theme: 'high-contrast' }) },
    aBool('readable', 'readableColours', 'Make game colours readable', 'A game colour under 4.5 to 1 on the background is made lighter or darker, never changed in hue. The text and the logs are not touched.', (v) => (v ? 'Game colours are made readable.' : 'Game colours are shown as the game sends them.'), 'text'),
    aBool('readablestd', 'readableColoursStandard', 'Also in the standard window', 'The same for the standard window, when Accessibility mode is off.', (v) => (v ? 'The standard window makes game colours readable too.' : 'The standard window shows game colours as sent.'), 'text'),
    { id: 'mincontrast', section: 'text', label: 'Minimum contrast of game colours', help: 'Game colours are lightened or darkened until they reach this contrast against the background.', kind: 'select',
      options: () => [['0', 'Off'], ['3', '3 to 1'], ['4.5', '4.5 to 1'], ['7', '7 to 1']],
      get: () => String(S().minContrast), set: (v) => saveSetting({ minContrast: Number(v) }), reset: () => saveSetting({ minContrast: DEFAULT_SETTINGS.minContrast }) },
    // ---- Connection
    { id: 'encoding', section: 'connection', label: 'Default text encoding', help: 'For worlds that do not say. Automatic works for nearly all of them.', words: 'charset utf-8 latin1', kind: 'select',
      options: () => [['auto', 'Automatic'], ['utf-8', 'UTF-8'], ['latin1', 'Latin 1']], get: () => S().defaultEncoding, set: (v) => saveSetting({ defaultEncoding: v }), reset: () => saveSetting({ defaultEncoding: 'auto' }) },
    { id: 'autoreconnect', section: 'connection', label: 'Reconnect worlds automatically', help: 'After a world disconnects by itself: do nothing, announce it and offer Reconnect (Alt+Shift+K), or reconnect for you, up to 3 tries with growing waits.', words: 'disconnect retry', kind: 'select',
      options: () => [['off', 'Off'], ['ask', 'Ask: announce and offer'], ['on', 'On: up to 3 tries']],
      get: () => A().autoReconnect, set: (v) => A().set({ autoReconnect: v as A11yPrefs['autoReconnect'] }), reset: () => A().set({ autoReconnect: DEFAULT_A11Y.autoReconnect }) },
    sBool('reconnect', 'connection', 'autoReconnectSquatters', 'Reconnect to a relay by itself', 'Bring a lost link to a relay back after the computer sleeps or the network drops.', (v) => (v ? 'Lost relay links come back by themselves.' : 'Lost relay links stay lost until you reconnect.'), 'squatter'),
    // ---- Sound
    sBool('mute', 'sound', 'soundMuted', 'Mute all game sound', 'Silences the sounds games play. The accessibility beep has its own volume.', (v) => (v ? 'Game sound is muted.' : 'Game sound is on.')),
    sNum('volume', 'sound', 'soundVolume', 'Game sound volume', 'The loudness of game sounds, 0 to 100.', 0, 100, 'percent'),
    // ---- Updates, Privacy, About
    { id: 'update', section: 'updates', label: 'Updates', help: 'The program updates itself from the releases page.', kind: 'action', button: 'Check for updates', run: extra.checkForUpdates },
    { id: 'privacy', section: 'privacy', label: 'What a game learns about you', help: 'A game can learn one thing: that a screen reader is in use, through the screen reader bit of the MTTS terminal type, and only when "Tell games I use a screen reader" allows it. Which screen reader, its settings and what it says never leave this computer.', kind: 'note' },
    { id: 'about', section: 'about', label: 'About WaypointMU', help: 'The version and where it came from.', kind: 'action', button: 'About WaypointMU', run: extra.openAbout },
  ];
  // a setting for something this host cannot do is not drawn
  return rows.filter((r) => r.id !== 'update' || capabilities.checkForUpdates).map((r): Row => (SHORT[r.id] ? { ...r, long: r.label, label: SHORT[r.id][0] ?? r.label, tip: SHORT[r.id][1], ...(r.kind === 'action' && SHORT[r.id][2] ? { button: SHORT[r.id][2], longButton: r.button } : {}) } : r));
}
