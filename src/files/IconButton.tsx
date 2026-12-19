// A button with an icon, an accessible name, and a tip that names the action and its shortcut. The text
// label is always in the markup (it is shown when there is room, see .wpf-lbl); aria-label keeps the name
// when the label is hidden.
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Tooltip, tipText } from './Tooltip';
import { IconCaret } from './icons';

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
  /** a small caret after the icon: the button opens a menu (a dropdown) */
  caret?: boolean;
}

export function IconButton({ icon, label, text, keys, tip, caret, className, ...rest }: IconButtonProps) {
  return (
    <Tooltip text={tipText(tip ?? label, keys)}>
      <button type="button" aria-label={label} className={`wpf-ib${caret ? ' wpf-dd' : ''}${className ? ' ' + className : ''}`} {...(caret ? { 'aria-haspopup': 'menu' as const } : {})} {...rest}>
        {icon}
        {caret && <IconCaret size={12} className="wpf-caret" />}
        <span className="wpf-lbl">{text ?? label}</span>
      </button>
    </Tooltip>
  );
}
