// One engine per language pair, shared by every tab that wants it: its state for the screen, a queue that
// translates one line at a time in the order the lines came, and a cache of what has been translated.
// Output never waits for any of this: a row asks for its translation and is told when there is one.
import { create } from 'zustand';
import { pickProvider } from './registry';
import type { LangPair, Translator } from './types';

export type ChannelStatus = 'starting' | 'needs-gesture' | 'downloading' | 'ready' | 'unavailable' | 'error';
export interface ChannelState {
  status: ChannelStatus;
  /** download, 0..1 */
  progress: number;
}

export const pairKey = (p: LangPair): string => `${p.source}>${p.target}`;

/** What the screen shows about each pair's engine. */
export const useChannels = create<{ by: Record<string, ChannelState> }>(() => ({ by: {} }));

const CACHE_MAX = 2000;
/** Waiting texts per pair: rows that scroll away withdraw, so only a very large window reaches this. */
export const QUEUE_MAX = 200;
const LINE_TIMEOUT = 20_000;
const MAX_FAILS = 3;

interface Waiting {
  /** the earliest line asking */
  seq: number;
  done: Set<(out: string) => void>;
  /** the worlds asking, for a saved store */
  worlds: Set<string>;
}

/** Translations a host keeps across runs, by world, pair and original text. Without one they last as long as the page. */
export interface SavedTranslations {
  get(world: string, pair: string, text: string): string | undefined;
  put(world: string, pair: string, text: string, out: string): void;
  /** resolves once `get` can answer for this world */
  load(world: string): Promise<void>;
}

let saved: SavedTranslations | null = null;
export function setSavedTranslations(s: SavedTranslations | null): void {
  saved = s;
}

interface Channel {
  translator: Translator | null;
  abort: AbortController;
  waiting: Map<string, Waiting>;
  busy: boolean;
  fails: number;
}

const channels = new Map<string, Channel>();
const cache = new Map<string, string>();
const cacheKey = (key: string, text: string): string => `${key}\n${text}`;

/** A translation already made ('' when there is nothing to show), or undefined. */
export function cached(pair: LangPair, text: string, world = ''): string | undefined {
  const key = pairKey(pair);
  const kept = world ? saved?.get(world, key, text) : undefined;
  if (kept !== undefined) return kept;
  const out = cache.get(cacheKey(key, text));
  if (out !== undefined && world) saved?.put(world, key, text, out);
  return out;
}

/** Forgets what is held in memory (a host clearing its saved translations). */
export function clearCachedTranslations(): void {
  cache.clear();
}

function remember(key: string, text: string, out: string): void {
  cache.set(cacheKey(key, text), out);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
}

function channel(key: string): Channel {
  let c = channels.get(key);
  if (!c) channels.set(key, (c = { translator: null, abort: new AbortController(), waiting: new Map(), busy: false, fails: 0 }));
  return c;
}

function setState(key: string, status: ChannelStatus, progress = 0): void {
  useChannels.setState((s) => ({ by: { ...s.by, [key]: { status, progress } } }));
}

/**
 * Make the pair's engine ready. `gesture`: this call comes straight from a click, so a model may be
 * downloaded; without one, a pair that needs a download waits for the player ('needs-gesture').
 */
export async function startChannel(pair: LangPair, gesture: boolean): Promise<void> {
  const key = pairKey(pair);
  const status = useChannels.getState().by[key]?.status;
  if (status === 'starting' || status === 'downloading' || status === 'ready') return;
  if (status && !gesture) return;
  const c = channel(key);
  const signal = c.abort.signal;
  c.fails = 0;
  setState(key, 'starting');
  try {
    const picked = await pickProvider(pair);
    if (signal.aborted) return;
    if (!picked) return setState(key, 'unavailable');
    const download = picked.availability !== 'available';
    if (download && !gesture) return setState(key, 'needs-gesture');
    if (download) setState(key, 'downloading');
    const translator = await picked.provider.create(pair, {
      signal,
      onProgress: (loaded) => {
        if (download && !signal.aborted) setState(key, 'downloading', loaded);
      },
    });
    if (signal.aborted) return translator.dispose();
    c.translator = translator;
    setState(key, 'ready');
    void pump(key, c);
  } catch (e) {
    if (signal.aborted) return;
    setState(key, (e as Error | undefined)?.name === 'NotAllowedError' ? 'needs-gesture' : 'error');
  }
}

/** Let go of a pair's engine (the cache stays). */
export function disposeChannel(key: string): void {
  const c = channels.get(key);
  if (c) {
    channels.delete(key);
    c.abort.abort();
    c.translator?.dispose();
    c.waiting.clear();
  }
  useChannels.setState((s) => {
    if (!(key in s.by)) return s;
    const { [key]: _gone, ...by } = s.by;
    return { by };
  });
}

/** Ask for a line's translation. Returns how to withdraw (the row left the screen). */
export function requestTranslation(pair: LangPair, text: string, seq: number, done: (out: string) => void, world = ''): () => void {
  if (world && saved) {
    // wait for the world's saved translations before asking the engine
    let withdrawn = false;
    let withdraw = (): void => {
      withdrawn = true;
    };
    void saved.load(world).then(() => {
      if (withdrawn) return;
      const kept = cached(pair, text, world);
      if (kept !== undefined) return done(kept);
      withdraw = queue(pair, text, seq, done, world);
    });
    return () => withdraw();
  }
  return queue(pair, text, seq, done, world);
}

function queue(pair: LangPair, text: string, seq: number, done: (out: string) => void, world: string): () => void {
  const key = pairKey(pair);
  const c = channel(key);
  let w = c.waiting.get(text);
  if (w) w.seq = Math.min(w.seq, seq);
  else c.waiting.set(text, (w = { seq, done: new Set(), worlds: new Set() }));
  w.done.add(done);
  if (world) w.worlds.add(world);
  if (c.waiting.size > QUEUE_MAX) c.waiting.delete(oldest(c)!);
  void pump(key, c);
  return () => {
    const now = c.waiting.get(text);
    if (now?.done.delete(done) && now.done.size === 0) c.waiting.delete(text);
  };
}

function oldest(c: Channel): string | undefined {
  let text: string | undefined;
  let seq = Infinity;
  for (const [t, w] of c.waiting)
    if (w.seq < seq) {
      seq = w.seq;
      text = t;
    }
  return text;
}

async function pump(key: string, c: Channel): Promise<void> {
  if (c.busy || !c.translator) return;
  c.busy = true;
  // let the rows of one render all ask first, so the earliest goes first
  await Promise.resolve();
  for (let text = oldest(c); text !== undefined && c.translator; text = oldest(c)) {
    let out = '';
    let failed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('translation timed out')), LINE_TIMEOUT);
      });
      out = (await Promise.race([c.translator.translate(text, c.abort.signal), late])).trim();
      c.fails = 0;
    } catch {
      failed = true;
      c.fails++;
    } finally {
      clearTimeout(timer);
    }
    if (c.abort.signal.aborted) break;
    if (out === text) out = '';
    if (!failed) remember(key, text, out);
    const w = c.waiting.get(text);
    c.waiting.delete(text);
    if (!failed) w?.worlds.forEach((world) => saved?.put(world, key, text, out));
    w?.done.forEach((f) => f(out));
    if (c.fails >= MAX_FAILS) {
      c.translator.dispose();
      c.translator = null;
      setState(key, 'error');
    }
  }
  c.busy = false;
}

/** Tests only. */
export function resetTranslation(): void {
  for (const key of [...channels.keys()]) disposeChannel(key);
  useChannels.setState({ by: {} });
  cache.clear();
}
