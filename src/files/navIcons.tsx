// SPDX-License-Identifier: GPL-3.0-or-later
//
// Two icons of the folder navigation, drawn like the Workbench family (see icons.tsx).
import type { ReactNode } from 'react';
import type { IconProps } from './icons';

const make = (draw: ReactNode) => {
  const Icon = ({ size = 18, ...rest }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      {draw}
    </svg>
  );
  return Icon;
};

export const IconForward = make(<path d="M5 12h13 M12.5 6.5 18 12l-5.5 5.5" />);
export const IconKeys = make(<path d="M3.5 7h17v10h-17z M7 10.5h.01 M10 10.5h.01 M13 10.5h.01 M16 10.5h.01 M8 14h8" />);
