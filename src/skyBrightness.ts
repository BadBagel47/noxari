/**
 * F-079 step 2c: brightness and colour of the sky in every direction (twilight, moonlight, night).
 *
 * Sources (clean room; no Stellarium code read):
 * - Moonlight, scattered sunlight and the dark night sky: K. Krisciunas and B. E. Schaefer, "A model
 *   of the brightness of moonlight", PASP 103 (1991) 1033–1039, read from the published paper
 *   (equations 1–3, 15 and 18–21). The paper states the same formula holds for scattered sunlight
 *   with the Sun's magnitude (−26.74), which is used here for the daytime sky.
 * - Twilight (Sun below the horizon): Schaefer's own twilight term and Preetham et al. (1999) could not
 *   be read in this session (not reachable). Twilight is therefore Noxari's own approximation: the
 *   Krisciunas–Schaefer sunlit sky with the Sun placed on the horizon gives the shape over the sky,
 *   and its zenith brightness falls with the Sun's depression by about one magnitude per degree in
 *   nautical twilight, reaching the dark sky near −18° (typical published twilight measurements).
 * - Colours are Noxari's own display choice (navy night as before, blue day, warm glow towards the
 *   Sun near the horizon in twilight); they are not calibrated colour.
 * Units: nanoLamberts (nL), as in the paper. Angles in degrees.
 */

/** V-band extinction (mag per air mass). The paper uses 0.172 (Mauna Kea); 0.2 suits a typical lowland site. */
export const EXTINCTION = .2;
/** Dark zenith sky (paper's nominal value: V 21.587 mag/arcsec² = 79.0 nL). */
export const DARK_ZENITH_NL = 79;
export const SUN_MAGNITUDE = -26.74;

const rad = Math.PI / 180;
/** Equation 3: the "scattering air mass". */
export const scatteringAirMass = (zenithDistance: number) => 1 / Math.sqrt(1 - .96 * Math.sin(Math.min(90, zenithDistance) * rad) ** 2);
/** Equation 1: nL → V magnitudes per square arcsecond. */
export const nlToMagnitude = (nl: number) => (20.7233 - Math.log(nl / 34.08)) / .92104;

/** Equation 2: the dark night sky at zenith distance Z. */
export function darkSky(zenithDistance: number, k = EXTINCTION) {
  const x = scatteringAirMass(zenithDistance);
  return DARK_ZENITH_NL * 10 ** (-.4 * k * (x - 1)) * x;
}

/** Equation 21 (Rayleigh + Mie), with equation 19 for the aureole within 10°; the larger of the two is used so it stays continuous. */
export function scatteringFunction(rho: number) {
  const angle = Math.max(.5, rho);
  const wide = 10 ** 5.36 * (1.06 + Math.cos(angle * rad) ** 2) + 10 ** (6.15 - angle / 40);
  return angle >= 10 ? wide : Math.max(wide, 10 ** 5.36 * (1.06 + Math.cos(angle * rad) ** 2) + 6.2e7 * angle ** -2);
}

/** Equation 15: light scattered from a source of illuminance I* (eq. 8/20) at zenith distance Zs into direction Z, angle ρ away. */
export function scatteredLight(illuminance: number, sourceZenith: number, zenithDistance: number, rho: number, k = EXTINCTION) {
  return scatteringFunction(rho) * illuminance * 10 ** (-.4 * k * scatteringAirMass(sourceZenith)) * (1 - 10 ** (-.4 * k * scatteringAirMass(zenithDistance)));
}

/** Equation 20: the Moon's illuminance from its phase angle α (degrees, 0 = full). */
export const moonIlluminance = (phaseAngle: number) => 10 ** (-.4 * (3.84 + .026 * Math.abs(phaseAngle) + 4e-9 * phaseAngle ** 4));
/** Equation 8 with the Sun's magnitude. */
export const sunIlluminance = 10 ** (-.4 * (SUN_MAGNITUDE + 16.57));

/**
 * Own twilight approximation (see header): magnitudes the zenith is darker than at sunset, by the
 * Sun's altitude. Piecewise linear; ≈ 1 mag per degree in nautical twilight, flatter near 0° and −18°.
 */
export const TWILIGHT_FADE: readonly (readonly [number, number])[] = [[0, 0], [-2, 1.6], [-4, 3.6], [-6, 5.8], [-9, 9.1], [-12, 12.2], [-15, 15], [-18, 18], [-21, 20]];
export function twilightFade(sunAltitude: number) {
  const points = TWILIGHT_FADE;
  if (sunAltitude >= points[0][0]) return 0;
  for (let i = 1; i < points.length; i++) {
    const [h1, m1] = points[i];
    if (sunAltitude >= h1) { const [h0, m0] = points[i - 1]; return m0 + (m1 - m0) * (sunAltitude - h0) / (h1 - h0); }
  }
  return points[points.length - 1][1] + (points[points.length - 2][0] - sunAltitude);
}

export type Body = {altitude: number; azimuth: number};
export type SkyLights = {sun: Body; moon: Body; moonPhaseAngle: number};
const unit = (altitude: number, azimuth: number): [number, number, number] =>
  [Math.cos(altitude * rad) * Math.cos(azimuth * rad), Math.cos(altitude * rad) * Math.sin(azimuth * rad), Math.sin(altitude * rad)];
const angleBetween = (a: [number, number, number], b: [number, number, number]) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / rad;
const smoothstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Precomputed per time and place; `sample` then costs a few exponentials per direction. */
export class SkyModel {
  private sun: [number, number, number];
  private sunOnHorizon: [number, number, number];
  private moon: [number, number, number];
  private moonLight: number;
  private twilightScale: number;
  private sunUp: boolean;
  private twilightZenith: number;
  constructor(readonly lights: SkyLights, readonly k = EXTINCTION) {
    const {sun, moon} = lights;
    this.sun = unit(sun.altitude, sun.azimuth);
    this.sunOnHorizon = unit(0, sun.azimuth);
    this.moon = unit(moon.altitude, moon.azimuth);
    // The paper's formula is for a Moon above the horizon; it fades in over its disc and refraction.
    this.moonLight = moonIlluminance(lights.moonPhaseAngle) * smoothstep(-1, 1, moon.altitude);
    this.sunUp = sun.altitude >= 0;
    // Twilight keeps the sunset sky's shape and scales its brightness down with the Sun's depression.
    this.twilightScale = 10 ** (-.4 * twilightFade(sun.altitude));
    this.twilightZenith = this.sunlit(0, [0, 0, 1], true);
  }

  private sunlit(zenithDistance: number, direction: [number, number, number], onHorizon: boolean) {
    const source = onHorizon ? this.sunOnHorizon : this.sun;
    const sourceZenith = onHorizon ? 90 : 90 - this.lights.sun.altitude;
    return scatteredLight(sunIlluminance, sourceZenith, zenithDistance, angleBetween(direction, source), this.k);
  }

  /** Sky brightness (nL) and its parts in a direction; below the horizon the horizon value is used. */
  sample(altitude: number, azimuth: number) {
    const alt = Math.max(0, altitude), z = 90 - alt, direction = unit(alt, azimuth);
    const dark = darkSky(z, this.k);
    const moon = this.moonLight > 0 ? scatteredLight(this.moonLight, 90 - Math.max(0, this.lights.moon.altitude), z, angleBetween(direction, this.moon), this.k) : 0;
    const sun = this.sunUp ? this.sunlit(z, direction, false) : this.twilightScale * this.sunlit(z, direction, true);
    return {total: dark + moon + sun, dark, moon, sun};
  }

  /** Zenith twilight/day brightness for diagnostics and tests. */
  get zenithSunlight() { return this.sunUp ? this.sunlit(0, [0, 0, 1], false) : this.twilightScale * this.twilightZenith; }

  /** Angle (degrees) from the Sun, for the colour's warm glow. */
  sunAngle(altitude: number, azimuth: number) { return angleBetween(unit(Math.max(0, altitude), azimuth), this.sun); }
}

/**
 * Display colour (own choice). Brightness relative to the dark zenith on a log scale picks a colour
 * along a ramp from Noxari's navy night to the day blue; the night end matches the earlier look.
 */
const RAMP: readonly (readonly [number, [number, number, number]])[] = [
  [0, [10, 19, 34]], [.4, [13, 24, 41]], [.8, [18, 31, 52]], [1.6, [27, 43, 72]], [3, [34, 56, 100]],
  [4.5, [50, 84, 148]], [6.2, [58, 106, 180]], [6.9, [74, 124, 196]], [7.6, [98, 144, 208]],
];
export function skyRampColour(level: number): [number, number, number] {
  if (level <= RAMP[0][0]) return [...RAMP[0][1]] as [number, number, number];
  for (let i = 1; i < RAMP.length; i++) {
    const [l1, c1] = RAMP[i];
    if (level <= l1) { const [l0, c0] = RAMP[i - 1], t = (level - l0) / (l1 - l0); return [0, 1, 2].map(j => c0[j] + (c1[j] - c0[j]) * t) as [number, number, number]; }
  }
  return [...RAMP[RAMP.length - 1][1]] as [number, number, number];
}
const WARM: [number, number, number] = [255, 158, 98], ROSE: [number, number, number] = [176, 104, 136];

/** RGB (0–255) for a direction; `level` = log10(B / dark zenith). */
export function skyColour(model: SkyModel, altitude: number, azimuth: number, total = model.sample(altitude, azimuth).total): [number, number, number] {
  const level = Math.log10(total / DARK_ZENITH_NL);
  const colour = skyRampColour(level);
  // Warm glow towards the Sun near the horizon around sunset and in civil/nautical twilight.
  const h = model.lights.sun.altitude;
  const phase = smoothstep(-13, -4, h) * (1 - smoothstep(4, 12, h));
  if (phase > 0) {
    const alt = Math.max(0, altitude), towards = Math.exp(-model.sunAngle(altitude, azimuth) / 38), low = Math.exp(-alt / 14);
    const warm = phase * towards * low * .75, rose = phase * (1 - towards) * Math.exp(-alt / 9) * .22 * smoothstep(-9, -2, h);
    for (let j = 0; j < 3; j++) colour[j] = colour[j] * (1 - warm - rose) + WARM[j] * warm * (.35 + .65 * Math.min(1, level / 5)) + ROSE[j] * rose;
  }
  return colour;
}

/** F-079 step 2c: brightening of the sky over the dark sky in a direction → magnitudes the eye loses (square-root law). */
export const skyAdaptation = (ratioToDark: number) => 1.25 * Math.log10(Math.max(1, ratioToDark));
/** Milky Way strength left at this sky brightness (1 = dark sky). Tuned like step 2A: ≈ 0.6 at a high quarter Moon, ≈ 0.15 at full Moon. */
export const milkyWayInSky = (ratioToDark: number) => 1 / (1 + Math.max(0, ratioToDark - 1) / 6);
