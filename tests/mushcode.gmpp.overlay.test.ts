import { beforeEach, describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import {
  CLASS_NAMES,
  Highlighter,
  OverlayController,
  OverlayModel,
  flagNames,
  highlightDebug,
  lineStarts,
  mushSyntax,
  wireStateEqual,
} from "../src/lib/mushcode/gmpp";
import type {
  HighlightHost,
  HighlightRequest,
  LinesRequest,
  Options,
  State,
  WireResult,
} from "../src/lib/mushcode/gmpp";
import type { Scheduler } from "../src/lib/mushcode/gmpp/overlay";

const nodeFs = "node:fs";
const fs = (await import(/* @vite-ignore */ nodeFs)) as {
  readFileSync(path: string, enc: string): string;
};
const cwd = (
  globalThis as unknown as { process: { cwd(): string } }
).process.cwd();
const read = (n: string): string =>
  fs.readFileSync(`${cwd}/tests/fixtures/highlight/${n}.mush`, "utf8");

/** A host that answers with this port's own reader, in the wire shape of gmpp.highlight (so no divergence is expected). */
class MockHost implements HighlightHost {
  calls: { kind: "highlight" | "lines"; req: HighlightRequest }[] = [];
  /** holds each response until released (to test stale responses) */
  gate: (() => void)[] | null = null;
  /** token class to rewrite, to make a divergence */
  rewrite:
    ((t: WireResult["tokens"][number]) => WireResult["tokens"][number]) | null =
    null;
  private hl = new Highlighter();

  private opts(req: HighlightRequest): Options {
    const defs = (req.defines ?? []).map((d) => {
      const [name, ...rest] = d.split("=");
      return {
        name: name.replace(/\(.*$/, ""),
        value: rest.join("="),
        params: /\(/.test(name),
      };
    });
    return {
      withOff: true,
      closedDefines: true,
      defines: defs,
      dialect: req.dialect,
    };
  }
  private wire(
    res: ReturnType<Highlighter["run"]>,
    from?: number,
    to?: number,
  ): WireResult {
    let tokens: WireResult["tokens"] = res.tokens.map((t) => ({
      s: t.s,
      e: t.e,
      us: t.s,
      ue: t.e,
      c: CLASS_NAMES[t.c],
      f: t.f || undefined,
      d: t.d || undefined,
    }));
    if (from !== undefined && to !== undefined)
      tokens = tokens.filter((t) => t.ue > from && t.us < to);
    if (this.rewrite) tokens = tokens.map(this.rewrite);
    return {
      tokens,
      state: res.end as unknown as State,
      fromLine: res.fromLine,
      toLine: res.toLine,
      checkpoints: res.checkpoints.map((c) => ({
        line: c.line,
        offset: c.offset,
        state: c.state,
      })),
    };
  }
  private async hold(): Promise<void> {
    if (!this.gate) return;
    await new Promise<void>((r) => this.gate?.push(r));
  }
  async highlight(req: HighlightRequest): Promise<WireResult> {
    this.calls.push({ kind: "highlight", req });
    await this.hold();
    const text = req.text ?? "";
    this.hl.checkpointEvery = req.checkpointEvery ?? 0;
    const res = this.hl.run(text, this.opts(req));
    if (req.range) {
      const starts = lineStarts(text);
      return {
        ...this.wire(
          res,
          starts[req.range.fromLine - 1],
          starts[Math.min(req.range.toLine, starts.length - 2)],
        ),
        fromLine: req.range.fromLine,
        toLine: req.range.toLine,
      };
    }
    return this.wire(res);
  }
  async lines(req: LinesRequest): Promise<WireResult> {
    this.calls.push({ kind: "lines", req });
    await this.hold();
    this.hl.checkpointEvery = req.checkpointEvery ?? 0;
    return this.wire(
      this.hl.runLines(
        req.text ?? "",
        req.fromLine,
        req.toLine,
        req.state as unknown as State,
        this.opts(req),
      ),
    );
  }
}

class Sched implements Scheduler {
  fns: (() => void)[] = [];
  set(fn: () => void): unknown {
    this.fns.push(fn);
    return fn;
  }
  clear(h: unknown): void {
    this.fns = this.fns.filter((f) => f !== h);
  }
  async flush(): Promise<void> {
    while (this.fns.length) {
      const f = this.fns.shift() as () => void;
      f();
      await settle();
    }
  }
}
const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};

function big(lines: number): string {
  const unit = read("umpp-forms") + read("mush-commands");
  let t = "";
  while (t.split("\n").length < lines) t += unit;
  return t.split("\n").slice(0, lines).join("\n") + "\n";
}

function setup(
  text0: string,
  o: {
    host?: MockHost;
    vis?: { from: number; to: number };
    single?: number;
  } = {},
) {
  const host = o.host ?? new MockHost();
  const model = new OverlayModel();
  const sched = new Sched();
  const state = { text: text0 };
  let changed = 0;
  const ctl = new OverlayController({
    host,
    model,
    scheduler: sched,
    getText: () => state.text,
    visibleLines: () => o.vis ?? { from: 1, to: 40 },
    base: () => ({ dialect: "auto", defines: ["DEBUG"] }),
    onChange: () => changed++,
    dev: true,
    localTokens: (a, b) => {
      const hl = new Highlighter();
      return hl
        .run(state.text, {
          withOff: true,
          closedDefines: true,
          defines: [{ name: "DEBUG", value: "" }],
        })
        .tokens.filter((t) => t.e > a && t.s < b);
    },
    singleShotLines: o.single ?? 400,
  });
  const edit = (from: number, toOld: number, ins: string): void => {
    const old = state.text;
    const next = old.slice(0, from) + ins + old.slice(toOld);
    const lf = old.lastIndexOf("\n", from - 1) + 1;
    const nl = old.indexOf("\n", toOld);
    const lineTo = nl < 0 ? old.length : nl + 1;
    const firstLine = old.slice(0, lf).split("\n").length;
    model.edit({
      lineFrom: lf,
      lineTo,
      delta: next.length - old.length,
      firstLine,
      dLines: next.split("\n").length - old.split("\n").length,
    });
    state.text = next;
    ctl.noteEdit();
  };
  return { host, model, sched, ctl, state, edit, changed: () => changed };
}

beforeEach(() => highlightDebug.reset());

describe("overlay controller (mock host)", () => {
  it("reads a small text in one request and agrees with the local tokenizer", async () => {
    const s = setup(read("umpp-forms"));
    s.ctl.schedule();
    await s.sched.flush();
    expect(s.host.calls.map((c) => c.kind)).toEqual(["highlight"]);
    expect(s.model.covers(s.state.text.length)).toBe(true);
    expect(s.changed()).toBeGreaterThan(0);
    expect(highlightDebug.overlays).toBe(1);
    expect(highlightDebug.divergences).toBe(0);
  });

  it("counts a divergence between gmpp and the local tokenizer (dev mode)", async () => {
    const host = new MockHost();
    host.rewrite = (t) => (t.c === "macro-def" ? { ...t, c: "macro-use" } : t);
    const s = setup(read("umpp-forms"), { host });
    s.ctl.schedule();
    await s.sched.flush();
    expect(highlightDebug.divergences).toBeGreaterThan(0);
    expect(highlightDebug.samples[0].local).not.toBe(
      highlightDebug.samples[0].gmpp,
    );
  });

  it("discards a response for an older document version, then reads the new text", async () => {
    const host = new MockHost();
    host.gate = [];
    const s = setup(read("umpp-forms"), { host });
    s.ctl.schedule();
    const first = s.sched.flush();
    await settle();
    expect(s.ctl.inflight).toBe(1);
    // the user types while the request is out
    s.edit(10, 10, "x");
    host.gate.splice(0).forEach((r) => r());
    await first;
    await settle();
    expect(s.ctl.stale).toBe(1);
    expect(s.model.valid.length).toBe(0); // nothing from the old text was applied
    host.gate = null;
    await s.sched.flush();
    expect(s.model.covers(s.state.text.length)).toBe(true);
    expect(highlightDebug.divergences).toBe(0);
  });

  it("reads the visible range first on a big text, then the whole", async () => {
    const text = big(900);
    const s = setup(text, { vis: { from: 300, to: 340 }, single: 100 });
    s.ctl.schedule();
    await s.sched.flush();
    const calls = s.host.calls;
    expect(calls.length).toBe(2);
    expect(calls[0].req.range).toEqual({ fromLine: 280, toLine: 360 });
    expect(calls[1].req.range).toBeUndefined();
    expect(s.model.covers(text.length)).toBe(true);
  });

  it("a first range alone covers just those lines", async () => {
    const text = big(900);
    const host = new MockHost();
    host.gate = [];
    const s = setup(text, { host, vis: { from: 300, to: 340 }, single: 100 });
    s.ctl.schedule();
    const run = s.sched.flush();
    await settle();
    host.gate.splice(0).forEach((r) => r()); // the range answer
    await settle();
    const starts = lineStarts(text);
    expect(s.model.valid.length).toBe(1);
    expect(s.model.valid[0][0]).toBe(starts[279]);
    expect(s.model.valid[0][1]).toBe(starts[360]);
    expect(host.calls.length).toBe(2); // the whole-text request is out, waiting on the gate
    const rest = host.gate.splice(0);
    host.gate = null;
    rest.forEach((r) => r());
    await settle();
    await run;
    expect(s.model.covers(text.length)).toBe(true);
  });

  it("re-reads from the checkpoint before an edit and stops where the state equals the stored one", async () => {
    const text = big(900);
    const s = setup(text, { single: 2000 });
    s.ctl.schedule();
    await s.sched.flush();
    expect(s.model.checkpoints.length).toBeGreaterThan(5);
    s.host.calls.length = 0;
    // a small edit in the middle that changes no state
    const at = s.state.text.indexOf("\n", s.state.text.length / 2) + 1;
    s.edit(at, at, "think hello\n");
    expect(s.model.valid.length).toBeGreaterThan(0); // the other lines keep their tokens: no flash
    await s.sched.flush();
    const kinds = s.host.calls.map((c) => c.kind);
    expect(kinds).toEqual(["lines"]);
    const req = s.host.calls[0].req as LinesRequest;
    const line = s.state.text.slice(0, at).split("\n").length;
    expect(req.fromLine).toBeLessThanOrEqual(line);
    expect(req.fromLine).toBeGreaterThan(line - 70);
    expect(req.toLine).toBeLessThan(line + 80);
    expect(s.model.covers(s.state.text.length)).toBe(true);
    expect(highlightDebug.divergences).toBe(0);
  });

  it("goes on past the next checkpoint while the returned state differs", async () => {
    const text = big(900);
    const s = setup(text, { single: 2000 });
    s.ctl.schedule();
    await s.sched.flush();
    s.host.calls.length = 0;
    const at = s.state.text.indexOf("\n", 4000) + 1;
    s.edit(at, at, "#ifdef NOPE\n"); // opens an #if nothing closes: every later state differs
    await s.sched.flush();
    const lines = s.host.calls.filter((c) => c.kind === "lines");
    // the first call ends at the next checkpoint, where the state differs: the second goes on to the end
    expect(lines.length).toBe(2);
    expect((lines[1].req as LinesRequest).fromLine).toBe(
      (lines[0].req as LinesRequest).toLine + 1,
    );
    expect((lines[1].req as LinesRequest).toLine).toBe(
      s.state.text.split("\n").length - 1,
    );
    expect(s.model.covers(s.state.text.length)).toBe(true);
    expect(highlightDebug.divergences).toBe(0);
  });

  it("wireStateEqual ignores the macro offsets", () => {
    expect(
      wireStateEqual(
        { defs: [{ name: "A", off: 3 }] },
        { defs: [{ name: "A", off: 9 }] },
      ),
    ).toBe(true);
    expect(
      wireStateEqual(
        { defs: [{ name: "A", off: 3 }] },
        { defs: [{ name: "B", off: 3 }] },
      ),
    ).toBe(false);
  });

  it("keeps the tokens of untouched lines when the model maps an edit", () => {
    const text = "think a\nthink b\nthink c\n";
    const m = new OverlayModel();
    const toks = new Highlighter().run(text, {}).tokens;
    m.replace(0, text.length, toks);
    const before = m.toks.length;
    m.edit({ lineFrom: 8, lineTo: 16, delta: 2, firstLine: 2, dLines: 0 });
    expect(m.valid).toEqual([
      [0, 8],
      [18, 26],
    ]);
    expect(m.toks.length).toBeLessThan(before);
    expect(m.toks.length).toBeGreaterThan(0);
    expect(m.toks.every((t) => t.e <= 8 || t.s >= 18)).toBe(true);
  });
});

describe("the CodeMirror extension", () => {
  const make = (doc: string, host?: HighlightHost): EditorView => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    return new EditorView({
      parent,
      state: EditorState.create({
        doc,
        extensions: [
          mushSyntax({
            defines: [{ name: "DEBUG" }],
            overlay: host ? { host, debounceMs: 5, dev: true } : undefined,
          }),
        ],
      }),
    });
  };
  const classes = (v: EditorView): string[] =>
    [...v.contentDOM.querySelectorAll('[class*="gm-"]')].map(
      (e) => e.className + "|" + e.textContent,
    );

  it("paints the local tokens at once, with the same class names as gmpp", () => {
    const v = make("&A o=[add(1,2)] %0\n#if 0\nthink off\n#endif\n@@ note\n");
    const c = classes(v);
    expect(
      c.some((x) => x.startsWith("gm-function") && x.endsWith("|add")),
    ).toBe(true);
    expect(c.some((x) => x.startsWith("gm-attr-name"))).toBe(true);
    expect(c.some((x) => x.startsWith("gm-sub-arg"))).toBe(true);
    expect(c.some((x) => x.includes("gm-f-off"))).toBe(true);
    expect(c.some((x) => x.startsWith("gm-comment-at"))).toBe(true);
    expect(c.some((x) => /gm-bracket gm-d0\|\[/.test(x))).toBe(true);
    v.destroy();
  });

  it("repaints after an edit without a gap (a block comment opened above recolours the lines below)", () => {
    const v = make("think a\nthink b\n");
    expect(classes(v).some((x) => x.startsWith("gm-command"))).toBe(true);
    v.dispatch({ changes: { from: 0, insert: "/@@ " } });
    const c = classes(v);
    expect(c.every((x) => !x.startsWith("gm-command"))).toBe(true);
    expect(c.some((x) => x.startsWith("gm-comment-block"))).toBe(true);
    v.destroy();
  });

  it("adds gmpp overlay tokens when the host answers and never goes unstyled while waiting", async () => {
    const host = new MockHost();
    host.gate = [];
    const v = make("&A o=[add(1,2)]\n#ifdef DEBUG\nthink x\n#endif\n", host);
    await new Promise((r) => setTimeout(r, 30));
    expect(classes(v).length).toBeGreaterThan(3); // local tokens are there while the request waits
    const before = classes(v).join("\n");
    host.gate.splice(0).forEach((r) => r());
    host.gate = null;
    await new Promise((r) => setTimeout(r, 40));
    expect(host.calls.length).toBeGreaterThan(0);
    expect(classes(v).length).toBeGreaterThan(3);
    expect(highlightDebug.divergences).toBe(0);
    expect(classes(v).join("\n")).toBe(before); // the same tokens: the overlay agrees
    v.destroy();
  });

  it("the flag names of tokens come out as gm-f-* classes", () => {
    expect(flagNames(1 | 8)).toEqual(["unknown", "off"]);
  });
});
