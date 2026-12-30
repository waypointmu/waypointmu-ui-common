import type { ReactNode } from 'react';
import type { Theme } from '../../themes/schema';

/*
 * What stands where the default Home art has its ringed planet: one small, quiet decorator a scene, drawn
 * about (0, 0) within roughly 440 x 240 of the art's 2400 x 1018. Only this changes with a theme; the beacon
 * and the composition do not. Colours come from home-hero.css: hd-main and hd-alt fill, hd-line and
 * hd-altline stroke, hd-night is the ground colour (to cut a shape out).
 */
const pine = (x: number, y: number, h: number) => {
  const w = h * 0.3;
  return `M${x} ${y - h}L${x + w * 0.55} ${y - h * 0.62}H${x + w * 0.25}L${x + w * 0.8} ${y - h * 0.3}H${x + w * 0.4}L${x + w} ${y}H${x - w}L${x - w * 0.4} ${y - h * 0.3}H${x - w * 0.8}L${x - w * 0.25} ${y - h * 0.62}H${x - w * 0.55}Z`;
};

/** x, width, height of the towers on the skyline's ground line (y = 100). */
const TOWERS = [[-200, 36, 70], [-160, 30, 128], [-126, 46, 96], [-76, 34, 178], [-38, 28, 118], [-6, 52, 150], [50, 30, 92], [84, 40, 190], [128, 32, 108], [164, 44, 64]];

const points = (n: number, long: number, short: number, turn = 0) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = ((i * 180) / n + turn - 90) * (Math.PI / 180);
    const r = i % 2 ? short : long;
    return `${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');

export const SCENES = {
  dungeon: (
    <>
      <circle className="hd-alt" cx="20" cy="-6" r="92" opacity=".22" />
      {/* a dragon crossing the moon: near wing, far wing, one line of neck, body and tail */}
      <path className="hd-main" opacity=".55" d="M6 -6C-4 -52 -34 -88 -86 -104C-70 -82 -68 -70 -70 -58C-58 -66 -46 -64 -38 -52C-30 -60 -18 -56 -12 -42C-8 -30 -4 -20 -6 -4Z" />
      <path className="hd-main" d="M148 -40C160 -46 172 -44 186 -32L170 -30L180 -22C166 -18 156 -20 148 -26C134 -30 122 -22 110 -6C96 12 76 24 50 24C20 24 0 18 -24 24C-64 34 -88 62 -130 62C-154 62 -172 52 -184 38L-206 40L-188 22L-182 4C-176 28 -160 46 -134 46C-100 46 -78 14 -36 2C-16 -4 4 -6 24 -4C52 -2 76 -8 96 -28C110 -42 124 -52 138 -50L132 -66L148 -52L156 -68L156 -48Z" />
      <path className="hd-main" d="M18 2C22 -44 48 -86 106 -108C90 -84 88 -70 90 -56C76 -66 64 -62 58 -48C48 -56 36 -52 32 -38C28 -26 30 -12 46 4Z" />
      <path className="hd-line" strokeWidth="6" d="M36 22L30 44L40 50M70 20L72 40L84 44" />
    </>
  ),
  'sci-fi': (
    <>
      <g transform="rotate(-16)">
        <ellipse className="hd-line" rx="150" ry="48" strokeWidth="14" opacity=".55" />
        <ellipse className="hd-altline" rx="166" ry="56" strokeWidth="2.5" opacity=".6" />
        <path className="hd-line" strokeWidth="5" opacity=".6" d="M-150 0H150M0 -48V48" />
        <path className="hd-line" strokeWidth="6" d="M0 -110V-30M0 30V104" />
        <rect className="hd-main" x="-34" y="-30" width="68" height="60" rx="26" />
        <rect className="hd-alt" x="-58" y="-112" width="50" height="22" rx="3" opacity=".7" />
        <rect className="hd-alt" x="8" y="-112" width="50" height="22" rx="3" opacity=".7" />
        <circle className="hd-alt" cx="0" cy="108" r="7" />
      </g>
    </>
  ),
  parchment: (
    <>
      <circle className="hd-line" r="104" strokeWidth="4" />
      <circle className="hd-line" r="92" strokeWidth="10" strokeDasharray="2 22" strokeLinecap="butt" opacity=".8" />
      <polygon className="hd-alt" points={points(4, 76, 18, 45)} opacity=".7" />
      <polygon className="hd-main" points={points(4, 122, 20)} />
      <path className="hd-night" d="M0 -122L0 0L-14.1 -14.1ZM122 0L0 0L14.1 -14.1ZM0 122L0 0L14.1 14.1ZM-122 0L0 0L-14.1 14.1Z" opacity=".55" />
      <circle className="hd-night" r="9" />
      <path className="hd-line" strokeWidth="5" d="M-11 -132V-156L11 -132V-156" />
    </>
  ),
  cyberpunk: (
    <>
      <circle className="hd-alt" cx="10" cy="-16" r="88" opacity=".55" />
      <path className="hd-night" d="M-90 -6H110M-90 14H110M-90 34H110M-90 54H110" stroke="none" />
      <path className="hd-nightline" strokeWidth="7" d="M-90 4H110M-90 24H110M-90 44H110" />
      {TOWERS.map(([x, w, h]) => (
        <g key={x}>
          <rect className="hd-night" x={x} y={100 - h} width={w} height={h} />
          <rect className="hd-line" x={x} y={100 - h} width={w} height={h} strokeWidth="2.5" opacity=".7" />
          <path className="hd-altline" strokeWidth="5" strokeDasharray="4 16" opacity=".75" d={`M${x + w / 2} ${112 - h}V92`} />
        </g>
      ))}
      <path className="hd-line" strokeWidth="3" d="M-59 -78V-112M104 -90V-118M-220 100H226" />
      <path className="hd-altline" strokeWidth="2.5" opacity=".6" d="M-190 116H196M-140 130H150" />
    </>
  ),
  'deep-sea': (
    <>
      <path className="hd-main" d="M-78 -8C-78 -62 -42 -96 2 -96S82 -62 82 -8C68 4 56 -10 42 -2S16 8 2 -4S-24 -10 -38 0S-64 2 -78 -8Z" opacity=".75" />
      <path className="hd-altline" strokeWidth="3" opacity=".7" d="M-52 -46C-40 -72 -16 -84 8 -84" />
      <path className="hd-line" strokeWidth="5" opacity=".75" d="M-54 0C-72 34 -38 56 -58 104M-24 0C-12 36 -40 62 -22 112M10 0C-6 30 28 58 8 100M42 0C58 34 28 52 46 96M68 -2C88 22 68 46 84 72" />
      {[[138, -70, 13], [164, -104, 7], [-136, 40, 10], [-160, 6, 5], [128, 40, 6]].map(([x, y, r]) => (
        <circle key={`${x}`} className="hd-altline" cx={x} cy={y} r={r} strokeWidth="3" />
      ))}
    </>
  ),
  forest: (
    <>
      <circle className="hd-alt" cx="40" cy="-46" r="56" opacity=".75" />
      <circle className="hd-night" cx="66" cy="-62" r="50" />
      <path className="hd-main" opacity=".5" d={[pine(-134, 96, 104), pine(-64, 92, 132), pine(78, 92, 122), pine(146, 96, 92)].join('')} />
      <path className="hd-main" d={[pine(-170, 106, 76), pine(-102, 108, 120), pine(-28, 106, 90), pine(32, 108, 138), pine(112, 108, 84), pine(178, 106, 62)].join('')} />
      {[[-84, -40], [-40, -76], [142, -18], [-148, -22]].map(([x, y]) => (
        <circle key={x} className="hd-alt" cx={x} cy={y} r="4" />
      ))}
    </>
  ),
} satisfies Record<string, ReactNode>;

export type Scene = keyof typeof SCENES | 'space';

/** A theme names its scene (`widgets.homeArt.scene`), or has one by its id; else the planet. */
export function sceneOf(theme: Theme): Scene {
  const named = theme.widgets?.homeArt?.scene ?? theme.id;
  return Object.hasOwn(SCENES, named) ? (named as Scene) : 'space';
}
