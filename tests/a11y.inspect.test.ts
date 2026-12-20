// The golden files of the accessibility inspection harness (docs/inspection/): what a browser exposes to assistive technology.
// Always: the files exist, every state was reached, the checks file covers every state. With A11Y_INSPECT=1 (needs Chrome): the harness
// is run again and must produce the same files, so a change that alters what a screen reader would be given shows up as a diff.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = join(root, 'docs/inspection');

describe('the inspection golden files', () => {
  it('exist, and every state was reached', () => {
    expect(existsSync(join(dir, 'checks.json'))).toBe(true);
    const checks = JSON.parse(readFileSync(join(dir, 'checks.json'), 'utf8')) as Record<string, Record<string, string>>;
    const states = readdirSync(join(dir, 'states')).map((f) => f.replace(/\.txt$/, ''));
    expect(states.length).toBeGreaterThan(15);
    for (const s of states) {
      const text = readFileSync(join(dir, 'states', `${s}.txt`), 'utf8');
      expect(text, `${s} was reached`).not.toMatch(/could not reach this state/);
      expect(Object.keys(checks), `checks for ${s}`).toContain(s);
      expect(text).toMatch(/## READING TRANSCRIPT/);
      expect(text).toMatch(/## TAB ORDER/);
    }
    for (const f of ['checks.txt', 'activation.txt', 'live-log-dom.txt', 'live-log-ariaNotify.txt', 'journeys.txt']) expect(existsSync(join(dir, f)), f).toBe(true);
  });
  it('hold nothing but the mock engine: no real address, no key', () => {
    for (const f of readdirSync(join(dir, 'states'))) {
      const t = readFileSync(join(dir, 'states', f), 'utf8');
      expect(t).not.toMatch(/\/Users\/|api[_-]?key/i);
    }
  });
  it.runIf(process.env.A11Y_INSPECT === '1')(
    'are reproduced by the harness (Chrome)',
    () => {
      // exit code 1 (a difference) throws, and the harness prints which file and line
      execFileSync('node', ['scripts/a11y-inspect/run.mjs'], { cwd: root, stdio: 'inherit' });
    },
    30 * 60 * 1000,
  );
});
