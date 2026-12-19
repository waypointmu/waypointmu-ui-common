import { describe, expect, it } from "vitest";
import { BUILTIN_THEMES } from "./themes-fixture";
import {
  BRACKET_COLORS,
  CLASS_NAMES,
  TOKEN_CLASSES,
  colorOf,
  groupOf,
  syntaxCss,
  textColors,
} from "../src/lib/mushcode/gmpp";
import type { Scheme } from "../src/lib/mushcode/gmpp";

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
const cssPath = `${proc.cwd()}/src/styles/mushsyntax.css`;

const lum = (hex: string): number => {
  let h = hex.replace("#", "");
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("syntax colours", () => {
  it("src/styles/mushsyntax.css is generated from palette.ts", () => {
    if (proc.env.UPDATE_SYNTAX_CSS) fs.writeFileSync(cssPath, syntaxCss());
    expect(fs.readFileSync(cssPath, "utf8")).toBe(syntaxCss());
  });

  it("colours every class and has a rule for each", () => {
    const css = syntaxCss();
    for (const c of TOKEN_CLASSES) {
      if (c === "text") continue;
      expect(colorOf(c, "dark"), c).toMatch(/^#[0-9a-f]{6}$/);
      expect(colorOf(c, "light"), c).toMatch(/^#[0-9a-f]{6}$/);
      expect(groupOf(c), c).toBeDefined();
      expect(css).toContain(`.gm-${c} {`);
      expect(css).toContain(`--gm-${c}:`);
    }
    expect(TOKEN_CLASSES.length).toBe(CLASS_NAMES.length - 1);
    for (const f of [
      "unknown",
      "deprecated",
      "dynamic",
      "off",
      "lazy",
      "broken",
      "dropped",
    ])
      expect(css).toContain(`.gm-f-${f}`);
    expect(BRACKET_COLORS.dark.length).toBe(6);
    expect(BRACKET_COLORS.light.length).toBe(6);
  });

  it("uses a distinct look for flags: wavy unknown, struck deprecated, italic dynamic, dimmed off, tinted lazy", () => {
    const css = syntaxCss();
    expect(css).toMatch(/\.gm-f-unknown \{[^}]*wavy/);
    expect(css).toMatch(/\.gm-f-deprecated \{[^}]*line-through/);
    expect(css).toMatch(/\.gm-f-dynamic \{[^}]*italic/);
    expect(css).toMatch(/\.gm-f-off \{[^}]*opacity/);
    expect(css).toMatch(/\.gm-f-lazy \{[^}]*background/);
  });

  it.each(BUILTIN_THEMES.map((t) => [t.id, t] as const))(
    "every text colour is >= 4.5:1 on the %s theme",
    (_id, t) => {
      const scheme: Scheme = t.kind === "light" ? "light" : "dark";
      const low = textColors(scheme)
        .map((c) => ({ ...c, ratio: contrast(c.color, t.bg) }))
        .filter((c) => c.ratio < 4.5)
        .map((c) => `${c.name} ${c.color} on ${t.bg} = ${c.ratio.toFixed(2)}`);
      expect(low).toEqual([]);
    },
  );

  it("keeps comments dimmer than code but readable, and directives apart from MUSH code", () => {
    for (const s of ["dark", "light"] as Scheme[]) {
      const bg = s === "dark" ? "#14161a" : "#fbfbfa";
      const fg = s === "dark" ? "#d4d7dd" : "#24292f";
      const cm = colorOf("comment-hash", s) as string;
      expect(contrast(cm, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(cm, bg)).toBeLessThan(contrast(fg, bg));
      const dirs = new Set(
        ["directive", "directive-cond", "directive-gmpp", "marker"].map((c) =>
          colorOf(c as never, s),
        ),
      );
      const mush = new Set(
        ["function", "command", "attr-name", "object", "sub-arg"].map((c) =>
          colorOf(c as never, s),
        ),
      );
      for (const d of dirs) expect(mush.has(d), `${d} in ${s}`).toBe(false);
    }
  });
});
