// The player's widgets that also show in a world's Immersive View, named as the container names a
// widget: by its package, and by its windows.
import type { UserWidget } from '../api/types';

export function besideScreen(mine: readonly UserWidget[] | undefined): Map<string, 'dock' | 'float'> {
  const out = new Map<string, 'dock' | 'float'>();
  for (const w of mine ?? []) {
    if (!w.enabled || !w.immersive) continue;
    if (w.package) out.set(w.package, w.immersive);
    for (const win of [...(w.windows ?? []), ...(w.expect ?? [])]) out.set(`win:${win}`, w.immersive);
  }
  return out;
}
