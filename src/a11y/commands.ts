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

export const SUBCOMMANDS = [
  'on', 'off', 'toggle', 'status', 'keys', 'review',
  'activity', 'last', 'newest', 'time', 'stop', 'worlds', 'history', 'prefs', 'quick', 'rules',
  'manager', 'raw', 'why', 'view',
] as const;
export type AccessibilityCommand = (typeof SUBCOMMANDS)[number] | 'bad';

/** `/accessibility [on|off|toggle|status|keys|review|rules]` (`/a11y` is the engine's own command for TinyFugue scripts: it is not an alias); null when the text is not that command. */
export function parseAccessibilityCommand(text: string): AccessibilityCommand | '' | null {
  const m = /^\/accessibility(?:\s+(\S+))?\s*$/i.exec(text.trim());
  if (!m) return null;
  const arg = (m[1] ?? '').toLowerCase();
  if (arg === '') return '';
  return SUBCOMMANDS.find((x) => x === arg) ?? 'bad';
}

/** Turn the mode on or off and say so. */
export function setMode(on: boolean): void {
  useA11y.getState().setEnabled(on);
  announce(
    on
      ? `Accessibility mode is on. ${REVIEW_KEY} opens the review pane. Alt+Shift+A turns the mode off.`
      : 'Accessibility mode is off.',
  );
}

export const toggleMode = (): void => setMode(!useA11y.getState().enabled);

export function statusText(): string {
  const a = useA11y.getState();
  const s = useSessions.getState();
  const cur = s.fg ? s.sessions[s.fg] : undefined;
  const mode = a.enabled ? 'Accessibility mode is on' : 'Accessibility mode is off';
  if (!cur) return `${mode}. No world is open.`;
  const state = cur.state === 'connected' ? 'connected' : cur.state === 'connecting' ? 'connecting' : 'disconnected';
  const elsewhere = Object.values(s.sessions).filter((x) => x.id !== cur.id && x.unread > 0);
  const act = elsewhere.length
    ? ` New text in ${elsewhere.map((x) => `${x.name}, ${x.unread}`).join('; ')}.`
    : ' No new text in other worlds.';
  const paused = s.paused[cur.id];
  const pause = paused?.paused ? ` Output is paused, ${paused.unread} new ${paused.unread === 1 ? 'line' : 'lines'}.` : '';
  return `${mode}. ${cur.name}, ${state}.${pause}${act}`;
}

/** "Trek 12 new lines; Home none": the lines waiting in every open world, in tab order. */
export function activityText(): string {
  const s = useSessions.getState();
  return countsText(s.order.filter((id) => s.sessions[id]).map((id) => ({ name: s.sessions[id].name, unread: s.sessions[id].unread })));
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
  const t = `It is ${clockText(now)}.`;
  if (!cur || cur.startedAt <= 0) return t;
  const end = cur.state === 'ended' && cur.endedAt ? cur.endedAt : now;
  return `${t} ${cur.name} ${cur.state === 'ended' ? 'was connected for' : 'has been connected for'} ${spokenDuration(end - cur.startedAt)}.`;
}

// where the line-by-line reading is: how many lines back from the newest (0: the newest)
let back = 0;
export const resetReadCursor = (): void => void (back = 0);

/** The spoken lines of the front world, newest last, as the filter and the preferences have them (echo, filtered-out and muted lines are left out). */
function readable(): string[] {
  const s = useSessions.getState();
  if (!s.fg) return [];
  const p = useA11y.getState();
  const wf = worldFilter(s.fg, s.sessions[s.fg]?.name ?? '');
  const lines = getBuffer(s.fg).lines.slice(-Math.max(p.reviewLines, 50));
  wf.fill(lines);
  const out: string[] = [];
  for (const l of lines) {
    if (l.kind === 'echo') {
      if (p.speakEcho) out.push(lineText(l.spans));
      continue;
    }
    const o = wf.index.get(l.seq);
    if (!o) continue;
    for (const t of speechOf({ line: l, out: o }, { timestamps: p.timestamps === 'every' }).lines) out.push(t);
  }
  return out;
}

export function readLines(action: 'read-newest' | 'read-previous' | 'read-next' | 'read-last'): void {
  const lines = readable();
  if (lines.length === 0) return announce('There is no text to read.');
  if (action === 'read-last') {
    const n = useA11y.getState().readLast;
    back = 0;
    return announce(lines.slice(-n).join('\n'));
  }
  if (action === 'read-newest') back = 0;
  else if (action === 'read-previous') back = Math.min(lines.length - 1, back + 1);
  else back = Math.max(0, back - 1);
  const edge =
    action === 'read-previous' && back === lines.length - 1
      ? ' (the oldest line kept)'
      : action === 'read-next' && back === 0
        ? ' (the newest line)'
        : '';
  announce(`${lines[lines.length - 1 - back]}${edge}`);
}

export function runAction(a: A11yAction): void {
  switch (a) {
    case 'toggle-mode':
      return toggleMode();
    case 'review':
      return openReview();
    case 'focus-input':
      return void (focusInput() ? announce('Input') : announce('The input line is not available.'));
    case 'focus-output':
      return void (focusOutput() ? announce('Game output') : announce('The game output is not available.'));
    case 'read-newest':
    case 'read-previous':
    case 'read-next':
    case 'read-last':
      return readLines(a);
    case 'time':
      return announce(timeText());
    case 'status':
      return announce(statusText());
    case 'quiet':
      silence();
      return announce('Quiet.');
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
  if (!c) return announce('There is no line to read.');
  const raw = worldFilter(c.session, useSessions.getState().sessions[c.session]?.name ?? '').index.get(c.line.seq)?.raw ?? lineText(c.line.spans);
  announce(raw.trim() === '' ? 'The raw line is empty.' : `Raw: ${raw}`);
}

/** Say what the filter did to the current line, and which rules. */
export function whyLine(): void {
  const c = currentLine();
  if (!c) return announce('There is no line to explain.');
  const wf = worldFilter(c.session, useSessions.getState().sessions[c.session]?.name ?? '');
  wf.fill([c.line]);
  const o = wf.index.get(c.line.seq);
  if (!o) return announce('This line is your own command: it is shown and spoken as you typed it.');
  const ids = ruleIds(o);
  announce(`${explain(o)}${ids.length ? ` Rules: ${ids.join(', ')}.` : ''}`);
}

/** Switch the review pane between the clean text and the raw lines (per world). */
export function toggleRawView(): void {
  const s = useSessions.getState();
  if (!s.fg) return announce('There is no world to review.');
  const v = useReviewView.getState();
  const raw = !v.raw[s.fg];
  v.setRaw(s.fg, raw);
  announce(raw ? 'Review shows the raw lines.' : 'Review shows the clean text.');
}

/** Open the Accessibility manager (Accessibility mode only). */
export function openManager(): void {
  if (!useA11y.getState().enabled) return void announce('Accessibility mode is off. Use /accessibility on first.');
  useUi.getState().openDialog('a11y-manager');
}

/** Open the announcement rules dialog (Accessibility mode only). */
export function openRules(): void {
  if (!useA11y.getState().enabled) return void announce('Accessibility mode is off. Use /accessibility on first.');
  useUi.getState().openDialog('a11y-rules');
}

/** Open the review pane (or go to it when it is open). */
export function openReview(): void {
  const st = useA11y.getState();
  if (!useSessions.getState().fg || useUi.getState().consoleOpen) return announce('There is no world to review.');
  if (!st.reviewOpen) st.setReview(true);
  else document.querySelector<HTMLElement>('[data-review-current]')?.focus();
}

/** `/accessibility ...`: the answer is both announced and shown as a message. */
export function runAccessibilityCommand(c: AccessibilityCommand | ''): void {
  const say = (t: string): void => {
    announce(t);
    useUi.getState().toast('info', t);
  };
  switch (c) {
    case 'on':
      return setMode(true);
    case 'off':
      return setMode(false);
    case 'toggle':
      return toggleMode();
    case '':
    case 'status':
      return say(`${statusText()} Usage: /accessibility [${SUBCOMMANDS.join(' | ')}].`);
    case 'keys':
      return say(keyListText());
    case 'review':
      if (!useA11y.getState().enabled) return say('Accessibility mode is off. Use /accessibility on first.');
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
    case 'quick':
      return openQuickAccess(false);
    case 'rules':
      return openRules();
    case 'manager':
      return openManager();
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
    case 'bad':
      return say(`Usage: /accessibility [${SUBCOMMANDS.join(' | ')}]`);
  }
}

export const SHORTCUT_LABEL = A11Y_KEYS.KeyA.label;
