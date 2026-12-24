// The web build has no disk to install from, link or open, but it can read the registry over the network.
import { afterEach, describe, expect, it } from 'vitest';
import { hostHidesPackageAction, packagesWhere } from '../src/lib/host';

const setHost = (h: unknown) => ((window as unknown as { WPMU_HOST?: unknown }).WPMU_HOST = h);

describe('hostHidesPackageAction', () => {
  afterEach(() => setHost(undefined));

  it('hides nothing on the desktop', () => {
    expect(hostHidesPackageAction('browse')).toBe(false);
    expect(hostHidesPackageAction('install-file')).toBe(false);
    expect(packagesWhere()).toBe('on this computer');
  });

  it('on the web keeps Browse and hides the disk actions', () => {
    setHost({});
    expect(hostHidesPackageAction('browse')).toBe(false);
    for (const a of ['install-file', 'link', 'data-folder']) expect(hostHidesPackageAction(a)).toBe(true);
    expect(packagesWhere()).toBe('in this browser');
  });

  it('a host can still hide Browse by name', () => {
    setHost({ hidePackageActions: ['browse'] });
    expect(hostHidesPackageAction('browse')).toBe(true);
  });
});
