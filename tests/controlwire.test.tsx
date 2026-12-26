import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ControlStrip } from "../src/components/session/ControlStrip";
import { LostGameLine } from "../src/components/session/LostGameLine";
import { resetControl, useControl } from "../src/state/control";
import {
  automationNote,
  automationPaused,
  lockFrame,
  LockWire,
  noticeText,
  NOTICE_TEXT,
  parseControlCommand,
} from "../src/state/controlWire";
import {
  applyLost,
  applyLostClose,
  isLostClose,
  lostText,
  parseLostFrame,
  resetLost,
  useLost,
} from "../src/state/lost";
import { resetStores, useUi } from "../src/state/stores";

afterEach(() => {
  cleanup();
  resetStores();
  resetControl();
  resetLost();
});

const wire = () => new LockWire({ session: "s1", relay: () => "Home" });
const state = (o: object = {}) =>
  JSON.stringify({ type: "lock.state", session: "r1", controller: "", controllerKind: "relay", canLock: true, canType: true, observersType: false, seq: 1, ...o });
const changed = (o: object = {}) =>
  JSON.stringify({ type: "lock.changed", session: "r1", controller: "h2", previous: "", reason: "assume", actor: "client", seq: 2, ts: 5, you: false, controllerKind: "client", ...o });

describe("LockWire", () => {
  it("maps the relay holding control", () => {
    const w = wire();
    const u = w.handle(state());
    expect(u.view).toMatchObject({ session: "s1", supported: true, who: "relay", lease: "none", canTake: true, canRelease: false, text: "" });
    expect(u.view?.say).toBe("Home controls this session: its scripts run there.");
  });

  it("maps this window in control and flags the change once", () => {
    const w = wire();
    const u = w.handle(state({ controller: "me", controllerKind: "client", you: true }));
    expect(u.view).toMatchObject({ who: "you", level: "controller", lease: "held", canTake: false, canRelease: true });
    expect(u.youChanged).toBe(true);
    expect(w.controls).toBe(true);
    expect(w.handle(state({ controller: "me", controllerKind: "client", you: true })).youChanged).toBe(false);
  });

  it("maps another client, an admin and a grace period", () => {
    const w = wire();
    expect(w.handle(state({ controller: "h2", controllerKind: "client" })).view).toMatchObject({ who: "client", lease: "other", text: " CONTROL: another client " });
    expect(w.handle(state({ controller: "a1", controllerKind: "admin", seq: 3 })).view).toMatchObject({ who: "admin", text: " CONTROL: an admin " });
    expect(w.handle(state({ controller: "h2", controllerKind: "client", graceMs: 20000, seq: 4 })).view).toMatchObject({ lease: "grace", graceMs: 20000 });
  });

  it("a change shows the owner's notice, once, with the relay's name and no device", () => {
    const w = wire();
    w.handle(state());
    const u = w.handle(changed({ notice: "assumed", actor: "relay" }));
    expect(u.lines).toEqual(["% Home has assumed control of your session."]);
    expect(w.handle(changed({ notice: "assumed", actor: "relay" })).lines).toEqual([]);
    const moved = w.handle(changed({ seq: 3, notice: "moved" }));
    expect(moved.lines).toEqual(["% Session control has moved to another client application."]);
  });

  it("a moved notice names the client that took control, with the player's own name for it when given", () => {
    const w = wire();
    w.handle(state());
    expect(w.handle(changed({ seq: 2, notice: "moved", client_kind: "desktop" })).lines).toEqual([
      "% WaypointMU Desktop has taken control of this session. Type /control take to take it back.",
    ]);
    expect(w.handle(changed({ seq: 3, notice: "moved", client_kind: "desktop", client_name: "Home\n  Mac" })).lines).toEqual([
      "% WaypointMU Desktop (Home Mac) has taken control of this session. Type /control take to take it back.",
    ]);
    expect(w.handle(changed({ seq: 4, notice: "moved", client_name: "Phone" })).lines).toEqual([
      "% Another client application (Phone) has taken control of this session. Type /control take to take it back.",
    ]);
    // an unknown kind and no name, or no fields at all (an older relay): the generic wording
    expect(w.handle(changed({ seq: 5, notice: "moved", client_kind: "toaster" })).lines).toEqual(["% Session control has moved to another client application."]);
    // only a moved notice names a client; the others keep the relay's wording
    expect(w.handle(changed({ seq: 6, notice: "assumed", client_kind: "web" })).lines).toEqual(["% Home has assumed control of your session."]);
    const h = JSON.stringify({ type: "lock.history", records: [{ kind: "moved", lockSeq: 9, client_kind: "web", client_name: "Work" }] });
    expect(w.handle(h).lines).toEqual(["% WaypointMU Web (Work) has taken control of this session. Type /control take to take it back."]);
  });

  it("has the owner's seven sentences and nothing that names a device", () => {
    expect(Object.keys(NOTICE_TEXT)).toHaveLength(7);
    for (const k of Object.keys(NOTICE_TEXT)) expect(noticeText(k, "Home")).not.toMatch(/\{relay\}|device|phone|laptop|browser/i);
    expect(noticeText("nope", "Home")).toBe("");
  });

  it("asks for a query when a change was missed", () => {
    const w = wire();
    w.handle(state());
    w.handle(changed({ seq: 5 }));
    expect(w.needsQuery).toBe(true);
  });

  it("queues another client's request and forgets it once control moves", () => {
    const w = wire();
    w.handle(state({ controller: "me", controllerKind: "client", you: true }));
    const u = w.handle(JSON.stringify({ type: "lock.requested", from: "h9" }));
    expect(u.request).toMatchObject({ session: "s1", from: "h9", relay: "Home" });
    expect(u.view?.pending).toEqual(["h9"]);
    expect(w.handle(JSON.stringify({ type: "lock.requested", from: "h9" })).request).toBeUndefined();
    const gone = w.handle(changed({ controller: "h9", seq: 3 }));
    expect(gone.view?.pending).toBeUndefined();
  });

  it("turns lock.error into a sentence and replays stored notices once", () => {
    const w = wire();
    expect(w.handle(JSON.stringify({ type: "lock.error", op: "request", code: "held" })).error).toMatch(/asked to hand it over/);
    expect(w.handle(JSON.stringify({ type: "lock.error", op: "x", code: "weird" })).error).toBe("The relay did not accept that.");
    const h = JSON.stringify({ type: "lock.history", records: [{ kind: "moved", lockSeq: 7 }, { kind: "", lockSeq: 8 }] });
    expect(w.handle(h).lines).toEqual(["% Session control has moved to another client application."]);
    expect(w.handle(h).lines).toEqual([]);
  });

  it("ignores frames that are not its own", () => {
    const w = wire();
    expect(w.handle("not json")).toEqual({ lines: [] });
    expect(w.handle('{"type":"head"}')).toEqual({ lines: [] });
    expect(w.known).toBe(false);
  });

  it("builds op frames", () => {
    expect(JSON.parse(lockFrame("request"))).toEqual({ type: "lock", op: "request" });
    expect(JSON.parse(lockFrame("take", { force: true, reason: "why" }))).toEqual({ type: "lock", op: "take", force: true, reason: "why" });
  });
});

describe("typed commands", () => {
  it("parses /assume and /release", () => {
    expect(parseControlCommand("/assume")).toEqual({ op: "assume", force: false });
    expect(parseControlCommand("  /Release ")).toEqual({ op: "release", force: false });
    expect(parseControlCommand("/assume -f")).toEqual({ op: "assume", force: true });
    expect(parseControlCommand("/release now")).toMatchObject({ op: "usage" });
    expect(parseControlCommand("/assumes")).toBeUndefined();
    expect(parseControlCommand("assume")).toBeUndefined();
  });
});

describe("automation pause", () => {
  it("pauses only while another client or an admin controls", () => {
    const w = wire();
    expect(automationPaused(w.handle(state()).view)).toBe(false);
    expect(automationPaused(w.handle(state({ controller: "me", controllerKind: "client", you: true, seq: 2 })).view)).toBe(false);
    const other = w.handle(state({ controller: "h2", controllerKind: "client", seq: 3 })).view;
    expect(automationPaused(other)).toBe(true);
    expect(automationNote(other)).toMatch(/triggers and timers are paused.*another client/);
    expect(automationNote(w.handle(state({ controller: "a", controllerKind: "admin", seq: 4 })).view)).toMatch(/admin controls/);
    expect(automationNote(undefined)).toBe("");
  });
});

describe("ControlStrip", () => {
  const setup = (who: object) => {
    const w = wire();
    const view = w.handle(state(who)).view!;
    useControl.getState().set(view);
    const controlAssume = vi.fn(async () => ({ view, text: "" }));
    const controlRelease = vi.fn(async () => ({ view, text: "" }));
    useUi.setState({ engine: { controlAssume, controlRelease } as never });
    return { controlAssume, controlRelease };
  };

  it("shows nothing while the relay controls", () => {
    setup({});
    render(<ControlStrip sessionId="s1" />);
    expect(screen.queryByTestId("control-strip")).toBeNull();
  });

  it("offers Take control, and says the triggers are paused, while another client controls", async () => {
    const { controlAssume } = setup({ controller: "h2", controllerKind: "client", seq: 2 });
    render(<ControlStrip sessionId="s1" />);
    expect(screen.getByTestId("control-strip")).toHaveTextContent("another client");
    expect(screen.getByTestId("control-automation")).toHaveTextContent("triggers and timers are paused");
    await userEvent.click(screen.getByRole("button", { name: "Take control" }));
    expect(controlAssume).toHaveBeenCalledWith("s1");
    expect(screen.queryByRole("button", { name: "Release" })).toBeNull();
  });

  it("offers Release while this window controls", async () => {
    const { controlRelease } = setup({ controller: "me", controllerKind: "client", you: true, seq: 2 });
    render(<ControlStrip sessionId="s1" />);
    await userEvent.click(screen.getByRole("button", { name: "Release" }));
    expect(controlRelease).toHaveBeenCalledWith("s1");
    expect(screen.queryByRole("button", { name: "Take control" })).toBeNull();
  });
});

describe("lost game line", () => {
  const frame = { type: "lost" as const, id: "g1", from: 100, start: 100, end: 2148, at: "2026-12-21T10:30:00Z", reason: "the game connection was lost when the relay stopped" };

  it("knows the close code and parses the frame", () => {
    expect(isLostClose(4410)).toBe(true);
    expect(isLostClose(4408)).toBe(false);
    expect(parseLostFrame(JSON.stringify(frame))).toMatchObject({ id: "g1" });
    expect(parseLostFrame('{"type":"session"}')).toBeUndefined();
    expect(parseLostFrame("plain text")).toBeUndefined();
  });

  it("says what was kept and what is missing", () => {
    expect(lostText(frame)).toMatch(/lost when the relay stopped.*2 KB of the text was kept and is shown above/);
    expect(lostText({ ...frame, gap: "before" })).toMatch(/Part of what you had not yet read is gone/);
    expect(lostText({ ...frame, gap: "after" })).toMatch(/last moments before the stop were not kept/);
    expect(lostText({ start: 0, end: 0 })).toMatch(/No text was kept/);
    expect(lostText(undefined)).toMatch(/Connect again/);
  });

  it("shows the line for the session, keeps a frame the close code follows, and dismisses", async () => {
    applyLost("s1", frame);
    expect(applyLostClose("s1", 4410)?.frame.id).toBe("g1");
    expect(applyLostClose("s1", 1000)).toBeUndefined();
    render(<LostGameLine sessionId="s1" />);
    expect(screen.getByTestId("lost-game")).toHaveTextContent("Game connection lost.");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(useLost.getState().bySession.s1).toBeUndefined();
  });

  it("a close 4410 with no frame still shows the line", () => {
    expect(applyLostClose("s2", 4410)?.text).toMatch(/No text was kept/);
  });
});
