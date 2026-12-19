/**
 * Colours of the 51 token classes (+ `text`) for the dark and the light themes, in groups.
 *
 * Source of truth for src/styles/mushsyntax.css (tests/mushcode.gmpp.theme.test.ts checks the file
 * equals `syntaxCss()`; run with UPDATE_SYNTAX_CSS=1 to rewrite it). Every text colour is >= 4.5:1
 * on the background of every built-in theme of its kind (the same test).
 *
 * Themes and users override with CSS variables: `--gm-<class>` for one class (`--gm-function`), or
 * `--gmg-<group>` for a group (`--gmg-comments`); a group variable is what the class variables
 * fall back to, so `applyPalette` can restyle a whole family with one value.
 */
import { TOKEN_CLASSES, type ClassName } from "./classes";

export type Scheme = "dark" | "light";

export const GROUPS = [
  "comments",
  "preprocessor",
  "macros",
  "literals",
  "commands",
  "names",
  "functions",
  "substitutions",
  "patterns",
  "lisp",
] as const;
export type Group = (typeof GROUPS)[number];

export const GROUP_LABELS: Record<Group, string> = {
  comments: "Comments",
  preprocessor: "Directives, pragmas, markers",
  macros: "Macros",
  literals: "Strings, numbers, escapes",
  commands: "Commands and punctuation",
  names: "Objects, attributes, flags",
  functions: "Functions",
  substitutions: "Substitutions (%0 %q0 %#)",
  patterns: "Patterns and triggers",
  lisp: "Lisp",
};

interface Entry {
  group: Group;
  dark: string;
  light: string;
  /** extra look: b bold, i italic, u underline dotted, s strikethrough */
  style?: string;
}

const T: Record<Exclude<ClassName, "none" | "text">, Entry> = {
  "comment-block": {
    group: "comments",
    dark: "#8794a6",
    light: "#586474",
    style: "i",
  },
  "comment-at": {
    group: "comments",
    dark: "#8794a6",
    light: "#586474",
    style: "i",
  },
  "comment-hash": {
    group: "comments",
    dark: "#8794a6",
    light: "#586474",
    style: "i",
  },
  marker: {
    group: "preprocessor",
    dark: "#2fd4b8",
    light: "#196c5e",
    style: "b",
  },
  "marker-arg": { group: "preprocessor", dark: "#86e8d6", light: "#176d5d" },
  directive: {
    group: "preprocessor",
    dark: "#ff79b0",
    light: "#c20553",
    style: "b",
  },
  "directive-cond": {
    group: "preprocessor",
    dark: "#ff9ec4",
    light: "#c2054f",
    style: "b",
  },
  "directive-gmpp": {
    group: "preprocessor",
    dark: "#ff8fe0",
    light: "#b80586",
    style: "b",
  },
  pragma: {
    group: "preprocessor",
    dark: "#b79cff",
    light: "#4106e0",
    style: "b",
  },
  "pragma-word": { group: "preprocessor", dark: "#cdb8ff", light: "#4606e0" },
  "pragma-arg": { group: "preprocessor", dark: "#a8b4f0", light: "#263fc0" },
  "macro-def": {
    group: "macros",
    dark: "#f4b942",
    light: "#7f580b",
    style: "b",
  },
  "macro-param": {
    group: "macros",
    dark: "#f7a072",
    light: "#a5420e",
    style: "i",
  },
  "macro-use": { group: "macros", dark: "#f0c46a", light: "#7f5a10" },
  "macro-builtin": {
    group: "macros",
    dark: "#ffd98a",
    light: "#815803",
    style: "i",
  },
  "include-path": {
    group: "literals",
    dark: "#7fdc9b",
    light: "#216e38",
    style: "u",
  },
  string: { group: "literals", dark: "#a6e08e", light: "#376e21" },
  number: { group: "literals", dark: "#f2a65a", light: "#94520f" },
  operator: { group: "commands", dark: "#b8c4d8", light: "#4c6185" },
  escape: { group: "literals", dark: "#ff8f6b", light: "#b83005", style: "b" },
  continuation: {
    group: "literals",
    dark: "#ff6b9a",
    light: "#c20541",
    style: "b",
  },
  command: { group: "commands", dark: "#ffd25e", light: "#7c5a03", style: "b" },
  "command-switch": {
    group: "commands",
    dark: "#e6b86a",
    light: "#805a19",
    style: "i",
  },
  "attr-name": { group: "names", dark: "#5ad1d9", light: "#1d6c72" },
  object: { group: "names", dark: "#7fb8ff", light: "#055ecc" },
  flag: { group: "names", dark: "#c79bf2", light: "#741fc7" },
  function: { group: "functions", dark: "#61b0ff", light: "#0561bd" },
  "function-effect": {
    group: "functions",
    dark: "#ff7b72",
    light: "#c21105",
    style: "b",
  },
  // brackets, braces and parentheses take the rainbow colour of their depth (BRACKET_COLORS)
  bracket: { group: "commands", dark: "#ffd866", light: "#7c5d03" },
  brace: { group: "commands", dark: "#ffd866", light: "#7c5d03" },
  paren: { group: "commands", dark: "#ffd866", light: "#7c5d03" },
  comma: { group: "commands", dark: "#9aa7bd", light: "#54637d" },
  semicolon: {
    group: "commands",
    dark: "#ff9f68",
    light: "#a94004",
    style: "b",
  },
  equals: { group: "commands", dark: "#ffa657", light: "#9a4b04", style: "b" },
  "sub-arg": { group: "substitutions", dark: "#86e57f", light: "#1f701a" },
  "sub-reg": { group: "substitutions", dark: "#52e3b4", light: "#157052" },
  "sub-var": { group: "substitutions", dark: "#b4e86a", light: "#476c13" },
  "sub-obj": { group: "substitutions", dark: "#6fd6e8", light: "#166a79" },
  "sub-char": { group: "substitutions", dark: "#ffb47a", light: "#9f4804" },
  "sub-color": { group: "substitutions", dark: "#ff8ad8", light: "#b8057c" },
  "sub-iter": { group: "substitutions", dark: "#f0e06a", light: "#6d610e" },
  trigger: { group: "patterns", dark: "#ff6ec7", light: "#bd0576", style: "b" },
  pattern: { group: "patterns", dark: "#ffe28a", light: "#7c5e03" },
  wildcard: {
    group: "patterns",
    dark: "#ff9a62",
    light: "#a93f04",
    style: "b",
  },
  "color-name": { group: "names", dark: "#ff8ad8", light: "#b8057c" },
  "lock-key": { group: "names", dark: "#e6a1ff", light: "#9e05d6" },
  "lisp-form": { group: "lisp", dark: "#c792ea", light: "#8229bd", style: "b" },
  "lisp-symbol": { group: "lisp", dark: "#82aaff", light: "#064ce0" },
  "lisp-const": { group: "lisp", dark: "#f78c6c", light: "#b3340e" },
  "lisp-quote": {
    group: "lisp",
    dark: "#89ddff",
    light: "#046890",
    style: "b",
  },
  "lisp-comment": {
    group: "comments",
    dark: "#8794a6",
    light: "#586474",
    style: "i",
  },
};

/** The six rainbow colours of nested [ ] { } ( ), by depth (cycling). */
export const BRACKET_COLORS: Record<Scheme, readonly string[]> = {
  dark: ["#ffd866", "#ff8fc8", "#78dce8", "#a9dc76", "#ab9df2", "#fc9867"],
  light: ["#7c5d03", "#bd0563", "#176d77", "#456c1e", "#3b1fc6", "#ab3d08"],
};

export function colorOf(cls: ClassName, scheme: Scheme): string | undefined {
  const e = T[cls as keyof typeof T];
  return e ? e[scheme] : undefined;
}
export function groupOf(cls: ClassName): Group | undefined {
  return T[cls as keyof typeof T]?.group;
}

/** Every colour that is used for text on the editor background (the contrast test walks it). */
export function textColors(scheme: Scheme): { name: string; color: string }[] {
  const out: { name: string; color: string }[] = [];
  for (const c of TOKEN_CLASSES) {
    const col = colorOf(c, scheme);
    if (col) out.push({ name: c, color: col });
  }
  BRACKET_COLORS[scheme].forEach((color, i) =>
    out.push({ name: `bracket-depth-${i}`, color }),
  );
  return out;
}

/** The CSS variable tokens of the extra looks, not colours. */
const decl = (s: string | undefined): string => {
  const d: string[] = [];
  if (s?.includes("b")) d.push("font-weight: 600");
  if (s?.includes("i")) d.push("font-style: italic");
  if (s?.includes("u"))
    d.push("text-decoration: underline dotted; text-underline-offset: 3px");
  return d.join("; ");
};

/** The text of src/styles/mushsyntax.css. */
export function syntaxCss(): string {
  const names = Object.keys(T) as (keyof typeof T)[];
  const vars = (scheme: Scheme): string =>
    [
      ...names.map(
        (n) => `  --gm-${n}: var(--gmg-${T[n].group}, ${T[n][scheme]});`,
      ),
      ...BRACKET_COLORS[scheme].map(
        (c, i) => `  --gm-depth-${i}: var(--gmg-brackets, ${c});`,
      ),
    ].join("\n");
  const rules = names
    .map((n) => {
      const extra = decl(T[n].style);
      return `.gm-${n} {\n  color: var(--gm-${n});${extra ? `\n  ${extra};` : ""}\n}`;
    })
    .join("\n");
  const depth = BRACKET_COLORS.dark
    .map((_, i) => `.gm-d${i} {\n  color: var(--gm-depth-${i});\n}`)
    .join("\n");
  return `/*
 * Syntax colours of the MUSH / umpp editor (src/lib/mushcode/gmpp). GENERATED from palette.ts by
 * tests/mushcode.gmpp.theme.test.ts (UPDATE_SYNTAX_CSS=1): edit palette.ts, not this file.
 *
 * Override one class with --gm-<class>, a whole group with --gmg-<group>, a bracket level with
 * --gmg-brackets; a theme or the user's settings can set them on :root or on an editor.
 * Dark values are the default; light themes set color-scheme: light on <html>.
 */
:root {
${vars("dark")}
  --gm-off-opacity: 0.45;
  --gm-lazy-tint: rgba(128, 160, 255, 0.1);
  --gm-problem: var(--ui-danger, #e5484d);
  --gm-warn: var(--ui-warn, #e5a13b);
}
:root[style*='color-scheme: light'] {
${vars("light")}
  --gm-lazy-tint: rgba(40, 80, 200, 0.07);
}

${rules}
.gm-bracket,
.gm-brace,
.gm-paren {
  font-weight: 500;
}
${depth}

/* flags */
.gm-f-unknown {
  text-decoration: underline wavy var(--gm-warn);
  text-underline-offset: 3px;
}
.gm-f-deprecated {
  text-decoration: line-through;
}
.gm-f-dynamic {
  font-style: italic;
}
.gm-f-lazy {
  background: var(--gm-lazy-tint);
  border-radius: 2px;
}
.gm-f-off {
  opacity: var(--gm-off-opacity);
}
.gm-f-broken {
  text-decoration: underline wavy var(--gm-problem);
  text-underline-offset: 3px;
  background: color-mix(in srgb, var(--gm-problem) 14%, transparent);
}
.gm-f-dropped {
  text-decoration: line-through;
  opacity: 0.6;
}
`;
}

/**
 * Sets the colours the user prefers on an element (the editor's host, or <html>): a group colour
 * for each group given; a missing group falls back to the default palette. Pass `{}` to reset.
 */
export function applyPalette(
  el: HTMLElement,
  groups: Partial<Record<Group | "brackets", string>>,
): void {
  for (const g of [...GROUPS, "brackets"] as const) {
    const v = groups[g];
    if (v) el.style.setProperty(`--gmg-${g}`, v);
    else el.style.removeProperty(`--gmg-${g}`);
  }
}
