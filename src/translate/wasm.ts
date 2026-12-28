// The slot for a WASM engine (Bergamot) running in a web worker, for browsers without a Translator API.
// Not built yet: neither the engine nor any language model is part of the app. To fill it, register a
// provider with this id whose supported() checks for WebAssembly and Worker, whose availability() says
// which models are stored, whose create() starts the worker and fetches the model (reporting progress),
// and whose dispose() terminates it. Nothing that calls service.ts changes.
import type { TranslatorProvider } from './types';

export const wasmProvider: TranslatorProvider = {
  id: 'wasm',
  priority: 50,
  supported: () => false,
  availability: () => Promise.resolve('unavailable'),
  create: () => Promise.reject(new Error('the WASM translator is not installed')),
};
