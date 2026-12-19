import { useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { AccessibilityCommand } from '@common/a11y/commands';
import { announce, focusInput, runAccessibilityCommand, useA11y } from './deps';
import { say, useLevel } from './strings';

/** One command on the toolbar. Each is also a `/accessibility <slash>` command and an entry in Quick Access (see toolbarItems). */
export interface ToolbarItem {
  id: string;
  label: string;
  slash: AccessibilityCommand;
  /** aria-keyshortcuts, space separated alternatives */
  keys?: string;
  /** what it does, for the tooltip and the Quick Access entry */
  what: string;
  /** it opens a dialog: its name says so */
  dialog?: boolean;
}

export const TOOLBAR_ITEMS: readonly ToolbarItem[] = [
  { id: 'worlds', label: 'Switch world', slash: 'worlds', what: 'Choose an open or a saved world', dialog: true },
  { id: 'review', label: 'Review output', slash: 'review', keys: 'Alt+Shift+R', what: 'Open the review pane to read back through the text' },
  { id: 'last', label: 'Read last lines', slash: 'last', keys: 'Alt+Shift+B', what: 'Read the last lines again' },
  { id: 'newest', label: 'Read newest line', slash: 'newest', keys: 'Alt+Shift+L', what: 'Read the newest line' },
  { id: 'status', label: 'Status', slash: 'status', keys: 'Alt+Shift+S', what: 'Say the world, its state and activity elsewhere' },
  { id: 'time', label: 'Time', slash: 'time', keys: 'Alt+Shift+T', what: 'Say the time and how long this world has been connected' },
  { id: 'activity', label: 'Activity in other worlds', slash: 'activity', keys: 'Alt+Shift+W', what: 'Read the new lines waiting in every world' },
  { id: 'stop', label: 'Stop speech', slash: 'stop', keys: 'Alt+Shift+Q', what: 'Stop what is waiting to be spoken' },
  { id: 'manager', label: 'Accessibility manager', slash: 'manager', keys: 'Alt+Shift+F', what: 'What is spoken: filters, announcement rules, verbosity, sounds', dialog: true },
  { id: 'history', label: 'History', slash: 'history', what: 'Open the command history', dialog: true },
  { id: 'quick', label: 'Quick Access', slash: 'quick', keys: 'Control+K Meta+K', what: 'Every command, and every world', dialog: true },
  { id: 'off', label: 'Turn off Accessibility mode', slash: 'off', keys: 'Alt+Shift+A', what: 'Turn Accessibility mode off' },
];

/**
 * The accessible toolbar (only while Accessibility mode is on): the WAI-ARIA toolbar pattern. One tab stop
 * (roving tabindex), Left/Right/Home/End move between the buttons, Enter and Space activate, Escape goes
 * to the input line. It never takes the focus by itself and says nothing when it appears.
 */
export function A11yToolbar() {
  const on = useA11y((s) => s.enabled);
  const [cur, setCur] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const descId = useId();
  const level = useLevel();
  if (!on) return null;
  const buttons = (): HTMLButtonElement[] => Array.from(root.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
  const go = (i: number): void => {
    const b = buttons();
    const n = ((i % b.length) + b.length) % b.length;
    setCur(n);
    b[n]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    switch (e.key) {
      case 'ArrowRight':
        e.preventDefault();
        return go(cur + 1);
      case 'ArrowLeft':
        e.preventDefault();
        return go(cur - 1);
      case 'Home':
        e.preventDefault();
        return go(0);
      case 'End':
        e.preventDefault();
        return go(TOOLBAR_ITEMS.length - 1);
      case 'Escape':
        e.preventDefault();
        if (!focusInput()) announce(say('sh.noinput'));
    }
  };
  const desc = say('tb.desc', { n: TOOLBAR_ITEMS.length });
  /** A title is read as a description when it differs from the name: Minimal has none, Normal only the keys, Detailed the whole sentence. */
  const titleOf = (it: ToolbarItem): string | undefined => (level === 'minimal' ? undefined : level === 'normal' ? it.keys?.replace(' Meta+K', '') : it.keys ? `${it.what} (${it.keys.replace(' Meta+K', '')})` : it.what);
  return (
    <div ref={root} className="a11y-toolbar" role="toolbar" aria-label={say('tb.label')} aria-orientation="horizontal" aria-describedby={desc ? descId : undefined} onKeyDown={onKey}>
      {desc && (
        <span id={descId} className="sr-only">
          {desc}
        </span>
      )}
      {TOOLBAR_ITEMS.map((it, i) => (
        <button
          key={it.id}
          type="button"
          data-tool={it.id}
          tabIndex={i === cur ? 0 : -1}
          aria-label={it.dialog && say('tb.dialog') ? `${it.label}${say('tb.dialog')}` : undefined}
          aria-haspopup={it.dialog ? 'dialog' : undefined}
          aria-keyshortcuts={it.keys}
          title={titleOf(it)}
          onFocus={() => setCur(i)}
          onClick={() => runAccessibilityCommand(it.slash)}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
