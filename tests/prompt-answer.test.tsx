// A relay-attached world's prompt sits in the input line (prompt-input.test.ts); the player's answer clears it,
// because the relay never tells the client the prompt was answered.
import "../packages/wp-screenreader/tests/testHost";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InputLine } from "../src/components/input/InputLine";
import { resetStores, useSessions, useUi } from "../src/state/stores";
import type { SessionInfo } from "../src/api/types";

const sess = (id: string): SessionInfo =>
  ({
    id,
    name: id,
    worldId: "w",
    host: "h",
    port: 1,
    tls: false,
    state: "connected",
    startedAt: 1,
  }) as SessionInfo;

const fakeEngine = (own: Record<string, unknown>): never =>
  new Proxy(own, {
    get: (t, p) =>
      p in t
        ? t[p as string]
        : p === "on"
          ? () => () => undefined
          : () => Promise.resolve({ entries: [], total: 0 }),
  }) as never;

beforeEach(() => {
  localStorage.clear();
  resetStores();
  useSessions.getState().upsert(sess("@r/g"));
  useSessions.getState().setFg("@r/g");
});
afterEach(() => cleanup());

describe("answering the prompt", () => {
  it("sending a line clears the game prompt of that world and sends the line", () => {
    const input = vi.fn().mockResolvedValue(undefined);
    useUi.setState({ engine: fakeEngine({ input, inputTyped: input }) });
    useSessions.getState().setPrompt("@r/g", "HP> ");
    const v = render(<InputLine sessionId="@r/g" remoteEcho={false} />);
    const box = v.container.querySelector("textarea") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "look" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(input).toHaveBeenCalledWith("@r/g", "look");
    expect(useSessions.getState().prompts["@r/g"]).toBe("");
  });
});
