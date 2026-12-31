// SPDX-License-Identifier: GPL-3.0-or-later
//
// "Go to Folder": the Finder's Cmd+Shift+G sheet. A path field (filled with the current folder, selected),
// completion of sub-folder names as you type, recents and bookmarks below, and the exact reason when a path
// cannot be gone to. It works only through the shell's GotoPath / QuickGoto and the FileBackend.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { FileBackend } from './backend';
import type { GotoPath, QuickGoto, QuickPlace } from './capabilities';
import { GotoError, commonPrefix, completions, resolveTarget, type GotoTarget } from './finderNav';
import './goto.css';

export interface GotoFolderProps {
  backend: FileBackend;
  gotoPath: GotoPath;
  quickGoto?: QuickGoto;
  /** the folder being looked at (a backend path) */
  cwd: string;
  /** the shortcut's label, for the hint line */
  shortcut?: string;
  /** compare names ignoring case when completing */
  ci: boolean;
  /** the target is valid: go there. The sheet closes after this returns. */
  onGo(target: GotoTarget, typed: string): void | Promise<void>;
  onCancel(): void;
}

interface Row {
  id: string;
  group: 'folder' | 'recent' | 'bookmark';
  /** what goes into the field when the row is chosen */
  text: string;
  label: string;
}

const GROUPS = { folder: 'Folders', bookmark: 'Bookmarks', recent: 'Recent' } as const;

export function GotoFolder({ backend, gotoPath, quickGoto, cwd, shortcut, ci, onGo, onCancel }: GotoFolderProps) {
  const [value, setValue] = useState(() => gotoPath.display(cwd));
  const [touched, setTouched] = useState(false);
  const [suggest, setSuggest] = useState<string[]>([]);
  const [places, setPlaces] = useState<QuickPlace[]>([]);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const seq = useRef(0);

  // focus goes to the field, and back to where it was when the sheet closes
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const panel = card.current?.closest<HTMLElement>('.wpf') ?? null;
    field.current?.focus();
    field.current?.select();
    return () => {
      if (before && before.isConnected && before !== document.body) before.focus();
      else panel?.focus();
    };
  }, []);

  useEffect(() => {
    let live = true;
    void Promise.resolve(quickGoto?.places())
      .then((p) => live && setPlaces(p ?? []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [quickGoto]);

  // completion follows what is typed, never what the field was filled with
  useEffect(() => {
    if (!touched) return;
    const n = ++seq.current;
    void completions(gotoPath, backend, value, cwd, ci).then((s) => {
      if (n === seq.current) setSuggest(s);
    });
  }, [value, touched]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows: Row[] = [
    ...suggest.map((t, i): Row => ({ id: `s${i}`, group: 'folder', text: t, label: t })),
    ...places
      .filter((p) => p.kind === 'bookmark')
      .map((p, i): Row => ({ id: `b${i}`, group: 'bookmark', text: gotoPath.display(p.path), label: p.label ?? gotoPath.display(p.path) })),
    ...places
      .filter((p) => p.kind === 'recent')
      .map((p, i): Row => ({ id: `r${i}`, group: 'recent', text: gotoPath.display(p.path), label: p.label ?? gotoPath.display(p.path) })),
  ];

  const submit = async (typed: string): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (gotoPath.outside && gotoPath.resolve(typed.trim(), cwd) === null) {
        await gotoPath.outside.go(typed.trim(), cwd);
        onCancel();
        return;
      }
      const target = await resolveTarget(gotoPath, backend, typed, cwd);
      await onGo(target, typed);
    } catch (e) {
      setError(
        e instanceof GotoError
          ? { code: e.code, message: e.message }
          : { code: typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : 'io', message: e instanceof Error ? e.message : String(e) },
      );
      field.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  const edit = (text: string): void => {
    setValue(text);
    setTouched(true);
    setActive(-1);
    setError(null);
  };

  const complete = (): void => {
    if (!suggest.length) return;
    const names = suggest.map((s) => s.slice(0, -1));
    const cut = value.lastIndexOf('/') + 1;
    const head = value.slice(0, cut);
    const lcp = commonPrefix(names.map((n) => n.slice(cut)));
    if (suggest.length > 1 && lcp.length > value.length - cut) {
      edit(head + lcp);
      return;
    }
    edit((active >= 0 && rows[active]?.group === 'folder' ? suggest[active] : suggest[0]) as string);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    // keys typed here are the sheet's: neither the panel behind it nor the app see them
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void submit(active >= 0 ? rows[active].text : value);
    } else if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      complete();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = rows.length;
      if (!n) return;
      const next = e.key === 'ArrowDown' ? (active + 1 >= n ? -1 : active + 1) : active < 0 ? n - 1 : active - 1;
      setActive(next);
      document.getElementById(`wpf-goto-${next}`)?.scrollIntoView?.({ block: 'nearest' });
    } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
      // the shortcut that opened the sheet, inside the sheet: select the field again
      e.preventDefault();
      field.current?.select();
    }
  };

  let shownGroup = '';
  return (
    <div className="wpf-goto" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- key handling for a composite widget (dialog, region, toolbar, splitter); focus stays on its children and this only implements the pattern keys */}
      <div className="wpf-goto-card" role="dialog" aria-modal="true" aria-label="Go to Folder" ref={card} onKeyDown={onKeyDown}>
        <label htmlFor="wpf-goto-field">Go to the folder:</label>
        <input
          id="wpf-goto-field"
          ref={field}
          type="text"
          role="combobox"
          aria-expanded={rows.length > 0}
          aria-controls="wpf-goto-list"
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `wpf-goto-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'wpf-goto-error' : 'wpf-goto-hint'}
          value={value}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => edit(e.target.value)}
        />
        {error && (
          <p id="wpf-goto-error" className="wpf-goto-error" role="alert">
            {error.message} <code>{error.code}</code>
          </p>
        )}
        <ul id="wpf-goto-list" role="listbox" aria-label="Folders" className="wpf-goto-list">
          {rows.map((r, i) => {
            const head = r.group !== shownGroup;
            shownGroup = r.group;
            return (
              <li key={r.id} role="presentation">
                {head && <div className="wpf-goto-group">{GROUPS[r.group]}</div>}
                {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- pointer shortcut; the keyboard route is the owning listbox, tree or palette (aria-activedescendant or roving focus) */}
                <div
                  id={`wpf-goto-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={`wpf-goto-row${i === active ? ' on' : ''}`}
                  // the field keeps focus while a row is clicked
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void submit(r.text)}
                >
                  {r.label}
                </div>
              </li>
            );
          })}
        </ul>
        <p id="wpf-goto-hint" className="wpf-goto-hint">
          Enter goes. Tab completes. Up and Down choose. Esc cancels.{shortcut ? ` ${shortcut} opens this.` : ''}
        </p>
        <div className="wpf-goto-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="primary" disabled={busy} onClick={() => void submit(value)}>
            Go
          </button>
        </div>
      </div>
    </div>
  );
}
