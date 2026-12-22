// The parts of a declared widget (a cairn layout: vbox, label, gauge, list) with style roles. A
// layout names roles ("card danger", "health low", "badge", "members"); how they look is here and
// in parts.css, so every widget that uses them looks the same. The terminal's counterpart is
// waypointmu front/tui/parts.go.
import { useContext, useLayoutEffect, useRef, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { HostContext, type ModelHost } from '../host';
import type { WidgetProps } from '../NodeView';
import type { Node } from '../types';
import { clamp, isObj, list, num, text } from '../values';

export const PART_ROLES = new Set([
  'widget', 'card', 'section', 'identity', 'meters', 'danger', 'title', 'dim', 'strong', 'badge', 'avatar',
  'members', 'health', 'mana', 'moves', 'xp', 'foe', 'percent', 'low',
  'chat', 'tabs', 'tab', 'on', 'muted', 'actions', 'quiet', 'say', 'messages',
  'mapper', 'tools', 'where', 'map',
  'hue0', 'hue1', 'hue2', 'hue3', 'hue4', 'hue5',
]);

/** A numbered hue: a channel or a speaker. parts.css draws each in a theme colour. */
const hue = (v: unknown): string => `mw-r-hue${Math.abs(Math.trunc(num(v, 0))) % 6}`;

/** Limits on a messages row's runs: more than this is drawn as its plain text. */
export const MAX_MESSAGE_RUNS = 256;
export const MAX_MESSAGE_TEXT = 8192;

interface MessageRun {
  text: string;
  fg?: number | string;
  bg?: number | string;
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  inverse: boolean;
}

const colourOf = (v: unknown): number | string | undefined => {
  if (typeof v === 'number' && Number.isFinite(v)) return clamp(Math.trunc(v), 0, 255);
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;
};

/**
 * A messages row's optional runs [{text, fg?, bg?, bold?, dim?, italic?, underline?, inverse?}], or undefined
 * (draw `plain`) unless they are a non-empty list of at most MAX_MESSAGE_RUNS objects with a string text whose
 * concatenation is exactly `plain`. Unknown fields are ignored and a colour that is neither a palette index nor
 * "#rrggbb" is left to the part's own.
 */
export function messageRuns(v: unknown, plain: string): MessageRun[] | undefined {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_MESSAGE_RUNS || plain.length > MAX_MESSAGE_TEXT) return undefined;
  const out: MessageRun[] = [];
  let joined = '';
  for (const r of v) {
    if (!isObj(r) || typeof r.text !== 'string') return undefined;
    joined += r.text;
    if (joined.length > plain.length) return undefined;
    out.push({
      text: r.text,
      fg: colourOf(r.fg),
      bg: colourOf(r.bg),
      bold: r.bold === true,
      dim: r.dim === true,
      italic: r.italic === true,
      underline: r.underline === true,
      inverse: r.inverse === true,
    });
  }
  return joined === plain ? out : undefined;
}

/** The runs as spans (React text nodes only), colours through the host's game-colour resolver. */
function drawRuns(runs: MessageRun[], host: ModelHost): ReactNode {
  return runs.map((r, i) => {
    const st: CSSProperties = {};
    let bold = r.bold;
    if (host.gameStyle) {
      const c = host.gameStyle({ fg: r.fg, bg: r.bg, b: r.bold, rev: r.inverse });
      if (c.fg) st.color = c.fg;
      if (c.bg) st.backgroundColor = c.bg;
      bold = !!c.b;
    } else {
      if (typeof r.fg === 'string') st.color = r.fg;
      if (typeof r.bg === 'string') st.backgroundColor = r.bg;
    }
    if (bold) st.fontWeight = 700;
    if (r.dim) st.opacity = 0.65;
    if (r.italic) st.fontStyle = 'italic';
    if (r.underline) st.textDecorationLine = 'underline';
    return Object.keys(st).length ? (
      <span key={i} style={st}>
        {r.text}
      </span>
    ) : (
      r.text
    );
  });
}

/** A log with the role "messages": rows {time, tag, tagHue, before, title?, who, whoHue, text, runs?, unparsed?}. */
function Messages({ p, base }: WidgetProps) {
  const ref = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const host = useContext(HostContext);
  const rows = list(p.rows).filter(isObj);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  });
  return (
    <div
      {...base}
      ref={ref}
      role="log"
      className={`${base.className} mw-part-messages`}
      onScroll={(e) => {
        const el = e.currentTarget;
        atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
      }}
    >
      {rows.map((m, i) => (
        <div key={i} className={`mw-part-message${m.unparsed === true ? ' mw-unparsed' : ''}`} title={m.unparsed === true ? 'Shown as the game sent it' : undefined}>
          <time className="mw-part-time">{text(m.time)}</time>
          <span className="mw-part-said">
            {text(m.tag) && <span className={`mw-part-tag ${hue(m.tagHue)}`}>{text(m.tag)}</span>}
            {text(m.before)}
            {text(m.title) && <span className="mw-part-ctitle">{text(m.title)}</span>}
            {text(m.who) && <span className={`mw-part-who ${hue(m.whoHue)}`}>{text(m.who)}</span>}
            {(() => {
              const runs = messageRuns(m.runs, text(m.text));
              return runs ? drawRuns(runs, host) : text(m.text);
            })()}
          </span>
        </div>
      ))}
    </div>
  );
}

/** The words of a node's role prop that are style roles; none means the prop is an ARIA role. */
export function partRoles(role: unknown): string[] {
  const words = text(role).split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every((w) => PART_ROLES.has(w)) ? words : [];
}

const ICONS: Record<string, string> = {
  health: 'M0 17C-28 -2 -19 -25 0 -8C19 -25 28 -2 0 17Z',
  mana: 'M0 -20C12 -4 16 3 16 9A16 16 0 0 1 -16 9C-16 3 -12 -4 0 -20Z',
  moves: 'M5 -21L-15 4H-2L-5 21L15 -5H2Z',
};
const METERS = ['health', 'mana', 'moves', 'xp', 'foe'];

const commas = (n: number): string => Math.round(n).toLocaleString('en-US');

function MeterPart({ p, base }: WidgetProps) {
  const roles = partRoles(p.role);
  const kind = METERS.find((m) => roles.includes(m)) ?? 'xp';
  const value = num(p.value, 0);
  const max = num(p.max, 0);
  const frac = max > 0 ? clamp(value / max, 0, 1) : 0;
  const label = text(p.text);
  const shown = roles.includes('percent')
    ? `${Math.round(frac * 100)}%`
    : max > 0
      ? `${commas(value)} / ${commas(max)}`
      : commas(value);
  const track = max > 0 && (
    <span className="mw-part-track">
      <span className="mw-part-fill" style={{ width: `${frac * 100}%` }} />
    </span>
  );
  return (
    <div
      {...base}
      role="meter"
      className={`${base.className} mw-part-meter`}
      aria-label={label || kind}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuetext={shown}
    >
      {ICONS[kind] && (
        <span className="mw-part-icon" aria-hidden="true">
          <svg viewBox="-22 -22 44 44">
            <path d={ICONS[kind]} />
          </svg>
        </span>
      )}
      {label ? (
        <span className="mw-part-lines">
          <span className="mw-part-head">
            <span className="mw-part-label">{label}</span>
            <span className="mw-part-value">{shown}</span>
          </span>
          {track}
        </span>
      ) : (
        <span className="mw-part-lines mw-part-inline">
          {track}
          <span className="mw-part-value">{shown}</span>
        </span>
      )}
    </div>
  );
}

function Members({ p, base }: WidgetProps) {
  return (
    // eslint-disable-next-line jsx-a11y/no-redundant-roles -- role=list kept on purpose: list-style none removes the list semantics in Safari and VoiceOver
    <ul {...base} role="list" className={`${base.className} mw-part-members`}>
      {list(p.rows)
        .filter(isObj)
        .map((m, i) => {
          const name = text(m.name);
          const max = num(m.max, 0);
          const max2 = num(m.max2, 0);
          return (
            <li key={name || i} className={m.away === true ? 'mw-away' : undefined}>
              <span className="mw-part-face" aria-hidden="true">
                {name.slice(0, 1).toUpperCase()}
              </span>
              <span className="mw-part-lines">
                <span className="mw-part-head">
                  <span className="mw-part-name">{name}</span>
                  <span className="mw-part-detail">{text(m.detail).replace(/\s+·\s+/g, ' · ')}</span>
                </span>
                {max > 0 && (
                  <span className="mw-part-row">
                    <span className="mw-part-track">
                      <span className="mw-part-fill" style={{ width: `${clamp(num(m.value, 0) / max, 0, 1) * 100}%` }} />
                    </span>
                    <span className="mw-part-num">
                      {commas(num(m.value, 0))}/{commas(max)}
                    </span>
                  </span>
                )}
                {max2 > 0 && (
                  <span className="mw-part-row">
                    <span className="mw-part-track mw-second">
                      <span className="mw-part-fill" style={{ width: `${clamp(num(m.value2, 0) / max2, 0, 1) * 100}%` }} />
                    </span>
                    <span className="mw-part-num" aria-hidden="true" />
                  </span>
                )}
              </span>
            </li>
          );
        })}
    </ul>
  );
}

/** The component that draws a node as a part, or undefined for the catalogue's own. */
export function partWidget(node: Node): ComponentType<WidgetProps> | undefined {
  const roles = partRoles(node.props?.role);
  if (roles.length === 0) return undefined;
  if (node.widget === 'gauge' && METERS.some((m) => roles.includes(m))) return MeterPart;
  if (node.widget === 'list' && roles.includes('members')) return Members;
  if (node.widget === 'log' && roles.includes('messages')) return Messages;
  return undefined;
}
