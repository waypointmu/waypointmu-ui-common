// SPDX-License-Identifier: GPL-3.0-or-later
//
// The keyboard shortcuts of the folder navigation, as a small popover over the file manager.
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { shortcutTable } from './finderNav';
import './goto.css';

export function ShortcutsHelp({ mac, goto, onClose }: { mac: boolean; goto?: string; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const panel = box.current?.closest<HTMLElement>('.wpf') ?? null;
    box.current?.focus();
    return () => {
      if (before && before.isConnected && before !== document.body) before.focus();
      else panel?.focus();
    };
  }, []);
  const onKeyDown = (e: KeyboardEvent): void => {
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === '?') {
      e.preventDefault();
      onClose();
    }
  };
  return (
    <div className="wpf-goto" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- key handling for a composite widget (dialog, region, toolbar, splitter); focus stays on its children and this only implements the pattern keys */}
      <div className="wpf-goto-card" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" tabIndex={-1} ref={box} onKeyDown={onKeyDown}>
        <h3>Keyboard shortcuts</h3>
        <dl className="wpf-keys">
          {shortcutTable(mac, goto).map(([what, keys]) => (
            <div key={what} style={{ display: 'contents' }}>
              <dt>{what}</dt>
              <dd>{keys}</dd>
            </div>
          ))}
        </dl>
        <p className="wpf-goto-hint">Folder keys do not fire while you are typing in the editor or a field. Go to Folder always does.</p>
        <div className="wpf-goto-actions">
          <button type="button" className="primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
