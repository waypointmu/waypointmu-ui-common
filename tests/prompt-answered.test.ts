import { describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { MockEngine } from "../src/api/mock";
import type { Line, SessionInfo } from "../src/api/types";
import { getBuffer, resetBuffers, useSessions } from "../src/state/stores";

const info = (id: string): SessionInfo =>
  ({ id, name: id, state: "connected" }) as unknown as SessionInfo;
const texts = (id: string): string[] =>
  getBuffer(id).lines.map((l) => l.spans.map((s) => s.s).join(""));
const game = (session: string, seq: number, s: string, prompt = false): Line =>
  ({
    session,
    seq,
    ts: 1,
    kind: "game",
    spans: [{ s }],
    ...(prompt ? { prompt: true as const } : {}),
  }) as Line;
const echo = (session: string, seq: number, s: string): Line =>
  ({ session, seq, ts: 1, kind: "echo", spans: [{ s }] }) as Line;

async function boot() {
  const { startController } = await import("../src/state/controller");
  resetBuffers();
  useSessions.setState({ prompts: {}, promptSpans: {} });
  const engine = new MockEngine({ scenario: "empty" });
  const ctl = await startController(engine);
  const emit = (e: string, p: unknown) =>
    (engine as unknown as { emit: (e: string, p: unknown) => void }).emit(e, p);
  return { ctl, emit, engine };
}

// A relay never says a prompt was answered; the echoed line (this window's or another device's) is the answer.
describe("a prompt the player already answered", () => {
  it("a loaded page whose newest prompt is followed by an echoed line leaves the input line empty", async () => {
    const { ctl, emit, engine } = await boot();
    vi.spyOn(engine, "scrollback").mockResolvedValue([
      game("@r/q", 1, "hello"),
      game("@r/q", 2, "HP> ", true),
      echo("@r/q", 3, "look"),
    ]);
    emit("session", info("@r/q"));
    await waitFor(() => expect(texts("@r/q")).toContain("hello"));
    expect(useSessions.getState().prompts["@r/q"] ?? "").toBe("");
    ctl.dispose();
  });

  it("a live echoed line clears it; the next prompt sets it again", async () => {
    const { ctl, emit } = await boot();
    emit("session", info("@r/e"));
    emit("line", game("@r/e", 1, "HP> ", true));
    expect(useSessions.getState().prompts["@r/e"]).toBe("HP> ");
    emit("line", echo("@r/e", 2, "look"));
    expect(useSessions.getState().prompts["@r/e"]).toBe("");
    emit("line", game("@r/e", 3, "HP> ", true));
    expect(useSessions.getState().prompts["@r/e"]).toBe("HP> ");
    ctl.dispose();
  });
});
