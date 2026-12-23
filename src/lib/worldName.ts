/**
 * How a world's name reads on screen. Saved world names often carry underscores because TinyFugue
 * names cannot hold spaces ("Typhon_Accords"); the player sees "Typhon Accords".
 *
 * DISPLAY ONLY: the stored name, saved-world id, session keys, file names, /connect arguments, remote-control and
 * package-ABI values keep their underscores. Never pass the result back to the engine as a name.
 */
export function displayWorldName(name: string | null | undefined): string {
  if (!name) return '';
  return name.replace(/_/g, ' ').replace(/\s{2,}/g, ' ').trim();
}
