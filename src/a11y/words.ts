/** The words of Accessibility mode at the level the Verbosity setting says now (strings.ts has the table). */
import { useA11y } from './store';
import { sayAt } from './strings';
import type { Level, StringId } from './strings';
import { levelOf } from './verbosity';

export { lines } from './strings';
/** The level now. */
export const currentLevel = (): Level => levelOf(useA11y.getState());
/** The words for `id` at the current level ('' when that level says nothing). */
export const say = (id: StringId, vars?: Record<string, string | number>): string => sayAt(currentLevel(), id, vars) ?? '';
/** The level, as a hook (re-renders when the setting changes). */
export const useLevel = (): Level => useA11y((s) => levelOf(s));
