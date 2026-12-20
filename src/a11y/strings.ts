/*
 * The words of Accessibility mode that live outside the accessible shell package (announcements of the commands and watchers, the
 * first-run question, the review pane, the summary status line), at three levels of the Verbosity setting:
 *   Minimal   drops hints, descriptions and extra context
 *   Normal    the short default
 *   Detailed  the older, longer wording
 * A table keyed by id; each entry is [minimal, normal, detailed], null where that level says nothing. The wording rules are in
 * docs/accessibility-brevity.md. The shell package has its own table of the same shape (wp-screenreader/src/strings.ts).
 */
import { fill, pick } from './verbosity';
import type { Level, Variants } from './verbosity';

const T = {
  // modes
  'mode.on': ['Accessibility mode on.', 'Accessibility mode on. {key} reviews.', 'Accessibility mode is on. {key} opens the review pane. Alt+Shift+A turns the mode off.'],
  'mode.off': ['Accessibility mode off.', 'Accessibility mode off.', 'Accessibility mode is off.'],
  'mode.detected': ['Accessibility mode on.', 'Accessibility mode on: screen reader found.', 'Accessibility mode is on because a screen reader was detected. {key} opens the review pane. Alt+Shift+A turns the mode off. Preferences, Accessibility, can stop this.'],
  'mode.needed': ['Mode is off.', 'Accessibility mode off. Try /accessibility on.', 'Accessibility mode is off. Use /accessibility on first.'],
  // status, time, activity (said on request)
  'st.mode': [null, null, '{mode}. '],
  'st.none': ['No world open.', 'No world open.', 'No world is open.'],
  'st.paused': [null, ' Paused, {n} new.', ' Output is paused, {n} new {lines}.'],
  'st.elsewhere': [null, ' New: {list}.', ' New text in {list}.'],
  'st.quiet': [null, null, ' No new text in other worlds.'],
  'time.line': ['{clock}.', '{clock}.', 'It is {clock}.'],
  'time.for': [null, ' {name}, connected {dur}.', ' {name} has been connected for {dur}.'],
  'time.was': [null, ' {name}, was connected {dur}.', ' {name} was connected for {dur}.'],
  'count.none': ['No worlds.', 'No worlds.', 'No worlds are open.'],
  'count.row': ['{name} {n}', '{name} {n} new', '{name} {n} new {lines}'],
  // reading
  'read.none': ['No text.', 'No text.', 'There is no text to read.'],
  'read.oldest': [null, ' (oldest)', ' (the oldest line kept)'],
  'read.newest': [null, ' (newest)', ' (the newest line)'],
  'focus.input': ['Input', 'Input', 'Input'],
  'focus.noinput': ['No input.', 'No input line.', 'The input line is not available.'],
  'focus.output': ['Output', 'Output', 'Game output'],
  'focus.nooutput': ['No output.', 'No output.', 'The game output is not available.'],
  quiet: ['Quiet.', 'Quiet.', 'Quiet.'],
  'raw.none': ['No line.', 'No line.', 'There is no line to read.'],
  'raw.empty': ['Empty.', 'Empty line.', 'The raw line is empty.'],
  'why.none': ['No line.', 'No line.', 'There is no line to explain.'],
  'why.echo': ['Your command.', 'Your own command.', 'This line is your own command: it is shown and spoken as you typed it.'],
  'why.rules': [null, ' Rules: {ids}.', ' Rules: {ids}.'],
  'review.noworld': ['No world.', 'No world to review.', 'There is no world to review.'],
  'review.raw': ['Raw.', 'Raw lines.', 'Review shows the raw lines.'],
  'review.clean': ['Clean.', 'Clean text.', 'Review shows the clean text.'],
  // suggested filters (the Accessibility manager, section Suggested filters)
  'sg.told': ['{n} suggested {filters}.', '{n} suggested {filters}. {key} opens the manager.', '{n} suggested {filters}. {key} opens the Accessibility manager.'],
  // changes
  'tr.paused': ['Paused.', 'Paused, {n} new.', 'Output paused, {n} new {lines}.'],
  'tr.held': ['Held.', 'Held, {n} waiting.', 'Output held, {n} {lines} waiting.'],
  'tr.resumed': ['Resumed.', 'Resumed.', 'Output resumed.'],
  'tr.waiting': ['{n} new.', '{n} new waiting.', '{n} new {lines} waiting.'],
  'act.more': ['{name}: {n} more.', '{name}: {n} more important {lines}', '{name}: {n} more important {lines}'],
  'tr.conn': ['Connected to {w}.', 'Connected to {w}.', '{w} connected.'],
  'tr.connecting': ['Connecting.', 'Connecting to {w}.', 'Connecting to {w}.'],
  'tr.disc': ['Disconnected from {w}.', 'Disconnected from {w}. {key} reconnects.', 'Disconnected from {w}. {key} reconnects. The Reconnect button is on the toolbar.'],
  'tr.disc.auto': ['Disconnected from {w}.', 'Disconnected from {w}. Reconnecting.', 'Disconnected from {w}. It reconnects by itself, up to {n} tries.'],
  'tr.linklost': ['Link to {w} lost.', 'Link to {w} lost.', '{w}: link lost.'],
  'tr.linkok': ['Link to {w} back.', 'Link to {w} restored.', '{w}: link restored.'],
  // reconnecting
  'rc.ok': ['Reconnected.', 'Reconnected to {w}.', 'Reconnected to {w}.'],
  'rc.fail': ['Reconnect failed.', 'Reconnect failed: {why}', 'Reconnect failed: {why} {key} tries again.'],
  'rc.try': ['Reconnecting.', 'Reconnecting, {i} of {n}.', 'Reconnecting to {w}, {i} of {n}.'],
  'rc.gaveup': ['Reconnect failed.', 'Reconnect failed: {why} {key} tries again.', 'Gave up reconnecting to {w}: {why} {key} tries again.'],
  'rc.notended': ['Not disconnected.', 'Not disconnected.', 'This world is not disconnected.'],
  'rc.none': ['No world.', 'No world open.', 'There is no world to reconnect.'],
  // first run
  'first.title': ['Screen reader found', 'Screen reader found', 'A screen reader is running'],
  'first.body': [null, 'A simple layout for screen readers.', 'WaypointMU can switch to Accessibility mode: one simple layout, new game text read as it arrives, a review pane to read back through earlier text, and no editors, maps or animations. It is built for playing with a screen reader.'],
  'first.hint': [null, 'Change it in Preferences.', 'You can change this any time in Preferences, Accessibility, with the command /accessibility, or with Alt+Shift+A. Escape asks again next time.'],
  'first.no': ['Keep full interface', 'Keep full interface', 'No, keep the full interface'],
  'first.always': ['Turn on always', 'Turn on always', 'Turn on now and every time'],
  'first.yes': ['Turn on', 'Turn on', 'Turn on Accessibility mode'],
  'first.said.no': ['Mode off.', 'Mode off. Preferences turns it on.', 'Accessibility mode stays off. Preferences, Accessibility, turns it on.'],
  'first.said.always': ['Mode on, always.', 'Mode on, always.', 'Accessibility mode is on, and will turn on by itself whenever a screen reader is running.'],
  // review pane
  'rev.help': ['{n} lines.', '{n} lines. Arrows move. Esc leaves.', 'Review, {n} lines. Up and Down move, Escape leaves.'],
  'rev.raw': ['Raw lines', 'Raw lines', 'Raw lines'],
  'rev.readraw': ['Read raw line', 'Read raw line', 'Read raw line'],
  'rev.why': ['Why changed', 'Why changed', 'Why was this changed'],
  'rev.mute': ['Mute lines like this', 'Mute lines like this', 'Stop speaking lines like this'],
  'rev.speak': ['Speak lines like this', 'Speak lines like this', 'Always speak lines like this'],
  'rev.keys': ['Keys', 'Keys', 'All review keys'],
  'rev.keylist': ['Arrows, Home, End, Page Up and Page Down move. Control+F searches. Control+C copies. Esc closes.', 'Arrows, Home, End, Page Up and Page Down move. Control+F searches. Control+C copies. Esc closes. {keys}', 'Up and Down move by a line, Home and End go to the first and last, Page Up and Page Down by ten, Control+F searches, Control+C copies the line, typing goes back to the input line, Escape closes the review. {keys}'],
  'rev.tip.raw': [null, '{key}', 'Show the raw lines as the game sent them ({key})'],
  'rev.tip.readraw': [null, '{key}', 'Read this line exactly as the game sent it ({key})'],
  'rev.tip.why': [null, '{key}', 'Say why this line was changed ({key})'],
  'rev.nomatch': ['No match.', 'No match for {q}.', 'No match for {q}.'],
  'rev.copied': ['Copied.', 'Copied.', 'Copied the line.'],
  'rev.arrived': ['{clock}.', 'Arrived {clock}.', 'This line arrived at {clock}.'],
  'rev.nofilter': ['No text.', 'No text for a filter.', 'This line has no text to make a filter from.'],
  'link.open': ['Opening link.', 'Opening {url}', 'Opening {url} in your browser.'],
  'link.none': ['No link.', 'No link in the recent text.', 'There is no link in the recent text.'],
  // messages (toasts)
  'toast.none': ['No messages.', 'No messages.', 'There is no message to dismiss.'],
  'toast.dismissed': ['Dismissed.', 'Dismissed.', 'Message dismissed.'],
  // status line (the footer of the shell)
  'foot.paused': ['paused', 'paused, {n} new', 'output paused, {n} new'],
  'foot.active': ['{n} active', 'Activity in {n} {worlds}', '{n} other {worlds} {have} new text'],
} as const satisfies Record<string, Variants>;

export type StringId = keyof typeof T;

/** The words for `id` at this level (null: nothing is said). Pure: it does not read the settings (words.ts does). */
export function sayAt(level: Level, id: StringId, vars?: Record<string, string | number>): string | null {
  const v = pick(T[id], level);
  return v === null ? null : fill(v, vars);
}
export const lines = (n: number): string => (n === 1 ? 'line' : 'lines');
export type { Level };
