// The common UI never imports the desktop or the phone UI: it asks parts.ts instead.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.(ts|tsx|css)$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

test('this UI imports only what it is allowed to', () => {
  const bad = sources('src').filter((f) => /['"](@desktop|@mobile)\/|waypointmu-ui-(desktop|mobile)\//.test(readFileSync(f, 'utf8')));
  expect(bad).toEqual([]);
});
