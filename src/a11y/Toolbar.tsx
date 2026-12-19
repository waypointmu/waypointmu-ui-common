import { useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { announce } from './announce';
import { runAccessibilityCommand } from './commands';
import type { AccessibilityCommand } from './commands';
import { focusInput } from './forward';
import { useA11y } from './store';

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
  { id: 'worlds', label: 'Switch world', slash: 'worlds', what: 'Open Quick Access to choose a world' },
  { id: 'review', label: 'Review output', slash: 'review', keys: 'Alt+Shift+R', what: 'Open the review pane to read back through the text' },
  { id: 'last', label: 'Read last lines', slash: 'last', keys: 'Alt+Shift+B', what: 'Read the last lines again' },
  { id: 'newest', label: 'Read newest line', slash: 'newest', keys: 'Alt+Shift+L', what: 'Read the newest line' },
  { id: 'status', label: 'Status', slash: 'status', keys: 'Alt+Shift+S', what: 'Say the world, its state and activity elsewhere' },
  { id: 'time', label: 'Time', slash: 'time', keys: 'Alt+Shift+T', what: 'Say the time and how long this world has been connected' },
  { id: 'activity', label: 'Activity in other worlds', slash: 'activity', keys: 'Alt+Shift+W', what: 'Read the new lines waiting in every world' },
  { id: 'stop', label: 'Stop speech', slash: 'stop', keys: 'Alt+Shift+Q', what: 'Stop what is waiting to be spoken' },
  { id: 'rules', label: 'Announcement rules', slash: 'rules', keys: 'Alt+Shift+U', what: 'Choose what the client says or mutes for lines, pages and events', dialog: true },
  { id: 'history', label: 'History', slash: 'history', what: 'Open the command history' },
  { id: 'quick', label: 'Quick Access', slash: 'quick', keys: 'Control+K Meta+K', what: 'Open Quick Access with every command' },
  { id: 'prefs', label: 'Preferences', slash: 'prefs', what: 'Open the Accessibility preferences' },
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
        if (!focusInput()) announce('The input line is not available.');
    }
  };
  return (
    <div ref={root} className="a11y-toolbar" role="toolbar" aria-label="Accessibility commands" aria-orientation="horizontal" aria-describedby={descId} onKeyDown={onKey}>
      <span id={descId} className="sr-only">
        {TOOLBAR_ITEMS.length} commands. Left and Right arrows move, Home and End jump.
      </span>
      {TOOLBAR_ITEMS.map((it, i) => (
        <button
          key={it.id}
          type="button"
          data-tool={it.id}
          tabIndex={i === cur ? 0 : -1}
          aria-label={it.dialog ? `${it.label}, opens a dialog` : undefined}
          aria-haspopup={it.dialog ? 'dialog' : undefined}
          aria-keyshortcuts={it.keys}
          title={it.keys ? `${it.what} (${it.keys.replace(' Meta+K', '')})` : it.what}
          onFocus={() => setCur(i)}
          onClick={() => runAccessibilityCommand(it.slash)}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
