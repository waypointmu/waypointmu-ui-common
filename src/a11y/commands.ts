/** What the accessibility shortcuts and the /accessibility command do. */
import { getBuffer, useSessions, useUi } from '../state/stores';
import { lineText } from '../lib/runs';
import { announce, silence } from './announce';
import { A11Y_KEYS, keyListText, REVIEW_KEY } from './keys';
import type { A11yAction } from './keys';
import { useA11y } from './store';
import { countsText } from './activity';
import { clockText, spokenDuration } from './speech-text';
import { focusInput, focusOutput } from './forward';
import { speechOf, worldFilter } from './filter/pipeline';
import { useReviewView } from './filter/view';
import { explain, ruleIds } from './speechfilter';
import { lines, say as sayIt } from './words';
import { levelOf } from './verbosity';
import { reconnectFront } from './reconnect';
import { openTable } from './tables/commands';
import { linkSegments, safeUrl } from '../lib/linkify';
import { openExternal } from '../api/wails';
import { clearLog, entryCount, isLogOn, logEvent, logMark, requestShow, setLogOn, withSource } from './debuglog';
import { copyLog, saveLog } from './debuglogio';
import type { SaveFormat } from './debuglogio';
import { displayWorldName } from '../lib/worldName';

export const SUBCOMMANDS = [
  'on', 'off', 'toggle', 'status', 'keys', 'review',
  'activity', 'last', 'newest', 'time', 'stop', 'worlds', 'history', 'prefs', 'quick', 'rules',
  'manager', 'raw', 'why', 'view', 'reconnect', 'log', 'table', 'menu', 'dismiss', 'link',
] as const;
/** `log on|off|show|save|clear|mark [note]` carries its words: "log mark the room was read twice". */
export type AccessibilityCommand = (typeof SUBCOMMANDS)[number] | 'bad' | `log ${string}`;

/** `/accessibility [on|off|toggle|status|keys|review|rules]` (`/a11y` is the engine's own command for TinyFugue scripts: it is not an alias); null when the text is not that command. */
export function parseAccessibilityCommand(text: string): AccessibilityCommand | '' | null {
  const m = /^\/accessibility(?:\s+(\S+))?(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!m) return null;
  const arg = (m[1] ?? '').toLowerCase();
  if (arg === '') return '';
  if (arg === 'log') return m[2]?.trim() ? (`log ${m[2].trim()}` as const) : 'log';
  if (m[2]?.trim()) return null; // more words after another subcommand: not this command (as before)
  return SUBCOMMANDS.find((x) => x === arg) ?? 'bad';
}

/** Turn the mode on or off and say so. */
export function setMode(on: boolean): void {
  useA11y.getState().setEnabled(on);
  announce(on ? sayIt('mode.on', { key: REVIEW_KEY }) : sayIt('mode.off'));
}

export const toggleMode = (): void => setMode(!useA11y.getState().enabled);

export function statusText(): string {
  const a = useA11y.getState();
  const s = useSessions.getState();
  const cur = s.fg ? s.sessions[s.fg] : undefined;
  const level = levelOf(a);
  // Detailed says the mode every time; the other levels only when it is off (the exception)
  const mode = level === 'detailed' ? sayIt('st.mode', { mode: a.enabled ? 'Accessibility mode is on' : 'Accessibility mode is off' }) : a.enabled ? '' : 'Accessibility mode off. ';
  if (!cur) return `${mode}${sayIt('st.none')}`;
  const state = cur.state === 'connected' ? 'connected' : cur.state === 'connecting' ? 'connecting' : 'disconnected';
  const elsewhere = Object.values(s.sessions).filter((x) => x.id !== cur.id && x.unread > 0);
  const list = elsewhere.map((x) => `${x.name}, ${x.unread}`).join('; ');
  const act = elsewhere.length ? sayIt('st.elsewhere', { list }) : sayIt('st.quiet');
  const paused = s.paused[cur.id];
  const pause = paused?.paused ? sayIt('st.paused', { n: paused.unread, lines: lines(paused.unread) }) : '';
  // the name leads; "connected" is the normal state and is said only at Detailed
  return `${mode}${cur.name}${level === 'detailed' || state !== 'connected' ? `, ${state}` : ''}.${pause}${act}`;
}

/** "Trek 12 new lines; Home none": the lines waiting in every open world, in tab order. */
export function activityText(): string {
  const s = useSessions.getState();
  return countsText(s.order.filter((id) => s.sessions[id]).map((id) => ({ name: s.sessions[id].name, unread: s.sessions[id].unread })), levelOf(useA11y.getState()));
}

/** Ask the host for Quick Access (the desktop header listens); without one, the worlds dialog or a note. */
export function openQuickAccess(worlds: boolean): void {
  // the accessible shell has its own two finders: worlds only, and every command
  if (useA11y.getState().enabled) return void window.dispatchEvent(new CustomEvent('wpmu:a11y-finder', { detail: { kind: worlds ? 'worlds' : 'commands' } }));
  const detail = { handled: false };
  window.dispatchEvent(new CustomEvent('wpmu:quick-access', { detail }));
  if (detail.handled) return;
  if (worlds) useUi.getState().openDialog('worlds');
  else announce('Quick Access is not available here.');
}

/** The time of day, and how long the front world has been connected: only when asked, never on a timer. */
export function timeText(now = Date.now()): string {
  const s = useSessions.getState();
  const cur = s.fg ? s.sessions[s.fg] : undefined;
  const t = sayIt('time.line', { clock: clockText(now) });
  if (!cur || cur.startedAt <= 0) return t;
  const end = cur.state === 'ended' && cur.endedAt ? cur.endedAt : now;
  return `${t}${sayIt(cur.state === 'ended' ? 'time.was' : 'time.for', { name: displayWorldName(cur.name), dur: spokenDuration(end - cur.startedAt) })}`;
}

// where the line-by-line reading is: how many lines back from the newest (0: the newest)
let back = 0;
export const resetReadCursor = (): void => void (back = 0);

/** The spoken lines of the front world, newest last, as the filter and the preferences have them (echo, filtered-out and muted lines are left out). */
function readable(groups = false): string[] | string[][] {
  const s = useSessions.getState();
  if (!s.fg) return [];
  const p = useA11y.getState();
  const wf = worldFilter(s.fg, s.sessions[s.fg]?.name ?? '');
  const lines = getBuffer(s.fg).lines.slice(-Math.max(p.reviewLines, 50));
  wf.fill(lines);
  // one group per line, or per block: a room look is read again in full (its clean lines), never as its short summary
  const out: string[][] = [];
  for (const l of lines) {
    if (l.kind === 'echo') {
      if (p.speakEcho) out.push([lineText(l.spans)]);
      continue;
    }
    const o = wf.index.get(l.seq);
    if (!o) continue;
    if (o.full) {
      out.push(o.full.split('\n'));
      continue;
    }
    const said = speechOf({ line: l, out: o }, { timestamps: p.timestamps === 'every' }).lines;
    if (said.length) out.push(said);
  }
  return groups ? out : out.flat();
}

/** The clean lines of the newest room look in the front world, or null. */
export function newestRoomLines(): string[] | null {
  const s = useSessions.getState();
  if (!s.fg) return null;
  const wf = worldFilter(s.fg, s.sessions[s.fg]?.name ?? '');
  const lines = getBuffer(s.fg).lines.slice(-Math.max(useA11y.getState().reviewLines, 50));
  wf.fill(lines);
  for (let i = lines.length - 1; i >= 0; i--) {
    const full = wf.index.get(lines[i].seq)?.full;
    if (full) return full.split('\n');
  }
  return null;
}

/** Read the newest room look again, all of it (Alt+Shift+G). */
export function readRoom(): void {
  const r = newestRoomLines();
  if (!r) return announce('There is no room description to read.');
  announce(r.join('\n'), 'high');
}

export function readLines(action: 'read-newest' | 'read-previous' | 'read-next' | 'read-last'): void {
  const lines = readable() as string[];
  if (lines.length === 0) return announce(sayIt('read.none'));
  if (action === 'read-last') {
    const n = useA11y.getState().readLast;
    back = 0;
    // whole blocks: the newest block is read faithfully, even when it is longer than the number of lines asked for
    const groups = readable(true) as string[][];
    const take: string[] = [];
    for (let i = groups.length - 1; i >= 0 && take.length < n; i--) take.unshift(...groups[i]);
    return announce(take.join('\n'), 'high');
  }
  if (action === 'read-newest') back = 0;
  else if (action === 'read-previous') back = Math.min(lines.length - 1, back + 1);
  else back = Math.max(0, back - 1);
  const edge =
    action === 'read-previous' && back === lines.length - 1
      ? sayIt('read.oldest')
      : action === 'read-next' && back === 0
        ? sayIt('read.newest')
        : '';
  announce(`${lines[lines.length - 1 - back]}${edge}`);
}

/** What an announcement caused by a shortcut is tagged with in the accessibility log. */
const ACTION_SOURCE: Partial<Record<A11yAction, string>> = {
  'read-last': 'command: read last lines',
  'read-newest': 'command: read newest line',
  'read-previous': 'command: read previous line',
  'read-next': 'command: read next line',
  time: 'command: say the time',
  status: 'command: say where you are',
  activity: 'command: read activity in other worlds',
  quiet: 'command: stop speaking',
  'read-raw': 'command: read raw line',
  why: 'command: why was it changed',
  'focus-input': 'command: go to input',
  'focus-output': 'command: go to output',
};

/** Put a marker in the accessibility log (the Mark key and `/accessibility log mark`). */
export function markLog(note = ''): void {
  if (!isLogOn()) return withSource('accessibility log', () => announce('The accessibility log is off. Turn it on in the Accessibility manager, or type /accessibility log on.'));
  const e = logMark(note);
  withSource('accessibility log', () => announce(`Marked, number ${e?.n ?? 0}.`));
}

export function runAction(a: A11yAction): void {
  if (isLogOn() && a !== 'mark') logEvent('key', `key: ${Object.values(A11Y_KEYS).find((k) => k.action === a)?.label ?? a} (${a})`);
  withSource(ACTION_SOURCE[a] ?? `command: ${a}`, () => act(a));
}

function act(a: A11yAction): void {
  switch (a) {
    case 'mark':
      return markLog();
    case 'table':
      return openTable();
    case 'toggle-mode':
      return toggleMode();
    case 'review':
      return openReview();
    case 'focus-input':
      return void (focusInput() ? announce(sayIt('focus.input')) : announce(sayIt('focus.noinput')));
    case 'focus-output':
      return void (focusOutput() ? announce(sayIt('focus.output')) : announce(sayIt('focus.nooutput')));
    case 'read-newest':
    case 'read-previous':
    case 'read-next':
    case 'read-last':
      return readLines(a);
    case 'read-room':
      return readRoom();
    case 'time':
      return announce(timeText());
    case 'status':
      return announce(statusText());
    case 'quiet':
      silence();
      return announce(sayIt('quiet'));
    case 'activity':
      return announce(activityText());
    case 'rules':
      return openRules();
    case 'review-raw':
      return toggleRawView();
    case 'read-raw':
      return readRawLine();
    case 'why':
      return whyLine();
    case 'manager':
      return openManager();
    case 'reconnect':
      return void reconnectFront();
    case 'worlds':
      return openQuickAccess(true);
    case 'menu':
      return openShellMenu();
    case 'dismiss-toast':
      return dismissNewestToast();
  }
}

/** Open the accessible shell's menu (the Menu button's menu). */
export function openShellMenu(): void {
  if (!useA11y.getState().enabled) return void announce(sayIt('mode.needed'));
  window.dispatchEvent(new CustomEvent('wpmu:a11y-menu'));
}

/**
 * Links in the game text are not tab stops in Accessibility mode (a link-rich screen would put dozens of them between the input
 * and the toolbar). This opens the newest one, in the default browser: the last link of the newest line that has one.
 */
export function openLastLink(): void {
  const s = useSessions.getState();
  if (!s.fg) return void announce(sayIt('review.noworld'));
  const ls = getBuffer(s.fg).lines;
  for (let i = ls.length - 1; i >= Math.max(0, ls.length - 200); i--) {
    const urls: string[] = [];
    for (const sp of ls[i].spans) {
      if (sp.link && (!sp.linkKind || sp.linkKind === 'url')) {
        const u = safeUrl(sp.link);
        if (u) urls.push(u);
      }
    }
    if (urls.length === 0) for (const seg of linkSegments(lineText(ls[i].spans))) if (seg.url) urls.push(seg.url);
    if (urls.length) {
      const url = urls[urls.length - 1];
      announce(sayIt('link.open', { url }));
      return openExternal(url);
    }
  }
  announce(sayIt('link.none'));
}

/** Dismiss the newest message (toast). */
export function dismissNewestToast(): void {
  const t = useUi.getState().toasts;
  if (t.length === 0) return void announce(sayIt('toast.none'));
  useUi.getState().dismissToast(t[t.length - 1].id);
  announce(sayIt('toast.dismissed'));
}

/** `/accessibility log on|off|show|save [json]|copy|clear|mark [note]`. */
export function runLogCommand(rest: string): void {
  const [sub = '', ...more] = rest.trim().split(/\s+/);
  const say = (t: string): void => {
    withSource('accessibility log', () => announce(t));
  };
  switch (sub.toLowerCase()) {
    case '':
      return say(`The accessibility log is ${isLogOn() ? 'on' : 'off'}, ${entryCount()} entries. Usage: /accessibility log on | off | show | save [json] | copy | clear | mark [note].`);
    case 'on':
      setLogOn(true);
      return say('Accessibility log on. It keeps game text in memory on this computer only, and is empty again when you quit.');
    case 'off':
      setLogOn(false);
      return say(`Accessibility log off, ${entryCount()} entries kept until you clear it or quit.`);
    case 'show':
      requestShow();
      return openManager();
    case 'clear':
      clearLog();
      return say('Accessibility log cleared.');
    case 'mark':
      return markLog(more.join(' '));
    case 'copy':
      return void copyLog().then((ok) => say(ok ? 'Accessibility log copied.' : 'Could not copy the log.'));
    case 'save': {
      const format: SaveFormat = more[0]?.toLowerCase() === 'json' ? 'json' : 'text';
      return void saveLog(format).then(
        (path) => say(path ? `Accessibility log saved to ${path}.` : 'Save cancelled.'),
        (e: unknown) => say(`Could not save the log: ${e instanceof Error ? e.message : String(e)}`),
      );
    }
    default:
      return say('Usage: /accessibility log on | off | show | save [json] | copy | clear | mark [note].');
  }
}

/** The line the review pane's cursor is on, else the newest line of the world in front (never your own echo). */
function currentLine(): { session: string; line: import('../api/types').Line } | null {
  const s = useSessions.getState();
  if (!s.fg) return null;
  const buf = getBuffer(s.fg);
  const cur = useReviewView.getState().cursor;
  if (cur && cur.session === s.fg) {
    const l = buf.lines.find((x) => x.seq === cur.seq);
    if (l) return { session: s.fg, line: l };
  }
  for (let i = buf.lines.length - 1; i >= 0; i--) if (buf.lines[i].kind !== 'echo') return { session: s.fg, line: buf.lines[i] };
  return null;
}

/** Read the current line exactly as the game sent it. */
export function readRawLine(): void {
  const c = currentLine();
  if (!c) return announce(sayIt('raw.none'));
  const raw = worldFilter(c.session, useSessions.getState().sessions[c.session]?.name ?? '').index.get(c.line.seq)?.raw ?? lineText(c.line.spans);
  announce(raw.trim() === '' ? sayIt('raw.empty') : `Raw: ${raw}`);
}

/** Say what the filter did to the current line, and which rules. */
export function whyLine(): void {
  const c = currentLine();
  if (!c) return announce(sayIt('why.none'));
  const wf = worldFilter(c.session, useSessions.getState().sessions[c.session]?.name ?? '');
  wf.fill([c.line]);
  const o = wf.index.get(c.line.seq);
  if (!o) return announce(sayIt('why.echo'));
  const ids = ruleIds(o);
  announce(`${explain(o)}${ids.length ? sayIt('why.rules', { ids: ids.join(', ') }) : ''}`);
}

/** Switch the review pane between the clean text and the raw lines (per world). */
export function toggleRawView(): void {
  const s = useSessions.getState();
  if (!s.fg) return announce(sayIt('review.noworld'));
  const v = useReviewView.getState();
  const raw = !v.raw[s.fg];
  v.setRaw(s.fg, raw);
  announce(sayIt(raw ? 'review.raw' : 'review.clean'));
}

/** Open the Accessibility manager (Accessibility mode only). */
export function openManager(): void {
  if (!useA11y.getState().enabled) return void announce(sayIt('mode.needed'));
  useUi.getState().openDialog('a11y-manager');
}

/** Open the announcement rules dialog (Accessibility mode only). */
export function openRules(): void {
  if (!useA11y.getState().enabled) return void announce(sayIt('mode.needed'));
  useUi.getState().openDialog('a11y-rules');
}

/** Open the review pane (or go to it when it is open). */
export function openReview(): void {
  const st = useA11y.getState();
  if (!useSessions.getState().fg || useUi.getState().consoleOpen) return announce(sayIt('review.noworld'));
  if (!st.reviewOpen) st.setReview(true);
  else document.querySelector<HTMLElement>('[data-review-current]')?.focus();
}

/** `/accessibility ...`: the answer is both announced and shown as a message. */
export function runAccessibilityCommand(c: AccessibilityCommand | ''): void {
  if (c.startsWith('log')) return runLogCommand(c.slice(3));
  // One voice: the announcer in the mode (the toast is a second live region and would speak it again); the mode off has no
  // announcer to rely on, so the message is shown as a toast, which is itself a status region
  const say = (t: string): void => {
    if (useA11y.getState().enabled) announce(t);
    else useUi.getState().toast('info', t);
  };
  switch (c) {
    case 'on':
      return setMode(true);
    case 'off':
      return setMode(false);
    case 'toggle':
      return toggleMode();
    case '':
      return say(`${statusText()} Usage: /accessibility [${SUBCOMMANDS.join(' | ')}].`);
    case 'status':
      return say(statusText());
    case 'keys':
      return say(keyListText());
    case 'review':
      if (!useA11y.getState().enabled) return say(sayIt('mode.needed'));
      return openReview();
    case 'activity':
      return runAction('activity');
    case 'last':
      return readLines('read-last');
    case 'newest':
      return readLines('read-newest');
    case 'time':
      return runAction('time');
    case 'stop':
      return runAction('quiet');
    case 'worlds':
      return openQuickAccess(true);
    case 'menu':
      return openShellMenu();
    case 'dismiss':
      return dismissNewestToast();
    case 'link':
      return openLastLink();
    case 'quick':
      return openQuickAccess(false);
    case 'rules':
      return openRules();
    case 'manager':
      return openManager();
    case 'reconnect':
      return runAction('reconnect');
    case 'raw':
      return readRawLine();
    case 'why':
      return whyLine();
    case 'view':
      return toggleRawView();
    case 'history':
      return useUi.getState().openDialog('history');
    case 'prefs':
      return useUi.getState().openPrefs('accessibility');
    case 'log':
      return runLogCommand('');
    case 'table':
      return openTable();
    case 'bad':
      return say(`Usage: /accessibility [${SUBCOMMANDS.join(' | ')}]`);
  }
}

export const SHORTCUT_LABEL = A11Y_KEYS.KeyA.label;
