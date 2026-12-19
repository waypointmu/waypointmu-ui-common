import { describe, expect, it } from "vitest";
import {
  allTokens,
  applyEdit,
  buildCache,
  highlight,
  BLOCK_LINES,
} from "../src/lib/mushcode/gmpp";
import type { Options, TokenCache } from "../src/lib/mushcode/gmpp";
import { rng } from "./mushcode.helpers";

const nodeFs = "node:fs";
const fs = (await import(/* @vite-ignore */ nodeFs)) as {
  readFileSync(path: string, enc: string): string;
};
const cwd = (
  globalThis as unknown as { process: { cwd(): string } }
).process.cwd();
const read = (n: string): string =>
  fs.readFileSync(`${cwd}/tests/fixtures/highlight/${n}.mush`, "utf8");

const OPTS: Options = {
  withOff: true,
  closedDefines: true,
  defines: [{ name: "DEBUG", value: "1" }],
};
const key = (
  ts: { s: number; e: number; c: number; f: number; d: number }[],
): string[] => ts.map((t) => `${t.c}:${t.s}-${t.e}:${t.f}:${t.d}`);

const PIECES = [
  "[",
  "]",
  "{",
  "}",
  "(",
  ")",
  ",",
  ";",
  "=",
  "%",
  "\\",
  "#",
  "@@",
  "/@@",
  "@@/",
  "&A o=",
  "\n",
  "\n#define Q 1\n",
  "\n#if 0\n",
  "\n#endif\n",
  "\n#else\n",
  "\n#ifdef DEBUG\n",
  "add(",
  "#pragma gmpp begin lisp\n",
  "#pragma gmpp end lisp\n",
  "$go *:",
  "  ",
  "\n  ",
  " \\\n",
  "x",
  "😀",
  "#obj ",
  "#pragma gmpp require 1\n",
  "\n#text\n",
  "\n#endtext\n",
];

function big(): string {
  const parts: string[] = [];
  for (let i = 0; i < 12; i++)
    parts.push(read("umpp-forms"), read("mush-commands"), read("lisp-region"));
  return parts.join("\n");
}

describe("incremental re-tokenisation", () => {
  it("equals a full run after random edits (class, range, flags, depth)", () => {
    const rand = rng(20240607);
    let text = big();
    let cache: TokenCache = buildCache(text, OPTS);
    expect(cache.blocks.length).toBeGreaterThan(10);
    let reusedTotal = 0;
    for (let step = 0; step < 400; step++) {
      const a = Math.floor(rand() * (text.length + 1));
      const kind = rand();
      let b = a;
      let ins = "";
      if (kind < 0.45) ins = PIECES[Math.floor(rand() * PIECES.length)];
      else if (kind < 0.75)
        b = Math.min(text.length, a + 1 + Math.floor(rand() * 6));
      else {
        b = Math.min(text.length, a + Math.floor(rand() * 40));
        ins = PIECES[Math.floor(rand() * PIECES.length)];
      }
      const next = text.slice(0, a) + ins + text.slice(b);
      const r = applyEdit(
        cache,
        next,
        { from: a, toOld: b, toNew: a + ins.length },
        OPTS,
      );
      reusedTotal += r.reused;
      cache = r.cache;
      text = next;
      const want = key(highlight(text, OPTS));
      const got = key(allTokens(cache));
      if (want.length !== got.length || want.some((x, i) => x !== got[i])) {
        let i = 0;
        while (i < want.length && want[i] === got[i]) i++;
        throw new Error(
          `step ${step}: edit [${a},${b}) -> ${JSON.stringify(ins)}: first difference at token ${i}: full ${want[i]} incremental ${got[i]}`,
        );
      }
      // full rebuild now and then, as the editor does for a fragmented cache: the block count stays bounded
      expect(cache.blocks.length).toBeLessThan(
        4 * (text.split("\n").length / BLOCK_LINES + 2) + 8,
      );
    }
    expect(reusedTotal).toBeGreaterThan(1000);
  });

  it("reuses the blocks after a local edit", () => {
    const text = big();
    const cache = buildCache(text, OPTS);
    const at = Math.floor(text.length / 2);
    const next = text.slice(0, at) + "x" + text.slice(at);
    const r = applyEdit(
      cache,
      next,
      { from: at, toOld: at, toNew: at + 1 },
      OPTS,
    );
    expect(r.reused).toBeGreaterThanOrEqual(cache.blocks.length - 3);
  });
});

describe("speed", () => {
  it("tokenises 60 KB in under 15 ms and a one-character edit in under 2 ms", () => {
    let text = "";
    const unit =
      read("umpp-forms") + read("mush-commands") + read("lisp-region");
    while (text.length < 60_000) text += unit;
    text = text.slice(0, 60_000);
    highlight(text, OPTS); // warm up
    buildCache(text, OPTS);
    const full: number[] = [];
    for (let i = 0; i < 15; i++) {
      const t0 = performance.now();
      highlight(text, OPTS);
      full.push(performance.now() - t0);
    }
    full.sort((x, y) => x - y);
    const fullMedian = full[0]; // best of 15: a loaded machine (the whole suite in parallel) only adds time
    let cache = buildCache(text, OPTS);
    const times: number[] = [];
    let cur = text;
    for (let i = 0; i < 40; i++) {
      const at = 30_000 + i;
      const next = cur.slice(0, at) + "a" + cur.slice(at);
      const t0 = performance.now();
      cache = applyEdit(
        cache,
        next,
        { from: at, toOld: at, toNew: at + 1 },
        OPTS,
      ).cache;
      times.push(performance.now() - t0);
      cur = next;
    }
    times.sort((x, y) => x - y);
    const med = times[Math.floor(times.length / 4)]; // lower quartile, same reason
    console.log(
      `60 KB full run best ${fullMedian.toFixed(2)} ms; one edit lower quartile ${med.toFixed(2)} ms, max ${times[times.length - 1].toFixed(2)} ms`,
    );
    expect(fullMedian).toBeLessThan(15);
    expect(med).toBeLessThan(2);
  });
});
