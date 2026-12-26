// Input modes (wpmu.input.modes): a package offers prefixes (SAY, OOC) as data; the player picks one
// here and the engine puts it in front of what they send. CMD is the client's own: always first,
// and Esc on an empty line returns to it. Nothing but the player enters another mode.
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { InputMode, InputModeSet, ModeLine } from '../../api/types';
import { useUi } from '../../state/stores';
import './inputModes.css';

interface Choice {
  package: string;
  mode: InputMode;
}

const OFF_KEY = 'wpmu.inputmodes.off';
const readOff = (): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(OFF_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

interface State {
  sets: Record<string, InputModeSet[]>;
  chosen: Record<string, Choice | undefined>;
  names: Record<string, string>;
  /** Worlds whose package modes the player switched off (/inputmode off). */
  off: string[];
}

/** Not saved, but for "off": no mode survives a restart. */
export const useInputModeStore = create<State>(() => ({ sets: {}, chosen: {}, names: {}, off: readOff() }));

const choose = (sid: string, c: Choice | undefined): void =>
  useInputModeStore.setState((s) => ({ chosen: { ...s.chosen, [sid]: c } }));

/** The package's list is another now: a chosen mode that changed or went drops to CMD, and says so. */
export function applyModes(sid: string, sets: InputModeSet[], command?: boolean): void {
  if (!Array.isArray(sets)) return; // a host that answers with something else has no modes
  const c = useInputModeStore.getState().chosen[sid];
  useInputModeStore.setState((s) => ({ sets: { ...s.sets, [sid]: sets } }));
  if (!c) return;
  const still = sets.some((p) => p.package === c.package && p.modes.some((m) => m.id === c.mode.id && m.prefix === c.mode.prefix));
  if (still && !command) return;
  choose(sid, undefined);
  useUi.getState().toast('info', `${c.mode.label} is off: what you type is a command again`);
}

/** `/inputmode [off | on | cmd]`, never sent: null when the line is something else. */
export function inputModeCommand(line: string, sid: string, world: string): string | null {
  const m = /^\/inputmode(?:\s+(\S+))?\s*$/i.exec(line);
  if (!m) return null;
  const arg = (m[1] ?? '').toLowerCase();
  if (arg !== 'off' && arg !== 'on' && arg !== 'cmd') return 'Usage: /inputmode off | on | cmd';
  choose(sid, undefined);
  if (arg === 'cmd') return 'What you type is a command.';
  const off = useInputModeStore.getState().off.filter((w) => w !== world);
  if (arg === 'off') off.push(world);
  useInputModeStore.setState({ off });
  localStorage.setItem(OFF_KEY, JSON.stringify(off));
  return arg === 'off' ? `Package input modes are off in ${world}.` : `Package input modes are on in ${world}.`;
}

export function useInputModes(sid: string, world: string, connected: boolean) {
  const engine = useUi((s) => s.engine);
  const all = useInputModeStore((s) => s.sets[sid]);
  const chosen = useInputModeStore((s) => s.chosen[sid]);
  const name = useInputModeStore((s) => s.names[sid] ?? '');
  const off = useInputModeStore((s) => s.off.includes(world));

  useEffect(() => {
    if (!engine?.inputModes) return;
    void engine.inputModes(sid).then((sets) => applyModes(sid, sets)).catch(() => undefined);
    return engine.on('input-modes', (p) => {
      if (p.session === sid) applyModes(sid, p.sets, p.command);
    });
  }, [engine, sid]);
  useEffect(() => {
    if (!connected) choose(sid, undefined);
  }, [connected, sid]);

  const sets = off || !connected ? [] : (all ?? []);
  const active = sets.length > 0 ? chosen : undefined;
  const line: ModeLine | null = active ? { package: active.package, mode: active.mode.id, prefix: active.mode.prefix, name } : null;
  return {
    shown: sets.length > 0,
    sets,
    active,
    name,
    line,
    placeholder: sets.find((p) => p.package === (active?.package ?? sets[0]?.package))?.placeholder,
    setName: (v: string) => useInputModeStore.setState((s) => ({ names: { ...s.names, [sid]: v } })),
    choose: (c: Choice | undefined) => choose(sid, c),
  };
}

export type InputModesApi = ReturnType<typeof useInputModes>;

const sent = (prefix: string, name: string): string => prefix.replace('{name}', name || '…');

/** The chip in the input bar: the mode, the real prefix, and the menu (CMD first). */
export function InputModeChip({ api, onDone }: { api: InputModesApi; onDone(): void }) {
  const [open, setOpen] = useState(false);
  if (!api.shown) return null;
  const a = api.active;
  const pick = (c: Choice | undefined): void => {
    api.choose(c);
    setOpen(false);
    onDone();
  };
  return (
    <span className="imode">
      <button
        type="button"
        className={a ? 'imode-chip on' : 'imode-chip'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={a ? `Input mode ${a.mode.label}: sends ${a.mode.prefix}before what you type` : 'Input mode: command'}
        onClick={() => setOpen((v) => !v)}
      >
        {a ? a.mode.label : 'CMD'} ▾
      </button>
      {a?.mode.prefix.includes('{name}') && (
        <input className="imode-name" aria-label={`${a.mode.label}: name`} placeholder="name" value={api.name} maxLength={32} onChange={(e) => api.setName(e.target.value.trim())} />
      )}
      {open && (
        <div className="imode-menu" role="menu">
          <button type="button" role="menuitemradio" aria-checked={!a} onClick={() => pick(undefined)}>
            <b>CMD</b> <small>as you type it</small>
          </button>
          {api.sets.map((p) => (
            <div key={p.package} role="group" aria-label={p.package}>
              <small className="imode-from">{p.package}</small>
              {p.modes.map((m) => (
                <button type="button" role="menuitemradio" aria-checked={a?.package === p.package && a.mode.id === m.id} key={m.id} onClick={() => pick({ package: p.package, mode: m })}>
                  <b>{m.label}</b> <small>sends “{m.prefix}…”</small>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </span>
  );
}

/** What will go to the game, while a mode is chosen. */
export function InputModePreview({ api, text }: { api: InputModesApi; text: string }) {
  const a = api.active;
  if (!a) return null;
  const first = text.split('\n')[0];
  const plain = first.startsWith('/') || first.startsWith('\\');
  return (
    <span className="imode-preview" data-testid="imode-preview">
      {plain ? `sends as typed: ${first.replace(/^\\/, '')}` : `sends: ${sent(a.mode.prefix, api.name)}${first || '<your text>'}`}
    </span>
  );
}
