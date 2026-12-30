import type { Theme } from './schema';

/** The named layers of the Home art, back to front. */
export const HOME_LAYERS = ['stars', 'rings', 'streaks', 'route', 'far', 'corners', 'coreGlow', 'beacon'] as const;
export type HomeLayer = (typeof HOME_LAYERS)[number];

export interface HomeLayerStyle {
  hidden?: boolean;
  /** #rgb or #rrggbb: recolours the drawn layer. */
  color?: string;
  /** A picture in place of the drawn layer: a data: URI (webp, png or svg). */
  image?: string;
}

/* A picture only from the theme itself: nothing is fetched, and an SVG shown as a picture runs nothing. */
const PICTURE = /^data:image\/(webp|png|svg\+xml)(;charset=[\w-]+)?(;base64)?,[^"'<>\s]+$/i;
const COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * What a theme changes of the Home art: `widgets.homeArt.layers.<name>`, and `widgets.homeArt.farObject`
 * as the short form of the far object's picture. Anything else in it is dropped.
 */
export function homeArtOf(theme: Theme): Partial<Record<HomeLayer, HomeLayerStyle>> {
  const art = theme.widgets?.homeArt;
  const out: Partial<Record<HomeLayer, HomeLayerStyle>> = {};
  for (const name of HOME_LAYERS) {
    const l = art?.layers?.[name];
    const image = l?.image ?? (name === 'far' ? art?.farObject : undefined);
    const style: HomeLayerStyle = {};
    if (l?.hidden === true) style.hidden = true;
    if (typeof l?.color === 'string' && COLOR.test(l.color)) style.color = l.color;
    if (typeof image === 'string' && PICTURE.test(image)) style.image = image;
    if (Object.keys(style).length) out[name] = style;
  }
  return out;
}
