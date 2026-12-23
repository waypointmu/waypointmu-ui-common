import { useCallback, useEffect, useId, useState } from "react";
import { displayWorldName } from '../../lib/worldName';
import type { HeldHistory, SpoolSettings } from "../../api/types";
import { useSessions, useUi } from "../../state/stores";
import { tabKeyOf } from "../../lib/worldof";
import { Dialog } from "./Dialog";

const MIB = 1 << 20;
const say = (e: unknown): string => String(e).replace(/^Error: /, "");

/** One whole-number field with a label of its own (text equivalents for every setting). */
function Field({
  label,
  hint,
  value,
  min,
  onChange,
  unit,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  onChange(v: number): void;
  unit?: string;
}) {
  const id = useId();
  return (
    <div className="row-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="number"
        min={min}
        step={1}
        value={value}
        aria-describedby={id + "-h"}
        onChange={(e) =>
          onChange(Math.max(min, Math.floor(Number(e.target.value) || 0)))
        }
      />
      {unit && <span className="dim"> {unit}</span>}
      <div id={id + "-h"} className="hint">
        {hint}
      </div>
    </div>
  );
}

/** The history kept on this computer: its bounds, and clearing it (this tab, or all). */
export function SpoolSettingsSection() {
  const engine = useUi((s) => s.engine);
  const fgId = useSessions((s) => s.fg);
  const fg = useSessions((s) => (s.fg ? s.sessions[s.fg] : undefined));
  const [set, setSet] = useState<SpoolSettings | null>(null);
  const [status, setStatus] = useState("");
  const [confirmAll, setConfirmAll] = useState(false);
  const toast = useUi((s) => s.toast);

  useEffect(() => {
    let live = true;
    void engine
      ?.relayHistorySettings?.()
      .then((v) => live && setSet(v))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine]);

  if (!engine?.relayHistorySettings || !set) {
    return (
      <section aria-labelledby="rh-local">
        <h3 id="rh-local">History kept on this computer</h3>
        <p className="hint">
          This build does not keep relay history on this computer.
        </p>
      </section>
    );
  }
  const upd = (p: Partial<SpoolSettings>): void => {
    setSet({ ...set, ...p });
    setStatus("");
  };
  const save = (): void => {
    void engine
      .setRelayHistorySettings?.(set)
      .then(() => setStatus("Saved."))
      .catch((e) => toast("error", say(e)));
  };
  const clear = (what: string, text: string): void => {
    void engine
      .clearRelayHistory?.(what)
      .then((n) =>
        setStatus(
          n === 0
            ? "There was no history to clear."
            : `${text}: ${n} ${n === 1 ? "tab" : "tabs"} cleared.`,
        ),
      )
      .catch((e) => toast("error", say(e)));
  };
  return (
    <section aria-labelledby="rh-local">
      <h3 id="rh-local">History kept on this computer</h3>
      <p className="hint">
        What a relay tab shows is kept here, so it is still there after a
        restart or when the relay no longer has it.
      </p>
      <div className="row-field">
        <label>
          <input
            type="checkbox"
            checked={set.enabled}
            onChange={(e) => upd({ enabled: e.target.checked })}
          />{" "}
          Keep relay history on this computer
        </label>
        <div className="hint">
          Turning this off stops new lines being kept. It does not delete what
          is kept: use Clear history.
        </div>
      </div>
      <div className="row-field">
        <label>
          <input
            type="checkbox"
            checked={!!set.keepOnClose}
            onChange={(e) => upd({ keepOnClose: e.target.checked })}
          />{" "}
          Keep a world's history when I close it
        </label>
        <div className="hint">
          Off (the default): closing a world clears its history from this
          computer, so opening it again starts clean. Disconnecting a world, or
          restarting the app, keeps it either way.
        </div>
      </div>
      <Field
        label="Lines kept in memory per tab"
        hint="The window's scrollback; the disk holds more."
        value={set.tailLines}
        min={100}
        onChange={(v) => upd({ tailLines: v })}
        unit="lines"
      />
      <Field
        label="Most lines kept per tab"
        hint="The oldest are dropped past this."
        value={set.maxLines}
        min={1000}
        onChange={(v) => upd({ maxLines: v })}
        unit="lines"
      />
      <Field
        label="Most space per tab"
        hint="The oldest lines are dropped past this."
        value={Math.round(set.maxBytesPerWorld / MIB)}
        min={1}
        onChange={(v) => upd({ maxBytesPerWorld: v * MIB })}
        unit="MiB"
      />
      <Field
        label="Most space in all"
        hint="All tabs together."
        value={Math.round(set.maxBytesTotal / MIB)}
        min={1}
        onChange={(v) => upd({ maxBytesTotal: v * MIB })}
        unit="MiB"
      />
      <Field
        label="Keep for"
        hint="Lines older than this are dropped. 0 keeps them until a space limit drops them."
        value={set.retentionDays}
        min={0}
        onChange={(v) => upd({ retentionDays: v })}
        unit="days"
      />
      <div className="actions">
        <button type="button" className="primary" onClick={save}>
          Save history settings
        </button>
        {fgId && fg && (
          <button
            type="button"
            onClick={() => clear(tabKeyOf(fg), `History of ${displayWorldName(fg.name)}`)}
          >
            Clear history of this tab
          </button>
        )}
        {!confirmAll ? (
          <button type="button" onClick={() => setConfirmAll(true)}>
            Clear all history
          </button>
        ) : (
          <>
            <span role="alert">
              Clear the history of every tab on this computer?
            </span>
            <button
              type="button"
              onClick={() => {
                setConfirmAll(false);
                clear("all", "All history");
              }}
            >
              Yes, clear all history
            </button>
            <button type="button" onClick={() => setConfirmAll(false)}>
              No, keep it
            </button>
          </>
        )}
      </div>
      <p role="status" className="hint">
        {status}
      </p>
    </section>
  );
}

/** The games whose history the platform holds for the account: keep, forget. */
export function MyHistorySection() {
  const engine = useUi((s) => s.engine);
  const toast = useUi((s) => s.toast);
  const [rows, setRows] = useState<HeldHistory[] | null>(null);
  const [status, setStatus] = useState("");
  const on = !!engine?.cloudHistory && !!engine.myHistory;
  const load = useCallback(() => {
    if (!on) return;
    void engine
      ?.myHistory?.()
      .then(setRows)
      .catch((e) => {
        setRows([]);
        toast("error", say(e));
      });
  }, [engine, toast, on]);
  useEffect(load, [load]);
  if (!on || !engine) return null;
  const act = (p: Promise<unknown> | undefined, done: string): void => {
    void p
      ?.then(() => {
        setStatus(done);
        load();
      })
      .catch((e) => toast("error", say(e)));
  };
  return (
    <section aria-labelledby="rh-mine">
      <h3 id="rh-mine">My history</h3>
      <p className="hint">
        Games whose history is stored for your account. Kept history stays until
        you forget it; the rest expires.
      </p>
      {rows === null ? (
        <p role="status">Loading.</p>
      ) : rows.length === 0 ? (
        <p role="status">
          No history is stored for your account (or you are not signed in).
        </p>
      ) : (
        <ul className="plain" aria-label="Stored history">
          {rows.map((h) => (
            <li key={h.session}>
              <span>{h.text}</span>
              <span className="actions">
                <button
                  type="button"
                  aria-pressed={h.keep}
                  aria-label={`${h.keep ? "Stop keeping" : "Keep"} the history of ${h.world || h.address || h.session}`}
                  onClick={() =>
                    act(
                      engine.keepHistory?.(h.session, !h.keep),
                      h.keep ? "It will expire." : "It is kept.",
                    )
                  }
                >
                  {h.keep ? "Kept" : "Keep"}
                </button>
                <button
                  type="button"
                  aria-label={`Forget the history of ${h.world || h.address || h.session}`}
                  onClick={() =>
                    act(engine.forgetHistory?.(h.session), "Forgotten.")
                  }
                >
                  Forget
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="hint">
        {status}
      </p>
    </section>
  );
}

/**
 * The choice at log out: 'Log out' deletes the stored history, 'Log out and keep files' keeps it
 * (api.sign_out_history). The history is dealt with first; `onLogOut` then signs out. Without the
 * cloudHistory capability (the desktop today) there is only a plain 'Log out'.
 */
export function LogOutChoice({
  onLogOut,
}: {
  onLogOut(keep: boolean): void | Promise<void>;
}) {
  const engine = useUi((s) => s.engine);
  const toast = useUi((s) => s.toast);
  const on = !!engine?.cloudHistory;
  const go = (keep: boolean): void => {
    const first = on && engine?.signOutHistory
      ? engine.signOutHistory(keep)
      : Promise.resolve(0);
    void first
      .then(() => onLogOut(keep))
      .catch((e) =>
        toast(
          "error",
          "History was not changed, and you are still signed in: " + say(e),
        ),
      );
  };
  return (
    <div role="group" aria-label="Log out" className="actions">
      <button type="button" onClick={() => go(false)}>
        Log out
      </button>
      {on && (
        <>
          <button type="button" onClick={() => go(true)}>
            Log out and keep files
          </button>
          <span className="hint">
            Log out deletes your stored history; keeping files keeps it until
            you forget it.
          </span>
        </>
      )}
    </div>
  );
}

export function RelayHistoryDialog() {
  const close = (): void => useUi.getState().openDialog(null);
  return (
    <Dialog
      title="Relay history"
      onClose={close}
      wide
      size="medium"
      footer={
        <button type="button" className="primary" onClick={close}>
          Close
        </button>
      }
    >
      <SpoolSettingsSection />
      <MyHistorySection />
    </Dialog>
  );
}
