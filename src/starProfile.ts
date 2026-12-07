import {starRgb} from './starColor';

/**
 * F-079 step 2A (clean room, from docs/research/stellarium-sky.md section 2 point 9; no Stellarium
 * code read): a star is drawn as a filled disc with a soft edge plus a very faint halo around it,
 * instead of a hard dot. The same profile is used by the GPU shader (`STAR_PROFILE_GLSL`, generated
 * from these constants) and by the Canvas fallback sprites below, so both paths look the same.
 * Values were set by comparing screenshots in Noxari (see BACKLOG F-079), not taken from elsewhere.
 */
/** Half-width of the soft edge as a share of the radius (the edge runs from r·(1−E) to r·(1+E)). */
export const STAR_EDGE = .3;
/** The edge is never sharper than this many device pixels each side, so small stars stay smooth. */
export const STAR_MIN_EDGE_PX = .55;
/** Halo brightness at the centre, relative to the disc. */
export const STAR_HALO = .07;
/** Halo reach, in star radii; it falls off linearly to nothing there. */
export const STAR_HALO_REACH = 4;
/** Stars smaller than this (CSS px) get no halo: on a near-point star it would only add grey light.
 * F-079 step 2b: radii are continuous now, so the halo grows in over STAR_HALO_RAMP px (no pop). */
export const STAR_HALO_MIN_RADIUS = .9, STAR_HALO_RAMP = .4;

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** Coverage (0–1) at `distance` device pixels from the centre of a star of `radius` device pixels. */
export function starProfile(distance: number, radius: number, halo: number) {
  const edge = Math.max(STAR_EDGE * radius, STAR_MIN_EDGE_PX);
  const disc = 1 - smoothstep(radius - edge, radius + edge, distance);
  const glow = halo * STAR_HALO * Math.max(0, 1 - distance / (STAR_HALO_REACH * radius));
  return Math.min(1, disc + glow);
}

/** How far the drawn star reaches from its centre, in device pixels. */
export function starReach(radius: number, halo: number) {
  return halo > 0 ? STAR_HALO_REACH * radius : radius + Math.max(STAR_EDGE * radius, STAR_MIN_EDGE_PX);
}

/** Halo weight (0–1) for a star of this CSS radius. */
export const starHalo = (cssRadius: number) => Math.max(0, Math.min(1, (cssRadius - STAR_HALO_MIN_RADIUS) / STAR_HALO_RAMP));

/** GLSL twin of starProfile (same constants), used by the GPU star shader. */
const glslFloat = (value: number) => Number.isInteger(value) ? `${value}.0` : `${value}`;
export const STAR_PROFILE_GLSL = `
float starProfile(float distance,float radius,float halo){
  float edge=max(${glslFloat(STAR_EDGE)}*radius,${glslFloat(STAR_MIN_EDGE_PX)});
  float disc=1.0-smoothstep(radius-edge,radius+edge,distance);
  float glow=halo*${glslFloat(STAR_HALO)}*max(0.0,1.0-distance/(${glslFloat(STAR_HALO_REACH)}*radius));
  return min(1.0,disc+glow);
}
float starReach(float radius,float halo){return halo>0.0?${glslFloat(STAR_HALO_REACH)}*radius:radius+max(${glslFloat(STAR_EDGE)}*radius,${glslFloat(STAR_MIN_EDGE_PX)});}
float starHalo(float cssRadius){return clamp((cssRadius-${glslFloat(STAR_HALO_MIN_RADIUS)})/${glslFloat(STAR_HALO_RAMP)},0.0,1.0);}
`;

/**
 * Canvas fallback: small sprites per (radius, density, colour step, half-pixel phase), placed on whole
 * device pixels so they are copied without resampling. Pixel values follow starProfile at pixel
 * centres with the centre offset by the phase, like the GPU fragments (whose centre is exact; the
 * Canvas centre is within a quarter device pixel). Colour uses 0.1 B–V steps (F-079 step 2b: fewer sprites to create).
 */
export type StarSprite = {canvas: HTMLCanvasElement; size: number; half: number};
const PHASES = 2;
const sprites = new Map<string, StarSprite>();
export function starSprite(cssRadius: number, dpr: number, colorIndex: number | null | undefined, phaseX = 0, phaseY = 0): StarSprite {
  const colorKey = Math.round((colorIndex ?? .45) * 10), key = `${cssRadius}|${dpr}|${colorKey}|${phaseX}|${phaseY}`;
  let sprite = sprites.get(key);
  if (sprite) return sprite;
  const radius = cssRadius * dpr, halo = starHalo(cssRadius);
  const half = Math.ceil(starReach(radius, halo)) + 1, size = 2 * half + 1;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!, image = context.createImageData(size, size), [r, g, b] = starRgb(colorKey / 10);
  const cx = half + phaseX / PHASES, cy = half + phaseY / PHASES;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const a = starProfile(Math.hypot(x + .5 - cx, y + .5 - cy), radius, halo), o = (y * size + x) * 4;
    image.data[o] = r; image.data[o + 1] = g; image.data[o + 2] = b; image.data[o + 3] = Math.round(a * 255);
  }
  context.putImageData(image, 0, 0);
  sprite = {canvas, size, half};
  // Radii × densities × colour steps × phases; bounded so density changes cannot grow it forever.
  if (sprites.size > 4000) sprites.clear();
  sprites.set(key, sprite);
  return sprite;
}

/** Draw a star sprite centred at (x, y) CSS px on a context scaled by `dpr` (whole device pixels, no resampling). */
export function drawStarSprite(context: CanvasRenderingContext2D, x: number, y: number, cssRadius: number, dpr: number, colorIndex: number | null | undefined) {
  const dx = x * dpr, dy = y * dpr;
  let ix = Math.floor(dx), iy = Math.floor(dy);
  let px = Math.round((dx - ix) * PHASES), py = Math.round((dy - iy) * PHASES);
  if (px === PHASES) { px = 0; ix++; }
  if (py === PHASES) { py = 0; iy++; }
  // F-079 step 2b: radii are continuous; sprites use 0.1 px radius steps and 0.1 B–V colour steps (invisible, few sprites to create).
  const sprite = starSprite(Math.round(cssRadius * 10) / 10, dpr, colorIndex, px, py);
  context.drawImage(sprite.canvas, (ix - sprite.half) / dpr, (iy - sprite.half) / dpr, sprite.size / dpr, sprite.size / dpr);
}
