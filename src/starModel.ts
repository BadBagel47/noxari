/**
 * F-079 step 2b + B-024 (clean room, from docs/research/stellarium-sky.md section 2 points 1–8,
 * section 1 points 8–9 and section 4 point 4; no Stellarium code read): one star model instead of
 * hand-made tables per zoom step.
 *
 * Idea in Noxari's own terms:
 * - Zooming in works like an imagined instrument whose light grasp grows with the magnification:
 *   the faintest drawn magnitude grows by 5·log10(zoom) (≈ 1.5 mag per doubling). The sky area on
 *   screen shrinks by 4 per doubling while the number of stars brighter than a limit grows by
 *   roughly the same factor per 1.5 mag, so the density of stars on screen stays about even. Before,
 *   a table jumped from V 8.5 at 2× to G 11 at 3× and gave a thick blanket of dots (B-024).
 * - The eye adapts to the brightest light: moonlight in the sky, and more when the Moon itself is in
 *   view, lowers the limit (adaptation, in magnitudes).
 * - Each star's look comes only from how far it is above the limit (Δ = limit − magnitude): opacity
 *   and radius rise smoothly and monotonically with Δ, so fainter stars are always dimmer and stars
 *   fade in instead of popping. At 1× in a dark sky the curve reproduces the earlier look.
 * The same curves are used by the GPU shader (STAR_MODEL_GLSL, generated from these constants) and
 * by the Canvas fallback. Values were tuned with Noxari screenshots.
 */
/** Deepest star catalogue (Gaia G 12; same value as GAIA_DEEP_LIMIT in skyLevel.ts). */
export const DEEPEST_STARS = 12;

/** Faintest magnitude at full strength at 1× in a dark sky (the bright catalogue's limit). */
export const NAKED_EYE_LIMIT = 6.5;
/** Magnitudes gained per factor ten of zoom (light grasp ∝ zoom²). */
export const ZOOM_GAIN = 5;
/** Stars fade in over this many magnitudes below the reference limit. */
export const STAR_FADE = .35;

type Points = readonly (readonly [number, number])[];
/** Opacity by Δ (magnitudes above the reference limit); at 1× this matches the earlier V-based curve. */
export const STAR_ALPHA_POINTS: Points = [[-STAR_FADE, 0], [0, .34], [.5, .424], [1.5, .604], [2.5, .82], [4.5, 1]];
/** Radius (CSS px) by Δ; at 1× the earlier steps (0.9 / 1.5 / 2.2 / 3 px), now continuous. */
export const STAR_RADIUS_POINTS: Points = [[-STAR_FADE, .8], [0, .9], [2.5, 1.5], [4.5, 2.2], [6, 3], [8, 3.3]];

/** Piecewise-linear, written as a sum of clamped ramps so the GLSL twin is identical. */
export function piecewise(points: Points, x: number) {
  let value = points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1], [x1, y1] = points[i];
    value += (y1 - y0) * Math.max(0, Math.min(1, (x - x0) / (x1 - x0)));
  }
  return value;
}

/** Sky light from the Moon (0–1, see moonlight.ts) and how much of the Moon is in view (0–1) → magnitudes lost. */
export const MOONLIGHT_ADAPTATION = 3, MOON_IN_VIEW_ADAPTATION = 6;
export function starAdaptation(moonSkyLight: number, moonInView: number) {
  return 2.5 * Math.log10(1 + MOONLIGHT_ADAPTATION * Math.max(0, moonSkyLight) + MOON_IN_VIEW_ADAPTATION * Math.max(0, moonInView) * Math.max(0, moonSkyLight));
}

/** Reference limit: stars at this magnitude show at the low end of full strength. Not capped by the catalogues. */
export function starModelLimit(zoom: number, adaptation = 0) {
  return NAKED_EYE_LIMIT + ZOOM_GAIN * Math.log10(Math.max(1, zoom)) - adaptation;
}
/** Faintest magnitude drawn at all (the fade's end), capped by the deepest catalogue (Gaia G 12). */
export const drawnStarLimit = (modelLimit: number) => Math.min(DEEPEST_STARS, modelLimit + STAR_FADE);

export const starModelAlpha = (magnitude: number, modelLimit: number) => piecewise(STAR_ALPHA_POINTS, modelLimit - magnitude);
export const starModelRadius = (magnitude: number, modelLimit: number) => piecewise(STAR_RADIUS_POINTS, modelLimit - magnitude);

/**
 * F-062 sky images follow the same model: they appear as the limit passes V 8.9 (3× in a dark sky)
 * and are full at V 10.4 (6×). Never below 3× (privacy rule: tiles only past 3×).
 */
export const hipsModelAlpha = (zoom: number, modelLimit: number) => zoom < 3 ? 0 : Math.max(0, Math.min(1, (modelLimit - 8.9) / 1.5));

/** How much of the Moon is in view: 1 inside the central part of the field, fading out past its edge. */
export function moonInView(separationDegrees: number, zoom: number) {
  const radius = 45 / Math.max(1, zoom);
  const t = Math.max(0, Math.min(1, (separationDegrees - radius * .8) / (radius * .8)));
  return 1 - t * t * (3 - 2 * t);
}

const glsl = (value: number) => Number.isInteger(value) ? `${value}.0` : `${value}`;
const piecewiseGlsl = (name: string, points: Points) => `float ${name}(float x){float v=${glsl(points[0][1])};${points.slice(1).map(([x1, y1], i) => {
  const [x0, y0] = points[i];
  return `v+=${glsl(y1 - y0)}*clamp((x-(${glsl(x0)}))/${glsl(x1 - x0)},0.0,1.0);`;
}).join('')}return v;}`;
/** GLSL twin of starModelAlpha / starModelRadius (argument: Δ = limit − magnitude). */
export const STAR_MODEL_GLSL = `${piecewiseGlsl('starAlphaAt', STAR_ALPHA_POINTS)}\n${piecewiseGlsl('starRadiusAt', STAR_RADIUS_POINTS)}\n`;
