export const FRONT_END: string;
export const CLIENT_NAME: string;
export const FRONT_ENDS: string[];
export const CLIENT_NAMES: Record<string, string>;
export function parseOnly(v: string, where?: string): string[];
export function onlyIncludes(only: string | undefined, frontEnd: string, where?: string): boolean;
export function filterFrontEnd(body: string, frontEnd: string): string;
export function compareVersions(a: string, b: string): number;
export function normalizeKey(s: string): string;
export function sectionId(section: string): string;
export function convertLinks(
  body: string,
  lookup: (name: string) => { id: string; title: string } | undefined,
  where: string,
): string;
export function buildHelp(o: {
  authoredFiles: ReadonlyArray<readonly [string, string]>;
  sharedFiles: ReadonlyArray<readonly [string, string]>;
  extra?: Record<string, string>;
  clientVersion?: string;
  /** 'gui' (desktop, the default), 'web' or 'mobile': selects the front end's blocks, only: topics and since:/until: client name. */
  frontEnd?: string;
}): { topicsFile: unknown; indexFile: unknown };
