// Importing this registers the engines the app ships with.
import { builtinProvider } from './builtin';
import { registerTranslatorProvider } from './registry';
import { wasmProvider } from './wasm';

registerTranslatorProvider(builtinProvider);
registerTranslatorProvider(wasmProvider);

export * from './types';
export * from './registry';
export * from './service';
export * from './settings';
export { translatableText } from './text';
