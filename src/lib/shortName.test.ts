import { describe, expect, it } from 'vitest';
import { shortNames } from './shortName';

describe('shortNames', () => {
  it('is the last segment, or the whole id when two listed packages share it', () => {
    const n = shortNames(['mu/a/core', 'mu/b/Core', 'c/x/help']);
    expect([n('mu/a/core'), n('mu/b/Core'), n('c/x/help')]).toEqual(['mu/a/core', 'mu/b/Core', 'help']);
  });
});
