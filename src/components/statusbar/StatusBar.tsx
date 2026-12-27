import { SlotRow } from '../../slots/SlotRow';
import { useSessions, useSettings, useUi } from '../../state/stores';
import { WorldMuteButton } from '../SoundButtons';
import { formatClock, formatElapsed } from '../../lib/humanize';
import { charsetStatus } from '../../lib/charsets';
import { useTransfers } from '../../state/transfer';
import { BeaconLoader, StatusGlyph } from '../brand/Brand';
import { useA11yOn } from '../../a11y/store';
import { sayAt } from '../../a11y/strings';
import { useLevel } from '../../a11y/words';
import { controlSegment, controlSpeech, shownControl, useControl } from '../../state/control';
import { displayWorldName } from '../../lib/worldName';

const STATE_LABEL = { connecting: 'Connecting', connected: 'Connected', ended: 'Ended' } as const;
const LINK_LABEL = {
  attached: 'Attached',
  detached: 'Detached',
  unreachable: 'Unreachable',
} as const;

/**
 * Accessibility mode: one line, no clock, no timer, nothing that changes by itself. What changes is said by the
 * announcer when it happens (a11y/Watchers.tsx), and the time on request (Alt+Shift+T).
 */
function SummaryStatus() {
  const fg = useSessions((s) => s.fg);
  const sessions = useSessions((s) => s.sessions);
  const consoleOpen = useUi((s) => s.consoleOpen);
  const paused = useSessions((s) => (fg ? s.paused[fg] : undefined));
  const cur = fg && !consoleOpen ? sessions[fg] : undefined;
  const activity = Object.values(sessions).filter((s) => s.id !== fg && s.unread > 0).length;
  const level = useLevel();
  const ctl = useControl((s) => (cur ? shownControl(s.views[cur.id]) : undefined));
  // only a failure stays in the line; the rest is said once, when it happens (state/transfer.ts)
  const failed = useTransfers((s) => (cur && s.bySession[cur.id]?.stage === 'failed' ? s.bySession[cur.id]?.message : undefined));
  // the name leads; the normal state (connected) is said only at Detailed, as is the long form of the rest
  const parts = [
    cur ? displayWorldName(cur.name) : 'Home',
    cur && (level === 'detailed' || cur.state !== 'connected') ? (cur.state === 'ended' ? 'disconnected' : STATE_LABEL[cur.state]) : '',
    cur?.link && cur.link !== 'attached' ? `link ${LINK_LABEL[cur.link].toLowerCase()}` : '',
    ctl ? controlSpeech(ctl) : '',
    failed ?? '',
    paused?.paused ? sayAt(level, 'foot.paused', { n: paused.unread }) ?? '' : '',
    activity > 0 ? sayAt(level, 'foot.active', { n: activity, worlds: activity === 1 ? 'world' : 'worlds', have: activity === 1 ? 'has' : 'have' }) ?? '' : '',
  ].filter(Boolean);
  return (
    <footer className="statusbar summary" role="contentinfo" aria-label="Status">
      <span className="seg world">{parts.join('. ')}</span>
    </footer>
  );
}

export function StatusBar() {
  const a11y = useA11yOn();
  return a11y ? <SummaryStatus /> : <FullStatusBar />;
}

function FullStatusBar() {
  const fg = useSessions((s) => s.fg);
  const sessions = useSessions((s) => s.sessions);
  const status = useSessions((s) => (fg ? s.status[fg] : undefined));
  const paused = useSessions((s) => (fg ? s.paused[fg] : undefined));
  const now = useUi((s) => s.now);
  const suspended = useUi((s) => s.suspended);
  const engine = useUi((s) => s.engine);
  const squatters = useUi((s) => s.squatters);
  const consoleOpen = useUi((s) => s.consoleOpen);
  const cur = fg && !consoleOpen ? sessions[fg] : undefined;
  const timestamps = useSettings((s) => s.settings.timestamps);
  const toggleTimestamps = (): void => {
    const next = { ...useSettings.getState().settings, timestamps: !timestamps };
    useSettings.getState().set(next);
    void engine?.saveSettings(next).catch((e: unknown) => useUi.getState().toast('error', String(e instanceof Error ? e.message : e)));
  };
  const activity = Object.values(sessions).filter((s) => s.id !== fg && s.unread > 0).length;
  const ctl = useControl((s) => (cur ? shownControl(s.views[cur.id]) : undefined));
  const transfer = useTransfers((s) => (cur ? s.bySession[cur.id] : undefined));

  return (
    <footer className="statusbar" role="contentinfo" aria-label="Status">
      <span className="seg world">{cur ? displayWorldName(cur.name) : 'Home'}</span>
      {cur && <SlotRow session={cur.id} slot="status.left" />}
      {cur && (
        <span className={`seg state ${cur.state}`}>
          {cur.state === 'connecting' ? (
            <BeaconLoader size={12} label="" />
          ) : (
            <StatusGlyph status={cur.state === 'ended' ? (cur.link === 'unreachable' ? 'unreachable' : 'detached') : 'connected'} />
          )}{' '}
          {STATE_LABEL[cur.state]}
        </span>
      )}
      {cur?.state === 'connected' && charsetStatus(cur) && (
        <span className="seg charset" title="Text encoding of this connection and how it was found" data-testid="charset-state">
          {charsetStatus(cur)}
        </span>
      )}
      {cur && cur.state !== 'ended' && <WorldMuteButton session={cur.id} />}
      {cur?.link && (
        <span
          className={`seg link ${cur.link}`}
          title={`This session runs in ${squatters.find((q) => q.id === cur.via)?.name ?? 'the Waypoint Relay'}; the state of this window's link to it`}
          data-testid="link-state"
        >
          <StatusGlyph status={cur.link === 'attached' ? 'connected' : cur.link} /> {LINK_LABEL[cur.link]}
          {squatters.find((q) => q.id === cur.via)
            ? ` ${cur.link === 'attached' ? 'to' : 'from'} ${squatters.find((q) => q.id === cur.via)?.name}`
            : ''}
        </span>
      )}
      {cur && transfer?.message && (
        <span className={`seg transfer ${transfer.stage}`} data-testid="transfer-state" title={transfer.message}>
          {transfer.message}
        </span>
      )}
      {ctl && (
        <span className={`seg control ${ctl.who}`} title={ctl.say} data-testid="control-state">
          {controlSegment(ctl)}
        </span>
      )}
      {suspended && (
        <span className="seg suspended">
          <StatusGlyph status="idle" /> Suspended{' '}
          <button type="button" className="linkbtn" onClick={() => void engine?.resume()}>
            Resume
          </button>
        </span>
      )}
      {activity > 0 && (
        <span className="seg activity" title="Sessions with unread output">
          Active: {activity}
        </span>
      )}
      {paused?.paused && (
        <span className="seg more">--More-- {paused.unread > 0 ? `(${paused.unread})` : ''}</span>
      )}
      {(status ?? []).map((f, i) => (
        <span key={`${i}:${f.name}`} className={`seg field ${f.attrs ?? ''}`} data-field={f.name}>
          {f.text}
        </span>
      ))}
      <span className="grow" />
      {cur && <SlotRow session={cur.id} slot="status.right" />}
      <button
        type="button"
        className={`seg tsbtn${timestamps ? ' on' : ''}`}
        onClick={toggleTimestamps}
        aria-pressed={timestamps}
        title={timestamps ? 'Timestamps on: click to hide the time each line arrived' : 'Show the time each line arrived'}
        aria-label="Show line timestamps"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <circle cx="8" cy="8" r="6.2" />
          <path d="M8 4.5V8l2.5 1.5" />
        </svg>
      </button>
      {cur && cur.startedAt > 0 ? (
        <span
          className="seg clock elapsed"
          aria-hidden="true"
          data-testid="connected-timer"
          title={`${cur.state === 'ended' ? 'Was connected for' : 'Connected for'} this long (since ${formatClock(cur.startedAt)}). The time now is ${formatClock(now)}`}
        >
          {formatElapsed((cur.state === 'ended' && cur.endedAt ? cur.endedAt : now) - cur.startedAt)}
        </span>
      ) : (
        <span className="seg clock" aria-hidden="true">
          {formatClock(now)}
        </span>
      )}
    </footer>
  );
}
