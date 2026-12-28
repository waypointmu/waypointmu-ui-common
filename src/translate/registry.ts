import type { Availability, LangPair, TranslatorProvider } from './types';

const providers: TranslatorProvider[] = [];

/** Add an engine (one with the same id is replaced). Returns how to take it out again. */
export function registerTranslatorProvider(p: TranslatorProvider): () => void {
  const at = providers.findIndex((x) => x.id === p.id);
  if (at >= 0) providers.splice(at, 1);
  providers.push(p);
  providers.sort((a, b) => b.priority - a.priority);
  return () => {
    const i = providers.indexOf(p);
    if (i >= 0) providers.splice(i, 1);
  };
}

export const translationSupported = (): boolean => providers.some((p) => p.supported());

/** The picking order: by priority, the first that can do this pair (with or without a download). */
export async function pickProvider(pair: LangPair): Promise<{ provider: TranslatorProvider; availability: Availability } | null> {
  for (const provider of [...providers]) {
    if (!provider.supported()) continue;
    const availability = await provider.availability(pair).catch((): Availability => 'unavailable');
    if (availability !== 'unavailable') return { provider, availability };
  }
  return null;
}
