/** JSON theme schema: every colour is "#rrggbb" (or #rgb). */
export interface ThemeChrome {
  panel: string;
  panelAlt: string;
  border: string;
  text: string;
  textDim: string;
  accent: string;
  accentText: string;
  danger: string;
  warn: string;
  ok: string;
  // optional: derived from the colours above when a theme does not say (themes/index.ts themeTokens)
  shadow?: string;
  scrim?: string;
  dangerText?: string;
  edit?: string;
  editText?: string;
  tertiary?: string;
  quaternary?: string;
  headerAccent?: string;
  /** The surface behind a row of buttons (the bar above the input line). */
  rowSurface?: string;
}

/** Schema v2, all optional: how things are shaped. A theme without it looks as the client always has. */
export interface ThemeShape {
  radius?: number;
  borderWidth?: number;
  spacing?: number;
  font?: string;
  mono?: string;
  /** The look of a row of buttons that asks for no variant. */
  buttonRow?: 'blocks' | 'pills';
  /** A machined chassis: recessed widget bodies, ridged title strips, accent knobs, a lit active tab. */
  skin?: 'machined';
}
/** The glass look, all optional. Numbers are clamped to their bounds; the player can turn it off (effects.ts). */
export interface ThemeEffects {
  /** Blur behind see-through surfaces, px, 0 to 40. */
  blur?: number;
  /** How solid panels, cards and floating windows are, 0 to 1 (kept solid enough to read the text). */
  cardOpacity?: number;
  borderOpacity?: number;
  shadowIntensity?: number;
  /** Corner radius, px, 0 to 32 (shape.radius wins). */
  radius?: number;
  glowColor?: string;
  /** Title bars, menu and status bar are see-through too. */
  frostedHeader?: boolean;
}
/** A "#rrggbb" colour, or the name of one of the theme's own colours ("panel", "accent", "bg"...). */
type Paint = string;
export interface ThemeWidgets {
  titleBar?: { background?: Paint; text?: Paint };
  card?: { background?: Paint; border?: Paint; radius?: number };
  gauge?: { height?: number; radius?: number };
  tab?: { radius?: number; activeBackground?: Paint; activeText?: Paint; indicator?: Paint };
  /** The Home art's layers (homeArt.ts): recoloured, hidden or replaced by a data: URI picture. */
  homeArt?: { scene?: string; farObject?: string; layers?: Record<string, { hidden?: boolean; color?: string; image?: string }> };
}
/** Where things start in a world the player has not arranged. false turns a side's snap regions off; a number is its share. */
export interface ThemeLayout {
  regions?: Partial<Record<'left' | 'right' | 'top' | 'bottom', boolean | number>>;
  input?: 'text' | 'full';
}

export interface Theme {
  id: string;
  name: string;
  kind: 'dark' | 'light';
  fg: string;
  bg: string;
  cursor: string;
  selection: string;
  link: string;
  ansi: string[]; // exactly 16
  chrome: ThemeChrome;
  shape?: ThemeShape;
  widgets?: ThemeWidgets;
  layout?: ThemeLayout;
  effects?: ThemeEffects;
}

const EFFECT_BOUNDS = { blur: 40, cardOpacity: 1, borderOpacity: 1, shadowIntensity: 1, radius: 32 } as const;

function parseEffects(v: unknown): ThemeEffects {
  const out: ThemeEffects = {};
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error('theme: effects must be an object');
  const o = v as Record<string, unknown>;
  for (const [k, max] of Object.entries(EFFECT_BOUNDS) as [keyof typeof EFFECT_BOUNDS, number][]) {
    const n = o[k];
    if (n === undefined || n === null) continue;
    if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`theme: effects.${k} must be a number`);
    out[k] = Math.min(max, Math.max(0, n));
  }
  if (o.glowColor) out.glowColor = color(o.glowColor, 'effects.glowColor');
  if (o.frostedHeader === true) out.frostedHeader = true;
  return out;
}

const CHROME_OPTIONAL = [
  'shadow',
  'scrim',
  'dangerText',
  'edit',
  'editText',
  'tertiary',
  'quaternary',
  'headerAccent',
  'rowSurface',
] as const;

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const CHROME_KEYS: (keyof ThemeChrome)[] = [
  'panel',
  'panelAlt',
  'border',
  'text',
  'textDim',
  'accent',
  'accentText',
  'danger',
  'warn',
  'ok',
];

function color(v: unknown, path: string): string {
  if (typeof v !== 'string' || !HEX.test(v))
    throw new Error(`theme: ${path} must be a #rgb or #rrggbb colour`);
  return v.toLowerCase();
}

function str(v: unknown, path: string): string {
  if (typeof v !== 'string' || !v.trim()) throw new Error(`theme: ${path} must be a non-empty string`);
  return v;
}

/** Validate untrusted JSON into a Theme. Throws Error with a readable message. */
export function parseTheme(input: unknown): Theme {
  if (typeof input !== 'object' || input === null) throw new Error('theme: expected an object');
  const o = input as Record<string, unknown>;
  const kind = o.kind;
  if (kind !== 'dark' && kind !== 'light') throw new Error('theme: kind must be "dark" or "light"');
  if (!Array.isArray(o.ansi) || o.ansi.length !== 16)
    throw new Error('theme: ansi must be an array of 16 colours');
  const chromeIn = (o.chrome ?? {}) as Record<string, unknown>;
  if (typeof o.chrome !== 'object' || o.chrome === null) throw new Error('theme: chrome is required');
  const chrome = {} as ThemeChrome;
  for (const k of CHROME_KEYS) chrome[k] = color(chromeIn[k], `chrome.${k}`);
  for (const k of CHROME_OPTIONAL) if (chromeIn[k] !== undefined) chrome[k] = color(chromeIn[k], `chrome.${k}`);
  return {
    id: str(o.id, 'id')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-'),
    name: str(o.name, 'name'),
    kind,
    fg: color(o.fg, 'fg'),
    bg: color(o.bg, 'bg'),
    cursor: color(o.cursor, 'cursor'),
    selection: color(o.selection, 'selection'),
    link: color(o.link, 'link'),
    ansi: o.ansi.map((c, i) => color(c, `ansi[${i}]`)),
    chrome,
    // v2: taken as they are; themeTokens and themeLayout use only the values they understand
    ...(isObj(o.shape) ? { shape: o.shape as ThemeShape } : {}),
    ...(isObj(o.widgets) ? { widgets: o.widgets as ThemeWidgets } : {}),
    ...(isObj(o.layout) ? { layout: o.layout as ThemeLayout } : {}),
    ...(o.effects !== undefined && o.effects !== null ? { effects: parseEffects(o.effects) } : {}),
  };
}

const isObj = (v: unknown): v is object => typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseThemeJson(text: string): Theme {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('theme: not valid JSON');
  }
  return parseTheme(data);
}
