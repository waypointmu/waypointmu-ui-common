// The command palette (Ctrl/Cmd+K or Ctrl/Cmd+Shift+P): every view and action of the File Manager in one searchable
// list, so that what is not on the main screen is one key away. See docs/files-ux.md.
import { useEffect, useMemo, useRef, useState } from 'react';

export interface PaletteCommand {
  id: string;
  label: string;
  /** shown at the right of the label ("Workbench", "Files") */
  group?: string;
  keys?: string;
  run(): void;
}

/** Every word of the query must be inside the label or its group. */
export function filterCommands(all: PaletteCommand[], query: string): PaletteCommand[] {
  const q = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!q.length) return all;
  return all.filter((c) => {
    const hay = `${c.label} ${c.group ?? ''}`.toLowerCase();
    return q.every((w) => hay.includes(w));
  });
}

export function CommandPalette({ commands, onClose }: { commands: PaletteCommand[]; onClose(): void }) {
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const back = useRef<Element | null>(document.activeElement);
  const list = useMemo(() => filterCommands(commands, q), [commands, q]);
  useEffect(() => {
    input.current?.focus();
    const from = back.current as HTMLElement | null;
    return () => from?.focus?.();
  }, []);
  useEffect(() => setAt(0), [q]);
  const run = (c: PaletteCommand | undefined): void => {
    if (!c) return;
    onClose();
    c.run();
  };
  return (
    <div className="wpf-palette-scrim" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- key handling for a composite widget (dialog, region, toolbar, splitter); focus stays on its children and this only implements the pattern keys */}
      <div
        className="wpf-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setAt((a) => Math.min(list.length - 1, a + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setAt((a) => Math.max(0, a - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            run(list[at]);
          }
        }}
      >
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label="Type a command"
          aria-expanded="true"
          aria-controls="wpf-palette-list"
          aria-activedescendant={list[at] ? `wpf-pc-${list[at].id}` : undefined}
          placeholder="Type a command: workbench, defines, format, go to folder..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <ul id="wpf-palette-list" role="listbox" aria-label="Commands">
          {list.map((c, i) => (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- pointer shortcut; the keyboard route is the owning listbox, tree or palette (aria-activedescendant or roving focus)
            <li key={c.id} id={`wpf-pc-${c.id}`} role="option" aria-selected={i === at} className={i === at ? 'on' : undefined} onMouseMove={() => setAt(i)} onClick={() => run(c)}>
              <span className="wpf-pc-label">{c.label}</span>
              {c.group && <span className="wpf-pc-group">{c.group}</span>}
              {c.keys && <span className="wpf-pc-keys">{c.keys}</span>}
            </li>
          ))}
          {list.length === 0 && <li className="wpf-pc-none" role="presentation">Nothing matches.</li>}
        </ul>
      </div>
    </div>
  );
}
