import { describe, expect, it } from "vitest";
import {
  CLASS_NAMES,
  FLAG_NAMES,
  TOKEN_CLASSES,
  flagNames,
  highlight,
  syntaxCss,
} from "../src/lib/mushcode/gmpp";
import type { Options } from "../src/lib/mushcode/gmpp";

const nodeFs = "node:fs";
const fs = (await import(/* @vite-ignore */ nodeFs)) as {
  readFileSync(path: string, enc: string): string;
  writeFileSync(path: string, data: string): void;
};
const proc = (
  globalThis as unknown as {
    process: { cwd(): string; env: Record<string, string | undefined> };
  }
).process;
export const PREVIEW = fs.readFileSync(
  `${proc.cwd()}/tests/fixtures/highlight/syntax-preview.mush`,
  "utf8",
);
export const PREVIEW_OPTS: Options = {
  withOff: true,
  closedDefines: true,
  deprecated: new Set(["OLD_NAME", "ADD"]),
};

const show = (text: string): string[] =>
  highlight(text, PREVIEW_OPTS).map(
    (t) =>
      `${CLASS_NAMES[t.c]}${flagNames(t.f)
        .map((f) => "!" + f)
        .join(
          "",
        )}${t.d ? "^" + t.d : ""} ${JSON.stringify(text.slice(t.s, t.e))}`,
  );

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A page that paints text with the editor's classes (what CodeMirror would produce), for the visual check. */
export function previewHtml(
  text: string,
  opts: Options,
  scheme: "dark" | "light",
): string {
  const toks = highlight(text, opts);
  let out = "";
  let pos = 0;
  for (const t of toks) {
    out += esc(text.slice(pos, t.s));
    let cls = `gm-${CLASS_NAMES[t.c]}`;
    FLAG_NAMES.forEach((n, i) => {
      if (t.f & (1 << i)) cls += ` gm-f-${n}`;
    });
    if (["bracket", "brace", "paren"].includes(CLASS_NAMES[t.c]))
      cls += ` gm-d${t.d % 6}`;
    out += `<span class="${cls}">${esc(text.slice(t.s, t.e))}</span>`;
    pos = t.e;
  }
  out += esc(text.slice(pos));
  const bg = scheme === "dark" ? "#14161a" : "#fbfbfa";
  const fg = scheme === "dark" ? "#d4d7dd" : "#24292f";
  return `<!doctype html><meta charset="utf-8"><style>${syntaxCss().replace(":root[style*='color-scheme: light']", scheme === "light" ? ":root" : ":root.never")}
body{margin:0;background:${bg};color:${fg};font:13px/1.5 ui-monospace,Menlo,monospace}
pre{margin:0;padding:14px 18px;white-space:pre-wrap}</style><pre>${out}</pre>`;
}

describe("the syntax preview fixture", () => {
  it("renders every one of the 51 classes (and text)", () => {
    const seen = new Set(
      highlight(PREVIEW, PREVIEW_OPTS).map((t) => CLASS_NAMES[t.c]),
    );
    expect(TOKEN_CLASSES.length).toBe(52);
    const missing = TOKEN_CLASSES.filter((c) => !seen.has(c));
    expect(missing).toEqual([]);
  });

  it("shows every flag at least once", () => {
    const f = new Set(
      highlight(PREVIEW, PREVIEW_OPTS).flatMap((t) => flagNames(t.f)),
    );
    expect([...f].sort()).toEqual([...FLAG_NAMES].sort());
  });

  it("uses all six rainbow levels", () => {
    const deep = "[a(b[c(d[e(f[g(h)])])])]";
    const depths = new Set(
      highlight(`think ${deep}\n`, PREVIEW_OPTS)
        .filter((t) => t.c === CLASS_NAMES.indexOf("bracket"))
        .map((t) => t.d % 6),
    );
    expect(depths.size).toBeGreaterThanOrEqual(3);
    const d = new Set(
      highlight(`think ${"[".repeat(7)}${"]".repeat(7)}\n`, PREVIEW_OPTS).map(
        (t) => t.d % 6,
      ),
    );
    expect(d.size).toBe(6);
  });

  it("matches its snapshot", () => {
    expect(show(PREVIEW).join("\n")).toMatchSnapshot();
  });

  it("writes the visual check pages when SYNTAX_HTML_DIR is set", () => {
    const dir = proc.env.SYNTAX_HTML_DIR;
    if (!dir) return;
    fs.writeFileSync(
      `${dir}/preview-dark.html`,
      previewHtml(PREVIEW, PREVIEW_OPTS, "dark"),
    );
    fs.writeFileSync(
      `${dir}/preview-light.html`,
      previewHtml(PREVIEW, PREVIEW_OPTS, "light"),
    );
  });
});
