import { describe, expect, it } from "vitest";
import corpus from "./fixtures/highlight/parity.corpus.json";
import golden from "./fixtures/highlight/parity.golden.json";
import { CLASS_NAMES, flagNames, highlight } from "../src/lib/mushcode/gmpp";
import type { Options } from "../src/lib/mushcode/gmpp";

// The Go package (gmpp/highlight) is the reference: parity.golden.json holds its tokens for every
// input of parity.corpus.json (the three gmpp testdata files, snippets for every class, and seeded
// mutations of the files). Regenerate with scripts/gen-gmpp-tables.
type Entry = {
  name: string;
  text: string;
  dialect?: Options["dialect"];
  strict?: boolean;
  tier1?: boolean;
  defines?: string[];
};
type GTok = { c: string; s: number; e: number; f?: string[]; d?: number };

export function optionsOf(e: Entry): Options {
  return {
    withOff: true,
    closedDefines: true,
    dialect: e.dialect,
    strict: e.strict,
    tier1: e.tier1,
    defines: (e.defines ?? []).map((name) => ({ name, value: "1" })),
  };
}

const show = (
  text: string,
  t: { c: string; s: number; e: number; f?: string[]; d?: number },
): string =>
  `${t.c}:${JSON.stringify(text.slice(t.s, t.e))}@${t.s}${t.f && t.f.length ? "!" + t.f.join("!") : ""}${t.d ? "^" + t.d : ""}`;

describe("TypeScript highlighter equals the Go tokenizer", () => {
  const gold = golden as unknown as Record<string, GTok[]>;
  it("has a golden for every corpus entry", () => {
    expect((corpus as Entry[]).length).toBeGreaterThan(250);
    for (const e of corpus as Entry[])
      expect(gold[e.name], e.name).toBeDefined();
  });

  it("gives the same class / range / flag / depth sequence on all inputs", () => {
    const bad: string[] = [];
    for (const e of corpus as Entry[]) {
      const got = highlight(e.text, optionsOf(e)).map((t) => ({
        c: CLASS_NAMES[t.c],
        s: t.s,
        e: t.e,
        f: flagNames(t.f) as string[],
        d: t.d,
      }));
      const want = gold[e.name] ?? [];
      const a = got.map((t) => show(e.text, t));
      const b = want.map((t) => show(e.text, t));
      if (a.length !== b.length || a.some((x, i) => x !== b[i])) {
        let k = 0;
        while (k < a.length && k < b.length && a[k] === b[k]) k++;
        bad.push(
          `${e.name}: first difference at token ${k}\n   ts: ${a[k]}\n   go: ${b[k]}\n   text: ${JSON.stringify(e.text.slice(Math.max(0, (want[k]?.s ?? 0) - 20), (want[k]?.s ?? 0) + 30))}`,
        );
      }
    }
    expect(bad.slice(0, 12).join("\n")).toBe("");
  });
});
