// What the web client's shell declares, as a ShellCapabilities and a backend with its rules, so that the ported
// web tests keep running against the shared module: the app-data folder .wpmu, the locked identity file
// .wpmu/device, a "/home/waypoint" path for Copy path, and zip/folder transfer. Other shells declare less.
import { MemoryBackend } from '../../src/files/memoryBackend';
import type { ShellCapabilities } from '../../src/files/capabilities';

export const HOME_ABS = '/home/waypoint';

export class WebLikeBackend extends MemoryBackend {
  constructor(files: Record<string, string | Uint8Array> = {}) {
    super(files, { privatePaths: ['.wpmu/device'], appDir: '.wpmu' });
  }
}

export const webCaps = (extra: ShellCapabilities = {}): ShellCapabilities => ({
  zipImportExport: true,
  appDataDir: '.wpmu',
  exportName: 'waypointmu-home',
  locked: (p) => (p.toLowerCase() === '.wpmu/device' ? "This browser's identity. It cannot be edited, exported or imported." : null),
  copyPath: (paths) => paths.map((p) => (p ? `${HOME_ABS}/${p}` : HOME_ABS)).join('\n'),
  ...extra,
});
