import { usePkgNav } from "./components/dialogs/PackageDialogs";
import { useUi } from "./state/stores";

const ids = [
  "worlds",
  "quick",
  "settings",
  "help",
  "history",
  "about",
  "libraries",
  "gplus",
  "packages",
  "package-settings",
  "mudletrepo",
  "diagnostics",
  "bugreport",
  "scriptlog",
] as const;

/**
 * The engine's "dialog" event: a world command or script asks for one of the window's dialogs by name.
 * "package-settings" with args opens that package's settings dialog (wpmu.pkg.settings.open); the remote
 * control's open_dialog names it "package-settings://<id>".
 */
export function handleDialogEvent(p: { name: string; args?: string }): void {
  // Preferences deep links: "prefs://security/granted", "prefs:security", "settings:security"
  const link = /^(?:prefs:(?:\/\/)?|settings:)(.+)$/.exec(p.name);
  if (link) return useUi.getState().openPrefs(link[1]);
  // /addworld with no arguments: the World manager on a new world
  if (p.name === "worlds-add") return useUi.getState().openAddWorld();
  // relays are groups in the World manager (waypointmu docs/design/27)
  if (p.name === "squatters" || p.name === "relays")
    return useUi.getState().openRelays();
  // a package's settings dialog, and its page in the Package Manager
  const ps = /^package-settings:\/\/(.+)$/.exec(p.name);
  if (ps) return usePkgNav.getState().openSettings(ps[1]);
  if (p.name === "package-settings" && p.args)
    return usePkgNav.getState().openSettings(p.args);
  if (p.name === "packages" && p.args)
    return usePkgNav.getState().open("", p.args);
  const id = ids.find((x) => x === p.name);
  if (id && id !== "package-settings") useUi.getState().openDialog(id);
}
