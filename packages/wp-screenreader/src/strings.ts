/*
 * The words of the accessible shell, at three levels of the Verbosity setting (Manager, Preferences):
 *   Minimal   drops hints, descriptions and extra context
 *   Normal    the short default
 *   Detailed  the older, longer wording
 * One table keyed by id; each entry is [minimal, normal, detailed], null where that level says nothing. The shell reads it through
 * `say` (the level now) and `useSay` (a hook: the component draws again when the setting changes). The rules for the wording are in
 * docs/accessibility-brevity.md; the level is read from the same preferences as the speech settings (levelOf), so the three presets
 * of Verbosity set the batching AND the wording together. A custom mix of values reads as Normal.
 *
 * App-side wording (announcements of the commands, first run, review pane, summary status) has its own table of the same shape in
 * src/a11y/strings.ts, outside this package, because the standard window shares it.
 */
import type { Level, Variants } from '@common/a11y/verbosity';
import { fill, levelOf, pick, useA11y } from './deps';

const T = {
  // ---- the shell
  'tb.label': ['Tools', 'Tools', 'Accessibility commands'],
  'tb.desc': [null, 'Arrows move.', '{n} commands. Left and Right arrows move, Home and End jump.'],
  'tb.dialog': [null, null, ', opens a dialog'],
  'sh.state.none': [null, null, 'Use Switch world to open one'],
  'sh.none': ['No world open', 'No world open', 'No world open'],
  'sh.worlds': ['Worlds', 'Worlds', 'Open worlds'],
  'sh.noworlds': ['None open.', 'No world open.', 'No world is open.'],
  'sh.form': ['Input', 'Input', 'Send a command'],
  'sh.input': ['Input', 'Input', 'Command input'],
  'sh.menu': ['Menu', 'Menu', 'Application menu'],
  'sh.noinput': ['No input.', 'No input line.', 'The input line is not available.'],
  'sh.nooutput': ['No output.', 'No output.', 'The game output is not available.'],
  'sh.tf': ['TinyFugue has the keyboard.', 'TinyFugue has the keyboard.', 'TinyFugue has the keyboard. Use the control in the status bar to type from here.'],
  'sh.switched': [null, null, 'Switched to {name}.'],
  'sh.connecting': [null, null, 'Connecting to {name}.'],
  'sh.updating': ['Checking.', 'Checking for updates.', 'Checking for updates.'],
  'sh.updatefail': ['Update check failed: {why}', 'Update check failed: {why}', 'The update check failed: {why}'],
  // ---- the notice under the commands when the world has disconnected (purpose-built: no time, no icon-only button)
  'dn.text': ['Disconnected from {w}', 'Disconnected from {w}', 'Disconnected from {w}: {why}'],
  'dn.fail': ['Failed', 'Failed: {why}', 'The reconnect failed: {why}'],
  'dn.reconnect': ['Reconnect', 'Reconnect', 'Reconnect'],
  'dn.dismiss': ['Dismiss', 'Dismiss', 'Dismiss'],
  'dn.close': ['Close {w}', 'Close {w}', 'Close {w}'],
  'dn.warn': ['Unsent text will be lost.', 'Unsent text will be lost.', 'You have text you have not sent. Closing this world loses it.'],
  'dn.closeanyway': ['Close {w} anyway', 'Close {w} anyway', 'Close {w} and lose the text'],
  'dn.keep': ['Keep', 'Keep', 'Keep this world open'],
  // ---- Switch world and Quick Access
  'sw.desc': [null, 'Type to filter. Arrows move. Enter switches.', 'Choose a world. Open worlds come first, then saved worlds that can be connected. Down arrow moves into the list, Escape closes.'],
  'sw.label': ['Find world', 'Find world', 'Search worlds'],
  'qa.desc': [null, 'Type to filter. Arrows move. Enter runs.', 'Every command, and every world. Type to narrow the list. Down arrow moves into the list, Escape closes.'],
  'qa.label': ['Find command', 'Find command', 'Search commands'],
  'fnd.count': [null, '{n} results', '{n} results.'],
  'fnd.one': [null, '1 result', '1 result.'],
  'fnd.none': ['No match.', 'No match.', 'Nothing matches.'],
  'grp.open': ['Open', 'Open', 'Open worlds'],
  'grp.saved': ['Saved', 'Saved', 'Saved worlds'],
  'grp.commands': ['Commands', 'Commands', 'Commands'],
  // ---- a world, in a list: the name leads, only exceptions follow
  'w.current': ['current', 'current', 'current world'],
  'w.unread': ['{n} new', '{n} new', '{n} new {lines}'],
  'w.important': ['important', 'important', 'important'],
  'w.saved': ['saved', 'saved', 'not connected'],
  'w.connected': [null, null, 'connected'],
  'w.connecting': ['connecting', 'connecting', 'connecting'],
  'w.disconnected': ['disconnected', 'disconnected', 'disconnected'],
  // ---- Preferences
  'pf.desc': [null, 'Changes apply at once.', 'Every setting on one page. Find a setting by typing, or use the list to jump to a section. Changes apply at once.'],
  'pf.find': ['Find setting', 'Find setting', 'Find a setting'],
  'pf.status': [null, null, 'No changes yet.'],
  'pf.count': [null, '{n} {settings}', '{n} {settings} match.'],
  'pf.none': ['No match.', 'No match.', 'No setting matches.'],
  'pf.jump': ['Sections', 'Sections', 'Jump to a section'],
  'pf.reset': ['Reset {name}', 'Reset {name}', 'Reset section: {name}'],
  'pf.confirm': ['Reset {name}?', 'Reset {name} to defaults?', 'Put every setting in {name} back to its default?'],
  'pf.yes': ['Yes, reset {name}', 'Yes, reset {name}', 'Yes, reset {name}'],
  'pf.no': ['Cancel', 'Cancel', 'No, keep these settings'],
  'pf.done': ['{name} reset.', '{name} reset.', '{name} is back to its defaults.'],
  'pf.setnum': ['{label} {value}.', '{label} {value}.', '{label} set to {value} {unit}.'],
  'pf.setsel': ['{value}.', '{label}: {value}.', '{label} set to {value}.'],
  'pf.saved': [null, '{label} saved.', '{label} saved.'],
  'pf.range': [null, null, 'From {min} to {max}.'],
  // ---- Worlds page
  'wp.desc': [null, null, 'Your saved worlds. Connect to one, change it, delete it, or add a new one.'],
  'wp.status': [null, null, 'No changes yet.'],
  'wp.find': ['Find world', 'Find world', 'Find a world'],
  'wp.empty': ['None.', 'No saved worlds.', 'You have no saved worlds yet.'],
  'wp.nomatch': ['No match.', 'No match.', 'No world matches.'],
  'wp.row': ['{name}, {host} {port}{tls}{open}', '{name}, {host} {port}{tls}{open}', '{name}, {host} port {port}{tls}{open}'],
  'wp.tls': [', encrypted', ', encrypted', ', encrypted'],
  'wp.open': [', open', ', open', ', open now'],
  'wp.add': ['Add world', 'Add world', 'Add world'],
  'wp.host': ['Host', 'Host', 'Host name or address'],
  'wp.tlsbox': ['Encrypted (TLS)', 'Encrypted (TLS)', 'Use an encrypted connection (TLS)'],
  'wp.charhint': [null, 'Optional.', 'Used to log in when the connection opens. Leave it empty to log in by hand.'],
  'wp.pwhas': [null, 'Stored. Type to replace.', 'A password is stored. Type to replace it.'],
  'wp.pwnew': [null, 'Stored on this computer.', 'Stored safely on this computer, never in the world list.'],
  'wp.notsaved': ['Not saved. {why}', 'Not saved. {why}', 'The world was not saved. {why}'],
  // ---- Accessibility manager
  'am.desc': [null, 'Changes apply at once.', 'What the screen reader is told, in one page. Use the list below to jump to a section. Every change applies at once.'],
  'am.status': [null, null, 'No changes yet.'],
  'am.follow': [null, 'Recommended rules apply.', 'The recommended rules of this version of the app apply. Rules you turn off stay off. New recommended rules arrive with updates.'],
  'am.custom': [null, 'New rules stay off.', 'New rules from updates are shown as new and stay off until you turn them on.'],
  'am.follow.said': ['Recommended rules.', 'Recommended rules.', 'Follow recommended rules. New recommended rules arrive with app updates; the rules you turned off stay off.'],
  'am.custom.said': ['Custom rules only.', 'Custom rules only.', 'Custom: only your choices. New rules from updates wait, marked new, until you turn them on.'],
  'am.nofilter': [null, 'Lines are spoken as sent. Your filters still apply.', 'Lines are spoken as the game sends them. Your own filters (My filters) still apply.'],
  'am.nofilter.on': ['Filtering off.', 'Filtering off. Your filters still apply.', 'All built-in filtering is off. Lines are spoken as they come. Your own filters still apply.'],
  'am.nofilter.off': ['Filtering on.', 'Filtering on.', 'Built-in filtering is on again.'],
  'am.newrules': ['{n} new {rules}.', '{n} new {rules} waiting.', '{n} new {rules} waiting for your decision.'],
  'am.rulesintro': [null, 'Say or mute lines, pages and events. Kept in the world.', 'Announcement rules say or mute lines, pages and events with a few guided steps. They are kept in the world and also work with TinyFugue.'],
  'am.rulesopen': ['Open rules', 'Open announcement rules', 'Open the announcement rules'],
  'am.others': [null, 'Short notice for new text elsewhere.', 'One short sentence when a world you are not looking at has new text. How often, and for important lines, is in Preferences.'],
  'am.otherslabel': ['Other worlds', 'Tell me about other worlds', 'Tell me about new text in other worlds'],
  'am.othersopen': ['Activity settings', 'Open activity settings', 'Open the activity settings in Preferences'],
  'am.custompreset': [null, 'Set one by one.', 'The values below were set one by one: none of the three presets.'],
  'am.category': [null, 'Muted lines stay in the review pane.', 'A category comes from a TinyFugue annotation or from one of your filters. Muted lines are still in the review pane.'],
  'am.resetintro': [null, 'Each asks first.', 'Each button asks you to confirm first.'],
  'am.resetall': ['Reset everything?', 'Reset everything? Your filters are deleted.', 'Put everything in this manager back to its defaults? Your own filters are deleted.'],
  'am.resetone': ['{label}?', '{label}? This cannot be undone.', '{label}? This cannot be undone.'],
  'am.no': ['Cancel', 'Cancel', 'No, keep things as they are'],
  'am.sample.none': ['Nothing to speak.', 'Nothing to speak.', 'The sample has nothing to speak with the rules as they are.'],
  'am.beep.ok': ['Beep.', 'Beep.', 'Played the beep.'],
  'am.beep.no': ['No beep: muted.', 'No beep: volume 0, sound muted or no audio.', 'The beep did not play: the volume is 0, sound is muted or this window has no audio.'],
  'am.hint.batch': [null, 'Wait before speaking.', 'How long lines are gathered into one announcement.'],
  'am.hint.max': [null, 'Extra lines are counted.', 'The rest are counted, and are in the review pane.'],
  'am.hint.review': [null, null, 'How many lines the review pane keeps.'],
  'am.hint.last': [null, null, 'How many lines Alt+Shift+B reads again.'],
  'am.hint.cue': [null, '0 is silent.', 'The loudness of the short beep used for activity and sound rules. 0 is silent.'],
} as const satisfies Record<string, Variants>;

export type StringId = keyof typeof T;
export type Vars = Record<string, string | number>;

/** The words for `id` at this level (null: nothing is said at this level). */
export const sayAt = (level: Level, id: StringId, vars?: Vars): string | null => {
  const v = pick(T[id], level);
  return v === null ? null : fill(v, vars);
};
/** The level now. */
export const currentLevel = (): Level => levelOf(useA11y.getState());
/** The words for `id` at the level now ('' when that level says nothing). */
export const say = (id: StringId, vars?: Vars): string => sayAt(currentLevel(), id, vars) ?? '';
/** The level, as a hook (the component draws again when the Verbosity setting changes). */
export const useLevel = (): Level => useA11y((s) => levelOf(s));
export const lines = (n: number): string => (n === 1 ? 'line' : 'lines');
