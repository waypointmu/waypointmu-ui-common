import { beforeEach, describe, expect, it } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { LineBuffer } from "../src/state/buffer";
import { placeEarlier } from "../src/state/earlier";
import { LineRow } from "../src/components/output/LineRow";
import {
  LogOutChoice,
  MyHistorySection,
  SpoolSettingsSection,
} from "../src/components/dialogs/RelayHistoryDialog";
import { MockEngine } from "../src/api/mock";
import { useSessions, useUi } from "../src/state/stores";
import type { HeldHistory, Line } from "../src/api/types";
import type { RenderOptions, RenderTheme } from "../src/lib/runs";
import { dark } from "./themes-fixture";

const theme: RenderTheme = { fg: dark.fg, bg: dark.bg, ansi: dark.ansi };
const opts: RenderOptions = {
  boldAsBright: false,
  minContrast: 0,
  linkify: true,
};

const line = (seq: number, s: string, kind: Line["kind"] = "game"): Line => ({
  session: "w",
  seq,
  ts: 0,
  kind,
  spans: [{ s }],
});
const text = (b: LineBuffer): string[] => b.lines.map((l) => l.spans[0].s);

describe("earlier history", () => {
  it("numbers the leading seq-0 block below everything held, in order, and says it was there", () => {
    const p = placeEarlier(
      [line(0, "old1"), line(0, "old2"), line(5, "five"), line(6, "six")],
      5,
    );
    expect(p.earlier).toBe(true);
    expect(p.lines.map((l) => l.seq)).toEqual([-2, -1, 5, 6]);
    const b = new LineBuffer();
    b.merge([line(7, "seven"), line(8, "eight")]);
    b.merge(p.lines);
    expect(text(b)).toEqual(["old1", "old2", "five", "six", "seven", "eight"]);
    expect(b.lowest).toBeLessThan(0);
  });
  it("keeps the page as it is when no earlier block leads it (local lines elsewhere stay local lines)", () => {
    const page = [line(3, "a"), line(0, "% local"), line(4, "b")];
    const p = placeEarlier(page, 3);
    expect(p.earlier).toBe(false);
    expect(p.lines).toEqual(page);
  });
  it("a second earlier block goes below the first", () => {
    const b = new LineBuffer();
    b.merge([line(10, "ten")]);
    b.merge(placeEarlier([line(0, "e2"), line(0, "e3")], b.lowest).lines);
    b.merge(placeEarlier([line(0, "e0"), line(0, "e1")], b.lowest).lines);
    expect(text(b)).toEqual(["e0", "e1", "e2", "e3", "ten"]);
  });
});

describe("the history gap line", () => {
  it("is drawn as a note with its text, readable in place", () => {
    const l = line(
      4,
      "history gap: the relay no longer has the lines between here and the ones above",
      "history-gap",
    );
    render(<LineRow line={l} theme={theme} opts={opts} timestamps={true} />);
    const note = screen.getByRole("note");
    expect(note.textContent).toBe(
      "history gap: the relay no longer has the lines between here and the ones above",
    );
    expect(note.getAttribute("data-testid")).toBe("history-gap");
  });
});

let engine: MockEngine;
const held = (over: Partial<HeldHistory>): HeldHistory => ({
  session: "s1",
  world: "Realm",
  address: "game:4000",
  keep: false,
  lost: false,
  bytes: 10,
  hasKey: true,
  text: "Realm, expires 2026-12-27",
  ...over,
});

beforeEach(() => {
  engine = new MockEngine({ scenario: "empty" });
  useUi.setState({ engine, dialog: null });
  useSessions.setState({ fg: null });
});

describe("history settings", () => {
  it("saves the bounds and clears this tab or, after a question, everything", async () => {
    useSessions.setState({
      fg: "a",
      sessions: {
        a: {
          id: "a",
          name: "Realm",
          tabKey: "|r:rec1|",
          state: "connected",
        } as never,
      },
      order: ["a"],
    });
    render(<SpoolSettingsSection />);
    const box = await screen.findByRole("checkbox", {
      name: /keep relay history/i,
    });
    fireEvent.click(box);
    fireEvent.change(screen.getByLabelText("Keep for"), {
      target: { value: "7" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save history settings" }),
    );
    await waitFor(() =>
      expect(engine.spool).toMatchObject({ enabled: false, retentionDays: 7 }),
    );
    // closing a world clears its history unless the player asks to keep it
    const keep = screen.getByRole("checkbox", { name: /keep a world's history when i close it/i });
    expect((keep as HTMLInputElement).checked).toBe(false);
    fireEvent.click(keep);
    fireEvent.click(
      screen.getByRole("button", { name: "Save history settings" }),
    );
    await waitFor(() => expect(engine.spool.keepOnClose).toBe(true));
    fireEvent.click(
      screen.getByRole("button", { name: "Clear history of this tab" }),
    );
    await waitFor(() =>
      expect(engine.historyCalls).toContain("clear |r:rec1|"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear all history" }));
    expect(engine.historyCalls).not.toContain("clear all"); // asked first
    expect(screen.getByRole("alert").textContent).toMatch(/every tab/);
    fireEvent.click(screen.getByRole("button", { name: "No, keep it" }));
    expect(engine.historyCalls).not.toContain("clear all");
    fireEvent.click(screen.getByRole("button", { name: "Clear all history" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Yes, clear all history" }),
    );
    await waitFor(() => expect(engine.historyCalls).toContain("clear all"));
    expect(
      (await screen.findAllByRole("status")).some((n) =>
        /cleared/.test(n.textContent ?? ""),
      ),
    ).toBe(true);
  });
});

describe("My history", () => {
  beforeEach(() => {
    engine.cloudHistory = true;
  });
  it("lists, keeps and forgets, each with its own name in the button", async () => {
    engine.held = [
      held({}),
      held({ session: "s2", world: "Other", text: "Other, kept", keep: true }),
    ];
    render(<MyHistorySection />);
    const list = await screen.findByRole("list", { name: "Stored history" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(
      screen.getByRole("button", { name: "Keep the history of Realm" }),
    );
    await waitFor(() => expect(engine.historyCalls).toContain("keep s1 true"));
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Forget the history of Other",
      }),
    );
    await waitFor(() => expect(engine.historyCalls).toContain("forget s2"));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Forget the history of Other" }),
      ).toBeNull(),
    );
  });
  it("says so when nothing is stored", async () => {
    render(<MyHistorySection />);
    expect(
      (await screen.findByText(/No history is stored/)).getAttribute("role"),
    ).toBe("status");
  });
});

describe("Log out and keep files", () => {
  beforeEach(() => {
    engine.cloudHistory = true;
  });
  it("deals with the history first, then signs out; a failure leaves you signed in", async () => {
    engine.held = [held({})];
    const outs: boolean[] = [];
    render(<LogOutChoice onLogOut={(k) => void outs.push(k)} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Log out and keep files" }),
    );
    await waitFor(() => expect(outs).toEqual([true]));
    expect(engine.historyCalls).toContain("signout true");
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(outs).toEqual([true, false]));
    expect(engine.historyCalls.at(-1)).toBe("signout false");
    expect(engine.held).toHaveLength(0);

    engine.signOutHistory = () =>
      Promise.reject(new Error("the platform cannot be reached right now"));
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    await new Promise((r) => setTimeout(r, 30));
    expect(outs).toEqual([true, false]);
  });
});

describe("cloud history off (the desktop's default)", () => {
  it("shows no My history, no keep/forget and makes no stored-history call, in the dialog or on its own", async () => {
    engine.held = [held({})];
    const calls: string[] = [];
    for (const m of ["myHistory", "keepHistory", "forgetHistory", "signOutHistory"] as const) {
      (engine as unknown as Record<string, unknown>)[m] = () => {
        calls.push(m);
        return Promise.resolve([]);
      };
    }
    const { container } = render(
      <>
        <SpoolSettingsSection />
        <MyHistorySection />
        <LogOutChoice onLogOut={() => undefined} />
      </>,
    );
    await screen.findByRole("heading", { name: "History kept on this computer" });
    await new Promise((r) => setTimeout(r, 30));
    expect(calls).toEqual([]);
    expect(screen.queryByRole("heading", { name: "My history" })).toBeNull();
    expect(screen.queryByRole("button", { name: /keep the history|forget the history/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Log out and keep files" })).toBeNull();
    expect(container.textContent ?? "").not.toMatch(/stored|platform|your account|keep files/i);
    // local history UI is unchanged
    expect(screen.getByRole("button", { name: "Save history settings" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Clear all history" })).toBeTruthy();
  });
  it("a plain Log out signs out and touches no stored history", async () => {
    const outs: boolean[] = [];
    let called = false;
    engine.signOutHistory = () => {
      called = true;
      return Promise.resolve(0);
    };
    render(<LogOutChoice onLogOut={(k) => void outs.push(k)} />);
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(outs).toEqual([false]));
    expect(called).toBe(false);
  });
  it("is on when the host provides cloudHistory", async () => {
    engine.cloudHistory = true;
    render(<MyHistorySection />);
    expect(await screen.findByRole("heading", { name: "My history" })).toBeTruthy();
  });
});

describe("relay compression setting", () => {
  it("is a shared check, off by default, saved through the engine", async () => {
    const { SharedCheck } = await import("../src/components/dialogs/RelayGroups");
    const { useSettings } = await import("../src/state/stores");
    const { DEFAULT_SETTINGS } = await import("../src/api/types");
    expect(DEFAULT_SETTINGS.relayCompression).toBe(false);
    const eng = new MockEngine();
    const saved: boolean[] = [];
    eng.saveSettings = async (s) => {
      saved.push(s.relayCompression);
    };
    useUi.setState({ engine: eng });
    useSettings.setState({ settings: { ...DEFAULT_SETTINGS } });
    render(<SharedCheck name="relayCompression" label="Compress the link to relays" hint="h" />);
    const box = screen.getByLabelText(/Compress the link to relays/) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    await waitFor(() => expect(saved).toEqual([true]));
    expect(useSettings.getState().settings.relayCompression).toBe(true);
  });
});
