import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ControlView, EngineAPI, SessionInfo } from "../src/api/types";
import { ControlRequestPrompt } from "../src/components/session/ControlRequestPrompt";
import { StatusBar } from "../src/components/statusbar/StatusBar";
import { TabMenu } from "../src/components/tabs/TabMenu";
import { tabName } from "../src/a11y/AccessibleTabs";
import { useAnnouncements } from "../src/a11y/announce";
import { useA11y } from "../src/a11y/store";
import {
  applyControl,
  applyControlRequest,
  controlActions,
  controlBadge,
  controlSegment,
  controlSpeech,
  resetControl,
  runControl,
  shownControl,
  useControl,
} from "../src/state/control";
import { resetStores, useSessions, useUi } from "../src/state/stores";

afterEach(() => {
  cleanup();
  resetStores();
  resetControl();
});

const view = (o: Partial<ControlView> = {}): ControlView => ({
  session: "@sq/9",
  supported: true,
  who: "relay",
  level: "operator",
  lease: "none",
  leaseMs: 45000,
  canTake: true,
  canRelease: false,
  canType: true,
  observersType: true,
  seq: 1,
  text: "",
  say: "Home controls this session: its scripts run there.",
  ...o,
});
const other = (o: Partial<ControlView> = {}): ControlView =>
  view({
    who: "client",
    lease: "other",
    text: " CONTROL: another client ",
    say: "Another client controls this session. Home runs its game scripts only when control comes back.",
    ...o,
  });
const mine = (o: Partial<ControlView> = {}): ControlView =>
  view({
    who: "you",
    level: "controller",
    lease: "held",
    canTake: false,
    canRelease: true,
    text: " CONTROL: you (this window) ",
    say: "You control this session. Home is watching it and runs nothing for it.",
    ...o,
  });
const relayTab = (o: Partial<SessionInfo> = {}): SessionInfo =>
  ({
    id: "@sq/9",
    name: "Hub",
    worldId: "",
    host: "h",
    port: 1,
    tls: false,
    state: "connected",
    via: "sq",
    unread: 0,
    remoteEcho: false,
    ...o,
  }) as unknown as SessionInfo;

describe("what is shown of a session's control", () => {
  it("shows nothing while the relay controls or the relay does not share control", () => {
    expect(shownControl(view())).toBeUndefined();
    expect(shownControl(other({ supported: false }))).toBeUndefined();
    expect(shownControl(undefined)).toBeUndefined();
    expect(controlSegment(view())).toBe("");
    expect(controlBadge(view())).toBe("");
  });
  it("has a text for every state: the segment wpmu draws, a badge word, a sentence", () => {
    expect(controlSegment(other())).toBe("CONTROL: another client");
    expect(controlSegment(mine())).toBe("CONTROL: you (this window)");
    expect(
      controlSegment(other({ who: "admin", text: " CONTROL: an admin " })),
    ).toBe("CONTROL: an admin");
    expect(controlBadge(other())).toBe("other client");
    expect(controlBadge(mine())).toBe("you control");
    expect(controlSpeech(other())).toContain("Another client controls");
    expect(
      controlSpeech(other({ lease: "grace", graceMs: 12000, who: "relay" })),
    ).toContain("12 seconds left");
    expect(controlSpeech(view({ supported: false }))).toBe("");
  });
  it("offers take and release by what the engine says", () => {
    expect(controlActions(view())).toEqual({ take: true, release: false });
    expect(controlActions(mine())).toEqual({ take: false, release: true });
    expect(controlActions(other({ canTake: false }))).toEqual({
      take: false,
      release: false,
    });
    expect(controlActions(view({ supported: false }))).toEqual({
      take: false,
      release: false,
    });
    expect(controlActions(undefined)).toEqual({ take: false, release: false });
  });
  it("names no device anywhere", () => {
    for (const v of [other(), mine(), other({ who: "admin" })])
      expect(`${controlSpeech(v)} ${v.text}`.toLowerCase()).not.toMatch(
        /device|phone|laptop|desktop/,
      );
  });
});

describe("the status line", () => {
  const setup = (v: ControlView) => {
    useSessions.getState().upsert(relayTab());
    useSessions.getState().setFg("@sq/9");
    useUi.setState({ consoleOpen: false });
    applyControl(v);
    render(<StatusBar />);
  };
  it("carries the control segment while another client controls, in the tab's words", () => {
    setup(other());
    expect(screen.getByTestId("control-state")).toHaveTextContent(
      "CONTROL: another client",
    );
    expect(screen.getByTestId("control-state")).toHaveAttribute(
      "title",
      expect.stringContaining("Another client controls"),
    );
  });
  it("has none while the relay controls", () => {
    setup(view());
    expect(screen.queryByTestId("control-state")).toBeNull();
  });
  it("in Accessibility mode the one-line status says it in a sentence", () => {
    useA11y.getState().set({ enabled: true });
    setup(other());
    expect(screen.getByRole("contentinfo")).toHaveTextContent(
      "Another client controls this session",
    );
  });
});

describe("the tab", () => {
  it("names the control in the tab's spoken name, and only when it is not the relay's", () => {
    expect(tabName(relayTab(), false, other())).toBe(
      "Hub, connected, control: another client",
    );
    expect(tabName(relayTab(), false, view())).toBe("Hub, connected");
    expect(tabName(relayTab(), false)).toBe("Hub, connected");
  });
});

describe("control changes and requests", () => {
  it("says a change of controller once in Accessibility mode, not the first sight and not a repeat", () => {
    useA11y.getState().set({ enabled: true });
    applyControl(view());
    expect(useAnnouncements.getState().last).toBe("");
    applyControl(other());
    expect(useAnnouncements.getState().last).toContain(
      "Another client controls",
    );
    const said = useAnnouncements.getState().polite.length;
    applyControl(other({ seq: 2 }));
    expect(useAnnouncements.getState().polite.length).toBe(said);
  });
  it("queues a request once and a change of controller closes it", () => {
    const r = {
      session: "@sq/9",
      from: "h1",
      relay: "Home",
      text: "Another client of yours asks for control of this session.",
    };
    applyControl(mine());
    applyControlRequest(r);
    applyControlRequest(r);
    expect(useControl.getState().requests).toHaveLength(1);
    applyControl(other());
    expect(useControl.getState().requests).toHaveLength(0);
  });
  it("a failed call is a toast, a good one stores the new state", async () => {
    const say = vi.fn();
    const bad = {
      controlAssume: vi.fn(async () => {
        throw new Error("forbidden");
      }),
    } as unknown as EngineAPI;
    expect(await runControl(bad, (e) => e.controlAssume?.("@sq/9"), say)).toBe(
      false,
    );
    expect(say).toHaveBeenCalledWith("error", "forbidden");
    const good = {
      controlAssume: vi.fn(async () => ({ view: mine(), text: "x" })),
    } as unknown as EngineAPI;
    expect(await runControl(good, (e) => e.controlAssume?.("@sq/9"), say)).toBe(
      true,
    );
    expect(useControl.getState().views["@sq/9"]?.who).toBe("you");
  });
});

describe("the request prompt", () => {
  const req = { session: "@sq/9", from: "h1", relay: "Home", text: "x" };
  const setup = () => {
    const engine = {
      controlAnswer: vi.fn(async () => ({ view: mine(), text: "ok" })),
    } as unknown as EngineAPI;
    useUi.getState().setEngine(engine);
    useControl.getState().addRequest(req);
    render(<ControlRequestPrompt sessionId="@sq/9" />);
    return engine;
  };
  it("is a status region with two buttons; Hand over accepts", async () => {
    const engine = setup();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Another client of yours asks for control of this session.",
    );
    const u = userEvent.setup();
    await u.tab();
    expect(screen.getByRole("button", { name: "Hand over" })).toHaveFocus();
    await u.keyboard("{Enter}");
    await waitFor(() =>
      expect(engine.controlAnswer).toHaveBeenCalledWith("@sq/9", "h1", true),
    );
    expect(useControl.getState().requests).toHaveLength(0);
  });
  it("Escape, or Ignore, declines and the prompt goes", async () => {
    const engine = setup();
    const u = userEvent.setup();
    await u.tab();
    await u.keyboard("{Escape}");
    await waitFor(() =>
      expect(engine.controlAnswer).toHaveBeenCalledWith("@sq/9", "h1", false),
    );
    expect(screen.queryByTestId("control-request")).toBeNull();
  });
  it("shows nothing for another tab", () => {
    useUi
      .getState()
      .setEngine({ controlAnswer: vi.fn() } as unknown as EngineAPI);
    useControl.getState().addRequest(req);
    render(<ControlRequestPrompt sessionId="@sq/other" />);
    expect(screen.queryByTestId("control-request")).toBeNull();
  });
});

describe("the tab menu", () => {
  const menu = (s: SessionInfo) =>
    render(
      <TabMenu
        session={s}
        x={0}
        y={0}
        onClose={() => undefined}
        onCloseSession={() => undefined}
      />,
    );
  it("offers Take control while the relay controls, and calls the engine", async () => {
    const engine = {
      controlAssume: vi.fn(async () => ({ view: mine(), text: "ok" })),
      controlRelease: vi.fn(),
    } as unknown as EngineAPI;
    useUi.getState().setEngine(engine);
    applyControl(view());
    menu(relayTab());
    expect(
      screen.queryByRole("menuitem", { name: "Release control" }),
    ).toBeNull();
    await userEvent
      .setup()
      .click(
        screen.getByRole("menuitem", { name: "Take control of this session" }),
      );
    expect(engine.controlAssume).toHaveBeenCalledWith("@sq/9");
  });
  it("offers Release control while this window controls", async () => {
    const engine = {
      controlAssume: vi.fn(),
      controlRelease: vi.fn(async () => ({ view: view(), text: "ok" })),
    } as unknown as EngineAPI;
    useUi.getState().setEngine(engine);
    applyControl(mine());
    menu(relayTab());
    expect(
      screen.queryByRole("menuitem", { name: "Take control of this session" }),
    ).toBeNull();
    await userEvent
      .setup()
      .click(screen.getByRole("menuitem", { name: "Release control" }));
    expect(engine.controlRelease).toHaveBeenCalledWith("@sq/9");
  });
  it("offers neither on a relay without control, or on a tab with no state", () => {
    useUi.getState().setEngine({
      controlAssume: vi.fn(),
      controlRelease: vi.fn(),
    } as unknown as EngineAPI);
    applyControl(view({ supported: false }));
    menu(relayTab());
    expect(screen.queryByRole("menuitem", { name: /control/i })).toBeNull();
    cleanup();
    resetControl();
    menu(relayTab());
    expect(screen.queryByRole("menuitem", { name: /control/i })).toBeNull();
  });
});
