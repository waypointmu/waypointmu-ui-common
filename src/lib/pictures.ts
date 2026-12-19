// Pictures a game sent (Pueblo <img>, MXP <IMAGE>). The window never loads a game's address itself: the engine
// fetches it under the world's policy and hands back a data: URI (EngineAPI.fetchImage). Results are kept in one
// small LRU shared by every row, so a row scrolling in and out of view does not fetch again, and a picture shown
// on many lines is fetched once (requests in flight are shared too).
import type { EngineAPI, Picture } from '../api/types';

export const MAX_ENTRIES = 64;
export const MAX_BYTES = 32 * 1024 * 1024;
/** how long a failure is remembered (so a bad address is not asked for on every render, but may be tried again later) */
export const FAILURE_MS = 60_000;
const MAX_FAILURES = 256;

interface Hit {
  pic: Picture;
  bytes: number;
}

const ok = new Map<string, Hit>(); // insertion order = least recently used first
let total = 0;
const failed = new Map<string, { reason: string; at: number }>();
const inflight = new Map<string, Promise<Picture>>();
const listeners = new Set<() => void>();

const keyOf = (world: string, src: string): string => `${world}\n${src}`;

/** Called whenever a picture arrives or fails (the output pane keeps the live end in view when one makes a row taller). */
export function onPictureSettled(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

function evict(): void {
  while (ok.size > MAX_ENTRIES || (total > MAX_BYTES && ok.size > 1)) {
    const oldest = ok.keys().next().value as string;
    total -= ok.get(oldest)?.bytes ?? 0;
    ok.delete(oldest);
  }
}

/** The picture if it is in the cache (and counts as used), else undefined. */
export function peekPicture(world: string, src: string): Picture | undefined {
  const k = keyOf(world, src);
  const hit = ok.get(k);
  if (!hit) return undefined;
  ok.delete(k);
  ok.set(k, hit);
  return hit.pic;
}

/** The reason a fetch recently failed, if it did. */
export function peekFailure(world: string, src: string): string | undefined {
  const k = keyOf(world, src);
  const f = failed.get(k);
  if (!f) return undefined;
  if (Date.now() - f.at > FAILURE_MS) {
    failed.delete(k);
    return undefined;
  }
  return f.reason;
}

/** Fetch a picture once: from the cache, from the request already in flight, or from the engine. */
export function loadPicture(engine: Pick<EngineAPI, 'fetchImage'>, world: string, src: string): Promise<Picture> {
  const cached = peekPicture(world, src);
  if (cached) return Promise.resolve(cached);
  const k = keyOf(world, src);
  const known = peekFailure(world, src);
  if (known !== undefined) return Promise.reject(new Error(known));
  const running = inflight.get(k);
  if (running) return running;
  const p = engine.fetchImage(world, src).then(
    (pic) => {
      inflight.delete(k);
      const bytes = pic.data.length;
      ok.set(k, { pic, bytes });
      total += bytes;
      evict();
      listeners.forEach((f) => f());
      return pic;
    },
    (err: unknown) => {
      inflight.delete(k);
      const reason = err instanceof Error ? err.message : String(err || 'could not load');
      failed.set(k, { reason, at: Date.now() });
      if (failed.size > MAX_FAILURES) failed.delete(failed.keys().next().value as string);
      listeners.forEach((f) => f());
      throw new Error(reason);
    },
  );
  inflight.set(k, p);
  return p;
}

/** Forget everything (tests). */
export function clearPictures(): void {
  ok.clear();
  failed.clear();
  inflight.clear();
  total = 0;
}

export const IMAGES_HINT =
  'Automatic: pictures over https, and over http from the game’s own site. Only over https: nothing else is loaded. Never: pictures are not loaded; the alternative text is shown.';
