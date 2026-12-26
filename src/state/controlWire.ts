// The multi-user bridge's lock frames as a window sees them (wpmu internal/relay/lock.go; waypointmu docs/design/38). A host
// that speaks the bridge itself (the web client) feeds every text frame of its lock socket to `LockWire.handle` and gets
// back what to show: the session's ControlView (the same type the desktop engine sends), the owner-worded notice lines, a
// request from another client, an error sentence. Nothing in here touches a socket, a store or the DOM, so a host wires it
// to what it has and a test drives it with plain strings.
//
// Wording is the owner's (head/control/notice.go): notices say "{relay} has assumed control of your session" and never
// name a device or machine; the only label is the relay's own name.
import type { ControlRequest, ControlView } from '../api/types';

/** The notice kinds the relay sends in `notice` and in history records, with the owner's sentences. {relay} is this window's label of the relay. */
export const NOTICE_TEXT: Readonly<Record<string, string>> = {
  foreground: 'Session activity has moved to {relay} foreground.',
  assumed: '{relay} has assumed control of your session.',
  released: '{relay} has released control of your session (still viewing).',
  background: 'Session activity has moved to {relay} background.',
  returned: 'Session control has returned to your client.',
  moved: 'Session control has moved to another client application.',
  relay_returned: 'Session control has returned to {relay} (your client stopped answering).',
};

/** The classes of client a record can name (head/control ClientKinds), with how a person reads them. */
export const CLIENT_LABEL: Readonly<Record<string, string>> = {
  desktop: 'WaypointMU Desktop',
  web: 'WaypointMU Web',
  terminal: 'WaypointMU Terminal (wpmu)',
  mobile: 'WaypointMU Mobile',
  relay: 'A relay',
};

/** The longest name a person can give a client (head/control MaxNameRunes). */
export const MAX_CLIENT_NAME = 40;

/** What a person typed as their client's name, made safe to show: control characters and line breaks become spaces, runs of spaces collapse, cut to {@link MAX_CLIENT_NAME}. */
export function cleanClientName(n: unknown): string {
  if (typeof n !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const t = n.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').split(/\s+/).filter(Boolean).join(' ');
  return Array.from(t).slice(0, MAX_CLIENT_NAME).join('').trim();
}

/** Which client acted, from a frame or record's `client_kind` and `client_name`: "WaypointMU Desktop", "WaypointMU Desktop (Home Mac)", "Another client application (Home Mac)", or "" when it says neither (an older relay). */
export function clientLabel(kind?: string, name?: string): string {
  const base = CLIENT_LABEL[(kind ?? '').trim().toLowerCase()];
  const n = cleanClientName(name);
  if (!base && !n) return '';
  if (!base) return `Another client application (${n})`;
  return n ? `${base} (${n})` : base;
}

/** A notice in words ("" for an unknown kind), with the relay's name filled in. A `moved` notice names the client that took control when the record says which (otherwise the generic wording). */
export function noticeText(kind: string, relay: string, who: { client_kind?: string; client_name?: string } = {}): string {
  const label = kind === 'moved' ? clientLabel(who.client_kind, who.client_name) : '';
  if (label) return `${label} has taken control of this session. Type /control take to take it back.`;
  const t = NOTICE_TEXT[kind];
  return t ? t.split('{relay}').join(relay) : '';
}

/** What `lock.error` codes mean to the person. */
const ERROR_TEXT: Readonly<Record<string, string>> = {
  held: 'Another client holds control. It was asked to hand it over.',
  forbidden: 'This device may not take control of the session.',
  not_held: 'This window does not hold control.',
  no_head: 'The session is not attached here any more.',
  not_allowed: 'The relay does not allow that.',
  not_observer: 'Only a watching window can do that.',
  refused: 'The relay did not accept that.',
};

export function lockErrorText(code: string): string {
  return ERROR_TEXT[code] ?? ERROR_TEXT.refused;
}

/** A frame the relay sent on the lock socket. Unknown fields are ignored; unknown types are not frames of this wire. */
export interface LockStateFrame {
  type: 'lock.state';
  session?: string;
  controller?: string;
  controllerKind?: string;
  you?: boolean;
  canLock?: boolean;
  canType?: boolean;
  observersType?: boolean;
  seq?: number;
  since?: number;
  graceMs?: number;
  viewers?: number;
  leaseMs?: number;
  told?: string;
}
export interface LockChangedFrame {
  type: 'lock.changed';
  session?: string;
  controller?: string;
  previous?: string;
  reason?: string;
  actor?: string;
  level?: string;
  seq?: number;
  ts?: number;
  you?: boolean;
  controllerKind?: string;
  told?: string;
  notice?: string;
  /** Which client took control, when one that named itself did (optional; an older relay sends neither). */
  client_kind?: string;
  client_name?: string;
}
export interface LockHistoryFrame {
  type: 'lock.history';
  records?: { kind?: string; lockSeq?: number; ts?: number; reason?: string; from?: string; to?: string; seq?: number; client_kind?: string; client_name?: string }[];
}

/** What a frame made. Every field is optional: most frames make only a view. */
export interface LockUpdate {
  view?: ControlView;
  /** System lines for the tab, in the owner's words. */
  lines: string[];
  /** Another client asked for control while this window holds it. */
  request?: ControlRequest;
  /** An error for the person (a refused op). */
  error?: string;
  /** This window just became, or stopped being, the controller (the host starts or stops its heartbeat, and pauses or resumes game-effect scripts). */
  youChanged?: boolean;
}

/** The control a lock op frame carries. `reason` is for an admin and is required there. */
export type LockOp = 'request' | 'take' | 'grant' | 'release' | 'keepalive' | 'query' | 'observers';
export function lockFrame(op: LockOp, extra: { to?: string; force?: boolean; on?: boolean; reason?: string } = {}): string {
  return JSON.stringify({ type: 'lock', op, ...extra });
}

export interface LockWireOptions {
  /** The session's id in this window (the tab's). */
  session: string;
  /** This window's own name of the relay; the one label in a notice. */
  relay: () => string;
}

/**
 * One session's lock, as one window tracks it. `handle(text)` takes a frame; the rest are the questions the UI asks.
 * The window decides nothing about control: it shows what the relay says and sends the person's asks.
 */
export class LockWire {
  private st: LockStateFrame | undefined;
  private lastSeq = 0;
  private seen = new Set<number>();
  private pending: string[] = [];
  /** True when a gap in `seq` was seen: the host should send a `query`. */
  needsQuery = false;

  constructor(private readonly o: LockWireOptions) {}

  /** Whether the relay has announced a state for this session yet. */
  get known(): boolean {
    return this.st !== undefined;
  }

  /** This window holds control (game-effect scripts run here, input reaches the game). */
  get controls(): boolean {
    return this.st?.you === true;
  }

  handle(text: string): LockUpdate {
    let m: { type?: string } & Record<string, unknown>;
    try {
      m = JSON.parse(text) as typeof m;
    } catch {
      return { lines: [] };
    }
    switch (m.type) {
      case 'lock.state':
        return this.onState(m as unknown as LockStateFrame);
      case 'lock.changed':
        return this.onChanged(m as unknown as LockChangedFrame);
      case 'lock.requested':
        return this.onRequested(String(m.from ?? ''));
      case 'lock.error':
        return { lines: [], error: lockErrorText(String(m.code ?? '')) };
      case 'lock.history':
        return this.onHistory(m as unknown as LockHistoryFrame);
    }
    return { lines: [] };
  }

  /** The ControlView of the last state, or undefined before any. */
  view(): ControlView | undefined {
    const s = this.st;
    if (!s) return undefined;
    const who: ControlView['who'] = s.you ? 'you' : !s.controller ? 'relay' : s.controllerKind === 'admin' ? 'admin' : 'client';
    const grace = s.graceMs ?? 0;
    const lease: ControlView['lease'] = who === 'you' ? 'held' : grace > 0 ? 'grace' : who === 'relay' ? 'none' : 'other';
    const canLock = s.canLock !== false;
    const v: ControlView = {
      session: this.o.session,
      supported: true,
      who,
      level: who === 'you' ? 'controller' : canLock ? 'operator' : 'viewer',
      lease,
      leaseMs: s.leaseMs ?? 45000,
      canTake: canLock && who !== 'you',
      canRelease: who === 'you',
      canType: s.canType !== false,
      observersType: s.observersType !== false,
      seq: s.seq ?? this.lastSeq,
      text: '',
      say: '',
    };
    if (grace > 0) v.graceMs = grace;
    if (s.viewers) v.viewers = s.viewers;
    if (s.since) v.since = s.since;
    if (this.pending.length) v.pending = [...this.pending];
    const words = who === 'you' ? 'you (this window)' : who === 'admin' ? 'an admin' : who === 'client' ? 'another client' : '';
    v.text = words ? ` CONTROL: ${words} ` : '';
    v.say = this.say(v);
    return v;
  }

  private say(v: ControlView): string {
    const relay = this.o.relay();
    switch (v.who) {
      case 'you':
        return `You control this session. ${relay} is watching it and runs nothing for it.`;
      case 'client':
        return `Another client controls this session. ${relay} runs its game scripts only when control comes back.`;
      case 'admin':
        return `An admin of ${relay} controls this session.`;
    }
    return v.lease === 'grace' ? `Control is returning to ${relay}.` : `${relay} controls this session: its scripts run there.`;
  }

  private onState(f: LockStateFrame): LockUpdate {
    const was = this.controls;
    // `you`, `graceMs`, `viewers` and `since` are omitted by the relay when false or zero: a new state replaces them, it does not inherit them
    this.st = { ...this.st, ...f, you: f.you === true, graceMs: f.graceMs ?? 0, viewers: f.viewers ?? 0, since: f.since };
    if (typeof f.seq === 'number' && f.seq > this.lastSeq) this.lastSeq = f.seq;
    if (!this.controls) this.pending = [];
    return { view: this.view(), lines: [], youChanged: was !== this.controls };
  }

  private onChanged(f: LockChangedFrame): LockUpdate {
    const was = this.controls;
    const seq = f.seq ?? 0;
    if (this.lastSeq && seq > this.lastSeq + 1) this.needsQuery = true;
    if (seq > this.lastSeq) this.lastSeq = seq;
    this.st = {
      ...this.st,
      type: 'lock.state',
      controller: f.controller ?? '',
      controllerKind: f.controllerKind,
      you: f.you === true,
      seq,
      since: f.ts,
      graceMs: 0,
      told: f.told ?? this.st?.told,
    };
    if (!this.controls) this.pending = [];
    const lines: string[] = [];
    if (f.notice && this.firstSight(seq)) {
      const t = noticeText(f.notice, this.o.relay(), f);
      if (t) lines.push('% ' + t);
    }
    return { view: this.view(), lines, youChanged: was !== this.controls };
  }

  private onRequested(from: string): LockUpdate {
    if (!from || this.pending.includes(from)) return { lines: [] };
    this.pending.push(from);
    const relay = this.o.relay();
    return {
      view: this.view(),
      lines: [],
      request: { session: this.o.session, from, relay, text: 'Another client of yours asks for control of this session.' },
    };
  }

  /** Stored control records, replayed on attach: each notice once, and not the ones this window's own acts made. */
  private onHistory(f: LockHistoryFrame): LockUpdate {
    const lines: string[] = [];
    for (const r of f.records ?? []) {
      if (!r.kind || (r.lockSeq && !this.firstSight(r.lockSeq))) continue;
      const t = noticeText(r.kind, this.o.relay(), r);
      if (t) lines.push('% ' + t);
    }
    return { lines };
  }

  private firstSight(seq: number): boolean {
    if (!seq) return true;
    if (this.seen.has(seq)) return false;
    if (this.seen.size > 2000) this.seen.clear();
    this.seen.add(seq);
    return true;
  }

  /** A request answered or dropped: forget the asker. */
  dropRequest(from: string): void {
    this.pending = this.pending.filter((p) => p !== from);
  }
}

/** The lines a typed `/assume` or `/release` makes, for the tab. Typing them is for the person only: the host calls this from the input line, never from a script. */
export type ControlCommand = { op: 'assume' | 'release'; force: boolean } | { op: 'usage'; text: string };

export function parseControlCommand(text: string): ControlCommand | undefined {
  const m = /^\/(assume|release)(?:\s+(.*))?$/i.exec(text.trim());
  if (!m) return undefined;
  const op = m[1].toLowerCase() as 'assume' | 'release';
  const rest = (m[2] ?? '').trim();
  if (!rest) return { op, force: false };
  if (op === 'assume' && /^-f(orce)?$/i.test(rest)) return { op, force: true };
  return { op: 'usage', text: op === 'assume' ? 'Usage: /assume [-f]   (take control of this session; -f takes it even if another client holds it)' : 'Usage: /release   (give control of this session back to the relay)' };
}

/**
 * Whether this window's game-effect scripts (anything that sends or changes shared state) should be paused. The relay's own
 * holder has no scripts on a multi-user relay, so the page's scripts run when this window controls or nobody does; while
 * another client or an admin controls, they would send twice. Display effects (gag, hilite, sounds) keep running.
 */
export function automationPaused(v: ControlView | undefined): boolean {
  return !!v && v.supported && (v.who === 'client' || v.who === 'admin');
}

/** The sentence for the pause, for a strip and a screen reader. "" while scripts run. */
export function automationNote(v: ControlView | undefined): string {
  if (!automationPaused(v)) return '';
  return v!.who === 'admin'
    ? 'Your triggers and timers are paused here while an admin controls this session. Gags and highlights still work.'
    : 'Your triggers and timers are paused here while another client controls this session. Gags and highlights still work.';
}
