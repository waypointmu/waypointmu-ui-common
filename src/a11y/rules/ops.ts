/*
 * Talking to the engine about announcement rules, with the commands a player could type: /def, /undef and /a11y.
 * The engine answers /a11y list -j with the a11y-rules event, which the controller puts in the rules store.
 * Commands go in through the console input: they are TinyFugue commands with no world of their own (a rule for
 * "this world" carries -w<world>).
 */
import type { EngineAPI, A11yRuleInfo } from '../../api/types';
import { defOf, draftOf, nameFor, nextNumber } from './model';
import type { RuleDraft } from './model';
import { useRules } from './store';

const CONSOLE = 'console';

/** Keep the rules for the next start (the engine writes them to its data folder and loads them at start-up). */
const keep = (engine: EngineAPI): Promise<void> => engine.input(CONSOLE, '/a11y save');

/** Ask the engine for the rules; resolves when it answered (or after a moment: the list is then what it was). */
export function refreshRules(engine: EngineAPI, timeoutMs = 2000): Promise<A11yRuleInfo[]> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      off();
      clearTimeout(timer);
      resolve(useRules.getState().rules);
    };
    const timer = setTimeout(finish, timeoutMs);
    const off = engine.on('a11y-rules', () => setTimeout(finish, 0));
    engine.input(CONSOLE, '/a11y list -j').catch(finish);
  });
}

/** Define the rules a form built (a template may build several) and return the macro names they got. */
export async function addRules(engine: EngineAPI, drafts: RuleDraft[], world: string, current = useRules.getState().rules): Promise<string[]> {
  let n = nextNumber(current);
  const names: string[] = [];
  for (const d of drafts) {
    const name = nameFor(n++, d.hook);
    await engine.input(CONSOLE, defOf(d, name, world));
    if (d.label) useRules.getState().setLabel(name, d.label);
    names.push(name);
  }
  await keep(engine);
  await refreshRules(engine);
  return names;
}

/** Replace a rule (same macro name, so the engine redefines it). */
export async function replaceRule(engine: EngineAPI, name: string, d: RuleDraft, world: string, enabled = true): Promise<void> {
  await engine.input(CONSOLE, defOf(d, name, world, enabled));
  if (d.label) useRules.getState().setLabel(name, d.label);
  await keep(engine);
  await refreshRules(engine);
}

export async function setRuleEnabled(engine: EngineAPI, r: A11yRuleInfo, enabled: boolean): Promise<void> {
  const d = draftOf(r, useRules.getState().labels[r.name] ?? '');
  await engine.input(CONSOLE, defOf(d, r.name, r.world, enabled));
  await keep(engine);
  await refreshRules(engine);
}

export async function deleteRule(engine: EngineAPI, name: string): Promise<void> {
  await engine.input(CONSOLE, `/undef ${name}`);
  useRules.getState().forget(name);
  await keep(engine);
  await refreshRules(engine);
}

/** "Disable all announcement rules": the engine's /a11y off and on (the choice is kept by the window and sent again at start). */
export async function applyPaused(engine: EngineAPI, paused: boolean): Promise<void> {
  await engine.input(CONSOLE, paused ? '/a11y off' : '/a11y on');
}
