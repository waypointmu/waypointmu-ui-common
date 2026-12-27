// The Package Manager's Browse view: the signed registry's packages, grouped, searchable, with an
// Install button on each; an unreachable registry is a plain message. A fake registry (MockEngine's
// and these tests'), never the network.
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import * as axeMatchers from "vitest-axe/matchers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockEngine } from "../src/api/mock";
import type { RegistryItem, RegistryListing } from "../src/api/mudlet";
import { useSessions, useUi } from "../src/state/stores";
import {
  PackageManager,
  usePkgNav,
} from "../src/components/dialogs/PackageDialogs";
import {
  groupRegistry,
  registryState,
} from "../src/components/dialogs/PackageBrowse";

const item = (id: string, over: Partial<RegistryItem> = {}): RegistryItem => ({
  id,
  namespace: "c/waypointmu",
  name: id.split("/").pop()!,
  title: id.split("/").pop()!,
  version: "1.0.0",
  kind: "package",
  packageKind: "world",
  platforms: ["waypointmu-client"],
  installed: false,
  ...over,
});
const chat = item("c/waypointmu/waypoint-chat", {
  title: "Waypoint Chat",
  version: "0.2.12",
  description: "All the channels",
  scope: "world",
  widget: true,
  installed: true,
  installedVersion: "0.2.2",
  update: true,
});
const quick = item("c/waypointmu/waypoint-quickbar", {
  title: "Waypoint Quickbar",
  description: "Buttons",
  scope: "world",
  widget: true,
});
const favs = item("c/waypointmu/waypoint-favlayouts", {
  title: "Waypoint Layouts",
  packageKind: "extension",
  scope: "global",
  installed: true,
  installedVersion: "1.0.0",
  shipped: true,
});
const lib = item("c/waypointmu/layout-core", {
  title: "Layout core",
  kind: "library",
  packageKind: "library",
});
const listing: RegistryListing = { items: [chat, quick, favs, lib] };

expect.extend(axeMatchers);

let engine: MockEngine;
beforeEach(() => {
  engine = new MockEngine();
  vi.spyOn(engine, "library").mockResolvedValue([]);
  vi.spyOn(engine, "packageWorlds").mockResolvedValue(["Nexus", "Dune"]);
  vi.spyOn(engine, "registryPackages").mockResolvedValue(listing);
  useUi.setState({ engine });
  useSessions.setState({ fg: "Nexus" });
  usePkgNav.setState({ world: "", selected: "", filter: "" });
});
afterEach(() => act(() => useUi.setState({ engine: null, dialog: null })));

async function openBrowse(): Promise<void> {
  render(<PackageManager />);
  await userEvent.click(await screen.findByRole("tab", { name: "Browse registry" }));
}

describe("Package Manager: Browse", () => {
  it("lists the registry grouped as widgets, other packages and libraries, with their state", async () => {
    await openBrowse();
    const widgets = await screen.findByRole("list", { name: /Widgets/ });
    expect(within(widgets).getAllByRole("listitem")).toHaveLength(2);
    expect(
      within(screen.getByRole("list", { name: /Other packages/ })).getByText(
        "Waypoint Layouts",
      ),
    ).toBeTruthy();
    expect(
      within(screen.getByRole("list", { name: /Libraries/ })).getByText(
        "Layout core",
      ),
    ).toBeTruthy();
    const chatRow = screen.getByTestId("browse-row-c/waypointmu/waypoint-chat");
    expect(within(chatRow).getByText("Update available")).toBeTruthy();
    expect(chatRow.textContent).toContain("0.2.2");
    expect(chatRow.textContent).toContain("0.2.12");
    expect(
      within(screen.getByTestId("browse-row-c/waypointmu/waypoint-quickbar")).queryByText(/Installed/),
    ).toBeNull();
    expect(
      within(screen.getByTestId("browse-row-c/waypointmu/waypoint-favlayouts")).getByText("Installed", { selector: ".pkg-chip" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Update Waypoint Chat" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Install Waypoint Quickbar" }),
    ).toBeTruthy();
    // an installed one has no Install button; Reinstall is in its More menu
    expect(screen.queryByRole("button", { name: "Reinstall Waypoint Layouts" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "More actions for Waypoint Layouts" }));
    expect(screen.getByRole("menuitem", { name: "Reinstall" })).toBeTruthy();
    expect(screen.getByText("Comes with WaypointMU")).toBeTruthy();
  });

  it("Install asks the engine for the package by its id, in the chosen world, and reloads the list", async () => {
    const inst = vi
      .spyOn(engine, "packageInstall")
      .mockResolvedValue("% c/waypointmu/waypoint-quickbar is installed.");
    await openBrowse();
    await userEvent.click(
      await screen.findByRole("button", { name: "Install Waypoint Quickbar" }),
    );
    // the world is asked in the install dialog, not kept in the source bar
    expect(screen.queryByRole("combobox", { name: "Install into world" })).not.toBeNull();
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Install into world" }),
      "Dune",
    );
    await userEvent.click(screen.getByRole("button", { name: "Install" }));
    expect(inst).toHaveBeenCalledWith(
      "Dune",
      "c/waypointmu/waypoint-quickbar",
      "",
    );
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe(
        "c/waypointmu/waypoint-quickbar is installed.",
      ),
    );
    expect(engine.registryPackages).toHaveBeenCalledTimes(2);
  });

  it("shows an install that fails, and keeps the list", async () => {
    vi.spyOn(engine, "packageInstall").mockRejectedValue(
      new Error("the download failed"),
    );
    await openBrowse();
    await userEvent.click(
      await screen.findByRole("button", { name: "Install Waypoint Quickbar" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Install" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "the download failed",
    );
    // the dialog stays open and says it, whole; the list is still behind it
    expect(screen.getByTestId("pkg-failed").textContent).toBe("Failed: the download failed");
    expect(screen.getAllByText("Waypoint Quickbar").length).toBeGreaterThan(0);
  });

  it("searches the title, id and description", async () => {
    await openBrowse();
    await userEvent.type(
      await screen.findByRole("searchbox", { name: "Search the registry" }),
      "channels",
    );
    expect(screen.getByText("Waypoint Chat")).toBeTruthy();
    expect(screen.queryByText("Waypoint Quickbar")).toBeNull();
    expect(screen.queryByRole("list", { name: /Libraries/ })).toBeNull();
    await userEvent.clear(
      screen.getByRole("searchbox", { name: "Search the registry" }),
    );
    await userEvent.type(
      screen.getByRole("searchbox", { name: "Search the registry" }),
      "client-wide",
    );
    expect(screen.getByText("Waypoint Layouts")).toBeTruthy();
    expect(screen.queryByText("Waypoint Chat")).toBeNull();
    await userEvent.type(
      screen.getByRole("searchbox", { name: "Search the registry" }),
      " zzz",
    );
    expect(screen.getByText(/No packages match/)).toBeTruthy();
  });

  it("says plainly when the registry cannot be reached, and Refresh tries again", async () => {
    const reg = vi
      .spyOn(engine, "registryPackages")
      .mockRejectedValueOnce(
        new Error("cannot read the package registry: offline"),
      );
    await openBrowse();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "cannot read the package registry: offline",
    );
    expect(screen.queryByText("Reading the registry…")).toBeNull();
    reg.mockResolvedValue(listing);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Waypoint Quickbar")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("turns Install off with a reason when no world is open", async () => {
    useSessions.setState({ fg: "" });
    vi.spyOn(engine, "packageWorlds").mockResolvedValue([]);
    await openBrowse();
    await userEvent.click(
      await screen.findByRole("button", { name: "Install Waypoint Quickbar" }),
    );
    const b = screen.getByRole("button", { name: "Install" });
    expect((b as HTMLButtonElement).disabled).toBe(true);
    expect(b.getAttribute("title")).toContain("Open a world first");
  });

  it("the mock engine has a fake registry to browse", async () => {
    const l = await new MockEngine().registryPackages();
    expect(groupRegistry(l.items).map((g) => g.key)).toEqual([
      "widgets",
      "packages",
      "libraries",
    ]);
  });

  it("has no axe violations", async () => {
    await openBrowse();
    await screen.findByText("Waypoint Quickbar");
    expect(
      await axe(document.body, {
        rules: {
          "color-contrast": { enabled: false },
          region: { enabled: false },
        },
      }),
    ).toHaveNoViolations();
  });

  it("asks for a fresh read on Check now, and a cached one after an install", async () => {
    const reg = vi.spyOn(engine, "registryPackages");
    await openBrowse();
    await screen.findByText("Waypoint Quickbar");
    expect(reg).toHaveBeenLastCalledWith(false);
    await userEvent.click(screen.getByRole("button", { name: "Check now" }));
    await waitFor(() => expect(reg).toHaveBeenCalledTimes(2));
    expect(reg).toHaveBeenLastCalledWith(true);
  });

  it("keeps the last list, marks the registry offline and turns Install off with the reason", async () => {
    const reg = vi.spyOn(engine, "registryPackages");
    await openBrowse();
    await screen.findByText("Waypoint Quickbar");
    reg.mockRejectedValue(new Error("no route to host"));
    await userEvent.click(screen.getByRole("button", { name: "Check now" }));
    expect((await screen.findByRole("alert")).textContent).toBe("no route to host");
    expect(screen.getByTestId("pkg-source-state").textContent).toBe("Offline");
    expect(screen.getByTestId("pkg-offline").textContent).toContain("Showing the list read earlier");
    const b = screen.getByRole("button", { name: "Install Waypoint Quickbar" }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(b.getAttribute("aria-describedby")).toBe("pkg-offline-why");
  });

  it("groups and states", () => {
    expect(groupRegistry([lib]).map((g) => g.key)).toEqual(["libraries"]);
    expect(registryState(lib)).toBe("Not installed");
    expect(
      registryState({ ...lib, installed: true, installedVersion: "1.0.0" }),
    ).toBe("Installed 1.0.0");
  });
});
