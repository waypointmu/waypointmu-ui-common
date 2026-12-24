import { create } from 'zustand';
import { applyKeyboardVar } from './keyboardStyle';

/**
 * TinyFugue variables that shape the output window: wrap, wrapsize, wrapspace, wrappunct, visual, more.
 * The engine reports changes ("tfvar" event); they become CSS on the document so every output pane follows.
 * wrap=off keeps long lines on one line (the pane scrolls sideways); wrapsize=N limits lines to N columns;
 * wrapspace=N indents the continuation lines by N columns.
 */
export interface TfVars {
  wrap: boolean;
  wrapsize: number;
  wrapspace: number;
  visual: boolean;
  /** /more on: the output pane pauses at every screenful (lib/more.ts) */
  more: boolean;
}

export const tfVars: TfVars = { wrap: true, wrapsize: 0, wrapspace: 4, visual: false, more: false };

/** The pager switch, observable by the output pane. */
export const useTfMore = create<{ more: boolean }>(() => ({ more: false }));

const truthy = (v: string): boolean => !/^(0|off|no|false)$/i.test(v.trim());

export function applyTfVar(name: string, value: string, root: HTMLElement = document.documentElement): void {
  switch (name) {
    case 'wrap':
      tfVars.wrap = truthy(value);
      break;
    case 'wrapsize':
      tfVars.wrapsize = Math.max(0, parseInt(value, 10) || 0);
      break;
    case 'wrapspace':
      tfVars.wrapspace = Math.max(0, parseInt(value, 10) || 0);
      break;
    case 'visual':
      tfVars.visual = truthy(value);
      return;
    case 'more':
      tfVars.more = truthy(value);
      useTfMore.setState({ more: tfVars.more });
      return;
    case 'keyboard_style':
    case 'keyboard_profile':
      applyKeyboardVar(name, value);
      return;
    case 'wrappunct':
      return; // no effect in the window: the browser breaks lines itself
    default:
      return;
  }
  root.dataset.tfWrap = tfVars.wrap ? 'on' : 'off';
  root.style.setProperty('--tf-wrapsize', tfVars.wrapsize > 0 ? `${tfVars.wrapsize}ch` : 'none');
  root.style.setProperty('--tf-wrapspace', `${tfVars.wrapspace}ch`);
}
