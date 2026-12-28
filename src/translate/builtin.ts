// The browser's own on-device Translator API (https://developer.chrome.com/docs/ai/translator-api). It exists
// in some desktop browsers only, not in web workers, and reports a pair as 'downloadable' until this site has
// created a translator for it.
import type { Availability, TranslatorProvider } from './types';

interface Options {
  sourceLanguage: string;
  targetLanguage: string;
}

interface Api {
  availability(o: Options): Promise<Availability>;
  create(
    o: Options & {
      signal?: AbortSignal;
      monitor?: (m: EventTarget) => void;
    },
  ): Promise<{ translate(text: string, o?: { signal?: AbortSignal }): Promise<string>; destroy(): void }>;
}

const api = (): Api | undefined => (globalThis as { Translator?: Api }).Translator;
const langs = (p: { source: string; target: string }): Options => ({ sourceLanguage: p.source, targetLanguage: p.target });

export const builtinProvider: TranslatorProvider = {
  id: 'builtin',
  priority: 100,
  supported: () => typeof api()?.create === 'function' && typeof api()?.availability === 'function',
  availability: async (pair) => (await api()?.availability(langs(pair))) ?? 'unavailable',
  async create(pair, { onProgress, signal }) {
    const made = await api()!.create({
      ...langs(pair),
      signal,
      monitor: (m) => m.addEventListener('downloadprogress', (e) => onProgress((e as ProgressEvent).loaded)),
    });
    return {
      translate: (text, s) => made.translate(text, { signal: s }),
      dispose: () => made.destroy(),
    };
  },
};
