// The package boundary: wp-screenreader reaches the application only through its host interface.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : []));
const src = files('packages/wp-screenreader/src');

/** every `import ... from 'x'` and `import 'x'` and dynamic import('x') of a file, with whether it is type-only */
function imports(text: string): { from: string; type: boolean }[] {
  const out: { from: string; type: boolean }[] = [];
  for (const m of text.matchAll(/^\s*import\s+(type\s+)?(?:[\w*{}\s,]+\s+from\s+)?['"]([^'"]+)['"]/gm)) out.push({ from: m[2], type: !!m[1] });
  for (const m of text.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push({ from: m[1], type: false });
  for (const m of text.matchAll(/^\s*export\s+(type\s+)?[^;]*?\s+from\s+['"]([^'"]+)['"]/gm)) out.push({ from: m[2], type: !!m[1] });
  return out;
}

/** shared libraries a value import may name */
const ALLOWED = new Set(['react', 'react-dom', 'zustand']);

test('the package takes values only from itself and a short list of shared libraries', () => {
  const bad: string[] = [];
  for (const f of src)
    for (const i of imports(readFileSync(f, 'utf8'))) {
      if (i.type && i.from.startsWith('@common/')) continue; // the shapes of the host contract
      if (i.type && ALLOWED.has(i.from)) continue;
      if (i.from.startsWith('./')) continue;
      if (ALLOWED.has(i.from) || i.from.startsWith('react/')) continue;
      bad.push(`${f}: ${i.from}`);
    }
  expect(bad).toEqual([]);
});

test('the package never reaches into a desktop or phone app, Wails, the Go bindings or the standard window', () => {
  const bad: string[] = [];
  for (const f of src) {
    const t = readFileSync(f, 'utf8');
    for (const i of imports(t)) if (/wails|wailsjs|ui-desktop|ui-mobile|@desktop|@mobile|\/go\/|components\/chrome|\/App['"]?$|DesktopHeader|MenuBar|TabBar|PackageManager|FileManager/.test(i.from)) bad.push(`${f}: ${i.from}`);
    if (/window\.go\b|runtime\.EventsOn|navigator\.(platform|userAgent)/.test(t)) bad.push(`${f}: touches the Wails runtime or detects the OS`);
  }
  expect(bad).toEqual([]);
});

test('type imports from the application are only type imports (no value slips in)', () => {
  const bad = src.flatMap((f) => imports(readFileSync(f, 'utf8')).filter((i) => i.from.startsWith('@common/') && !i.type).map((i) => `${f}: ${i.from}`));
  expect(bad).toEqual([]);
});

test('the standard window does not import the package; only the seam and the host app load it, by a dynamic import', () => {
  const off = files('src').filter((f) => imports(readFileSync(f, 'utf8')).some((i) => /wp-screenreader/.test(i.from)));
  expect(off).toEqual([]);
});

test('no text says a feature is "not available": what the mode lacks is not drawn', () => {
  const bad = src.filter((f) => /not available in accessibility mode/i.test(readFileSync(f, 'utf8')));
  expect(bad).toEqual([]);
});
