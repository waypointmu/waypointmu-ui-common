/**
 * How the catalog reaches the site's API. Each client sets it: who is signed in, and where the server
 * is, are theirs to know.
 */
export interface CatalogApi {
  /** POST /rpc/<fn> with named arguments. */
  rpc<T>(fn: string, args?: object): Promise<T>;
  /** GET a view in the api schema. */
  rows<T>(path: string): Promise<T[]>;
}

let api: CatalogApi | null = null;

export function setCatalogApi(next: CatalogApi | null): void {
  api = next;
}

function need(): CatalogApi {
  if (!api) throw new Error('The World Catalog is not set up here.');
  return api;
}

export const rpc = <T>(fn: string, args?: object): Promise<T> => need().rpc<T>(fn, args);
export const rows = <T>(path: string): Promise<T[]> => need().rows<T>(path);
