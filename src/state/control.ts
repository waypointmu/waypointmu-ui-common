// Who controls a relay session, as the desktop client tells it (docs/design/38-control-and-observing.md). The engine owns the
// state and the words; this is the window's copy of it, the prompt for another client's request, and the calls the tab menu makes.
// Every visual state has a text equivalent here: the status segment, the tab badge's name, the sentence a screen reader hears.
import { create } from "zustand";
import type {
  ControlOutcome,
  ControlRequest,
  ControlView,
  EngineAPI,
} from "../api/types";
import { announce } from "../a11y/announce";
import { useA11y } from "../a11y/store";
import { useSessions } from "./stores";

/** The commands, for the places that list commands (the tab menu's hints, help). Typing them is for the person only. */
export const CONTROL_USAGE = {
  assume:
    "/assume: take control of this relay session; another client that holds it is asked to hand it over.",
  release: "/release: give control of this relay session back to the relay.",
} as const;

export interface ControlState {
  views: Record<string, ControlView>;
  /** Requests waiting for an answer, oldest first. */
  requests: ControlRequest[];
  set(v: ControlView): void;
  setAll(vs: readonly ControlView[]): void;
  remove(session: string): void;
  addRequest(r: ControlRequest): boolean;
  closeRequests(session: string): void;
  dropRequest(session: string, from: string): void;
}

export const useControl = create<ControlState>((set, get) => ({
  views: {},
  requests: [],
  set: (v) => set((s) => ({ views: { ...s.views, [v.session]: v } })),
  setAll: (vs) =>
    set({ views: Object.fromEntries(vs.map((v) => [v.session, v])) }),
  remove: (session) =>
    set((s) => {
      const { [session]: _gone, ...views } = s.views;
      return {
        views,
        requests: s.requests.filter((r) => r.session !== session),
      };
    }),
  addRequest: (r) => {
    if (
      get().requests.some((x) => x.session === r.session && x.from === r.from)
    )
      return false;
    set((s) => ({ requests: [...s.requests, r] }));
    return true;
  },
  closeRequests: (session) =>
    set((s) =>
      s.requests.some((r) => r.session === session)
        ? { requests: s.requests.filter((r) => r.session !== session) }
        : s,
    ),
  dropRequest: (session, from) =>
    set((s) => ({
      requests: s.requests.filter(
        (r) => !(r.session === session && r.from === from),
      ),
    })),
}));

export const resetControl = (): void =>
  useControl.setState({ views: {}, requests: [] });

/** The view of a session, only when it has something to show: a relay that shares control and does not control it itself, or this window controls it. */
export function shownControl(
  v: ControlView | undefined,
): ControlView | undefined {
  return v && v.supported && v.who !== "relay" ? v : undefined;
}

/** The status segment: " CONTROL: another client " as wpmu draws it, trimmed. "" while the relay controls. */
export function controlSegment(v: ControlView | undefined): string {
  const t = shownControl(v)?.text.trim() ?? "";
  return t;
}

/** The short word of the tab's badge. */
export function controlBadge(v: ControlView | undefined): string {
  switch (shownControl(v)?.who) {
    case "you":
      return "you control";
    case "client":
      return "other client";
    case "admin":
      return "admin";
  }
  return "";
}

/** A control change in words, for a screen reader: the sentence the engine made, plus the grace when control is on its way back. */
export function controlSpeech(v: ControlView): string {
  if (!v.supported) return "";
  return v.lease === "grace" && v.graceMs
    ? `${v.say} ${Math.max(1, Math.round(v.graceMs / 1000))} seconds left.`
    : v.say;
}

/** What the tab menu offers for a session. */
export function controlActions(v: ControlView | undefined): {
  take: boolean;
  release: boolean;
} {
  if (!v || !v.supported) return { take: false, release: false };
  return { take: v.canTake && v.who !== "you", release: v.canRelease };
}

/** The engine told a session's control. A change of who controls is said once (Accessibility mode); the first sight is not a change. */
export function applyControl(v: ControlView): void {
  const was = useControl.getState().views[v.session];
  useControl.getState().set(v);
  if (!v.supported || !was || !was.supported || was.who === v.who) return;
  if (useA11y.getState().enabled) announce(controlSpeech(v), "high");
  if (v.who !== "you") useControl.getState().closeRequests(v.session);
}

/** A request from another client: queued and, in Accessibility mode, said at once. The tab shows the prompt. */
export function applyControlRequest(r: ControlRequest): void {
  if (!useControl.getState().addRequest(r)) return;
  const name = useSessions.getState().sessions[r.session]?.name;
  if (useA11y.getState().enabled)
    announce(
      `${name ? `${name}: ` : ""}${r.text} Accept or ignore it in the tab.`,
      "high",
    );
}

/** Read every session's control (a window that loads or reloads). */
export async function refreshControl(engine: EngineAPI): Promise<void> {
  if (!engine.controlStates) return;
  try {
    useControl.getState().setAll(await engine.controlStates());
  } catch {
    /* the states stay as they were */
  }
}

const plain = (e: unknown): string =>
  String(e instanceof Error ? e.message : e).replace(/^Error: /, "");

/** A control call from a menu or the prompt: the engine writes its answer into the tab; a refusal is a toast. */
export async function runControl(
  engine: EngineAPI,
  call: (e: EngineAPI) => Promise<ControlOutcome> | undefined,
  say: (level: "info" | "error", text: string) => void,
): Promise<boolean> {
  try {
    const out = await call(engine);
    if (!out) return false;
    useControl.getState().set(out.view);
    return true;
  } catch (e) {
    say("error", plain(e));
    return false;
  }
}
