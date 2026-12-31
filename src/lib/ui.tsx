import type { OnlineHost } from './online';
import type { ComponentType } from 'react';
import type { SessionInfo, WorldConfig } from '../api/types';
import type { InputLineProps } from '../components/input/InputLine';

/** What the World manager gives an extension of it. */
export interface WorldManagerContext {
  /** The names of the player's world groups. */
  groups: readonly string[];
  close(): void;
  /** Opens a saved world in the editor (asking first about unsaved changes). */
  edit(w: WorldConfig): void;
  /** Saves these fields of a saved world; unsaved edits of its other fields stay in the editor. */
  update(id: string, patch: Partial<WorldConfig>): Promise<void>;
}

/** An editor field an extension may lock. */
export type LockableWorldField = 'host' | 'port' | 'tls' | 'encoding' | 'gameType';

/** More in the World manager: a section of the list, a note on a world, a screen of its own. */
export interface WorldManagerExtension {
  /** A hook: true while Screen is shown in place of the list and the editor. */
  useScreen(): boolean;
  Screen: ComponentType<{ ctx: WorldManagerContext }>;
  /** After the player's own groups in the world list. */
  ListSection: ComponentType<{ ctx: WorldManagerContext }>;
  /** At the top of a world's editor. */
  EditorTop: ComponentType<{ ctx: WorldManagerContext; world: WorldConfig }>;
  /** At the top of a saved world's Packages section. */
  PackagesTop?: ComponentType<{ world: WorldConfig }>;
  /** The fields of this world the editor shows disabled. */
  lockedFields(w: WorldConfig): readonly LockableWorldField[];
}

/**
 * UI overrides a host build may install before rendering <App/>. The browser build lives in the
 * waypointmu-web package and supplies its own forked views here; the desktop build sets none, so
 * the shared client is unchanged.
 */
export interface UIOverrides {
  /** Replaces the menu bar (the web shell's brand button + drawer). */
  TopChrome?: ComponentType;
  /**
   * Replaces the input line (a shell with a native input bar). It may draw nothing; it drives
   * components/input/useInputDriver.ts and mounts what the line carried (parts().LoginCard).
   */
  inputBar?: ComponentType<InputLineProps>;
  /** Replaces the Preferences dialog with a host-specific view. */
  Preferences?: ComponentType;
  /** A notice bar under the top of the window (the desktop app: a newer version is out). */
  TopNotice?: ComponentType;
  /** What the About dialog says in place of this client's own name and licence lines. */
  about?: { name: string; lines: string[] };
  /**
   * The Worlds window keeps a header with Connect over the selected world while its settings scroll,
   * and each world in its list has a one-click connect.
   */
  pinnedHeader?: boolean;
  /** Adds to the World manager. */
  worldManager?: WorldManagerExtension;
  /**
   * A hook: set while another of the player's devices has this session's game, with what that device
   * is ('' when not known). The input line then gives way to a button that takes the game back.
   */
  useElsewhere?: (session: SessionInfo) => { label: string } | null;
  /** A sign-in to Waypoint Online and its public relay (lib/online.ts). */
  online?: OnlineHost;
}

let overrides: UIOverrides = {};

export function setUIOverrides(o: UIOverrides): void {
  overrides = o;
}

export function uiOverrides(): UIOverrides {
  return overrides;
}
