// The standard themes for the browser preview's engine and the tests: copies of the engine's themes/standard/*.json
// (internal/themes keeps them equal). The desktop app gets its themes from the engine.
import type { Theme } from '../../themes/schema';
import cyberpunk from './cyberpunk.json';
import dark from './dark.json';
import deepSea from './deep-sea.json';
import dungeon from './dungeon.json';
import forest from './forest.json';
import highContrast from './high-contrast.json';
import light from './light.json';
import parchment from './parchment.json';
import sciFi from './sci-fi.json';
import vampire from './vampire.json';
import waypointmu from './waypointmu.json';

const all = [waypointmu, dark, light, highContrast, dungeon, sciFi, parchment, vampire, cyberpunk, deepSea, forest] as Theme[];

export const standardThemes = (): Theme[] => all;
