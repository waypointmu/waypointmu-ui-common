/**
 * Dev-time only: packs a chosen set of FIGlet fonts (.flf, from the `figlet` npm devDependency) into one compact JSON file,
 * src/a11y/speechfilter/fonts/figlet-fonts.json, for the offline ASCII art decoder. Run: node scripts/build-figlet-fonts.mjs
 *
 * Only fonts whose own header carries the figlet distribution's permission line
 * ("Permission is hereby given to modify this font, as long as the modifier's name is placed on a comment line.")
 * are accepted; any other font is refused here, so a font of unclear licence cannot be bundled by accident.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'node_modules', 'figlet', 'fonts');
const OUT = join(root, 'src', 'a11y', 'speechfilter', 'fonts', 'figlet-fonts.json');
const PERMISSION = 'Permission is hereby given to modify this font';

/**
 * Fonts of the original FIGlet 2.x distribution and its contributed fonts: each header names a known author and carries the permission
 * line. Fonts of other collections (pseudonymous authors, unclear provenance) also carry that line, but they are not bundled until
 * the owner has decided about them: see EXCLUDED and docs/ascii-art-decoding.md.
 */
export const BUNDLED = [
  'Standard', 'Big', 'Slant', 'Small', 'Block', 'Shadow', 'Speed', 'Doom', 'Mini', 'Script', 'Small Slant', 'Small Shadow', 'Small Script',
  'Lean', 'Bubble', 'Digital', 'Epic', 'Graceful', 'Wavy',
];

/** Fonts that were tried and left out only because their origin is not clear enough (they decode fine, the data is not shipped). */
export const EXCLUDED = ['Chiseled', 'Cola', 'Diet Cola', 'Soft', 'Rammstein', 'Varsity', 'Twisted', 'Train', 'Star Strips', 'Swamp Land', 'Muzzle', 'Impossible', 'Braced', 'Puzzle', 'Sweet', 'Lil Devil', 'Modular'];

/** The characters the decoder can name: space, letters, digits and a little punctuation. */
export const ALPHABET = ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,!?\'-&:';

function parse(name) {
  const text = readFileSync(join(dir, name + '.flf'), 'utf8').replace(/\r\n?/g, '\n');
  if (!text.includes(PERMISSION)) throw new Error(`${name}: no permission line in the header, not bundled`);
  const lines = text.split('\n');
  const head = lines[0];
  if (!head.startsWith('flf2a')) throw new Error(`${name}: not a FIGfont`);
  const hb = head[5];
  const f = head.slice(6).trim().split(/\s+/).map(Number);
  const [height, , , oldLayout, comments] = f;
  const fullLayout = f.length >= 7 ? f[6] : null;
  const author = (lines[1] ?? '').replace(/^Author\s*:\s*/i, '').replace(/\s+by\s+/i, ' by ').trim();
  if (author === '') throw new Error(`${name}: the header names no author, not bundled`);
  const glyph = (code) => {
    const start = 1 + comments + (code - 32) * height;
    const rows = [];
    for (let i = 0; i < height; i++) {
      let l = lines[start + i];
      if (l === undefined) return null;
      const end = l.trimEnd().slice(-1);
      // the end mark: one on every row but the last of a glyph, two on the last row
      const re = new RegExp(`${end.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${i === height - 1 ? '{1,2}' : ''}\\s*$`);
      rows.push(l.replace(re, ''));
    }
    return rows;
  };
  const g = [];
  for (const ch of ALPHABET) {
    const rows = glyph(ch.charCodeAt(0));
    if (!rows) throw new Error(`${name}: missing glyph ${ch}`);
    g.push(rows.join('\n'));
  }
  return { id: name, h: height, hb, ol: oldLayout, ...(fullLayout === null ? {} : { fl: fullLayout }), by: author.slice(0, 60), g };
}

const fonts = BUNDLED.map(parse);
const json = JSON.stringify({ alphabet: ALPHABET, fonts });
writeFileSync(OUT, json + '\n');
console.log(`${fonts.length} fonts, ${json.length} bytes -> ${OUT}`);
