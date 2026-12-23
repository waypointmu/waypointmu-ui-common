import type { EngineAPI } from './types';
import { LocalEngine } from './local';
import { MockEngine } from './mock';
import { WailsEngine, hasWails } from './wails';
import { host } from '../lib/host';
import { pmdemoMode } from './mock-pmdemo';

export * from './types';
export { MockEngine } from './mock';
export { WailsEngine, hasWails, openExternal } from './wails';

/**
 * A shell that supplies its engine (the browser client) -> that, built on LocalEngine; Wails runtime present ->
 * WailsEngine; otherwise (or ?mock=1) MockEngine. ?scenario=tf seeds a TinyFugue squatter.
 */
export function createEngine(search: string = window.location.search): EngineAPI {
  const forceMock = new URLSearchParams(search).get('mock') === '1';
  const h = host();
  if (!forceMock && h?.createEngine) return h.createEngine(LocalEngine);
  if (!forceMock && hasWails()) return new WailsEngine();
  const scenario = new URLSearchParams(search).get('scenario') === 'tf' ? 'tf' : 'demo';
  return new MockEngine({ stream: true, streamIntervalMs: 1100, connectDelayMs: 500, scenario, pmdemo: pmdemoMode(search) });
}
