// Golden files: tests/speechfilter/corpus/NAME.in.txt in, NAME.golden.txt out. Regenerate with UPDATE_GOLDEN=1 and review the diff.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { CORPUS_DIR, FIXTURES, render } from './fixtures';

describe('golden corpus', () => {
  for (const [name, options] of Object.entries(FIXTURES)) {
    test(name, () => {
      const got = render(name, options);
      const file = join(CORPUS_DIR, `${name}.golden.txt`);
      if (process.env.UPDATE_GOLDEN === '1' || !existsSync(file)) {
        writeFileSync(file, got);
        if (process.env.UPDATE_GOLDEN !== '1') throw new Error(`wrote a new golden file ${name}.golden.txt: review it and run again`);
        return;
      }
      expect(got).toBe(readFileSync(file, 'utf8'));
    });
  }
});
