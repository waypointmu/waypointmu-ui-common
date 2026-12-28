// The seam between the app and whatever translates. Callers see only these types and service.ts; a new
// engine is one TranslatorProvider handed to registerTranslatorProvider() (registry.ts).

/** BCP 47 codes ('de', 'en', 'zh-Hant'). */
export interface LangPair {
  source: string;
  target: string;
}

/** 'downloadable' and 'downloading' need a model first: creating then takes a user gesture. */
export type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

/** A ready engine for one language pair. It is asked for one text at a time. */
export interface Translator {
  translate(text: string, signal?: AbortSignal): Promise<string>;
  dispose(): void;
}

export interface CreateOptions {
  /** model download progress, 0..1 */
  onProgress(loaded: number): void;
  signal: AbortSignal;
}

export interface TranslatorProvider {
  id: string;
  /** higher is tried first */
  priority: number;
  /** can this environment run it at all (cheap, synchronous); the Translate setting is hidden when none can */
  supported(): boolean;
  availability(pair: LangPair): Promise<Availability>;
  /** When a download is needed this runs on the player's click: start it at once, while the click still counts. */
  create(pair: LangPair, opts: CreateOptions): Promise<Translator>;
}
