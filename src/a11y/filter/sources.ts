/**
 * Rule sources, in the order they apply: built-in rules, then packs, then the player's own ("yours"). Built-in rules ship in
 * the app. A pack is a named list of rules that something else delivers (a package, later: nothing registers one today);
 * its rules carry the label "pack: <name>" and rank below the player's own. Only the player's own rules and the
 * on/off choices are stored (filter/settings.ts): a pack and the built-in rules are never copied into the store.
 */
import type { UserRule } from '../speechfilter';
import { BUILTIN_RULES } from './catalog';
import type { BuiltinRule } from './catalog';

export interface PackSource {
  name: string;
  rules: readonly UserRule[];
}

const packs = new Map<string, PackSource>();

/** Register (or replace) a pack of rules. Nothing calls this yet: it is the seam package delivery will use. */
export function registerPack(p: PackSource): void {
  packs.set(p.name, p);
}
export const unregisterPack = (name: string): void => void packs.delete(name);
export const listPacks = (): PackSource[] => [...packs.values()];

export type SourceLabel = 'built-in' | `pack: ${string}` | 'yours';

export interface SourcedRule {
  rule: UserRule;
  source: SourceLabel;
}

/** Pack rules rank below the player's own whatever priority the pack gives them. */
const PACK_FLOOR = -1000;

/** The rules that run through the filter: packs first (lowest), then the player's own. `enabled` holds the per-rule choices. */
export function sourcedRules(own: readonly UserRule[], enabled: Readonly<Record<string, boolean>>): SourcedRule[] {
  const out: SourcedRule[] = [];
  for (const p of packs.values())
    for (const r of p.rules) out.push({ rule: { ...r, priority: PACK_FLOOR + (r.priority ?? 0), enabled: enabled[r.id] ?? r.enabled }, source: `pack: ${p.name}` });
  for (const r of own) out.push({ rule: { ...r, enabled: enabled[r.id] ?? r.enabled }, source: 'yours' });
  return out;
}

export interface RuleSourceGroup {
  label: SourceLabel;
  builtin?: readonly BuiltinRule[];
  rules?: readonly UserRule[];
}

/** Every source in order, for the manager and the docs. */
export function listSources(own: readonly UserRule[]): RuleSourceGroup[] {
  return [
    { label: 'built-in', builtin: BUILTIN_RULES },
    ...listPacks().map((p): RuleSourceGroup => ({ label: `pack: ${p.name}`, rules: p.rules })),
    { label: 'yours', rules: own },
  ];
}
