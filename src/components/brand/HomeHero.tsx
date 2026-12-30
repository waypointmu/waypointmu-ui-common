import { useId, type CSSProperties, type ReactNode } from 'react';
import * as G from '../../assets/brand/geometry';
import { homeArtOf, type HomeLayer, type HomeLayerStyle } from '../../themes/homeArt';
import { useTheme } from '../../state/hooks';
import { SCENES, sceneOf, type Scene } from './homeScenes';
import './home-hero.css';

/*
 * The Home art as SVG, matched by hand to art/home-hero.webp: the same composition and faintness, in named
 * layers a theme can recolour, hide or replace (themes/homeArt.ts).
 */
type Styles = Partial<Record<HomeLayer, HomeLayerStyle>>;

export function HomeHero() {
  const theme = useTheme();
  return <HeroArt art={homeArtOf(theme)} scene={sceneOf(theme)} />;
}

/** Where a theme's picture goes when it replaces a layer: x, y, width, height of 2400 x 1018. */
const BOX: Record<HomeLayer, [number, number, number, number]> = {
  stars: [0, 0, 2400, 1018],
  rings: [180, 150, 1420, 720],
  streaks: [100, 200, 2050, 660],
  route: [230, 430, 1650, 470],
  far: [1780, 230, 440, 220],
  corners: [1750, 420, 620, 580],
  coreGlow: [700, 440, 250, 250],
  beacon: [700, 340, 250, 340],
};

const STARS = [[1569, 381], [1465, 475], [1903, 598], [2090, 568], [2212, 507], [1380, 753], [1488, 760], [1446, 873], [1710, 859], [1890, 926], [732, 930], [1754, 221], [1616, 214], [2244, 309], [2268, 132], [400, 908], [1330, 433], [436, 275], [265, 418], [1055, 203]];
/** x1, x2, y */
const STREAKS = [[118, 228, 365], [240, 358, 504], [245, 410, 690], [1248, 1466, 223], [1418, 1532, 251], [2100, 2210, 741], [1915, 2110, 822], [1232, 1340, 842]];
const CORNER = 'M2367 435V925C2367 960 2340 983 2306 983H1768';

export function HeroArt({ art = {}, scene = 'space' }: { art?: Styles; scene?: Scene }) {
  const decorator = scene === 'space' ? null : SCENES[scene];
  const u = useId().replace(/:/g, '');
  const url = (n: string) => `url(#${u}${n})`;

  const layer = (name: HomeLayer, drawn: ReactNode) => {
    const style = art[name];
    if (style?.hidden) return null;
    const [x, y, width, height] = BOX[name];
    return (
      <g className={`hh-${name}`} style={style?.color ? ({ '--hh': style.color } as CSSProperties) : undefined}>
        {style?.image ? <image href={style.image} x={x} y={y} width={width} height={height} preserveAspectRatio="xMidYMid meet" /> : drawn}
      </g>
    );
  };

  const stops = (list: [number, number][]) => list.map(([at, o]) => <stop key={at} offset={at} className="hh-stop" stopOpacity={o} />);
  // a gradient sits in a group of its layer, so that it takes that layer's colour
  const radial = (layerName: HomeLayer, id: string, list: [number, number][], at?: { cx: number; cy: number; r: number }) => (
    <g className={`hh-${layerName}`} style={art[layerName]?.color ? ({ '--hh': art[layerName]?.color } as CSSProperties) : undefined}>
      <radialGradient id={`${u}${id}`} {...(at ? { ...at, gradientUnits: 'userSpaceOnUse' as const } : {})}>
        {stops(list)}
      </radialGradient>
    </g>
  );
  const line = (id: string, x1: number, y1: number, x2: number, y2: number, list: ReactNode) => (
    <linearGradient id={`${u}${id}`} gradientUnits="userSpaceOnUse" x1={x1} y1={y1} x2={x2} y2={y2}>
      {list}
    </linearGradient>
  );

  return (
    <svg className="home-hero" viewBox="0 0 2400 1018" aria-hidden="true" focusable="false">
      <defs>
        {/* the art's own night, clear at the left and top edges */}
        <radialGradient id={`${u}night`} gradientUnits="userSpaceOnUse" cx="1700" cy="900" r="1700" gradientTransform="translate(1700 900) scale(1 .62) translate(-1700 -900)">
          <stop offset="0" stopColor="#040b1c" />
          <stop offset=".62" stopColor="#040b1c" stopOpacity=".72" />
          <stop offset="1" stopColor="#040b1c" stopOpacity="0" />
        </radialGradient>
        {line('fade', 0, 150, 0, 880, [[0, 0], [0.3, 1], [0.7, 1], [1, 0]].map(([at, o]) => <stop key={at} offset={at} stopColor="#fff" stopOpacity={o} />))}
        <mask id={`${u}ends`} maskUnits="userSpaceOnUse" x="0" y="0" width="2400" height="1018">
          <rect width="2400" height="1018" fill={url('fade')} />
        </mask>
        <filter id={`${u}blur`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        {radial('rings', 'halo', [[0, 0], [0.55, 0], [0.6, 0.09], [0.75, 0.045], [1, 0]])}
        {radial('coreGlow', 'amber', [[0, 0.5], [0.35, 0.22], [1, 0]])}
        {radial('far', 'haze', [[0, 0.09], [1, 0]])}
        {radial('far', 'planet', [[0, 1], [0.3, 0.82], [0.62, 0.38], [1, 0]], { cx: 2030, cy: 322, r: 135 })}
        {STREAKS.map(([x1, x2], i) => (
          <g key={i}>
            {line(`s${i}`, x1, 0, x2, 0, [[0, 0], [0.5, 1], [1, 0]].map(([at, o]) => <stop key={at} offset={at} className="hh-streak" stopOpacity={o} />))}
          </g>
        ))}
        {line('route', 235, 0, 1880, 0, [[0, 0], [0.2, 1], [0.85, 1], [1, 0.2]].map(([at, o]) => <stop key={at} offset={at} className="hh-streak" stopOpacity={o} />))}
        {line('beam', 12, 10, 44, 54, [<stop key="a" offset="0" className="hh-beam-a" />, <stop key="b" offset="1" className="hh-beam-b" />])}
        {line('corner', 0, 430, 0, 985, [<stop key="a" offset="0" className="hh-corner-a" />, <stop key="b" offset="1" className="hh-corner-b" />])}
      </defs>

      <rect className="hh-night" width="2400" height="1018" fill={url('night')} />

      {layer('stars', <g className="hh-dots">{STARS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 ? 1.8 : 2.6} opacity={i % 2 ? 0.35 : 0.6} />)}</g>)}

      {layer(
        'rings',
        <>
          <circle cx="838" cy="511" r="460" fill={url('halo')} />
          <circle className="hh-disc" cx="838" cy="511" r="256" />
          <g mask={url('ends')} fill="none">
            {[446, 517, 568, 602, 758].map((r, i) => (
              <path key={r} className="hh-faint" strokeWidth="2.5" opacity={[0.45, 0.4, 0.3, 0.22, 0.14][i]} d={arcPair(838, 511, r, 52)} />
            ))}
          </g>
          <path className="hh-bright" strokeWidth="16" opacity=".22" fill="none" filter={url('blur')} d={arcPair(838, 511, 378, 45.2)} />
          <path className="hh-bright" strokeWidth="4" fill="none" d={arcPair(838, 511, 378, 45.2)} />
          <path className="hh-second" strokeWidth="3.5" fill="none" d={arcPair(838, 511, 317, 45.5)} />
        </>,
      )}

      {layer('streaks', <>{STREAKS.map(([x1, x2, y], i) => <rect key={i} x={x1} y={y - 2} width={x2 - x1} height="4" rx="2" fill={url(`s${i}`)} opacity=".75" />)}</>)}

      {layer(
        'route',
        <g fill="none" stroke={url('route')} strokeLinecap="round" opacity=".75">
          <path strokeWidth="6" strokeDasharray="0 20" d="M235 886C500 866 800 818 1060 762S1450 652 1650 564S1830 474 1875 448" />
          <path strokeWidth="5" d="M1295 699L1338 686M1420 657L1461 643" />
        </g>,
      )}

      {layer(
        'far',
        decorator ? <g transform="translate(1998 335)">{decorator}</g> : <>
          <ellipse cx="2050" cy="320" rx="330" ry="200" fill={url('haze')} />
          <circle className="hh-lit" cx="1998" cy="342" r="92" opacity=".12" filter={url('blur')} />
          <g transform="rotate(-23.6 1997 340)" fill="none">
            <path className="hh-ring" strokeWidth="15" opacity=".22" d="M1775 340A222 50 0 0 1 2219 340" />
            <path className="hh-ring" strokeWidth="6" opacity=".18" d="M1800 340A197 39 0 0 1 2194 340" />
          </g>
          <circle cx="1998" cy="342" r="88" fill={url('planet')} />
          <g transform="rotate(-23.6 1997 340)" fill="none">
            <path className="hh-ring" strokeWidth="15" opacity=".3" d="M1775 340A222 50 0 0 0 2219 340" />
            <path className="hh-ring" strokeWidth="6" opacity=".26" d="M1800 340A197 39 0 0 0 2194 340" />
            <path className="hh-ring" strokeWidth="7" opacity=".42" d="M2219 340A222 50 0 0 1 2085 386" />
          </g>
        </>,
      )}

      {layer(
        'corners',
        <g fill="none" stroke={url('corner')} strokeLinecap="round">
          <path strokeWidth="24" opacity=".35" filter={url('blur')} d={CORNER} />
          <path strokeWidth="9" d="M2367 435V699M2367 719V887" />
          <path strokeWidth="20" strokeLinecap="butt" d="M2367 902V925C2367 960 2340 983 2306 983H1846" />
          <path strokeWidth="20" d="M1826 983H1768" />
        </g>,
      )}

      {layer('coreGlow', <circle cx="825" cy="560" r="125" fill={url('amber')} />)}

      {/* the beacon: its 64 box, the core at (825, 560) */}
      {layer(
        'beacon',
        <g transform="translate(629 280) scale(7)" fill="none" stroke={url('beam')} strokeLinecap="round" strokeLinejoin="round">
          <path d={G.arcs.join('')} strokeWidth="3.14" />
          <path d={G.diamond} strokeWidth="3.14" />
          <circle className="hh-core" cx="28" cy="40" r="4.1" stroke="none" />
        </g>,
      )}
    </svg>
  );
}

/** The left and right arcs of a circle, each reaching `deg` above and below the horizontal. */
function arcPair(cx: number, cy: number, r: number, deg: number): string {
  const x = Math.round(r * Math.cos((deg * Math.PI) / 180));
  const y = Math.round(r * Math.sin((deg * Math.PI) / 180));
  return `M${cx - x} ${cy - y}A${r} ${r} 0 0 0 ${cx - x} ${cy + y}M${cx + x} ${cy - y}A${r} ${r} 0 0 1 ${cx + x} ${cy + y}`;
}
