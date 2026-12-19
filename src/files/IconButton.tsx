// A button with an icon, an accessible name, and a tip that names the action and its shortcut. The text
// label is always in the markup (it is shown when there is room, see .wpf-lbl); aria-label keeps the name
// when the label is hidden.
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Tooltip, tipText } from './Tooltip';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: ReactNode;
  /** the action: also the accessible name */
  label: string;
  /** the visible text, when it differs from the name */
  text?: string;
  /** the shortcut as it is shown in the tip */
  keys?: string;
  /** more for the tip than the label, e.g. where new files go */
  tip?: string;
}

export function IconButton({ icon, label, text, keys, tip, className, ...rest }: IconButtonProps) {
  return (
    <Tooltip text={tipText(tip ?? label, keys)}>
      <button type="button" aria-label={label} className={`wpf-ib${className ? ' ' + className : ''}`} {...rest}>
        {icon}
        <span className="wpf-lbl">{text ?? label}</span>
      </button>
    </Tooltip>
  );
}
