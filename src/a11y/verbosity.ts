/** Verbosity presets: named sets of the existing preferences (nothing new is stored: the preset is worked out from the values). */
import type { A11yPrefs } from './store';

export type Preset = 'minimal' | 'normal' | 'detailed';
export const PRESETS: readonly Preset[] = ['minimal', 'normal', 'detailed'];

type Keys = 'batchMs' | 'maxLines' | 'speakEcho' | 'speakOtherWorlds' | 'timestamps';

export const PRESET_VALUES: Record<Preset, Pick<A11yPrefs, Keys>> = {
  minimal: { batchMs: 300, maxLines: 5, speakEcho: false, speakOtherWorlds: false, timestamps: 'off' },
  normal: { batchMs: 150, maxLines: 25, speakEcho: false, speakOtherWorlds: true, timestamps: 'request' },
  detailed: { batchMs: 100, maxLines: 100, speakEcho: true, speakOtherWorlds: true, timestamps: 'every' },
};

export const PRESET_TEXT: Record<Preset, { label: string; help: string }> = {
  minimal: { label: 'Minimal', help: 'Waits 300 milliseconds to batch lines, speaks at most 5 lines at a time, says nothing about other worlds, no times.' },
  normal: { label: 'Normal', help: 'Batches for 150 milliseconds, at most 25 lines at a time, tells you about other worlds, times only when you ask.' },
  detailed: { label: 'Detailed', help: 'Batches for 100 milliseconds, up to 100 lines at a time, repeats your own commands, tells you about other worlds, a time before every line.' },
};

/** The preset the preferences match exactly, or null (they have been set one by one). */
export function presetOf(p: A11yPrefs): Preset | null {
  for (const k of PRESETS) {
    const v = PRESET_VALUES[k];
    if ((Object.keys(v) as Keys[]).every((x) => p[x] === v[x])) return k;
  }
  return null;
}

/** What the Verbosity setting means for TEXT (not only for batching): the wording level. A custom mix of values reads as Normal. */
export type Level = Preset;
export const levelOf = (p: A11yPrefs): Level => presetOf(p) ?? 'normal';

/**
 * Wording that exists at three levels. A variant is a string, or null to say nothing at that level:
 *   [minimal, normal, detailed]   Minimal drops optional hints and extra context, Normal is the short default, Detailed is the
 *                                 older, longer wording. Text may hold {name} placeholders, filled by `fill`.
 * docs/accessibility-brevity.md.
 */
export type Variants = readonly [minimal: string | null, normal: string | null, detailed: string | null];
export const pick = (v: Variants, level: Level): string | null => v[PRESETS.indexOf(level)];
export const fill = (text: string, vars?: Record<string, string | number>): string => (vars ? text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? '')) : text);
