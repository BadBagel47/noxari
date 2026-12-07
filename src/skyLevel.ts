import {DEEPEST_STARS, drawnStarLimit, starModelLimit} from './starModel';
import type {SpaceObject} from './data';

/**
 * F-043: what the sky shows. The level uses each object's curated equipment
 * class (the same one Tonight filters by), not a promise that it is visible.
 * The whole solar system and named stars are always shown (user decision).
 */
export type SkyLevel = 'eye' | 'binoculars' | 'all';
export type SkyGroup = 'galaxies' | 'clusters' | 'nebulae' | 'candidates';
export type SkyGroups = Record<SkyGroup, boolean>;
export const defaultSkyGroups: SkyGroups = {galaxies: true, clusters: true, nebulae: true, candidates: true};

const alwaysShown = new Set<SpaceObject['kind']>(['Planet', 'Moon', 'Dwarf planet', 'Asteroid', 'Satellite', 'Star', 'Constellation']);

export function skyGroup(object: Pick<SpaceObject, 'kind'>): SkyGroup | null {
  switch (object.kind) {
    case 'Galaxy': return 'galaxies';
    case 'Nebula': return 'nebulae';
    case 'Star cluster': case 'Star cloud': case 'Asterism': case 'Double star': return 'clusters';
    case 'Dwarf planet candidate': return 'candidates';
    default: return null;
  }
}

export function shownAtSkyLevel(object: Pick<SpaceObject, 'kind' | 'gear'>, level: SkyLevel, groups: SkyGroups = defaultSkyGroups) {
  if (alwaysShown.has(object.kind)) return true;
  const group = skyGroup(object);
  if (group && !groups[group]) return false;
  // Provisional candidates stay separate and labeled; they only appear with the whole catalog.
  if (group === 'candidates') return level === 'all';
  if (level === 'all') return true;
  if (level === 'binoculars') return object.gear !== 'telescope';
  return object.gear === 'eye';
}

export const BINOCULAR_STAR_LIMIT = 8.5;
export const GAIA_STAR_LIMIT = 11;
export const GAIA_DEEP_LIMIT = DEEPEST_STARS;
/**
 * Faintest star magnitude drawn in the eye-level view. F-068: zooming in always shows fainter stars,
 * whatever the level of detail (the level only decides which objects are marked and suggested).
 * F-079 step 2b / B-024: from the shared star model (≈ 1.5 mag per zoom doubling, lowered by
 * moonlight), instead of the earlier table that reached G 11 already at 3×.
 */
export function starMagnitudeLimit(_level: SkyLevel, zoom: number, adaptation = 0) {
  return drawnStarLimit(starModelLimit(zoom, adaptation));
}
