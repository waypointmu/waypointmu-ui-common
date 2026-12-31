// Mirrors docs/UI-CONTRACT.md and pkg/proto. Keep 1:1.

export type Color = number | string; // 0-15 theme ANSI, 16-255 xterm palette, "#rrggbb" truecolor

export interface Span {
  s: string;
  fg?: Color;
  bg?: Color;
  b?: true;
  dim?: true;
  i?: true;
  u?: true;
  st?: true;
  blink?: true;
  rev?: true;
  /** A URL, or for MXP/Pueblo links that send or prompt, the text (linkKind says which). */
  link?: string;
  linkKind?: 'url' | 'send' | 'prompt' | 'mudlet';
  /** The link's hint (tooltip). */
  hint?: string;
  /** An MXP link group (<SEND EXPIRE=name>): a later <EXPIRE name> disables every link of the group. */
  expire?: string;
  /** A picture: the address exactly as the game wrote it. Never loaded directly; the engine fetches it (fetchImage). `s` is its alternative text. */
  img?: string;
  /** The picture's size in pixels; absent = its own size. */
  imgW?: number;
  imgH?: number;
  imgAlign?: 'left' | 'right' | 'top' | 'middle' | 'bottom';
  /** A horizontal rule; the span has no text. */
  rule?: boolean;
}

/** A fetched picture: a full data: URI, its type and its size in pixels. */
export interface Picture {
  data: string;
  mime: string;
  w: number;
  h: number;
}

/** Pictures from games: auto (https, and http from the game's own site), https only, or off. */
export type ImageMode = 'auto' | 'https' | 'off';

/** 'history-gap' is a client-only line (never stored, never sent to a relay): a divider with its text where history is missing or cannot be read. */
export type LineKind = 'game' | 'echo' | 'system' | 'history-gap';

/**
 * What a TinyFugue trigger or hook said about a line for the screen reader (/a11y, docs/accessibility-tf-hooks.md). The window
 * follows it only in Accessibility mode; every field is optional and a window that does not know it shows the line as usual.
 */
export interface A11yNote {
  /** spoken instead of the line (with `also`: before it) */
  say?: string;
  /** the say is not batched or held back by the activity frequency (it is still rate limited) */
  important?: boolean;
  /** the line itself is spoken too */
  also?: boolean;
  /** "beep" (or any name: the accessibility cue is the one sound there is) */
  sound?: string;
  /** channel, page, combat, system or a name of the player's own */
  category?: string;
  /** shown and logged, not spoken */
  mute?: boolean;
}

/** One announcement rule of a world: a TinyFugue macro named a11y_<n> (the engine's /a11y list -j). */
export interface A11yRuleInfo {
  name: string;
  pattern: string;
  style: string;
  hook: boolean;
  body: string;
  world: string;
  enabled: boolean;
  priority: number;
}

export interface Line {
  session: string;
  seq: number;
  ts: number;
  kind: LineKind;
  spans: Span[];
  prompt?: true;
  /** Sent again or kept back while nobody was looking: shown, and not news. */
  replay?: true;
  a11y?: A11yNote;
}

export type SessionState = 'connecting' | 'connected' | 'ended';

export type SessionLink = 'attached' | 'detached' | 'unreachable';

export interface SessionInfo {
  id: string;
  name: string;
  host: string;
  port: number;
  tls: boolean;
  state: SessionState;
  startedAt: number;
  firstSeq: number;
  lastSeq: number;
  unread: number;
  attached: number;
  remoteEcho: boolean;
  via: 'direct' | string;
  /** A relay's session: the name of the relay that holds it. */
  viaName?: string;
  /** Squatter sessions only: attached (live), detached (suspended / closed on purpose) or unreachable (connection lost). */
  link?: SessionLink;
  /** Id of the world this session was opened from (absent for quick connects). */
  worldId?: string;
  /**
   * A relay tab only (desktop client): the local world the tab is linked to, for per-world data on this
   * computer (theme, echo, extensions, pictures, TLS pin, login). `worldId` stays empty on a relay tab;
   * read the world through `worldOf` (lib/worldof.ts), never one of the two alone.
   */
  localWorldId?: string;
  /** A relay tab: the relay's own record id of the world (an identity on that relay and nothing else). */
  relayWorldId?: string;
  /** A relay tab: the relay made the record for this connection only. */
  temp?: boolean;
  /** A relay tab: the relay's holder id. */
  holder?: string;
  /**
   * A relay tab: what the tab's persistent state (layouts, tab order) hangs on; it survives a reconnect
   * that gives the session a new id. The ids it replaced are in `tabAliases`. Read it through `tabKeyOf`.
   */
  tabKey?: string;
  tabAliases?: string[];
  endedAt?: number;
  endReason?: string;
  endDetail?: string;
  lastText?: string;
  /** The game's current prompt, for a window that loads after it arrived. */
  prompt?: string;
  promptSpans?: Span[];
  /** The world runs Mudlet mode now (its Lua has Mudlet's layer: keys, links, windows). */
  mudlet?: boolean;
  /** Kind of game ("pennmush", "cobramush", "tinymux", "evennia", "circlemud", ... "other"); absent until known. */
  gameType?: string;
  /** Module family of the game: "mush" for the MU* family; absent when unknown or not a MU*. */
  gameFamily?: string;
  /** The game type's name for menus ("CobraMUSH"). */
  gameTypeName?: string;
  /** How sure the client is, 0..1 (1 for the world's or the player's choice). */
  gameTypeConfidence?: number;
  /** What decided it ("MSSP CODEBASE=PennMUSH 1.8.8p0"). */
  gameTypeSignal?: string;
  /** What detection found, also while a choice is in force. */
  gameTypeDetected?: string;
  /** The settings the connection was opened with. */
  encoding?: string;
  tlsVerify?: string;
  /** world or user: a choice; mssp, gmcp, probe, banner or hint: detection (engine session.Detector). */
  gameTypeSource?: GameTypeSource;
  /** TinyFugue squatter sessions only: who may type and who runs triggers. */
  tf?: TFInfo;
  /** The connection's text is UTF-8 (the effective charset: CHARSET negotiation, else the world's encoding); absent = true. */
  utf8?: boolean;
  /** The effective charset's name ("UTF-8", "ISO-8859-1"...). */
  charset?: string;
  /** How the charset was found: CHARSET negotiation, byte detection, the world's override, /charset, or the UTF-8 default. */
  charsetSource?: 'negotiated' | 'detected' | 'override' | 'chosen' | 'default';
}

/** Where a session's game type came from: the world's or the player's choice, or a detection signal. */
export type GameTypeSource = 'world' | 'user' | 'mssp' | 'gmcp' | 'probe' | 'banner' | 'hint';

/** Is the game type a choice (the world's or the player's) rather than detected? */
export const isGameTypeChoice = (s: GameTypeSource | undefined): boolean => s === 'world' || s === 'user';

/** A world's pinned TLS certificate (App.WorldPin). */
export interface WorldPin {
  fingerprint: string;
  host?: string;
  port?: string;
  /** when it was pinned, ms since the epoch */
  added?: number;
}

/** TinyFugue's world file, the one a bare /saveworld writes (App.WorldFile). */
export interface WorldFileInfo {
  /** its path; '' when WORLDFILE is not defined */
  path: string;
  /** its file name, for the "Save to" box */
  name: string;
  /** it is the world list's own worlds.tf, which every save writes already: nothing more to offer */
  shared: boolean;
  /** /restrict file forbids writing it */
  restricted?: boolean;
}

/** Who may type into a TinyFugue session. */
export type TFInput = 'tf' | 'remote' | 'both';
/** Who runs triggers/macros for a TinyFugue session. */
export type TFAutomation = 'tf' | 'client';
export type TFPreset = 'viewer' | 'copilot' | 'takeover' | 'full';

/** Control state of one TinyFugue connection (engine proto.TFInfo). */
export interface TFInfo {
  /** TinyFugue's own name for the world this connection belongs to. */
  world: string;
  /** TinyFugue's keyboard is currently on this connection. */
  fg: boolean;
  input: TFInput;
  automation: TFAutomation;
  /** Device id holding automation (when automation is "client"). */
  controllerDevice?: string;
}

export interface WorldLogin {
  template: string;
  charName?: string;
  hasPassword: boolean;
  delayMs?: number;
}

/** A TinyFugue world type (/addworld -T) that the standard library knows. */
export interface WorldTypeInfo {
  type: string;
  label: string;
  summary: string;
}

export interface WorldTypes {
  types: WorldTypeInfo[];
  /** game type or family -> the type a new world starts with ('' none) */
  byGameType: Record<string, string>;
}

export interface WorldConfig {
  /** this world's sound is muted (the speaker button, the tab menu); the global soundMuted setting mutes every world */
  soundMuted?: boolean;
  id: string;
  name: string;
  group?: string;
  /** The player's place for it within its group, from 1; absent: not placed, after the placed ones by name. */
  order?: number;
  /**
   * A shortcut to a world defined on a relay (the World manager's relay groups): `via` is the relay and this
   * names its world there; connecting opens that world on the relay. A rename there renames it here.
   */
  relayWorld?: string;
  host: string;
  port: number;
  /** TinyFugue's world type (/addworld -T: tiny, tiny.mush, lp, diku, telnet...; '' or absent: none). */
  type?: string;
  tls: boolean;
  tlsVerify: 'strict' | 'pin' | 'insecure';
  /** How to connect: 'auto' detects (TLS, WebSocket, plain); '' or absent: as `tls` says; else that kind only. */
  connect?: '' | 'auto' | 'tls' | 'wss' | 'plain' | 'ws';
  /** More than one address (the engine tries the encrypted ones first). */
  endpoints?: { kind: 'tls' | 'wss' | 'plain' | 'ws'; host?: string; port?: number; url?: string }[];
  /** Kept by the client: what connected last, and that an encrypted connection has worked. */
  lastEndpoint?: string;
  encryptedSeen?: boolean;
  /** An override of the connection's charset: 'auto' (default: negotiated, then detected, then UTF-8), 'utf-8', 'latin1' or any charset name the engine knows. */
  encoding: string;
  via: 'direct' | string;
  notes?: string;
  login?: WorldLogin;
  autoConnect?: boolean;
  macrosFile?: string;
  /** The theme this world is shown in (a theme id); empty = the All worlds theme. */
  theme?: string;
  /** Output colours for this world: '' follows the client's setting, else 'game' | 'theme' | 'game-readable' (themes/outputColours.ts). */
  outputColours?: '' | 'game' | 'theme' | 'game-readable';
  /** Overrides game-type detection ("" = detect). */
  gameType?: string;
  /** Local echo for this world: '' follows the setting, 'on' or 'off'. */
  localEcho?: '' | 'on' | 'off';
  /** The browser build: whether the relay compresses this world's connection to the page; '' follows Preferences > Connection. */
  compression?: '' | 'on' | 'off';
  /** A local development game: its definition, packs and sounds may come over plain http from its own loopback origin. */
  devHttp?: boolean;
  /** This world's script limits; a field left out inherits the global value (Preferences > Scripting > Script limits). */
  scriptLimits?: ScriptLimits;
  /** MXP and Pueblo for this world: '' follows the global setting. */
  mxp?: ProtocolMode | '';
  pueblo?: ProtocolMode | '';
  /** Pictures from this game: '' follows the global setting. */
  images?: ImageMode | '';
  /** Lua and JavaScript in this world: '' follows the global switch, 'on' or 'off' (TF is always on). */
  lua?: '' | 'on' | 'off';
  js?: '' | 'on' | 'off';
  /** This world's Lua dialect (wpmu's lua_mode): '' or 'native', or 'mudlet'. */
  luaMode?: '' | 'native' | 'mudlet';
  /** lua_force_mudlet (waypointmu 16 2.7): modules, comma separated, or 'all', that use Mudlet's own; '' follows %lua_force_mudlet. */
  luaForceMudlet?: string;
  /** What a package this game offers (Client.GUI) does: '' follows the global setting. */
  mudletPush?: MudletPush | '';
  /** Whether what this game signed installs without asking: '' follows the global setting. */
  gameSignedInstall?: '' | 'on' | 'off';
  /** What a game's new panel does (waypointmu docs/design/19 §5.3): allow, ask or deny; '' follows the global setting. */
  uiPlace?: UIPlace | '';
  /** Who may add addon commands in this world, by scope; a scope left out follows the global setting. */
  addonCommands?: AddonCommandPolicy;
  /** Emoji shortcodes and the picker in this world: '' follows the global setting (docs/design/18 A6). */
  emoji?: '' | 'on' | 'off';
  /** Typed emoticons in this world: '' follows the global setting. */
  emojiType?: '' | 'on' | 'off';
  /**
   * The values of the fields client-level extensions add to this dialog (the Extensions group), keyed
   * "<package id>.<field id>": text, or a boolean for a toggle. Kept and exported with the world.
   */
  ext?: Record<string, string | boolean>;
  /** Marked by the player in the phone app's world list. */
  favourite?: boolean;
}

/** One entry of a contributed brand-menu section. */
export interface MenuSectionItem {
  id: string;
  label: string;
  checked?: boolean;
  hint?: string;
  /** a token the host maps to a glyph ("layout", "star"...) */
  icon?: string;
  /** set on an item a manifest declares ("launcher"): "/name" is sent to the world in front, else an app action id */
  command?: string;
}

/** A section of the brand menu owned by a client-level extension (wpmu.ui.menu.section.set). */
export interface MenuSection {
  package: string;
  id: string;
  title: string;
  /** sections sort by order (lower first); sections of one group share a heading */
  order?: number;
  group?: string;
  /** shown above the block only when the package sets it */
  heading?: string;
  icon?: string;
  items: MenuSectionItem[];
  /** fixed actions under a separator ("Save Layout...") */
  footer: MenuSectionItem[];
}

/** One command a package contributed to the toolbar, menus and Quick palette (wpmu.ui.commands). */
export interface ChromeCommand {
  id: string;
  label: string;
  icon?: string;
  hint?: string;
  order: number;
  where: ('toolbar' | 'menu' | 'palette')[];
  menu?: string;
  /** a built-in command this one takes the place of (first-party packages only) */
  replaces?: string;
}

/** The commands (and hidden built-in ids) of one package's set. */
export interface ChromeCommandSet {
  package: string;
  id: string;
  items: ChromeCommand[];
  hide: string[];
}

/** What wpmu.ui.chrome.info tells packages about the window chrome. */
export interface ChromeInfo {
  platform: 'mac' | 'windows' | 'linux' | 'web' | 'ios' | 'android';
  /** Phone apps say which they are on; a host that says nothing is a desktop. */
  device?: 'phone' | 'tablet' | 'desktop';
  titleBar: 'system' | 'themed' | 'integrated' | 'none';
  menuStyle: 'menubar' | 'hamburger' | 'native';
  widthClass: 'narrow' | 'medium' | 'wide';
  launcher: boolean;
}

/** One button of a slot entry (wpmu.ui.slot, wpmu.ui.bar). */
export interface SlotItem {
  id: string;
  /** Always set on a button; a divider or spacer has none. */
  label?: string;
  hint?: string;
  icon?: string;
  primary?: boolean;
  disabled?: boolean;
  /** "divider" (a hairline between groups) or "spacer" (a flexible gap); default a button. */
  kind?: 'button' | 'divider' | 'spacer';
  /** Items of one group sit together and fold as one. */
  group?: string;
  /** The weight of a button: primary (accent fill), secondary (raised, default), ghost (outline), danger. */
  role?: 'primary' | 'secondary' | 'ghost' | 'danger';
  /** The theme colour family. */
  hue?: SlotHue;
  /** The current or hot item. */
  active?: boolean;
  /** Only in the overflow menu. */
  menu?: boolean;
  /** Moves into the overflow menu when the row is narrow. */
  fold?: boolean;
}

export type SlotHue = 'accent' | 'tertiary' | 'quaternary' | 'ok' | 'warn' | 'danger';

/** One element of a checked layout fragment: hbox, vbox, label, button, gauge, bar, image, spacer. */
export interface SlotNode {
  t: string;
  a?: Record<string, string>;
  text?: string;
  c?: SlotNode[];
}

/** A package's entry in a shell slot of a world: buttons (items) or a layout with bindings. */
export interface SlotEntry {
  package: string;
  world: string;
  slot: string;
  id: string;
  title?: string;
  order: number;
  items?: SlotItem[];
  /** The look of a row of items: equal-width rounded blocks or pills (default: the theme's). */
  variant?: 'blocks' | 'pills';
  /** A quiet line of text under the row. */
  caption?: string;
  /** The height of the buttons: compact 26, normal 30 (default), comfortable 38, touch 44 px. */
  density?: 'compact' | 'normal' | 'comfortable' | 'touch';
  /** The height in px (22 to 60); wins over density. */
  height?: number;
  /** The row spans the whole width. */
  fill?: boolean;
  /** A long row takes a second line instead of scrolling. */
  wrap?: boolean;
  layout?: SlotNode;
  bindings?: Record<string, string | number | boolean>;
  /** The normalised address it is attached to (no scope): "shell:input.above", "window:textport", "window:pkg:x/y/z#feed". */
  target?: string;
  /** For an item on a window or region (wpmu.ui.target): the window key and the region. */
  window?: string;
  region?: string;
  mode?: SlotMode;
  anchor?: SlotAnchor;
  size?: { w?: SlotLen; h?: SlotLen };
  /** 0 to 1; the head draws an over item at 0.85 at most unless the player allows overlays to dim the text. */
  opacity?: number;
  /** An over item whose whole box takes clicks (default: click-through except its buttons and hit regions). */
  interactive?: boolean;
  canvas?: SlotCanvas;
  /** The package is not the client's own. */
  thirdParty?: boolean;
}

export type SlotMode = 'inline' | 'edge' | 'over';
export type SlotAnchor = 'nw' | 'n' | 'ne' | 'w' | 'c' | 'e' | 'sw' | 's' | 'se' | 'fill';
/** A length: pixels, or a percentage of the region. */
export interface SlotLen {
  px?: number;
  pct?: number;
}
/** A gfx.sketch surface of the package shown scaled into the item's box; alt is required. */
export interface SlotCanvas {
  surface: number;
  w: number;
  h: number;
  alt: string;
  hit?: { id: string; x: number; y: number; w: number; h: number; label: string }[];
}

/** One recorded drawing command of a surface frame (gfx.Command as JSON): colours are 0xRRGGBBAA. */
export interface GfxCommand {
  op: string;
  colour?: number;
  str?: string;
  nums?: number[];
  subs?: { op: string; nums?: number[] }[];
}

/** The "surface" event: the latest frame of a canvas item's surface, or its end. */
export interface SurfaceFrame {
  session: string;
  package: string;
  surface: number;
  clear?: boolean;
  commands?: GfxCommand[];
}

/** The Activation.tree of the Package Manager's "On-screen items" switch; its value is {package, on}. */
export const SCREEN_ITEMS_TREE = 'wpmu-screen-items';

export interface InputMode {
  id: string;
  label: string;
  /** Literal text put in front of the line; "{name}" is one word the player gives. */
  prefix: string;
}
export interface InputModeSet {
  package: string;
  modes: InputMode[];
  placeholder?: string;
}
export interface ModeLine {
  package: string;
  mode: string;
  prefix: string;
  name: string;
}

/** The slots the shell lays out for scripts. */
export type SlotName = 'input.above' | 'input.below' | 'status.left' | 'status.right' | 'header.right';

/** The Activation.tree of a click on a slot button; its value is {package, slot, entry, item}. */
export const SLOT_TREE = 'wpmu-slot';

/** A field a client-level extension adds to the world dialog (wpmu.worlds.fields.register). */
export interface WorldField {
  /** the registering package */
  package: string;
  /** "<package>.<id>": the key in WorldConfig.ext */
  key: string;
  id: string;
  label: string;
  type: 'select' | 'text' | 'toggle';
  help?: string;
  /** a select's choices, resolved when the dialog asked */
  options?: { value: string; label: string }[];
}

/** MXP and Pueblo: auto (the game turns it on), on or off. */
export type ProtocolMode = 'auto' | 'on' | 'off';

/**
 * The limits that stop a runaway Lua or JavaScript package (Go core.ScriptLimits, docs/design/06
 * "Limits"). Durations are text like "100ms" or "5s" (a plain number is milliseconds), sizes text
 * like "64M"; a field left out is the default (globally) or the global value (in a world).
 */
export interface ScriptLimits {
  script_soft_deadline?: string;
  script_deadline?: string;
  script_alias_deadline?: string;
  script_load_deadline?: string;
  script_memory?: string;
  script_memory_ext?: string;
  lua_max_instructions?: number;
  script_send_rate?: number;
  script_breach_max?: number;
  script_breach_window?: string;
  mudlet_max_windows?: number;
  mudlet_max_nodes?: number;
  mudlet_ui_rate?: number;
  /** Mudlet Lua's debug reflection functions (debug.getupvalue, setupvalue...): "on" or "off". */
  lua_debug_reflection?: 'on' | 'off';
  /** Scripts paused at once in a world (wait, wpmu.sleep). */
  script_max_waits?: number;
  /** Scripts of one package paused at once in a world. */
  script_max_waits_package?: number;
  /** How long one run of a script may pause in all. */
  script_max_wait_time?: string;
}

/** The engine asks the player for a permission (Wails event `perm-ask`, docs/design/06 "How a grant is asked"). */
export interface PermQuestion {
  id: number;
  world: string;
  /** the package or extension id */
  subject: string;
  kind: 'package' | 'extension';
  /** its signer key or hash; '' = unsigned */
  signer: string;
  cap: string;
  why: string;
  /** what the capability lets it do, in the engine's words (perm.Wording) */
  wording?: string;
  /** offer "Allow in every world": a package you installed, active in several worlds */
  everyWorld?: boolean;
  /** plain-words warning for a package that is not the client's own asking to affect the screen beyond its own windows */
  warning?: string;
  /** 1: a named target; 2: the blank form, any target (a much harder warning) */
  warnLevel?: 0 | 1 | 2;
}

/**
 * A TLS certificate the client refused (Wails event `tls-refused`): the world's policy is strict (verify) and the
 * certificate did not verify, or the world is pinned and the server sent a different certificate.
 */
export interface TlsQuestion {
  session: string;
  /** the saved world ('' for a quick connect) */
  worldId?: string;
  world: string;
  host: string;
  port: string;
  reason: 'untrusted' | 'changed' | 'none';
  /** SHA-256 of the certificate the server sent, AA:BB:... */
  fingerprint: string;
  /** the pinned fingerprint (reason changed) */
  pinned?: string;
  subject?: string;
  why?: string;
}

/** A remembered permission grant (Preferences > Security > Granted permissions). */
export interface GrantInfo {
  world: string;
  subject: string;
  signer: string;
  cap: string;
  since: string;
}

export type PermAnswer = 'once' | 'always' | 'everyworld' | 'deny';

/** Where new worlds open (a relay group's "Open new worlds on" in the World manager; state.json, section gui). */
export interface ConnectSettings {
  /** "" for this computer, else a relay's id. */
  via: string;
  /** The relay the last relay connection went through (its id). */
  lastRelay?: string;
}

export interface SquatterConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  fingerprint?: string;
  paired: boolean;
  /** The listing this relay was paired from, for one paired from the player's account. */
  accountRelay?: string;
  /** "squatterd" (default, absent in old records) or "tf-squatterd" (a TinyFugue bridge). */
  kind?: SquatterKind;
  /** "gtf": a tf-squatterd that is GoTinyFugue's built-in squatter (own worlds, own triggers, no scripts upload). */
  flavor?: 'gtf';
  /** tf-squatterd: "tf" (TinyFugue runs the triggers) or "client" (this client does while connected). */
  automation?: TFAutomation;
  /** tf-squatterd: this device's role, TinyFugue's instance id and offered features. */
  role?: 'viewer' | 'operator' | 'admin';
  instance?: string;
  features?: string[];
  /** Live connection state (absent in older engines / mock). */
  state?: SquatterState;
  /** fingerprint_mismatch | auth_failed | unreachable | rate_limited | connection_lost */
  problem?: string;
  message?: string;
  sessions?: number;
  /** Its sessions are detached by Suspend (they keep running there). */
  suspended?: boolean;
}

/**
 * A world defined on a relay (waypointmu docs/design/27): TinyFugue's record without the password (`passSet`
 * says whether one is stored there), its group and game type (world settings there), and the relay's session
 * id while the relay holds it connected. `rev` is the record's revision: an edit names the one it is based on.
 */
export interface RelayWorld {
  name: string;
  host: string;
  /** As TinyFugue keeps it: a number or a service name. */
  port: string;
  type?: string;
  char?: string;
  passSet: boolean;
  tls?: boolean;
  echo?: boolean;
  charset?: string;
  temp?: boolean;
  rev?: number;
  group?: string;
  gameType?: string;
  session?: string;
}

/** The relay history kept on this computer (the desktop's spool). */
export interface SpoolSettings {
  enabled: boolean;
  /** lines a tab keeps in memory */
  tailLines: number;
  /** most lines a tab keeps on disk */
  maxLines: number;
  /** bytes per tab, and in all */
  maxBytesPerWorld: number;
  maxBytesTotal: number;
  /** lines older than this are dropped (0: kept until a cap drops them) */
  retentionDays: number;
  /**
   * Keep a tab's history when the tab is closed. Absent or false (the default): closing a world
   * forgets everything this computer kept of it, so opening it again starts clean. A restart, a
   * detach and a plain disconnect never clear anything either way.
   */
  keepOnClose?: boolean;
}

/** A game the data layer holds history for (api.my_history). */
export interface HeldHistory {
  session: string;
  relay?: string;
  world: string;
  address: string;
  keep: boolean;
  lost: boolean;
  bytes: number;
  /** ISO times; null when not set */
  opened_at?: string | null;
  closed_at?: string | null;
  expires_at?: string | null;
  /** this device holds the key the history was sealed with */
  hasKey: boolean;
  /** the row in words (what a screen reader says) */
  text: string;
}

/** The state of a link between a local world and a relay's record (App.RelayLinks). Nothing is deleted by any state. */
export type LinkState = 'linked' | 'broken' | 'broken-offline';

export interface RelayLink {
  localWorldId: string;
  holder: string;
  recordId: string;
  /** The relay's id on this device ('' when no paired relay has that holder id), and its name. */
  relay?: string;
  relayName?: string;
  state: LinkState;
  /** Why a link is broken (relay forgotten, record deleted, record not found). */
  reason?: string;
}

/** A session of a relay's record that could be linked to a local world (the `relay-link-offer` event); nothing is linked yet. */
export interface RelayLinkOffer {
  localWorldId: string;
  holder: string;
  recordId: string;
  name: string;
  temp?: boolean;
  session: string;
}

/**
 * Who controls a relay session (the desktop client's `control` event and ControlState calls; waypointmu docs/design/38).
 * `text` is the status segment (" CONTROL: another client ", "" while the relay controls), `say` the same state as a sentence.
 * Nothing names a device: a relay's own name is the only label.
 */
export interface ControlView {
  session: string;
  /** False for a relay that does not share control: nothing to show, nothing to take. */
  supported: boolean;
  who: 'you' | 'relay' | 'client' | 'admin';
  /** This device's standing: its role, or `controller` while it holds the session. */
  level: 'viewer' | 'operator' | 'admin' | 'controller';
  lease: 'none' | 'held' | 'other' | 'grace';
  leaseMs: number;
  graceMs?: number;
  canTake: boolean;
  canRelease: boolean;
  canType: boolean;
  observersType: boolean;
  viewers?: number;
  seq: number;
  since?: number;
  text: string;
  say: string;
  /** Opaque ids of the clients that asked for control while this window holds it. */
  pending?: string[];
}

/** A control call's answer: the new state and the sentence for the person (also written into the tab as a `%` line). */
export interface ControlOutcome {
  view: ControlView;
  text: string;
}

/** Another client of the player asks for control this window holds (the `control.request` event). */
export interface ControlRequest {
  session: string;
  from: string;
  relay: string;
  text: string;
}

/** A relay's worlds as its group in the World manager shows them, live (the `relay-worlds` event). */
export interface RelayBook {
  relay: string;
  worlds: RelayWorld[];
  /** The relay's groups, empty ones included. */
  groups: string[];
  rev: number;
  /** This device's link role there: only admin edits the relay's worlds. */
  role?: 'viewer' | 'operator' | 'admin';
  /** Why the worlds are not shown (the relay is not connected, or too old). */
  error?: string;
}

/** An edit of a relay's world: add (baseRev 0) or change; the password is write-only. */
export interface RelayWorldPut {
  world: RelayWorld;
  baseRev: number;
  password?: string;
  clearPassword?: boolean;
  /** Also write the relay's world file (it does anyway when it saves world edits). */
  save?: boolean;
}

/** One change to a relay's worlds (put, delete, rename). */
export interface RelayWorldChange {
  op: 'put' | 'delete' | 'rename';
  name: string;
  oldName?: string;
  world?: RelayWorld;
  created?: boolean;
  rev: number;
  author?: string;
}

/** "wpmu" is a wpmu engine (usually `wpmu --headless`) this window attaches to as a head. */
export type SquatterKind = 'wpmu' | 'squatterd' | 'tf-squatterd';

export type SquatterState = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'unreachable' | 'refused';

/** One entry of the "While you were away" summary. */
export interface AwayItem {
  session: string;
  name: string;
  squatter: string;
  unread: number;
  ended: boolean;
  endReason?: string;
  endedAt?: number;
  lastText?: string;
}

export interface Settings {
  theme: string;
  /** Themes' see-through, blur and glow effects are turned off. */
  noThemeEffects?: boolean;
  /** GMCP+ screens (Preferences > Display > GMCP+): the default view of a place not chosen for. */
  gplusView?: '' | 'immersive' | 'widgets';
  /** The input line's (and editor's) height of each world, in pixels. */
  inputHeights?: Record<string, number>;
  quickModes?: Record<string, Record<string, string>>;
  gplusNoOffers?: boolean;
  gplusTextSize?: '' | 'compact' | 'balanced' | 'large';
  gplusTextSide?: '' | 'auto' | 'left' | 'right' | 'stacked';
  gplusTextCols?: number;
  gplusOffKey?: string;
  fontFamily: string;
  fontSize: number;
  scrollbackLines: number;
  /** The column the output wraps long lines at; 0 wraps at the window's width. TinyFugue's %wrapsize. */
  wrapSize: number;
  timestamps: boolean;
  boldAsBright: boolean;
  /** How the game's own colours are painted: 'game' (standard palette, the default), 'theme' (the theme's 16 colours) or 'game-readable' (standard, with unreadable foregrounds nudged). A theme never recolours game output unless this says 'theme'. */
  outputColours?: 'game' | 'theme' | 'game-readable';
  minContrast: number;
  linkify: boolean;
  notifications: boolean;
  /** Light the taskbar button (the Dock icon on a Mac) when new text arrives while the window is in the background. */
  taskbarFlash: boolean;
  /** Show the game's prompt (GA/EOR or a partial line, wherever it comes from) in the input line instead of as a line of output. On by default. */
  promptInInput: boolean;
  /** Show the number of unread lines on the taskbar button (Windows) or the Dock icon (Mac). */
  iconBadge: boolean;
  /** The old Screen-reader mode; now mirrors Accessibility mode (a11y/store.ts), so the engine knows it is on. */
  screenReader: boolean;
  /** Tell games (MTTS) that a screen reader is used: 'auto' follows Accessibility mode (the default), 'always', 'never'. */
  tellScreenReader?: 'auto' | 'always' | 'never';
  pauseOnScroll: boolean;
  /** The encoding override for new worlds ('auto' by default). */
  defaultEncoding: string;
  /** The browser build: the relay compresses what it sends the page (a world can say otherwise). */
  compressRelay: boolean;
  truecolor: true;
  /** Height in px of the single-line input area; 0 = automatic (one line, grows to 8). */
  inputHeight: number;
  /** Height in px of the editor-mode area. */
  editorHeight: number;
  /** Editor mode: lines starting with whitespace continue the previous line. */
  softcodeJoin: boolean;
  /** Editor mode: drop blank lines and `@@` comment-only lines. */
  stripBlankLines: boolean;
  /** Editor mode: pause between the lines of a block (ms; 0 = send at once). */
  sendLineDelayMs: number;
  /** History entries kept per world. */
  historyMax: number;
  /** The user's scripts folder ('' = the app-data folder): a relative /load, /log, /save starts here. Applies at the next start. */
  /** The folder user themes live in; empty = the default themes folder in the app-data folder. Applies at once. */
  themesDir?: string;
  scriptsDir?: string;
  /** Extra library folders /load and /require search before the shipped library, so they override it. Applies at the next start. */
  libDirs?: string[];
  /** Editor mode: ask before sending a buffer with bracket problems. */
  warnUnbalanced: boolean;
  /** Bring a lost link to a squatter back by itself (laptop sleep, network drop). */
  autoReconnectSquatters: boolean;
  /** The phone app reconnects ended sessions when the player returns to it (absent = on). */
  reconnectOnReturn?: boolean;
  /** Offer relays per-message DEFLATE compression (wire feature zlink); off by default, applies at the next connect. */
  relayCompression: boolean;
  /** The player's own name for this device ("Home Mac"), shown to their other sessions when this one takes control from them. Empty unless typed; never a host name. */
  clientLabel: string;
  /** TinyFugue squatters: show lines TinyFugue's /gag hid (they are marked, not removed). */
  showGagged: boolean;
  /** Show what you type in the output (off by default). A world can override it; /kecho (TinyFugue's kecho) changes it everywhere. */
  localEcho: boolean;
  /** Send TinyFugue (admin devices, squat_scripts on) a script that keeps WaypointMU's own queries off its screen. */
  tfHideQueries: boolean;
  soundVolume: number;
  soundMuted: boolean;
  soundCategoryVolumes?: Record<string, number>;
  /** The window's title bar: system, themed or integrated; absent = the platform's default (integrated on macOS and
   * Windows, system on Linux). Read when the window is made: a change applies at the next start. */
  titleBar?: 'system' | 'themed' | 'integrated';
  /** The size the player dragged a resizable dialog to, by dialog title (px); absent = the dialog's own size. */
  dialogSizes?: Record<string, { w: number; h: number }>;
  /** Global script limits (empty or absent = the defaults); a world may override each one. */
  scriptLimits?: ScriptLimits;
  /** MXP and Pueblo: auto (default), on or off; a world may override them. */
  mxp?: ProtocolMode | '';
  pueblo?: ProtocolMode | '';
  /** Pictures from games: auto (default), https or off; a world may override it. */
  images?: ImageMode;
  /** The player said no to the first-run library download (asked again from Help). */
  libsDeclined?: boolean;
  /** Lua and JavaScript switched off in every world (a world may switch them back on); TF is always on. */
  luaOff?: boolean;
  jsOff?: boolean;
  /** Where Lua and JavaScript errors show (default output), and whether their stack traces are kept. */
  scriptErrors?: ScriptErrorsWhere;
  scriptStackTraces?: boolean;
  /** What a package a game offers (Client.GUI) does: never (default), ask or automatic. */
  mudletPush?: MudletPush | '';
  /** Package name on panel titles: '' unverified packages only (default), 'always' or 'never'. */
  panelPackageName?: '' | 'always' | 'never';
  /** Install this game's signed packages automatically: '' or 'on' (default), 'off'. */
  gameSignedInstall?: '' | 'on' | 'off';
  /** What a game's new panel does (waypointmu docs/design/19 §5.3): allow, ask or deny; '' follows the global setting. */
  uiPlace?: UIPlace | '';
  /** Who may add addon commands (toolbar buttons and menu items), by scope (waypointmu 06 "Addon commands"). */
  addonCommands?: AddonCommandPolicy;
  /** Emoji shortcodes, the popup and the picker in the input bar (docs/design/18 A3). */
  emoji: boolean;
  /** Typed emoticons (":)" and the space after it) become emoji (A5). */
  emojiType: boolean;
  /** kept by the app: EmojiType was switched on once, when that became the default */
  emojiTypeDefaulted?: boolean;
  /** Where spoken words go: into the input bar, or sent as a command (B7). */
  speechRoute: SpeechRoute;
  /** The talk key (keyName notation: "F8", "C-F9"); hold to talk, tap to toggle. */
  speechKey: string;
  /** The recognition language ("en-US"); empty = the system's. */
  speechLanguage: string;
  /** The user allowed the microphone (asked once). */
  speechConsent: boolean;
}

/** Where a spoken phrase goes: the input bar or sent as a command. */
export type SpeechRoute = 'input' | 'send';

/** What the engine can do for speech to text (App.SpeechInfo, speech.Availability plus the live state). */
export interface SpeechStatus {
  /** a backend is present and usable */
  available: boolean;
  /** this build has speech support (the wpmu_speech tag) */
  compiled: boolean;
  backend: string;
  /** recognition runs on this computer */
  onDevice: boolean;
  /** why it is not available */
  why: string;
  /** uninitialized, ready, starting, listening, processing, error */
  state: string;
  /** the session holding the microphone ("" = none, or the Home tab) */
  owner: string;
  /** the user's consent (speechConsent) */
  consent: boolean;
}

/** A speech event of the engine (B2), for the session holding the microphone. */
export interface SpeechEvent {
  kind: 'partial' | 'result' | 'state' | 'error' | 'handover' | 'consent';
  session: string;
  text?: string;
  state?: string;
  route?: string;
  /** a phrase of the user's own capture (the mic button, the hotkey, /speech) */
  user?: boolean;
}

/** A widget definition (waypointmu widgetset.Def): it loads a package or a script file. */
export interface UserWidgetDef {
  id: string;
  name?: string;
  icon?: string;
  package?: string;
  script?: string;
  region?: string;
  /** when the widget is suggested: an expression tree (groups joined by AND / OR, NOT, conditions with any-of values) */
  when?: ExprNode | null;
  /** never suggest when this holds (an exact-world condition in `when` wins over it) */
  never?: ExprNode | null;
  /** old files: GMCP message names; the engine reports them inside `when` */
  suggest?: string[];
  /** the fields (name, icon, region, when, never) the player changed; the rest follow the widget's author */
  mine?: string[];
  layered?: boolean;
  /** a first-party widget the player changed */
  overridden?: boolean;
}

/** A package's switches in one world (waypointmu mpkg.Activation). */
export interface WidgetActivation {
  known: boolean;
  active: boolean;
  /** active in every world that made no choice: it was installed to run everywhere */
  byDefault: boolean;
  /** the world's own choice; absent when it made none */
  choice?: 'on' | 'off';
  removed?: boolean;
  clientWide?: boolean;
  suspended?: boolean;
}

/** What the widget's author supplies (the layer under the player's changes). */
export interface WidgetAuthor {
  source: 'builtin' | 'header' | 'manifest' | 'probe';
  hash: string;
  name?: string;
  icon?: string;
  region?: string;
  when?: ExprNode | null;
  never?: ExprNode | null;
  notice?: string[];
}

/** A game type a rule can name. */
export interface WidgetChoice {
  value: string;
  label: string;
  /** for sentences */
  short?: string;
  group: 'kind' | 'family' | 'tf';
  /** a kind's family */
  family?: string;
}

/** A widget as one world sees it. */
export interface UserWidget extends UserWidgetDef {
  /** how it also shows in the world's Immersive View; absent: it does not */
  immersive?: 'dock' | 'float';
  builtIn?: boolean;
  enabled: boolean;
  loaded: boolean;
  all: boolean;
  suggested: boolean;
  /** why the game's data is not offering it here (it suits other kinds of game) */
  held?: string;
  /** what makes it suggested, in plain words */
  why?: string;
  missing?: string;
  /** why it is on or off here: "rule" (a suggestion rule matched, nothing was chosen), "you", "default", "off" */
  source?: 'rule' | 'you' | 'default' | 'off';
  /** that in words: "On: matched rule ...", "On: you turned it on", "Off: you turned it off" */
  label?: string;
  /** on only because a rule matched (nothing saved) */
  auto?: boolean;
  /** the author's values, and the overridden fields whose author value has changed */
  defaults?: WidgetAuthor;
  authorChanged?: string[];
  /** a package widget's real switches: the Package Manager's record, the one source of truth */
  activation?: WidgetActivation;
  /** the windows its script has open in the world */
  windows?: string[];
  /** the window it opens once its data arrives (the browser build's compiled-in packages): shown as "waiting for data" until then */
  expect?: string[];
}

export interface UserWidgets {
  /** the host keeps the "Also show in Immersive View" choice */
  keepsImmersive?: boolean;
  world: string;
  widgets: UserWidget[];
  /** installed packages a new widget could load */
  packages: string[];
  /** the game types a rule can name */
  choices?: WidgetChoice[];
  /** the front end whose widgets these are (gui, tui, web) */
  front?: string;
  /** the widgets each running package provides here, and who owns each part */
  screens?: PackageScreen[];
  roles?: RoleState[];
}

export interface PackageScreen {
  package: string;
  title?: string;
  version?: string;
  description?: string;
  source?: string;
  permissions?: { name: string; reason?: string }[];
  panels: PackagePanel[];
}

/** A widget a package describes: attributes.widget's members, and the window it is. */
export interface PackagePanel {
  id?: string;
  role: string;
  window: string;
  title?: string;
  icon?: string;
  region?: string;
  description?: string;
  handles?: string[];
  source?: { plugin?: string };
}

export interface RoleState {
  role: string;
  /** empty while the player has to pick between two packages */
  owner?: string;
  providers: string[];
}

/** Result of `readTextFile` (the /upload command). Failures are reported inside the result. */
/** The folders TinyFugue files live in (see docs/LIB.md "Where files go"). */
export interface ScriptFolders {
  scripts: string;
  appData: string;
  lib: string;
  tfLib: string;
  home: string;
}

export interface FileResult {
  ok: boolean;
  error?: string;
  path: string;
  name: string;
  /** bytes on disk */
  size: number;
  encoding: string;
  /** Decoded text, LF line endings, BOM removed. */
  text: string;
}

/** One remembered input. A multi-line editor block is ONE entry (text contains newlines). */
export interface HistoryEntry {
  id: number;
  /** unix milliseconds */
  ts: number;
  text: string;
}

export interface HistoryQueryOpts {
  regex?: boolean;
  caseSensitive?: boolean;
  limit?: number;
  offset?: number;
}

/** One library the first-run dialog offers (engine LibInfo). */
export interface LibInfo {
  id: string;
  version: string;
  size: number;
  licence: string;
  url: string;
}

/** What the library dialog shows (engine LibStatus). */
export interface LibStatus {
  missing: LibInfo[];
  absent: string[];
  /** "Not now" was chosen for cairn-tf (shared with wpmu in ~/.wpmu/state.json) */
  declined: boolean;
  /** cairn-tf, the start-up library, is missing: the window offers it at start; it offers the rest */
  cairn?: boolean;
  error?: string;
}

/**
 * A yes/no question from the start-up or a script (/lib offer, /wpask: waypointmu lang/tf/boot), shown
 * as a dialog (Wails event `wp-ask`). Closing the dialog answers no.
 */
export interface AskQuestion {
  id: number;
  title: string;
  text: string;
  details?: string[];
  /** the answer Enter gives */
  default: boolean;
}

/** A newest-first window onto the matching history entries; `total` counts all matches. */
export interface HistoryPage {
  entries: HistoryEntry[];
  total: number;
}

/**
 * `background` connects without bringing the world to the front (TinyFugue's /connect -b): the
 * worlds connected at start. A connection the user asks for comes to the front.
 */
export type ConnectTarget =
  /** `via` overrides the world's own route for this connection ("direct" or a squatter id): a reconnect keeps the route the session used. */
  | { worldId: string; via?: string; background?: boolean }
  | {
      host: string;
      port: number;
      tls: boolean;
      /** Optional settings of an ad-hoc connection (kept when a quick connect is reconnected). */
      character?: string;
      password?: string;
      name?: string;
      tlsVerify?: string;
      encoding?: string;
      /** "direct" or a squatter id. */
      via?: string;
      background?: boolean;
    };

export interface SearchHit {
  seq: number;
  preview: string;
}

export interface StatusField {
  name: string;
  text: string;
  attrs?: string;
}

import type { ExprNode } from '../components/expr/types';
import type { GplusAPI, GplusEvents } from './gplus';
import type { PanelsMsg, PoppedPanel } from '../../packages/model-view/src/types';
import type { MudletAPI, MudletEvents, MudletPush } from './mudlet';
import type { ScriptErrorsWhere, ScriptingAPI, ScriptLogEntry } from './scripting';
import type {
  Activation as ModelActivation,
  Layout as ModelLayout,
  ModelState,
  Snapshot as ModelSnapshot,
  Update as ModelUpdate,
} from '../model/types';

/** Who may add addon commands: allow, ask or deny ('' follows the default or the global setting). */
export type AddonCommandDecision = '' | 'allow' | 'ask' | 'deny';
/** The three scopes: your own scripts (default allow), packages you installed and packages a game delivered (default ask). */
export type AddonCommandPolicy = Partial<Record<'user' | 'installed' | 'world', AddonCommandDecision>>;

/** A command a world's script or package added (Mudlet's addCommand; waypointmu 16, 4.8). */
export interface AddonCommand {
  id: number;
  name: string;
  /** who added it ('' for your own scripts) */
  package: string;
  icon?: string;
  tooltip?: string;
  menuPath?: string;
  shortcut?: string;
  menu: boolean;
  toolbar: boolean;
  enabled: boolean;
  checked?: boolean;
  pinned?: boolean;
  pulse?: boolean;
}

/** A menu item or toolbar button as the world menus model carries it (waypointmu ui/wm Command). */
export interface MenuCommand {
  id: number;
  /** the package that added it, as shown ('' your own scripts) */
  package?: string;
  name: string;
  icon?: string;
  tooltip?: string;
  menuPath?: string;
  /** a key sequence in Qt's notation ("Ctrl+Shift+M"; Ctrl is Cmd on macOS, Meta the Control key) */
  shortcut?: string;
  menu: boolean;
  toolbar: boolean;
  enabled: boolean;
  checked?: boolean;
  pinned?: boolean;
  pulse?: { color1: string; color2: string; interval: number };
  /** the world it belongs to ('' or absent: app-wide) */
  world?: string;
  /** the world's own top-level menu it is in */
  top?: string;
  separator?: boolean;
}

/** One entry of the menus model: a submenu (children), an item (command) or a separator. */
export interface MenuEntry {
  title: string;
  /** whose it is: "package <name> in world <world>" */
  hover?: string;
  separator?: boolean;
  command?: MenuCommand;
  children?: MenuEntry[];
}

/** The world menus for the world in front (waypointmu docs/design/25 3.6, 5.4). */
export interface MenuModel {
  /** the world in front ('' none) */
  focus: string;
  /** app-wide items: a root with children is a top-level menu, one without goes in Tools */
  app?: MenuEntry[];
  /** Tools > <world>: one submenu per package, "Your scripts" last */
  tools?: MenuEntry;
  /** the world's own top-level menus, between Tools and Window (Help on Windows and Linux) */
  top?: MenuEntry[];
  /** the toolbar: the app-wide buttons, then the world in front's */
  toolbar?: MenuCommand[];
}

/** A screen a world's package offers (internal/engine/screens.go ScreenInfo; waypointmu docs/adr/0006). */
export interface ScreenInfo {
  /** the world that offers it; "" for a client-level extension's screen, which every world of its families has */
  session: string;
  package: string;
  id: string;
  title: string;
  command: string;
  /** game families it is for; none: every game */
  families: string[];
  /** the menu item the package asked for ("" none): the engine adds it to Tools itself */
  menu?: string;
  /** shown as a dialog over the game, not in place of it */
  dialog?: boolean;
}

/** What the busy indicator says: a label ("Loading Typhon packages…") and, when known, item `n` of `count`. */
export interface BusyInfo {
  label: string;
  n?: number;
  count?: number;
}

/** Busy state from the engine (state/busy.ts). `id` names one piece of work from its begin to its end. */
export type BusyEvent =
  | ({ phase: 'begin'; id: string } & BusyInfo)
  | ({ phase: 'update'; id: string } & Partial<BusyInfo>)
  | { phase: 'end'; id: string };

export interface EngineEvents extends MudletEvents, GplusEvents {
  /** Work in progress: it drives the busy indicator. */
  busy: BusyEvent;
  /** The screens packages offer changed. */
  screens: ScreenInfo[];
  /** A package brought its screen to the front. */
  'screen-show': { session: string; package: string; id: string };
  /** A package sent its screen a message. */
  'screen-message': { session: string; package: string; id: string; data: unknown };
  /** A world's addon commands changed: read them again (addonCommands). */
  'addon-commands': { session: string };
  /** The world menus changed, or another world came to the front: the new model. */
  menus: MenuModel;
  'menu-sections': MenuSection[];
  'chrome-commands': ChromeCommandSet[];
  /** The hidden launcher items changed: the new list. */
  'launcher-hidden': string[];
  /** A manifest launcher item was chosen in a native menu: the command it names ("/name args" or an app action id). */
  'launcher-command': { command: string };
  /** The slot entries of one world's window session changed (wpmu.ui.slot): all of them. */
  slots: { session: string; slots: SlotEntry[] };
  /** The latest frame of a surface a canvas item shows (wpmu.ui.target, wpmu.gfx.sketch). */
  surface: SurfaceFrame;
  /** A package or extension asks for a permission: one prompt at a time. */
  'perm-ask': PermQuestion;
  /** A permission question was answered (here or elsewhere): drop its prompt. */
  'perm-answered': { id: number };
  /** The start-up or a script asks a yes/no question (/lib offer, /wpask). */
  'wp-ask': AskQuestion;
  'wp-prompt': PackagePrompt;
  'wp-prompt-answered': { id: number };
  /** A question was answered: drop its dialog. */
  'wp-answered': { id: number };
  /** Start-up has reached its restore step (worlds that connect at start). */
  'boot-restore': Record<string, never>;
  /** Start-up has finished (WPMU_BOOT_DONE); mode is the start mode. */
  'boot-done': { mode: string };
  /** A TLS certificate was refused: ask whether to pin it, connect insecurely, or not connect. */
  'tls-refused': TlsQuestion;
  'sound-mute': { session: string; muted: '' | 'global' | 'world' };
  /** The Go side wrote a diagnostics snapshot: the page adds its own state lines (tabs, audio, mutes). */
  'diag-snapshot': { why: string };
  line: Line;
  /** An announcement from a trigger or hook outside any line (/a11y say, /a11y sound). */
  a11y: { session: string; a11y: A11yNote };
  /** The announcement rules the engine holds (answer to /a11y list -j). */
  'a11y-rules': { rules: A11yRuleInfo[] };
  /** A line of the console (its `session` is empty; the page keeps it under CONSOLE_ID). */
  console: Line;
  session: SessionInfo;
  status: { session: string; fields: StatusField[] };
  /** The game's prompt for a session (an unterminated line, or one a script set with prompt()); empty when cleared. */
  prompt: { session: string; text: string; spans?: Span[] };
  notice: { level: 'info' | 'warn' | 'error'; text: string; session?: string };
  bell: { session: string };
  gmcp: { session: string; package: string; data: unknown };
  quit: Record<string, never>;
  /** A script ran /help: open the help browser on this topic. */
  help: { topic: string };
  /** TinyFugue's %emojitype changed (/emojitype, /set, a startup file) */
  emojitype: { on: boolean };
  /** A script ran /input: insert this text into the input line (it is never sent). */
  input: { text: string };
  /** A script set a session's input line (wpmu.input, Mudlet's printCmdLine): its whole text; select: select all of it. */
  'input-set': { session: string; text: string; select: boolean };
  /** The input line modes packages offer (wpmu.input.modes); command: go back to plain commands now. */
  'input-modes': { session: string; sets: InputModeSet[]; command?: boolean };
  /** A world command or script asks for a window ("worlds", "settings", "layouts", ...; "gfx" shows the graphics layer). */
  dialog: { name: string; args?: string };
  /** wpmu.dialog.form: a script's form dialog to show (components/dialogs/FormDialog.tsx); the window answers with activations on the tree "wpmu-form" */
  form: { id: string; owner: string; world?: string; spec: FormSpec; values: Record<string, unknown> };
  'form-update': { id: string; values?: Record<string, unknown>; errors?: Record<string, string>; fields?: Record<string, Partial<FormField>>; message?: string };
  'form-close': { id: string };
  /** wpmu.theme.register: a package's theme to keep with the player's themes (themes/packageThemes.ts) */
  'package-theme': { theme: { id: string } & Record<string, unknown> };
  /** wpmu.theme.offer: ask the player; client: as the regular theme, else as the theme of session's world. Answered on the tree "wpmu-theme" */
  'theme-offer': { offer: number; owner: string; session: string; client: boolean; themeId: string };
  /** a /widget command about placing or looks, for the window's widget container */
  'widget-command': { world: string; args: string };
  /** a named layout was loaded over a world's: its widget arrangement is to be read again */
  'widget-layout': { session: string };
  'package-layout': { session: string; package: string; differs: boolean; notice?: boolean };

  /** the player's widgets changed: one was defined, deleted, switched, or a game suggests one */
  'widgets-changed': Record<string, never>;
  /** Scene operations of the graphics language (docs/GFX.md). */
  gfx: GfxOp[];
  /** A TinyFugue variable that shapes the output window changed (wrap, wrapsize, wrapspace, wrappunct, visual, more). */
  tfvar: { name: string; value: string };
  /** The key sequences TinyFugue scripts have bound (/bind notation). */
  tfkeys: { seqs: string[] };
  /** The chords script bindings (wpmu.keys) take in a session's tab, after they changed. */
  scriptkeys: { session: string; chords: string[] };
  /** A session was dismissed (by this or another client). */
  'session-removed': { id: string };
  /** A session's world was renamed while open: its id is the new name; the tab, scrollback and state move with it. */
  'session-renamed': { from: string; to: string };
  /** A Lua or JavaScript error went to the Script log (Preferences > Scripting > Errors). */
  'script-log': ScriptLogEntry;
  /** An extension was switched, reloaded or moved to a development folder: reload the list. */
  extensions: { id?: string };
  /** The engine changed the foreground session (e.g. a script ran /fg). */
  foreground: { session: string };
  /** The session's view filter (/limit) changed: drop the buffer and refetch scrollback. */
  reset: { session: string };
  /** An MXP <EXPIRE name>: every link of that group in the session's stored lines is disabled. */
  expire: { session: string; name: string; all?: boolean };
  /** A native menu item was chosen. */
  menu: { action: string };
  /** A squatter's connection state changed. */
  squatter: SquatterConfigState;
  /** A relay's worlds changed (or became (un)available): its group in the World manager shows them. */
  'relay-worlds': RelayBook;
  /** A relay renamed one of its worlds (its tab follows by session; local shortcuts follow too). */
  'relay-world-renamed': { relay: string; from: string; to: string };
  /** A relay session could be linked to the local world it was opened from: ask, never link unasked. */
  'relay-link-offer': RelayLinkOffer;
  /** A relay tab's local world changed (linked, unlinked, relinked): the tab's key may have changed too. */
  'session-local-world': { session: string; localWorldId: string; holder?: string; recordId?: string; tabKey?: string };
  /** A relay's saved record came back (its holder was paired again): the tab follows it. */
  'relay-relinked': { id: string; from: string; name: string };
  /** A relay session's control changed or was announced (desktop client). */
  control: ControlView;
  /** Another client asks for control of a session this window holds: ask the person. */
  'control.request': ControlRequest;
  /** That request no longer matters (control moved). */
  'control.request.closed': { session: string };
  /** The relay lost this session's game (it stopped with the game open); `frame` is its `lost` frame (state/lost.ts). */
  lost: { session: string; frame?: import('../state/lost').LostFrame };
  /** /suspend detached the squatter sessions (true) or Resume re-attached them (false). */
  suspend: { suspended: boolean };
  /** Sessions with unread output after (re)attaching to a squatter. */
  away: { sessions: AwayItem[] };
  /** a relay tab's history changed behind the window's back (the data layer's lines arrived): reload its scrollback */
  history: { session: string };
  /** TinyFugue asks its user (squat_takeover=ask) whether this device may take control. */
  'control-pending': { session: string; axis: 'input' | 'automation'; mode: string; deviceName?: string };
  /** Another device changed TinyFugue's world records: reload the list. */
  'tf-worlds': { squatter: string; oldName?: string; newName?: string };
  /** The list of worlds changed behind the UI's back (e.g. TinyFugue renamed one): reload it. */
  worlds: { reason?: string };
  /** MSDP variables a game sent (changed variables only). */
  msdp: { session: string; vars: Record<string, unknown> };
  /** Snapshot of a session's GMCP/MSDP data (after attach or on request). */
  data: SessionData;
  /** The layouts folder or the list of allowed layouts changed: reload the layout in use. */
  /** The themes folder changed: reload the theme list. */
  'themes-changed': Record<string, never>;
  /** The machine woke from sleep or the network changed: squatter links were retried. */
  system: { reason: 'resume' | 'network' };
  /** Linux: the desktop's settings portal says what colour scheme and contrast the user prefers (and when it changes). */
  'system-look': { dark: boolean; highContrast: boolean; known: boolean };
  /** A native notification was clicked: show that session. */
  'notify-click': { session: string };
  /** Lua variables (squat.var) that were set (or, with null, deleted). */
  vars: { vars: Record<string, unknown> };
  /** The widget trees (every session), replacing the window's copy (waypointmu front/gui). */
  'model.snapshot': ModelSnapshot;
  /** One tree's ordered patches; apply in sequence, or fetch model() when one is missed. */
  'model.update': ModelUpdate;
  /** A world's window-manager arrangement for this window. */
  'model.layout': ModelLayout;
  /** A world's panels after each layout: their state (pending, hidden) and attention flags (docs/design/19). */
  'model.panels': PanelsMsg;
  /** One of a world's panels went into its own window (PanelPopOut). */
  'panel-popped': PoppedPanel;
  /** That window closed: the panel is back in the main window. */
  'panel-docked': PoppedPanel;
  /** The × in a popped-out GMCP+ widget's window: the main window removes the widget. */
  'panel-remove': PoppedPanel;
  /** The app's windows changed (one opened, closed or was renamed): the whole list (winlist.go). */
  windows: WindowEntry[];
  /** A world's window manager played one of its theme's sounds (a name of WMTheme.sounds). */
  sound: { session: string; sound: string };
  /** Speech to text: partial and final text, state changes, errors, handover, and the consent question. */
  speech: SpeechEvent;
}

/** The theme a world is shown in, as published to its packages. */
export interface ClientTheme {
  id: string;
  name: string;
  kind: 'dark' | 'light';
  colors: Record<string, string>;
  /** The 16 colours the game's text is painted with in this world (the standard palette unless the player chose the theme's). */
  ansi: string[];
  /** The theme's own 16 colours (for packages that draw their own chrome with them). */
  themeAnsi?: string[];
  /** 'game' | 'theme' | 'game-readable': the player's Output colours mode. */
  outputColours?: string;
}

/** The themes to choose from: the standard ones and the valid files of the themes folder (`file` set), plus the files
 * that were skipped. */
export interface ThemeSet {
  themes: (import('../themes/schema').Theme & { file?: string })[];
  problems: { file: string; error: string }[];
}

/** Latest GMCP and MSDP values of a session. */
export interface SessionData {
  session: string;
  asOf: number;
  gmcp?: Record<string, unknown>;
  msdp?: Record<string, unknown>;
}

/** A world record held by TinyFugue (never contains the password). */
export interface TFWorld {
  name: string;
  host: string;
  /** A number or a service name. */
  port: string;
  type?: string;
  char?: string;
  passSet: boolean;
  tls?: boolean;
  echo?: boolean;
  charset?: string;
  /** Admins only. */
  mfile?: string;
  temp?: boolean;
}

/** Argument of putTFWorld. password is write-only: empty keeps the stored one. */
export interface TFWorldPut extends Omit<TFWorld, 'passSet'> {
  passSet?: boolean;
  password?: string;
  clearPassword?: boolean;
  setMfile?: boolean;
  /** Also run /saveworld in TinyFugue so the record survives its restart. */
  save?: boolean;
}

/** What uploading a script did: stored on TinyFugue, loaded without an error, and what TinyFugue printed. */
export interface TFScriptResult {
  stored: boolean;
  loaded: boolean;
  out: string[];
}

export interface TFScript {
  name: string;
  size: number;
  /** unix milliseconds */
  mtime: number;
}

export interface TFKeyResult {
  handled: boolean;
  text: string;
  /** a byte offset */
  cursor: number;
}

export interface TFExecResult {
  ok: boolean;
  out: string[];
}

/** Payload of the `squatter` event (engine SquatterInfo). */
export interface SquatterConfigState {
  id: string;
  name: string;
  host: string;
  port: number;
  state: SquatterState;
  problem?: string;
  message?: string;
  sessions: number;
  suspended?: boolean;
}

export type EngineEventName = keyof EngineEvents;

// ---- diagnostics log (docs/DIAGNOSTICS.md)

/** How much the diagnostics log keeps (/set diaglog, Preferences > General > Diagnostics). */
export type DiagLevel = 'off' | 'errors' | 'normal' | 'verbose';
export const DIAG_LEVELS: readonly DiagLevel[] = ['off', 'errors', 'normal', 'verbose'];

export interface DiagInfo {
  mode: 'always' | 'optin' | 'off';
  available: boolean;
  enabled: boolean;
  /** the level now in force */
  level?: DiagLevel;
  /** files older than this many days are deleted */
  maxDays?: number;
  build: string;
  version: string;
  os: string;
  arch: string;
  repoSlug: string;
  contactName: string;
  contactHost: string;
  contactPort: number;
  folder: string;
}
export interface DiagSession {
  id: string;
  current: boolean;
  bytes: number;
  segments: number;
  redactions: number;
}
export interface DiagStatus {
  info: DiagInfo;
  /** sessions are this client's log files, newest first (id = the file name, current = being written); total is the folder, both clients */
  log: {
    enabled: boolean;
    session: string;
    sessions: DiagSession[];
    dropped: number;
    budget: number;
    total?: number;
  };
  redactions: number;
}
export interface DiagZipOptions {
  currentOnly: boolean;
  note: string;
  dest: string;
}
export interface DiagZipResult {
  path: string;
  size: number;
  files: { name: string; bytes: number }[];
  redactions: number;
}

/** One operation of the graphics scene protocol. */
export type GfxOp = { op: string; scene?: string } & Record<string, unknown>;

/** A key of a root in force; only one from repository.json can be removed. */
export interface TrustRoot {
  keyId: string;
  version: number;
  expires?: string;
  reserved: string[];
  from: 'built-in' | 'repository.json' | 'environment' | 'repository';
}

/** The trust list of the root in force. Times are RFC 3339, absent when there is none. */
export interface TrustListStatus {
  present: boolean;
  sequence?: number;
  generated?: string;
  expires?: string;
  /** Nothing runs on a certificate without asking. A missing or unusable list counts. */
  expired: boolean;
  problem?: string;
}

/** Who holds a name; movedFrom is set until the player accepts the change. */
export interface TrustName {
  namespace: string;
  keyId: string;
  movedFrom?: string;
}

export interface TrustRevocation {
  keyId: string;
  reason: string;
  effective: string;
  by: string;
  game?: boolean;
}

/** A root whose list, names and revocations are remembered. */
export interface TrustMemory {
  id: string;
  sequence: number;
  current: boolean;
}

export interface TrustRepository {
  name: string;
  location: string;
  fingerprint?: string;
  trust_code?: boolean;
  unverified?: boolean;
  disabled?: boolean;
}

export interface TrustedGame {
  /** host:port */
  origin: string;
  trusted: boolean;
  originKey?: string;
}

export interface TrustedFile {
  id: string;
  keyId: string;
}

/** A TLS certificate the player accepted for an address. */
export interface TrustedCertificate {
  fingerprint: string;
  host?: string;
  port?: string;
  added: string;
}

/** Everything packages and connections trust (the Package trust window). */
export interface TrustSettings {
  roots: TrustRoot[];
  repository: string;
  list: TrustListStatus;
  names: TrustName[];
  revoked: TrustRevocation[];
  remembered: TrustMemory[];
  repositories: TrustRepository[];
  games: TrustedGame[];
  files: TrustedFile[];
  developer: boolean;
  certificates: TrustedCertificate[];
}

/** Trust settings: for the player at the window only. Nothing here adds trust, except acceptName. */
export interface TrustAPI {
  trustSettings(): Promise<TrustSettings>;
  /** Fetches the trust list and revocations again; warnings say what could not be had. */
  refreshTrust(): Promise<{ settings: TrustSettings; warnings: string[] }>;
  /** Agrees that a moved name now belongs to the key shown. */
  acceptName(namespace: string, keyId: string): Promise<void>;
  /** Drops what is remembered of a root; an older list for it is then no longer refused. */
  forgetRoot(id: string): Promise<void>;
  removeConfiguredRoot(keyId: string): Promise<void>;
  forgetRepository(name: string): Promise<void>;
  forgetGame(origin: string): Promise<void>;
  forgetTrustedFile(id: string): Promise<void>;
  forgetCertificate(host: string, port: string): Promise<void>;
}

export interface EngineAPI extends ScriptingAPI, MudletAPI, GplusAPI, TrustAPI {
  /** a line of the web view's own diagnostics (classified by its prefix) for the diagnostics log */
  clientLog(line: string): Promise<void>;
  /** The console's lines newer than afterSeq (0 = all that are kept): start-up output and whatever scripts print with no world. */
  consoleLines(afterSeq: number): Promise<Line[]>;
  /** Run a line typed into the console (a TinyFugue command, with no world). */
  consoleInput(text: string): Promise<void>;
  /** the build's diagnostics policy and constants (docs/DIAGNOSTICS.md) */
  diagInfo(): Promise<DiagInfo>;
  /** logging state and the sizes of the current and the previous session's logs */
  diagStatus(): Promise<DiagStatus>;
  /** the dialog's on/off switch (persists) */
  diagSetEnabled(on: boolean): Promise<void>;
  /** set and record the level (Preferences > General > Diagnostics) */
  diagSetLevel(level: DiagLevel): Promise<void>;
  /** delete every diagnostics log */
  diagClear(): Promise<void>;
  /** the last n lines of the current session that contain filter */
  diagView(n: number, filter: string): Promise<string[]>;
  /** one line of the page's own timeline (layer ui, web-audio, error, snapshot...; session is the engine's session id or "") */
  diagLog(layer: string, session: string, text: string): Promise<void>;
  /** write a state snapshot now */
  diagSnapshot(): Promise<void>;
  /** the last few error lines (already redacted) for the issue form */
  diagSummary(): Promise<string[]>;
  /** build the redacted zip (Downloads folder, or a Save As dialog); null when the user cancelled the dialog. Nothing is uploaded. */
  diagBuildZip(o: DiagZipOptions, saveAs: boolean): Promise<DiagZipResult | null>;
  /** show a saved zip in Finder / Explorer / the file manager */
  diagReveal(path: string): Promise<void>;
  /** delete a saved diagnostics zip */
  diagDeleteZip(path: string): Promise<void>;
  /** open the project's issue form or issue list in the browser (other addresses are refused) */
  diagOpenUrl(url: string): Promise<void>;
  /** which build is running: git commit ("-dirty" with uncommitted changes) and build time */
  buildInfo(): Promise<{ commit: string; time: string }>;
  /** mute or unmute one session's world (persisted on a saved world, else for this connection) */
  setWorldSoundMuted(session: string, muted: boolean): Promise<void>;
  /** what mutes a session: 'global', 'world' or '' */
  soundMuteState(session: string): Promise<'' | 'global' | 'world'>;
  /** Every open graphics scene as operations (for a window that mounts after a script ran). */
  gfxSnapshot(): Promise<GfxOp[]>;
  /** A pointer event on a graphics object; the script's handler runs. */
  gfxEvent(scene: string, id: string, event: string, x: number, y: number): Promise<void>;
  listWorlds(): Promise<WorldConfig[]>;
  saveWorld(w: WorldConfig): Promise<WorldConfig>;
  deleteWorld(id: string): Promise<void>;
  setWorldPassword(id: string, password: string): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
  /** A world's addon commands (the toolbar strip). */
  /** The screens the worlds' packages offer. */
  screens(): Promise<ScreenInfo[]>;
  /** A screen's HTML, to be framed without this window's origin (screens/frame.ts). */
  screenPage(session: string, pkg: string, id: string): Promise<string>;
  /** The player asks for a screen in a world; false when no package offers it there. */
  openScreen(session: string, id: string, arg: string): Promise<boolean>;
  /** JSON from a screen's frame to the package that offered it. */
  screenMessage(session: string, pkg: string, id: string, data: string): Promise<void>;
  addonCommands(session: string): Promise<AddonCommand[]>;
  /** Runs one (a click on its button). */
  runAddonCommand(session: string, id: number): Promise<void>;
  /** Removes one, whoever added it. */
  removeAddonCommand(session: string, id: number): Promise<boolean>;
  /** The world menus for the world in front (also the "menus" event). */
  menuModel(): Promise<MenuModel>;
  /** Runs a menu item or toolbar button (world '' for an app-wide one). */
  runMenuItem(world: string, id: number): Promise<void>;
  /** Right-click > Remove on one menu item or toolbar button. */
  removeMenuItem(world: string, id: number): Promise<boolean>;
  /** Removes every menu item a package ('' your scripts) added in a world; how many. */
  removePackageMenuItems(world: string, pkg: string): Promise<number>;
  /** Permission questions waiting for an answer (asked again when the window loads). */
  pendingPermissions(): Promise<PermQuestion[]>;
  /** Answers a permission question. */
  answerPermission(id: number, answer: PermAnswer): Promise<void>;
  /**
   * Answers a refused TLS certificate: 'pin' pins the certificate shown, 'insecure' turns checking off for the world.
   * A saved world (worldId) keeps the choice. Resolves to the pinned fingerprint ('' if none).
   */
  trustCertificate(world: string, worldId: string, mode: 'pin' | 'insecure'): Promise<string>;
  /** The certificate pinned for a saved world, or null. */
  worldPin(worldId: string): Promise<WorldPin | null>;
  /** Forgets a saved world's pinned certificate: the next connection pins again (pin mode). */
  forgetWorldPin(worldId: string): Promise<void>;
  /** TinyFugue's world file (WORLDFILE), for the World manager's "Save to" box. */
  worldFile(): Promise<WorldFileInfo>;
  /** The TinyFugue world types the World manager offers, and the one a new world starts with by game type. */
  worldTypes(): Promise<WorldTypes>;
  /**
   * Writes a saved world's line into TinyFugue's world file in /saveworld's format, keeping the rest of the file
   * (oldName: its name before a rename, whose line goes too). No password is written. Resolves to the file's path.
   */
  saveWorldToWorldFile(worldId: string, oldName: string): Promise<string>;
  /** The remembered permission grants. */
  grants(): Promise<GrantInfo[]>;
  /** Removes a remembered grant; the package's next use of it fails (or asks again). */
  revokeGrant(g: GrantInfo): Promise<void>;
  /** Where new worlds open: via "" (this computer) or a relay's id; lastRelay is the relay used last. */
  connectSettings(): Promise<ConnectSettings>;
  /** Chooses where new worlds open (a relay group's "Open new worlds on"). */
  setConnectVia(via: string): Promise<void>;
  listSquatters(): Promise<SquatterConfig[]>;
  pairSquatter(
    host: string,
    port: number,
    name: string,
    pairCode: string,
    /** A relay already paired that this pairs again (a new code, address or name): it keeps its id. */
    replace?: string,
  ): Promise<{ id: string; fingerprint: string }>;
  // ---- a relay's worlds (the World manager's relay groups, waypointmu docs/design/27)
  /** The relay's worlds and groups, and this device's role there. */
  relayWorlds(relay: string): Promise<RelayBook>;
  /** Add (baseRev 0) or change a relay's world: admin devices only. */
  putRelayWorld(relay: string, req: RelayWorldPut): Promise<RelayWorldChange>;
  /** Rename a relay's world (a connected one stays connected): admin devices only. */
  renameRelayWorld(
    relay: string,
    req: { name: string; newName: string; baseRev: number; save?: boolean },
  ): Promise<RelayWorldChange>;
  /** Delete a relay's world (not while it is connected there): admin devices only. */
  deleteRelayWorld(relay: string, req: { name: string; baseRev: number; save?: boolean }): Promise<void>;
  /** Open a relay's world: its session when the relay holds it connected, else the relay connects it. */
  openRelayWorld(relay: string, name: string): Promise<SessionInfo>;
  confirmSquatter(id: string, accept: boolean): Promise<void>;
  removeSquatter(id: string): Promise<void>;
  /** Reconnect a squatter right now (the app also does this by itself unless turned off in Settings). */
  reconnectSquatter(id: string): Promise<void>;
  // ---- TinyFugue squatters (docs/TF-SQUATTER.md in the daemon repository)
  /** Change one control axis of a TinyFugue session; resolves when TinyFugue applied it (may wait for its user). */
  setControl(sessionId: string, axis: 'input' | 'automation', mode: string): Promise<void>;
  /** Apply a preset: viewer (watch), copilot (type too), takeover (type + run triggers), full. */
  controlPreset(sessionId: string, preset: TFPreset): Promise<void>;
  /** Store and apply which side runs triggers for a TinyFugue squatter. */
  setSquatterAutomation(squatterId: string, mode: TFAutomation): Promise<void>;
  listTFWorlds(squatterId: string): Promise<TFWorld[]>;
  putTFWorld(squatterId: string, w: TFWorldPut): Promise<void>;
  deleteTFWorld(squatterId: string, name: string): Promise<void>;
  /** Rename a world record in TinyFugue (also while connected); a world of this app routed through it follows. */
  renameTFWorld(squatterId: string, name: string, newName: string): Promise<void>;
  /** Rename the world behind a TinyFugue connection (its tab) in TinyFugue; the tab and the local world follow. */
  renameTFSession(sessionId: string, newName: string): Promise<void>;
  /**
   * Rename any connection. A saved world is renamed with it, a connection through TinyFugue renames
   * TinyFugue's world record, a quick connect only changes the tab.
   */
  renameSession(sessionId: string, newName: string): Promise<void>;
  /** Open a connection from one of TinyFugue's own world records. */
  connectTFWorld(squatterId: string, name: string): Promise<SessionInfo>;
  /** Run a TinyFugue command (admin devices only). */
  tfExec(squatterId: string, line: string): Promise<TFExecResult>;
  /**
   * Upload a script (a TinyFugue macro file) to TinyFugue, and with `load` activate it. Admin devices
   * only. TinyFugue's squat_scripts decides: off refuses, "safe" runs it sandboxed (no shell, files,
   * new connections or Lua, also when its macros run later), "on" with TinyFugue's own rights.
   * Names are letters, digits, . _ - and end in .tf; the same name replaces the old script.
   */
  putTFScript(squatterId: string, name: string, content: string, load: boolean): Promise<TFScriptResult>;
  listTFScripts(squatterId: string): Promise<TFScript[]>;
  deleteTFScript(squatterId: string, name: string): Promise<void>;
  sendGmcp(sessionId: string, pkg: string, dataJson: string): Promise<void>;
  /** The key sequences TinyFugue scripts have bound. */
  tfKeyBindings(): Promise<string[]>;
  /** The chords script bindings take in the session's tab ("scriptkeys" brings changes). */
  scriptKeys(sessionId: string): Promise<string[]>;
  /** Run the script binding of a chord pressed in the session's tab; false when none took it. */
  scriptKey(sessionId: string, chord: string): Promise<boolean>;
  /** The TinyFugue variables the window follows (wrap, wrapsize, wrapspace, wrappunct, visual, more) that have changed since the engine started, by name: pulled once at mount, then the `tfvar` event keeps them current. */
  tfVars(): Promise<Record<string, string>>;
  /** Run the script binding of one keystroke; text and cursor (a byte offset) are the input line as it is. */
  tfKey(sessionId: string, seq: string, text: string, cursor: number): Promise<TFKeyResult>;
  sendMsdp(sessionId: string, varsJson: string): Promise<void>;
  getSessionData(sessionId: string): Promise<SessionData>;
  /** Retry lost squatter links immediately (wake, window shown, network back); returns how many it is retrying. */
  nudgeSquatters(): Promise<number>;
  /** Set what kind of game a session is ("" or "auto" detects it again). */
  setGameType(sessionId: string, gameType: string): Promise<void>;
  /** The fields client-level extensions add to the world dialog (its Extensions group). */
  /** `world` is the name of the world being edited: a field's options may depend on it. */
  worldFields(world?: string): Promise<WorldField[]>;
  pendingPrompts(): Promise<PackagePrompt[]>;
  /** `ok` false is Cancel. */
  answerPrompt(id: number, ok: boolean, text: string): Promise<void>;
  /** The brand-menu sections extensions own (also the "menu-sections" event) and running an entry. */
  menuSections(): Promise<MenuSection[]>;
  runMenuSection(pkg: string, section: string, item: string): Promise<void>;
  /** The command sets packages registered (wpmu.ui.commands; also the "chrome-commands" event), running one, and telling the engine how the chrome looks (wpmu.ui.chrome.info). Optional: hosts without them have none. */
  chromeCommands?(): Promise<ChromeCommandSet[]>;
  runChromeCommand?(pkg: string, set: string, item: string): Promise<void>;
  setChromeInfo?(info: ChromeInfo): Promise<void>;
  /** The launcher items the player hid (ids "<package>/<section>/<item>"), kept by the engine with the client settings (also the "launcher-hidden" event). Optional: hosts without it keep the list in local storage. */
  launcherHidden?(): Promise<string[]>;
  setLauncherHidden?(ids: string[]): Promise<void>;
  /** Lua variables (squat.var), shared with layouts both ways. */
  luaVars(): Promise<Record<string, unknown>>;
  setLuaVar(name: string, value: unknown): Promise<void>;
  /** The themes: standard, plus `<name>.json` or `<name>/theme.json` from the themes folder. */
  listThemes(): Promise<ThemeSet>;
  /** Save a theme as a file where the player chooses; resolves to the path, or '' when cancelled. */
  exportTheme?(id: string): Promise<string>;
  themesDir(): Promise<string>;
  /** Tell the worlds' packages which theme they are shown in: the All worlds theme, and the tabs whose world has its own. */
  setClientThemes?(def: ClientTheme, bySession: Record<string, ClientTheme>): Promise<void>;
  /** Light (on) or clear (off) the taskbar button / Dock icon: there is new activity and the window is in the background. */
  requestAttention(on: boolean): Promise<void>;
  /** The unread count on the app icon (taskbar overlay on Windows, Dock badge on a Mac); 0 clears it. */
  setBadge(n: number): Promise<void>;
  /** Does the operating system say a screen reader is running? Advisory (other software can set the flag; Linux is less reliable). Absent in the browser build. */
  screenReaderActive?(): Promise<boolean>;
  /** Tell the application the window shows the accessible shell (Accessibility mode) or not, so that the native menu matches. Local only; absent in the browser build. */
  setAccessibleShell?(on: boolean): Promise<void>;
  /** Can this build speak through the system's own announcement call (macOS VoiceOver)? Absent elsewhere and in the browser build. */
  announceNativeAvailable?(): Promise<boolean>;
  /** Speak through the system's announcement call; priority "high", "normal" or "low". Resolves to false when it could not (the caller speaks another way). Local only: the text goes nowhere else. */
  announceNative?(text: string, priority: 'high' | 'normal' | 'low'): Promise<boolean>;
  /** A native desktop notification; `session` is what a click on it should bring to the front. */
  notify(title: string, body: string, session: string): Promise<void>;
  saveTheme(id: string, json: string): Promise<void>;
  deleteTheme(id: string): Promise<void>;
  /** Desktop client: link a local world to a relay's record (holder: the relay's holder id or its id here). One world per record. */
  linkWorld?(localWorldId: string, holder: string, recordId: string): Promise<void>;
  /** Desktop client: clear a world's link; no data moves and the world keeps its route. */
  unlinkWorld?(localWorldId: string): Promise<void>;
  /** Desktop client: open another connection of a saved world through its relay, even when one is live. */
  connectAnother?(worldId: string): Promise<SessionInfo>;
  /** Desktop client: every link with its state. */
  relayLinks?(): Promise<RelayLink[]>;
  /** Desktop client: who controls each relay session (docs/design/38). Absent where there is no relay control. */
  controlStates?(): Promise<ControlView[]>;
  controlState?(session: string): Promise<ControlView>;
  /** Take control of a relay tab's session (/assume); a session another client holds asks that client. */
  controlAssume?(session: string): Promise<ControlOutcome>;
  /** Give control back to the relay (/release). */
  controlRelease?(session: string): Promise<ControlOutcome>;
  controlTake?(session: string, force: boolean): Promise<ControlOutcome>;
  /** May other operators type while this window controls the session? */
  controlObservers?(session: string, on: boolean): Promise<ControlOutcome>;
  /** Answer a `control.request`: accept hands control to the asking client. */
  controlAnswer?(session: string, from: string, accept: boolean): Promise<ControlOutcome>;
  /** Desktop client: the relay history spool's settings (on this computer). */
  relayHistorySettings?(): Promise<SpoolSettings>;
  /** Desktop client: save the settings and apply them at once; turning history off keeps what is kept (clearRelayHistory deletes). */
  setRelayHistorySettings?(s: SpoolSettings): Promise<void>;
  /** Desktop client: forget the kept history of a world (its id, a relay record id, an address or a tab key), or all of it ("all"); resolves to how many tabs it cleared. */
  clearRelayHistory?(world: string): Promise<number>;
  /**
   * Capability flag the host provides: the platform's stored history ('My history', keep/forget,
   * 'Log out and keep files') is offered. Absent or false: none of it is shown and none of the four
   * calls below is made. The desktop leaves it off (it has no platform sign-in; hidden until the cloud
   * services); the web client, which signs in to the platform, sets it true.
   */
  cloudHistory?: boolean;
  /** The games whose history the platform holds for the signed-in account (empty signed out). */
  myHistory?(): Promise<HeldHistory[]>;
  /** Keep (or stop keeping) a game's stored history past its expiry. */
  keepHistory?(session: string, keep: boolean): Promise<void>;
  /** Delete a game's stored history. */
  forgetHistory?(session: string): Promise<void>;
  /** The log-out choice: keep every game's stored history (true: 'Log out and keep files') or delete it (false: 'Log out'); resolves to how many games. Does not sign out. */
  signOutHistory?(keep: boolean): Promise<number>;
  /** Link a session to a saved world (after saving a quick connect as a world). */
  setSessionWorld(sessionId: string, worldId: string): Promise<void>;
  /** /suspend: detach squatter sessions (they keep running) and minimise; returns how many were detached. */
  suspend(): Promise<number>;
  /** Re-attach suspended squatter sessions; what was missed is replayed. */
  resume(): Promise<void>;
  /** Quit the application (File > Quit on Windows and Linux). */
  quit(): Promise<void>;
  /** The application version (About dialog). */
  appVersion(): Promise<string>;
  /** Platform facts for Help > Diagnostics (OS, build, paths). */
  diagnostics(): Promise<DiagReport>;
  /** Tools > Report a Bug: the build, the system and where the zip goes. */
  bugReportInfo(): Promise<BugReportInfo>;
  /** the bug report's optional attachments: the diagnostics log's last day and the DevTools capture */
  bugReportExtras(): Promise<BugReportExtras>;
  /** A PNG of the window as the user sees it, base64 (only when the user asks for a screenshot). */
  captureWindow(): Promise<string>;
  /** Write the confirmed files into the report zip in Downloads; resolves to its path. */
  saveBugReport(files: BugReportFile[], reveal: boolean): Promise<string>;
  /** Ask where to save a text file and write it; resolves to the path, or "" when cancelled. */
  saveTextFile(defaultName: string, text: string): Promise<string>;
  /** Put text on the system clipboard (the web view may refuse its own clipboard). */
  copyText(text: string): Promise<void>;
  connect(target: ConnectTarget): Promise<SessionInfo>;
  /** Open an ended session again as the world it was (a quick connect logs in again with its character). */
  reconnect(sessionId: string): Promise<SessionInfo>;
  /** A click on an MXP or Pueblo link that sends: the text goes to the game as typed, never through TinyFugue. */
  sendLink(sessionId: string, text: string): Promise<void>;
  /** The libraries that are not installed and what downloading them means (asks the registry when one is missing). */
  libraryStatus(): Promise<LibStatus>;
  /** Download and install the missing libraries; one line per library. */
  fetchLibraries(): Promise<string[]>;
  /** "Not now" at the first-run library prompt (shared with wpmu: ~/.wpmu/state.json). */
  declineLibraries(): Promise<void>;
  /** Questions from the start-up or scripts waiting for an answer (asked again when the window loads). */
  pendingQuestions(): Promise<AskQuestion[]>;
  /** Answers a question; closing its dialog is no. */
  answerQuestion(id: number, yes: boolean): Promise<void>;
  /** True once, when start-up has reached its restore step: connect the worlds marked "connect at start". */
  claimAutoConnect(): Promise<boolean>;
  /** The start mode: 'normal', or the modes in use ('safe', 'no-stdlib', 'no-rc', 'no-ext'). */
  bootMode(): Promise<string>;
  /** Starts the client again in safe mode (Help > Restart in Safe Mode) and quits this one. */
  restartSafe(): Promise<void>;
  disconnect(sessionId: string): Promise<void>;
  dismiss(sessionId: string): Promise<void>;
  listSessions(): Promise<SessionInfo[]>;
  foreground(sessionId: string): Promise<void>;
  /** Runs a line that is not wholly the player's own: it cannot raise what code may do. */
  input(sessionId: string, text: string): Promise<void>;
  /** Sends without echo or history (a password at a connect screen), where the engine can. */
  sendSecret?(sessionId: string, text: string): Promise<void>;
  /** A line the player entered in the input box, every character their own (lib/provenance.ts). */
  inputTyped(sessionId: string, text: string): Promise<void>;
  /** The input line modes packages offer in a session's world; absent in hosts without them. */
  inputModes?(sessionId: string): Promise<InputModeSet[]>;
  /** Sends the input box with a mode chosen: the engine puts the prefix in front, as shown. */
  inputModeSend?(sessionId: string, text: string, mode: ModeLine, byPlayer: boolean): Promise<void>;
  /** What the session's input box holds now, so scripts can read it (wpmu.input.get). */
  inputText(sessionId: string, text: string): Promise<void>;
  resize(sessionId: string, cols: number, rows: number): Promise<void>;
  scrollback(sessionId: string, opts: { beforeSeq?: number; limit: number }): Promise<Line[]>;
  /** A picture a game sent, fetched by the engine under the world's policy. Rejects with a short human reason (pictures off, not https, blocked address, too large, not a picture, timed out). */
  fetchImage(world: string, src: string): Promise<Picture>;
  search(
    sessionId: string,
    query: string,
    opts: { regex?: boolean; caseSensitive?: boolean },
  ): Promise<SearchHit[]>;
  ack(sessionId: string, seq: number): Promise<void>;
  /** Remember one input (a multi-line block is one entry). Never stores secret lines or text typed while echo is off. */
  recordHistory(sessionId: string, text: string): Promise<void>;
  /** The session's WORLD history, newest first; rejects with the reason when `regex` is invalid. */
  history(sessionId: string, query: string, opts: HistoryQueryOpts): Promise<HistoryPage>;
  deleteHistory(sessionId: string, id: number): Promise<void>;
  clearHistory(sessionId: string): Promise<void>;
  /** Native file dialog (text/code filters, starts in the last folder). Resolves '' when cancelled. */
  pickFile(title: string): Promise<string>;
  /** The slot entries of a world's window session now (the initial state; the "slots" event carries the changes). Absent in hosts without slots. */
  slots?(session: string): Promise<SlotEntry[]>;
  /** The player's own widgets (widgets/userWidgets.ts). Absent in hosts that do not have them yet. */
  userWidgets?(world: string): Promise<UserWidgets>;
  userWidgetSave?(def: UserWidgetDef, replacing: string): Promise<void>;
  userWidgetDelete?(id: string): Promise<void>;
  /** Drops every change of a widget: the author's defaults again. */
  userWidgetApplyDefaults?(id: string): Promise<void>;
  /** Keeps the player's values when the author's defaults changed. */
  userWidgetKeepMine?(id: string): Promise<void>;
  /** On or off in every world that made no choice of its own (never changes a world's own choice). */
  userWidgetSetDefault?(id: string, on: boolean): Promise<string>;
  userWidgetSwitch?(world: string, id: string, on: boolean, all: boolean): Promise<string>;
  userWidgetImmersive?(world: string, id: string, mode: '' | 'dock' | 'float'): Promise<void>;
  userWidgetNewScript?(id: string, lang: 'js' | 'lua'): Promise<string>;
  userWidgetScriptRead?(path: string): Promise<string>;
  userWidgetScriptSave?(path: string, text: string): Promise<void>;
  pickWidgetScript?(): Promise<string>;
  /** Read a text file the user chose or typed (regular file, <= 5 MiB, no binary). */
  readTextFile(path: string): Promise<FileResult>;
  /** Native folder dialog; resolves '' when cancelled. */
  pickFolder(title: string, start: string): Promise<string>;
  /** Show a folder in the system file manager. */
  openFolder(path: string): Promise<void>;
  // The program updating itself (can('appUpdate'); /update and /restart are the same things typed)
  updateInfo?(): Promise<UpdateInfo>;
  checkForUpdate?(): Promise<UpdateInfo>;
  /** Download, check and put in place the newest release; restartApp then runs it. */
  installUpdate?(): Promise<UpdateInfo>;
  /** The games a restart would end: the ones this program holds itself. */
  restartPlan?(): Promise<string[]>;
  /** Start the program again; refuses while a game would end unless force. */
  restartApp?(force: boolean): Promise<void>;
  setUpdateChannel?(channel: UpdateChannel): Promise<void>;
  setUpdateAuto?(auto: boolean): Promise<void>;
  /** Where TinyFugue files are right now (for Settings > Scripts). */
  scriptFolders(): Promise<ScriptFolders>;
  /** The widget trees and window layouts as the engine has them now (a window that (re)loads). */
  model(): Promise<ModelState>;
  /** A click (or Enter, Space) on a widget of a tree, or a change of an input widget. */
  activate(sessionId: string, a: ModelActivation): Promise<void>;
  // ---- emoji and speech to text (docs/design/18)
  /** The engine's emoji table (gemoji): emoji \t category \t shortcodes \t tags \t "1" for a skin tone \t description. */
  emojiTable(): Promise<string>;
  /** A layout move on a world's panel (docs/design/19): dock (arg edge), float, tab (arg the other window), untab, hide, show, reset, depth, cycle. */
  panelPlace(session: string, window: string, op: string, arg: string): Promise<void>;
  /**
   * A mouse drag done by the engine's window manager (wm.BeginDrag): zone title (move a float),
   * an edge or corner (resize it) or divider (a dock's depth); dx, dy in cells. Rejects when the
   * manager refuses or has no such panel here; the window then places it itself (panelPlace).
   */
  /** The player's arrangement of a world's widgets (snap regions, tabs, floats), "" when none; kept in the world's layout profile. */
  widgetLayout?(session: string): Promise<string>;
  setWidgetLayout?(session: string, data: string): Promise<void>;
  panelDrag(session: string, window: string, zone: string, dx: number, dy: number): Promise<void>;
  /** Shows a package's pending panels in a world; always: its panels are placed from now on (the world's uiPlaceAllow). */
  acceptPanels(session: string, owner: string, always: boolean): Promise<void>;
  /** Pops one of a world's panels out into its own window (panelwin.go). */
  panelPopOut(session: string, window: string, title: string): Promise<void>;
  /** The panels out in their own windows. */
  panelsPopped(): Promise<PoppedPanel[]>;
  /** Every open window of the app (the main window, help, Developer Tools, popped-out panels), in opening order. */
  windowList(): Promise<WindowEntry[]>;
  /** Brings one of them to the front (the Window menu). */
  raiseWindow(id: string): Promise<void>;
  /** Brings the next (dir 1) or previous (dir -1) window of the list to the front (Ctrl-`). */
  cycleWindow(dir: number): Promise<void>;
  /** The hint strip's mode and category switches, kept in state.json (docs/design/19 §8.5). */
  hintSettings(): Promise<HintSettings>;
  setHintSettings(hs: HintSettings): Promise<void>;
  /** The shortcode popup's list, ranked by the engine's emoji.Suggest (the same as wpmu). */
  emojiSuggest(prefix: string, recent: string[], max: number): Promise<{ char: string; code: string }[]>;
  /** Whether speech to text is available, and its state. */
  speechInfo(): Promise<SpeechStatus>;
  /** Starts listening for a session (the user's own capture). */
  speechStart(sessionId: string, route: SpeechRoute, mode: 'ptt' | 'continuous'): Promise<void>;
  /** Stops listening and keeps the pending phrase. */
  speechStop(sessionId: string): Promise<void>;
  /** Stops listening and drops the pending phrase. */
  speechCancel(sessionId: string): Promise<void>;
  /** The answer to the one-time consent question. */
  speechConsent(allow: boolean): Promise<void>;
  on<E extends EngineEventName>(event: E, cb: (payload: EngineEvents[E]) => void): () => void;
}

/** BugReportInfo (bugreport.go): the build, the system and where Tools > Report a Bug writes its zip. */
export interface BugReportInfo {
  repo: string;
  version: string;
  commit: string;
  os: string;
  arch: string;
  /** a window screenshot is possible on this system (macOS, Windows) */
  canCapture: boolean;
  folder: string;
  /** the private route for a report that should not be public */
  contactName: string;
  contactHost: string;
  contactPort: number;
}

/** BugReportExtras (bugreport.go): the optional attachments as they would go in. */
export interface BugReportExtras {
  /** diaglog.txt: the last day of the diagnostics log ("" when there is none; diagLogNo says why) */
  diagLog: string;
  diagLogNo: string;
  /** the DevTools capture (.wpcap.zst) as base64 ("" when there is none; captureNo says why) */
  capture: string;
  /** its frames as text, for the review step */
  captureList: string;
  captureFrames: number;
  captureNo: string;
  /** DevTools was recording (the capture is ticked by default only then) */
  recording: boolean;
  captureRedacts: number;
}

/** One file of a bug report zip: text, or a PNG or the DevTools capture as base64. The Go side accepts only these names. */
export interface BugReportFile {
  name: 'report.txt' | 'diagnostics.txt' | 'diaglog.txt' | 'devtools-capture.wpcap.zst' | 'screenshot.png';
  text?: string;
  base64?: string;
}

/** internal/diag.Report (Go). */
export interface DiagReport {
  app: {
    version: string;
    commit: string;
    buildDate: string;
    buildType: string;
    engineVersion: string;
    swpVersion: number;
  };
  platform: {
    os: string;
    osName: string;
    osVersion: string;
    arch: string;
    goVersion: string;
    locale: string;
    timezone: string;
    numCPU: number;
    notes: string[] | null;
  };
  webview: { engine: string; version: string; note: string };
  paths: { config: string; data: string; logs: string };
}

export const DEFAULT_FONT = 'DejaVu Sans Mono, Menlo, Consolas, monospace';
/** The default before the client shipped its own font; a saved copy of it means "the default". */
export const OLD_DEFAULT_FONT = 'JetBrains Mono, SF Mono, Menlo, Consolas, monospace';

export const DEFAULT_SETTINGS: Settings = {
  theme: 'waypointmu',
  fontFamily: DEFAULT_FONT,
  fontSize: 14,
  scrollbackLines: 20000,
  wrapSize: 80,
  timestamps: false,
  boldAsBright: true,
  outputColours: 'game',
  minContrast: 0,
  linkify: true,
  notifications: false,
  taskbarFlash: true,
  promptInInput: true,
  iconBadge: true,
  screenReader: false,
  tellScreenReader: 'auto',
  pauseOnScroll: true,
  defaultEncoding: 'auto',
  compressRelay: true,
  truecolor: true,
  inputHeight: 0,
  editorHeight: 240,
  softcodeJoin: true,
  stripBlankLines: true,
  sendLineDelayMs: 0,
  historyMax: 20000,
  warnUnbalanced: true,
  autoReconnectSquatters: true,
  relayCompression: false,
  clientLabel: '',
  showGagged: false,
  localEcho: false,
  tfHideQueries: true,
  soundVolume: 70,
  soundMuted: false,
  scriptErrors: 'output',
  scriptStackTraces: true,
  emoji: true,
  emojiType: true,
  speechRoute: 'input',
  speechKey: 'F8',
  speechLanguage: '',
  speechConsent: false,
};

export type { PanelView, PanelsMsg, PoppedPanel } from '../../packages/model-view/src/types';

/** One of the app's windows (winlist.go WindowEntry). */
export interface WindowEntry {
  /** "main", "help", "devtools", "panel:<world>/<panel>" */
  id: string;
  kind: 'main' | 'help' | 'devtools' | 'panel' | string;
  title: string;
  pid: number;
}

export interface HintSettings {
  mode: 'auto' | 'on' | 'off';
  /** false: the category is off */
  categories: Record<string, boolean>;
}

/** A world's placement policy for game panels (ui_place). */
export type UIPlace = 'allow' | 'ask' | 'deny';

/** A line of text a package asks the player for (wpmu.dialog.prompt; Wails event `wp-prompt`). */
export interface PackagePrompt {
  id: number;
  world: string;
  package: string;
  title: string;
  label: string;
  value: string;
}

export type UpdateChannel = 'stable' | 'prerelease';

/** Where the program's own updates stand (engine.UpdateInfo). */
export interface UpdateInfo {
  /** This build can replace itself; note says why not, or what went wrong last. */
  supported: boolean;
  note?: string;
  version: string;
  channel: UpdateChannel;
  /** Looks for an update by itself once a day. */
  auto: boolean;
  /** The newest release found for the channel. */
  latest?: string;
  available: boolean;
  /** Unix seconds of the last look. */
  checked?: number;
  /** A version downloaded and checked and in place: a restart runs it. */
  staged?: string;
  busy?: 'checking' | 'downloading' | '';
}

import type { FormField, FormSpec } from '../components/dialogs/FormDialog';
