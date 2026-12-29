/** What a player picked on the browse screen, and the search filters that makes. */
import { languageChoice, ownLanguages, type Filters } from './data';

export interface Picks {
  codebase: string;
  /** '' is the reader's own languages, 'all', or one code. */
  language: string;
  genre: string;
  subgenre: string;
  protocols: string[];
  /** '' until the player chooses: General, or everything while searching by name. */
  rating: '' | 'general' | 'adult' | 'all';
  gui: boolean;
  featured: boolean;
  online: boolean;
  busyNow: boolean;
  counted: boolean;
  roleplay: string;
  registration: string;
}

export const noPicks: Picks = {
  codebase: '', language: '', genre: '', subgenre: '', protocols: [], rating: '', gui: false,
  featured: false, online: false, busyNow: false, counted: false, roleplay: '', registration: '',
};

export const startPicks = (featured: boolean): Picks => ({ ...noPicks, language: languageChoice(), featured });

export function filtersOf(p: Picks, query: string): Filters {
  const f: Filters = {};
  if (p.featured) f.featured = true;
  if (p.online) f.online_lately = true;
  if (p.busyNow) f.min_online = 1;
  if (p.counted) f.has_count = true;
  if (p.codebase) f.codebase = p.codebase;
  if (p.genre) f.genres = [p.genre];
  if (p.genre && p.subgenre) f.subgenre = p.subgenre;
  if (p.gui) f.gui = true;
  if (p.protocols.length) f.protocols = p.protocols;
  // a search by name finds a game in any language
  if (!query && p.language !== 'all') f.languages = p.language ? [p.language] : ownLanguages();
  // ...and an adult game too, unless a rating was chosen
  const rating = p.rating || (query ? 'all' : 'general');
  if (rating !== 'all') f.rating = rating;
  if (p.roleplay) f.roleplay = p.roleplay;
  if (p.registration) f.registration = p.registration;
  return f;
}
