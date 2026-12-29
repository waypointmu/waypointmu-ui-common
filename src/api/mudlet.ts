// Mudlet mode and packages (waypointmu-client app_mudlet.go, internal/engine mudlet.go and
// packages.go). Keep 1:1 with the Go JSON.

/** An installed package of a world (engine.PkgInfo). */
export interface PackageInfo {
  name: string;
  title: string;
  /** "mudlet" (.mpackage, .zip, .xml) or "wpk" */
  kind: string;
  version?: string;
  /** file, url, mudlet-repo, registry, game, script, link */
  origin: string;
  source: string;
  path: string;
  linked?: boolean;
  enabled: boolean;
  sha256?: string;
  signer?: string;
  author?: string;
  description?: string;
  /** unix ms */
  installed?: number;
  grants: string[];
  /** what it has in the world's runtime now, by kind (triggers, windows...) */
  running: Record<string, number>;
  /** its page in Mudlet's repository */
  page?: string;
  info?: Record<string, string>;
}

/** An install question (engine.PkgConsent): the player answers it before anything is installed. */
export interface PackageConsent {
  id: number;
  world: string;
  title: string;
  /** the trust warning ("not signed"), absent when there is none */
  warn?: string;
  lines: string[];
  kind: string;
  name: string;
  source: string;
  sha256?: string;
  size: number;
  /** a game's offer: closing its dialog keeps the question waiting */
  offer?: boolean;
  /** the window session its world is shown in */
  session?: string;
  /** set when it is not an install: 'lua-library' asks which Lua library a Mudlet package runs on */
  question?: string;
  /** what Yes does, the Yes button's label (with question) */
  yes?: string;
  /** what No does, the No button's label (with question) */
  no?: string;
  /** set for a question of an attached engine: the package installs there (internal/attach) */
  host?: string;
  /** the world's name on that engine */
  hostWorld?: string;
}

/** A package's data folder in one world (waypointmu 25 1.3, 1.4). */
export interface PackageData {
  world: string;
  id: string;
  dir: string;
  size: number;
  files: number;
}

/** Where a world's packages install and run (attach.Where): always this computer (waypointmu 25 5.3); for an attached world it also names the relay. */
export interface PackageWhere {
  /** an attached world (a relay's) */
  remote: boolean;
  /** the relay's name */
  host?: string;
  /** the world's name as the window shows it */
  session?: string;
  /** the relay can list what it runs for the world (read only) */
  supported: boolean;
  /** "installs on this computer for world X" */
  text: string;
}

/** What one world runs of a package and which version controls apply (engine.PkgVersion). A "...No" field is why that control is off. */
export interface PkgVersion {
  running: string;
  /** the library's pin: it holds for every world */
  pinned?: string;
  linked?: boolean;
  enabled: boolean;
  updateNo?: string;
  reloadNo?: string;
  pinNo?: string;
  rollbackNo?: string;
  /** the version Roll back switches the world to */
  rollbackTo?: string;
  /** a rollback starts the world's data for it afresh (Mudlet) */
  resetsData?: boolean;
  /** a .mudcpk: one version for every world, so a rollback changes them all */
  everyWorld?: boolean;
}

/** One package's outcome of "Update all" (engine.PkgUpdate). */
export interface PackageUpdate {
  id: string;
  message?: string;
  error?: string;
}

/** One world's activation of a library package (engine.LibWorld). */
export interface LibWorld {
  world: string;
  /** running, waiting, failed, breached, stopped, excluded or inactive (25 1.2) */
  state: string;
  why?: string;
  position?: number;
  of?: number;
  /** added by the package's auto-add rule */
  rule?: boolean;
  /** the worlds whose game delivered it, when it was adopted here (D3) */
  adoptedFrom?: string[];
  trust?: string;
  /** an attached (relay's) world */
  attached?: boolean;
  /** false: a saved world with no open session; it is listed as information and never judges the package (absent from an older engine: open) */
  open?: boolean;
  ver?: PkgVersion;
}

/** A client-wide activation (engine.LibGlobal). */
export interface LibGlobal {
  on: boolean;
  excluded: string[];
  included: string[];
}

/** An auto-add rule (engine.LibAutoAdd, 25 1.1a). */
export interface LibAutoAdd {
  all: boolean;
  gameTypes: string[];
  excluded: string[];
}

/** One package of the library as the app-wide Package Manager lists it (engine.LibItem). */
/** The engine's record of a package's resolved default (LibDefault). */
export interface PkgDefaultState {
  declared: boolean;
  on: boolean;
  /** "On by default", "On by a game type rule", "Off by default here" */
  text: string;
  reason?: string;
  worlds: { world: string; on: boolean; source: string; text: string; reason?: string }[];
}

export interface LibraryItem {
  /** the package declares it is a widget (attributes.widget): the Widget Manager lists it */
  widget?: boolean;
  /** it comes with WaypointMU and is not installed: Restore installs the app's own copy */
  restorable?: boolean;
  /** it comes with WaypointMU: never removed, only disabled and enabled */
  shipped?: boolean;
  /** part of the app (the build carries it): it cannot be updated, switched to another version or uninstalled, and it updates when the app does */
  managed?: boolean;
  /** the version the build carries */
  managedVersion?: string;
  id: string;
  title: string;
  /** mudlet, wpk, lib (a library) or extension (a client extension) */
  kind: string;
  lang?: string;
  version?: string;
  /** world or global */
  scope: string;
  scopes: string[];
  /** official, user or game */
  trust: string;
  origin?: string;
  source?: string;
  builtin?: boolean;
  /** installed, active, suspended or broken */
  state: string;
  stateText: string;
  suspendedBy?: string;
  /** "client-wide", "Achaea, Nexus", "every world (not Dune)", "not active" */
  where: string;
  activeIn: string[];
  worlds: LibWorld[];
  global?: LibGlobal;
  autoAdd?: LibAutoAdd;
  originWorlds?: string[];
  globalApproved?: number;
  linked?: boolean;
  path?: string;
  signer?: string;
  sha256?: string;
  author?: string;
  description?: string;
  installed?: number;
  versions: string[];
  /** the version updates leave it at */
  pinned?: string;
  canWorld: boolean;
  canGlobal: boolean;
  /** a client extension this client starts (false: listed only) */
  starts?: boolean;
  note?: string;
  /** the Client-reach capabilities its manifest declares (perm.ClientCaps), for the client-level prompt */
  clientCaps?: CapLine[];
  /** a package that is not the client's own and holds a screen permission reaching beyond its own windows */
  screen?: { level: 1 | 2; label: string; warning: string; caps: string[] };
  /** the player's "On-screen items" switch for it (on unless switched off) */
  screenItems?: boolean;
  /** what it needs, where the package report has it */
  requires?: PkgRequire[];
  /** ids of the installed packages that need it, where the package report has them */
  dependents?: string[];
  permissions?: PkgPermission[];
  /** signed by WaypointMU: it holds what it asks for without a question */
  signedByWaypointMU?: boolean;
  /** which of its permissions the player took away */
  switchedOff?: string[];
  /** worlds where a widget of this package is on (the engine's record) */
  widgetOn?: string[];
  /** what the package's defaults resolved to, with the reason (manifest defaults, game-type rules, the player's settings): the engine's record */
  defaultState?: PkgDefaultState;
}

/** One declared setting of a package with its value in force (mpkg.SettingField, 25 5.1 phase H). */
export interface PkgSettingField {
  key: string;
  /** bool, int, number, string, choice or colour */
  type: string;
  /** the default; absent for a secret */
  default?: boolean | number | string;
  label?: string;
  help?: string;
  choices?: string[];
  min?: number;
  max?: number;
  /** a secret: its value is never sent to the window */
  secret?: boolean;
  /** kept per world for a client-wide package */
  perWorld?: boolean;
  /** the value in force (the default when isSet is false); absent for a secret */
  value?: boolean | number | string;
  isSet: boolean;
  /** where the value is kept: the world, '' client-wide */
  world?: string;
}

/** A package's Settings section (mpkg.SettingsView). */
export interface PkgSettingsView {
  id: string;
  kind: string;
  scope: string;
  world?: string;
  fields: PkgSettingField[];
  /** replaces the fields: a Mudlet package keeps its settings itself; none declared */
  note?: string;
}

/** A capability a package declares, in words (perm.Wording), for the client-level prompt. */
export interface CapLine {
  cap: string;
  wording: string;
}

/** A library operation (engine.LibOp). */
export interface LibraryOp {
  op:
    | 'activate'
    | 'deactivate'
    | 'remove'
    | 'uninstall'
    | 'suspend'
    | 'resume'
    | 'autoadd'
    | 'autoadd-exclude'
    | 'autoadd-include'
    | 'global-on'
    | 'global-off'
    | 'global-exclude'
    | 'global-include'
    | 'scope'
    | 'order'
    | 'reenable'
    | 'reload'
    | 'update'
    | 'pin'
    | 'rollback'
    | 'restore';
  id: string;
  world?: string;
  arg?: string;
  pos?: number;
  keepData?: boolean;
  /** approved in the client-level prompt (25 7.2) */
  approved?: boolean;
}

/** One row of a world's Packages section (engine.WorldPkg). */
export interface WorldPkg {
  id: string;
  title: string;
  kind: string;
  lang?: string;
  version?: string;
  state: string;
  why?: string;
  rule?: boolean;
  adoptedFrom?: string[];
  trust?: string;
  excluded?: boolean;
  /** part of the app: switched on and off, never removed, moved or updated */
  managed?: boolean;
  /** set when the world lists the package itself */
  ver?: PkgVersion;
}

/** A world's Packages section (engine.WorldPkgs, 25 5.2). */
export interface WorldPackages {
  /** the world's package name (its TF name, or an attached session's id) */
  world: string;
  packages: WorldPkg[];
  every: WorldPkg[];
  extensions: WorldPkg[];
  attached?: boolean;
  /** what this client's section does not do: it leaves those controls out */
  without?: ('data' | 'versions')[];
}

/** One package of Mudlet's repository (engine.RepoPackage). */
export interface RepoPackage {
  name: string;
  title: string;
  author: string;
  version: string;
  description: string;
  icon: boolean;
  /** https://packages.mudlet.org/packages/<slug> */
  page: string;
  /** the version installed in the world, absent when it is not */
  installed?: string;
}

export interface RepoListing {
  updated: string;
  fetched: number;
  packages: RepoPackage[];
}

/** What a package needs: another package (usually a library) and the versions it accepts. */
export interface PkgRequire {
  id: string;
  /** a version range such as ^0.1.4; absent: any version */
  range?: string;
  /** library, or optional for a package the player may leave out */
  kind?: string;
}

/** What a package may do, with the reason it gives. */
export interface PkgPermission {
  name: string;
  reason?: string;
}

/** Who signed a package. Released engines may not send it. */
export interface PkgSigner {
  keyId: string;
  name?: string;
  /** the signer's key is certified by the registry */
  certified: boolean;
}

/** One package of the signed WaypointMU registry (engine.RegistryItem). */
export interface RegistryItem {
  /** <kind>/<owner>/<package>: what an install is asked for. namespace is the publisher, <kind>/<owner>. */
  id: string;
  namespace: string;
  name: string;
  title: string;
  /** the newest release that fits this client */
  version: string;
  description?: string;
  /** library: a library or help pack other packages use; package: a world package or client extension */
  kind: 'library' | 'package';
  /** the registry's own kind: library, doc, world, extension */
  packageKind: string;
  /** global (client-wide) or world, for a package */
  scope?: string;
  platforms: string[];
  /** it declares a widget (the Widget Manager lists it) */
  widget?: boolean;
  trust?: string;
  /** this app carries a copy */
  shipped?: boolean;
  installed: boolean;
  installedVersion?: string;
  /** part of the app: always installed, at managedVersion, never has an update (an older engine omits both) */
  managed?: boolean;
  managedVersion?: string;
  /** the registry has a newer version than the installed one */
  update?: boolean;
  /** what it needs (the registry's release data); absent when the engine does not send it */
  requires?: PkgRequire[];
  signer?: PkgSigner;
  permissions?: PkgPermission[];
  /** what is new in this version (plain text, lines) */
  changelog?: string;
  /** ISO date of the release */
  publishedAt?: string;
  /** ids of the installed packages that need this one */
  dependents?: string[];
  /** what the package says it wants to be by default; absent when it declares nothing (an older engine omits it) */
  defaults?: RegistryDefaults;
}

/** A world package's declared defaults as the install dialog needs them (the engine's mpkg.RegistryDefaults). */
export interface RegistryDefaults {
  /** all: on in every world that made no choice; gameTypes: in the listed game types (never: those left out) */
  scope: 'all' | 'gameTypes';
  gameTypes?: string[];
  never?: string[];
  /** the manifest's one line on why it asks for this */
  reason?: string;
  /** this client honours the declaration; when false the player picks a world */
  heard: boolean;
}

/** One step of an install, as the engine reports it (event 'package-step'; the engine's mpkg.StepEvent). */
export interface PackageStep {
  /** what was asked for: the key a window follows */
  arg: string;
  step: 'resolving' | 'downloaded' | 'asking' | 'installing' | 'activating' | 'done' | 'failed';
  id?: string;
  title?: string;
  version?: string;
  dependency?: boolean;
  size?: number;
  detail?: string;
  error?: string;
}

/** The registry as the Package Manager's Browse view shows it (engine.RegistryListing). */
export interface RegistryListing {
  items: RegistryItem[];
  warnings?: string[];
  /** the registry could not be reached and this is the copy saved earlier (Phase 3 engines) */
  fromCache?: boolean;
  /** when the list was read (ms), with fromCache: when the saved copy was */
  checkedAt?: number;
  /** why the registry could not be reached, with fromCache */
  error?: string;
}

export type PackageAction = 'enable' | 'disable' | 'reload' | 'uninstall' | 'update';

/** What a game offers its players (Client.GUI) does: Preferences > Security. */
/** The stages of a game's package download (the engine's mpkg.Transfer); '' there is nothing to show. */
export type PackageTransferStage =
  | '' | 'connecting' | 'downloading' | 'retrying' | 'checking' | 'waiting' | 'installing' | 'installed' | 'failed' | 'cancelled';

export interface PackageTransfer {
  session: string;
  world: string;
  stage: PackageTransferStage;
  /** The package being fetched, n of the set's `of`. */
  name?: string;
  n?: number;
  of?: number;
  /** Bytes of the whole set; total 0 when the game did not give every size. */
  done: number;
  total: number;
  /** One short line; never an address. */
  message?: string;
  canCancel?: boolean;
  canRetry?: boolean;
}

export type PackageTransferOp = 'cancel' | 'retry' | 'dismiss';

export type MudletPush = 'never' | 'ask' | 'automatic';

export interface MudletEvents {
  /** An install question for the player (one dialog at a time). */
  'package.consent': PackageConsent;
  /** A world's packages changed: reload the list. */
  packages: { world: string };
  /** An attached engine's install question went away (its link was lost): drop it. */
  'package.consent.gone': { id: number };
  /** A step of an install the engine is running (resolving, downloaded, asking, installing, activating, done, failed). */
  'package-step': PackageStep;
  /** How the download and installation of a game's packages stands. */
  'package-transfer': PackageTransfer;
  /** What an attached engine is doing for a package request. */
  'packages.progress': { world: string; text: string };
  /** The keys ([Qt key code, modifiers]) a world's Mudlet key bindings take, after they changed. */
  mudletkeys: { session: string; keys: [number, number][] };
}

export interface MudletAPI {
  /** A click on a Mudlet link (echoLink, insertLink; entry: the popup's entry, 0 for a plain link). */
  mudletLink(sessionId: string, href: string, entry: number): Promise<void>;
  /** A key (Qt key code and modifiers) for the world's Mudlet key bindings; true when one took it. */
  mudletKey(sessionId: string, code: number, mods: number): Promise<boolean>;
  /** The keys ([Qt key code, modifiers]) the world's Mudlet key bindings take ("mudletkeys" brings changes). */
  mudletKeyBindings(sessionId: string): Promise<[number, number][]>;
  /** The output pane's size in px and its character cell (getMainWindowSize, calcFontSize). */
  mudletMetrics(w: number, h: number, charW: number, charH: number, fontPx: number): Promise<void>;
  /** A picture of the world's Mudlet home (a label's image) as a data URL. */
  mudletFile(sessionId: string, path: string): Promise<string>;
  packages(world: string): Promise<PackageInfo[]>;
  /** What a package that is not installed (any more) still has running: {} after a clean uninstall. */
  packageLeft(world: string, name: string): Promise<Record<string, number>>;
  packageAction(world: string, action: PackageAction, name: string): Promise<string>;
  /** Install from a file, a URL or Mudlet's repository (a name); the player is asked first. Resolves when it ended. */
  packageInstall(world: string, arg: string, origin?: string): Promise<string>;
  /** Install a dropped package file (its bytes as base64, its own name). */
  packageInstallData(world: string, name: string, base64: string): Promise<string>;
  /** Run a folder or .xml in place as a package (edits show at its reload). */
  packageLink(world: string, path: string): Promise<string>;
  pendingPackageConsents(): Promise<PackageConsent[]>;
  /** The game package downloads under way or failed, for a window that has just loaded. */
  packageTransfers(): Promise<PackageTransfer[]>;
  packageTransferOp(session: string, op: PackageTransferOp): Promise<void>;
  answerPackageConsent(id: number, yes: boolean): Promise<void>;
  mudletRepo(world: string, refresh: boolean): Promise<RepoListing>;
  mudletRepoIcon(world: string, name: string): Promise<string>;
  /**
   * Everything the signed WaypointMU registry offers this client, with what is installed here and
   * what has an update (the Package Manager's Browse view). Rejects with a plain message when the
   * registry cannot be reached or its index does not verify.
   */
  registryPackages(fresh?: boolean): Promise<RegistryListing>;
  /** One registry package with what only its archive tells (permissions, changelog), read when its detail is opened. Optional: hosts without it show what the listing has. */
  registryItemDetail?(id: string): Promise<RegistryItem>;
  /** Native file dialog for a package file; '' when cancelled. */
  pickPackageFile(): Promise<string>;
  /** Where a world's packages install and run (always this computer). */
  packageWhere(world: string): Promise<PackageWhere>;
  /** The whole library: client extensions, packages, libraries (25 5.1). */
  library(): Promise<LibraryItem[]>;
  /** The worlds packages can be activated in (saved worlds' package names, attached sessions). */
  packageWorlds(): Promise<string[]>;
  libraryOp(op: LibraryOp): Promise<string>;
  /** "/package update" in a world: every package, each asking what its update asks. */
  updateAllPackages(world: string): Promise<PackageUpdate[]>;
  /** A world's Packages section; worldOrSession is a saved world's id or a session id. */
  worldPackages(worldOrSession: string): Promise<WorldPackages>;
  /** A package's data folder in a world and what it holds. */
  packageData(world: string, id: string): Promise<PackageData>;
  /** Shows it in the file manager. */
  openPackageData(world: string, id: string): Promise<void>;
  /** "Reset this world's data": it goes, and the package runs again with its own files. */
  resetPackageData(world: string, id: string): Promise<string>;
  /** A package's Settings section in a world ('' its client-wide values); secrets masked. */
  packageSettings(world: string, id: string): Promise<PkgSettingsView>;
  /** Sets one value as typed (checked against the schema); answers the section again. */
  setPackageSetting(world: string, id: string, key: string, value: string): Promise<PkgSettingsView>;
  /** Puts settings (none named: all) back to their defaults. */
  resetPackageSettings(world: string, id: string, keys: string[]): Promise<PkgSettingsView>;
  /** Whether an input line sets a package's secret setting (/package settings): kept out of the history. */
  setsSecretSetting(sessionId: string, text: string): Promise<boolean>;
  /** The notice before adding a package another world's game delivered ('' when none). */
  adoptionNotice(world: string, id: string): Promise<string>;
  /** What a relay itself runs for an attached world: read only, managed on the relay. */
  relayPackages(world: string): Promise<PackageInfo[]>;
  /** Installs on this computer a package the relay runs (from its source); the relay is left alone. */
  installRelayPackageHere(world: string, name: string): Promise<string>;
  /** Packages an earlier version installed on this computer for an attached world under its old window id. */
  oldAttachedPackages(world: string): Promise<PackageInfo[]>;
  /** Moves such a package to the world's key on this computer (nothing on the relay changes). */
  installOldPackageHere(world: string, name: string): Promise<string>;
}

/** An attached (relayed) world: a relay's window session ("@relay/id") or its package key ("host:port @relay"). */
export const isAttachedWorld = (w: string): boolean =>
  (w.startsWith('@') && w.includes('/')) || /:\d+ @\S+$/.test(w);

/** Package files the window installs when dropped on it. */
// (.wpk and .gnpk are taken so that the answer can say they are retired)
export const PACKAGE_FILE = /\.(mudcpk|wpkz|mpackage|zip|xml|wpk|gnpk)$/i;
