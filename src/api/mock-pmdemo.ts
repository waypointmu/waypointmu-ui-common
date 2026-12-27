// The Package Manager demo data for the browser mock: the signed registry's 17 items with their real titles, versions
// and dependencies (from each package's mudpackage.json in waypointmu-libs), and the installed state each ?pmdemo=
// switch shows. Mock only: nothing here reaches a real engine.
import type { PkgPermission, PkgRequire, RegistryItem } from './mudlet';

export type PmDemoMode = 'full' | 'offline' | 'empty' | 'updates' | 'problems';

/** The switch in the page's query (?pmdemo=1 or full, offline, empty, updates, problems); null: no demo. */
export function pmdemoMode(search: string): PmDemoMode | null {
  const v = new URLSearchParams(search).get('pmdemo');
  if (v === null) return null;
  return v === 'offline' || v === 'empty' || v === 'updates' || v === 'problems' ? v : 'full';
}

export const DEMO_WORLD = 'Hogwarts_MUSH';
const NS = 'c/waypointmu';
const lc = (id: string, range = '^0.1.0'): PkgRequire => ({ id: `${NS}/${id}`, range, kind: 'library' });
const LC = lc('layout-core', '^0.1.4');
const AK = lc('waypoint-art-kit');
const CB = lc('waypoint-contrib');

const signer = { keyId: 'wpmu-reg-2026', name: 'WaypointMU registry', certified: true };

interface Spec {
  name: string;
  title: string;
  version: string;
  kind: 'library' | 'package';
  packageKind: string;
  description: string;
  widget?: boolean;
  scope?: string;
  requires?: PkgRequire[];
  permissions?: PkgPermission[];
  changelog?: string;
  publishedAt?: string;
  certified?: boolean;
  shipped?: boolean;
}

const SPECS: Spec[] = [
  { name: 'waypoint-chat', title: 'Waypoint Chat', version: '0.2.14', kind: 'package', packageKind: 'world', widget: true, scope: 'world', requires: [LC, AK], description: "The game's channels in one window: a tab for each, unread counts, mute, pop-out windows and history.", publishedAt: '2026-12-18', changelog: 'Pop-out chat windows remember where you left them.\nMuting a channel keeps its unread count off the tab.\nFixes a blank tab when a game renames a channel.', permissions: [{ name: 'lines', reason: 'To keep a channel you chose to hide out of the main text' }, { name: 'send', reason: "To send what you type in the chat box, with the channel's own command" }] },
  { name: 'waypoint-quickbar', title: 'Quick Actions Bar', version: '0.1.5', kind: 'package', packageKind: 'world', widget: true, scope: 'world', requires: [LC, CB, AK], description: 'One bar above the input line: common commands, a compass, the room\'s exits and sections other packages add.', publishedAt: '2026-12-10', changelog: 'A compass with arrows for the room\'s directions.\nThe overflow menu keeps the bar to one line.', permissions: [{ name: 'send', reason: "To send Look, Inventory, Who, a direction or an exit's name when you click its button" }, { name: 'waypointmu-engine/ui:bar', reason: 'To draw the quick actions bar above the input line' }] },
  { name: 'waypoint-room', title: 'Waypoint Room', version: '0.1.8', kind: 'package', packageKind: 'world', widget: true, scope: 'world', requires: [LC, CB, AK], description: 'An exits bar above the input line and a window with the room, who is here and your inventory.', publishedAt: '2026-12-12', changelog: 'The inventory list groups what you carry by kind.', permissions: [{ name: 'send', reason: 'To walk through an exit or look at an item when you click it' }, { name: 'waypointmu-engine/ui:bar', reason: "To put the room's exits as buttons above the input line" }] },
  { name: 'waypoint-mapper', title: 'Waypoint Mapper', version: '0.2.2', kind: 'package', packageKind: 'world', widget: true, scope: 'world', requires: [LC, AK], description: 'An automap for any game that sends room data: four views, click-to-walk, speedwalks and notes.', publishedAt: '2026-11-30', changelog: 'Mudlet map import keeps room colours.', permissions: [{ name: 'send', reason: 'walk you to a room you click and run typed speedwalks' }, { name: 'input', reason: 'the /mapper commands, and seeing the direction you type so games without room numbers can be mapped' }] },
  { name: 'waypoint-vitals', title: 'Waypoint Vitals', version: '0.1.2', kind: 'package', packageKind: 'world', widget: true, scope: 'world', requires: [LC, AK], description: 'Health, mana and moves, your target and your group, drawn from the GMCP an ordinary game sends.', publishedAt: '2026-11-22', changelog: 'The group list shows each member\'s health bar.' },
  { name: 'waypoint-favlayouts', title: 'Waypoint Layouts', version: '0.4.3', kind: 'package', packageKind: 'extension', scope: 'global', description: 'Keep named window layouts for one world, for every world or for an exact game.', publishedAt: '2026-12-02', changelog: 'A layout to use whenever a world connects.', permissions: [{ name: 'waypointmu-engine/ui:arrangement', reason: "Save how a world's windows and widgets are arranged, and put them back" }, { name: 'waypointmu-engine/ui:client', reason: 'Show your recent layouts in the WaypointMU menu, the Window menu and Quick access' }] },
  { name: 'object-editor', title: 'MUSH Object Editor', version: '1.2.1', kind: 'package', packageKind: 'extension', scope: 'global', description: "Edit a MUSH's objects and attributes as files: attribute list, code editor, flags, locks.", publishedAt: '2026-12-05', changelog: 'Raw examine opens in its own tab.', permissions: [{ name: 'send', reason: 'Read and change the objects you open, with quiet commands in the world you are editing' }, { name: 'lines', reason: "Read the game's replies to those commands" }] },
  { name: 'object-editor-client', title: 'MUSH Object Editor (client)', version: '1.2.1', kind: 'package', packageKind: 'extension', scope: 'global', description: 'The editor window for the MUSH Object Editor, installed apart for clients that only edit.', publishedAt: '2026-12-05' },
  { name: 'layout-core', title: 'Layout core', version: '0.1.4', kind: 'library', packageKind: 'library', description: 'What the default map, widget, chat and layout packages share: one model of the game\'s GMCP and MSDP messages.', publishedAt: '2026-12-16', changelog: 'The per-world state store is keyed by role.\nThe GMCP+ yield helper no longer waits a frame.' },
  { name: 'waypoint-art-kit', title: 'Waypoint Art Kit', version: '0.1.0', kind: 'library', packageKind: 'library', description: 'Icons and terminal art the widgets draw with.', publishedAt: '2026-11-15' },
  { name: 'waypoint-contrib', title: 'Waypoint Contrib', version: '0.1.1', kind: 'library', packageKind: 'library', description: "Lets packages add sections to another package's surface, over the world's event bus.", publishedAt: '2026-11-20' },
  { name: 'tf-lib', title: 'TinyFugue library', version: '5.0.8', kind: 'library', packageKind: 'library', description: 'The standard TinyFugue macro library, for worlds that use TinyFugue scripts.', shipped: true },
  { name: 'cairn-tf', title: 'Cairn for TinyFugue', version: '0.1.3', kind: 'library', packageKind: 'library', description: 'The Cairn data store for TinyFugue scripts.', publishedAt: '2026-10-28' },
  { name: 'cairn-js', title: 'Cairn for JavaScript', version: '0.2.0', kind: 'library', packageKind: 'library', description: 'The Cairn data store for JavaScript packages.', publishedAt: '2026-11-02', certified: false },
  { name: 'cairn-lua', title: 'Cairn for Lua', version: '0.2.0', kind: 'library', packageKind: 'library', description: 'The Cairn data store for Lua packages.', publishedAt: '2026-11-02' },
  { name: 'mudlet-lua', title: 'Mudlet Lua compatibility', version: '0.1.0', kind: 'library', packageKind: 'library', description: "Mudlet's Lua functions for packages written for Mudlet.", publishedAt: '2026-09-30' },
  { name: 'help', title: 'WaypointMU Help', version: '0.2.0', kind: 'library', packageKind: 'doc', description: "WaypointMU's help pages, searchable from the Help menu.", shipped: true },
];

/** The registry as the engine would list it, before it is matched with what is installed. */
export const CATALOG: RegistryItem[] = SPECS.map((s) => ({
  id: `${NS}/${s.name}`,
  namespace: NS,
  name: s.name,
  title: s.title,
  version: s.version,
  description: s.description,
  kind: s.kind,
  packageKind: s.packageKind,
  scope: s.scope,
  platforms: ['waypointmu-client'],
  widget: s.widget,
  shipped: s.shipped,
  installed: false,
  requires: s.requires,
  permissions: s.permissions,
  changelog: s.changelog,
  publishedAt: s.publishedAt ? `${s.publishedAt}T09:00:00Z` : undefined,
  signer: s.certified === false ? { keyId: 'community-7f3a', name: 'A community author', certified: false } : s.kind === 'library' && s.name === 'help' ? undefined : signer,
}));

/** One installed package in a demo state. */
export interface Seed {
  name: string;
  version: string;
  /** switched off */
  off?: boolean;
  /** failed, with the message */
  broken?: string;
  pinned?: boolean;
  /** runs as a widget that is on (a default-on widget): the engine records no activation for it, as in the real app */
  viaWidget?: boolean;
}

const BASE: Seed[] = [
  { name: 'layout-core', version: '0.1.3' },
  { name: 'waypoint-art-kit', version: '0.1.0' },
  { name: 'waypoint-contrib', version: '0.1.1' },
  { name: 'tf-lib', version: '5.0.8' },
  { name: 'waypoint-chat', version: '0.2.2', viaWidget: true },
  { name: 'waypoint-quickbar', version: '0.1.5', viaWidget: true },
  { name: 'waypoint-vitals', version: '0.1.2', off: true },
  { name: 'waypoint-mapper', version: '0.2.2', broken: 'Failed to start: it needs layout-core 0.1.4 or newer, and 0.1.3 is installed.' },
  { name: 'waypoint-favlayouts', version: '0.4.3', pinned: true },
];

/** What is installed in each demo state. */
export function seedsFor(mode: PmDemoMode): Seed[] {
  switch (mode) {
    case 'empty':
      return [];
    case 'updates':
      return [
        { name: 'layout-core', version: '0.1.3' },
        { name: 'waypoint-art-kit', version: '0.0.9' },
        { name: 'waypoint-contrib', version: '0.1.1' },
        { name: 'waypoint-chat', version: '0.2.2' },
        { name: 'waypoint-quickbar', version: '0.1.3' },
        { name: 'waypoint-room', version: '0.1.6' },
        { name: 'waypoint-favlayouts', version: '0.4.3' },
      ];
    case 'problems':
      return BASE.map((s) => (s.name === 'waypoint-chat' ? { ...s, broken: 'Failed to start: its window script threw an error (waypoint-chat/ui/tabs.js:41).' } : s));
    default:
      return BASE;
  }
}

/** A registry item the mock refuses to install, with the reason (to show a failed run). */
export const FAILS: Record<string, string> = {
  'object-editor-client': 'Could not download MUSH Object Editor (client) 1.2.1: the connection was reset.',
};

/** The widgets the demo has on in its world (the packages above that run as widgets). */
export const DEMO_WIDGET_PACKAGES = ['waypoint-chat', 'waypoint-quickbar'].map((n) => `${NS}/${n}`);
