import type { ReactNode } from 'react';
import './worldHead.css';

/**
 * The top of a selected world, which stays put while its settings scroll: what it is on the left,
 * Connect (and Save) on the right. `children` are those buttons; `aside` sits between the two and
 * `note` takes a line of its own.
 */
export function WorldHead({ name, sub, lead, aside, note, children }: { name: ReactNode; sub: string; lead?: ReactNode; aside?: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="wm-head">
      {lead}
      <div className="wm-head-name">
        <h3>{name}</h3>
        {sub && <p>{sub}</p>}
      </div>
      {aside}
      <div className="wm-head-actions">{children}</div>
      {note && <div className="wm-head-note">{note}</div>}
    </div>
  );
}

/** What scrolls under a WorldHead; off, it adds nothing. */
export function HeadBody({ on, children }: { on: boolean; children: ReactNode }) {
  return on ? <div className="form grid wm-scroll">{children}</div> : <>{children}</>;
}
