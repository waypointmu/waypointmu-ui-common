import { create } from 'zustand';
import type { A11yRuleInfo } from '../../api/types';

const KEY = 'wpmu.a11y.rules.v1';

interface Saved {
  paused: boolean;
  /** what the list calls a rule, by macro name (the engine keeps only the trigger and the body) */
  labels: Record<string, string>;
}

function read(): Saved {
  try {
    const r = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    const labels: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.labels ?? {}).slice(0, 500)) if (typeof v === 'string') labels[k] = v.slice(0, 100);
    return { paused: r.paused === true, labels };
  } catch {
    return { paused: false, labels: {} };
  }
}

function write(s: Saved): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage is full or off: the labels are only a convenience */
  }
}

interface RulesState extends Saved {
  /** the engine's a11y_* macros, as last reported */
  rules: A11yRuleInfo[];
  loaded: boolean;
  setRules(r: A11yRuleInfo[]): void;
  setPaused(p: boolean): void;
  setLabel(name: string, label: string): void;
  forget(name: string): void;
}

export const useRules = create<RulesState>((set, get) => ({
  ...read(),
  rules: [],
  loaded: false,
  setRules: (rules) => set({ rules, loaded: true }),
  setPaused: (paused) => {
    set({ paused });
    write({ paused, labels: get().labels });
  },
  setLabel: (name, label) => {
    const labels = { ...get().labels, [name]: label };
    set({ labels });
    write({ paused: get().paused, labels });
  },
  forget: (name) => {
    const labels = { ...get().labels };
    delete labels[name];
    set({ labels });
    write({ paused: get().paused, labels });
  },
}));

export function resetRules(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* nothing to forget */
  }
  useRules.setState({ paused: false, labels: {}, rules: [], loaded: false });
}
