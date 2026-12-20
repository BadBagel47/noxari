/**
 * F-079 step 2c: brightness and colour of the sky in every direction (day, twilight, moonlight, night).
 *
 * Clean room: written from docs/research/stellarium-sky.md section 3 (steps 1 and 1c, which describe
 * the published models in their own words) and the published papers; no Stellarium code was read in
 * the session that wrote this. Every display value marked "own" was set with Noxari screenshots.
 *
 * Brightness – B. E. Schaefer, "To the Visual Limits", Sky & Telescope May 1998 [S98], built on
 * K. Krisciunas and B. E. Schaefer, "A model of the brightness of moonlight", PASP 103 (1991) [KS91]:
 * - V-band extinction K from Rayleigh, aerosol, ozone and water terms (sea level, 15 °C, 40 % humidity).
 * - Air mass X(Z) [KS91 eq. 14] and the scattering air mass Xs(Z) [KS91 eq. 3].
 * - Scattering function f(ρ) = aureole [KS91 eq. 19] + Mie [eq. 18] + Rayleigh [eqs. 17, 21], summed.
 * - Daylight, twilight (the smaller of the two is the Sun's part), moonlight and the dark night sky.
 * Colour – A. J. Preetham, P. Shirley, B. Smits, "A Practical Analytic Model for Daylight", SIGGRAPH
 * 1999 [P99] (chromaticity only, with the Perez et al. 1993 distribution), the scotopic blue shift of
 * Jensen et al., "A Physically-Based Night Sky Model", SIGGRAPH 2001 [J01], and sRGB (IEC 61966-2-1).
 * Display only: never used for observing thresholds or suggestions.
 */

const RAD = Math.PI / 180;

// ---------------------------------------------------------------- brightness [S98, KS91]

/** V-band extinction (magnitudes per air mass) at sea level [S98]; φ latitude in degrees, month 1–12. */
export function extinction(latitude: number, month: number, temperature = 15, humidity = 40, height = 0) {
  const phi = latitude * RAD, season = (month - 3) * Math.PI / 6, rh = Math.min(99, Math.max(1, humidity)) / 100;
  const rayleigh = .1066 * Math.exp(-height / 8200);
  const aerosol = .1 * Math.exp(-height / 1500) * (1 - .32 / Math.log(rh)) ** 1.33 * (1 + .33 * Math.sign(phi) * Math.sin(season));
  const ozone = .031 * Math.exp(-height / 8200) * (3 + .4 * (phi * Math.cos(season) - Math.cos(3 * phi))) / 3;
  const water = .031 * .94 * rh * Math.exp(temperature / 15) * Math.exp(-height / 8200);
  return rayleigh + aerosol + ozone + water;
}

/** Air mass for extinction [KS91 eq. 14]; 40 for a source below the horizon. */
export const airMass = (zenithDistance: number) => zenithDistance >= 90 ? 40 : 1 / (Math.cos(zenithDistance * RAD) + .025 * Math.exp(-11 * Math.cos(zenithDistance * RAD)));
/** Scattering air mass for the night-sky glow [KS91 eq. 3]. */
export const scatteringAirMass = (zenithDistance: number) => 1 / Math.sqrt(1 - .96 * Math.sin(Math.min(90, zenithDistance) * RAD) ** 2);

/** Scattering function [KS91 eqs. 17–19, 21], the three parts summed as in [S98]. ρ in degrees. */
export function scatteringFunction(rho: number) {
  const angle = Math.max(1, rho);
  return 6.2e7 * angle ** -2 + 10 ** (6.15 - angle / 40) + 10 ** 5.36 * (1.06 + Math.cos(angle * RAD) ** 2);
}

export const SUN_MAGNITUDE = -26.74;
const M0 = -11.05;
/** [S98] internal unit → nanolamberts, and nanolamberts → cd/m² (definition of the lambert). */
const TO_NL = 1 / 1.11e-15, NL_TO_CD = 1e-5 / Math.PI;
export const nlToCandela = (nl: number) => nl * NL_TO_CD;
/** nL → V magnitudes per square arcsecond [KS91 eq. 1]. */
export const nlToMagnitude = (nl: number) => (20.7233 - Math.log(nl / 34.08)) / .92104;

/** The Moon counts fully from this altitude (own value; avoids a jump at moonrise). */
export const MOON_FULL_ALTITUDE = 12;
/** Closest angle to the Sun or Moon used, in degrees (own value; the coarse table would otherwise alias the aureole). */
export const MIN_SOURCE_ANGLE = 4;

export type Body = {altitude: number; azimuth: number};
export type SkyLights = {sun: Body; moon: Body; moonMagnitude: number; latitude: number; month: number; year: number};

type Vec = [number, number, number];
const unit = (altitude: number, azimuth: number): Vec =>
  [Math.cos(altitude * RAD) * Math.cos(azimuth * RAD), Math.cos(altitude * RAD) * Math.sin(azimuth * RAD), Math.sin(altitude * RAD)];
const angleBetween = (a: Vec, b: Vec) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / RAD;

/** Precomputed per time and place; `sample` costs a few exponentials per direction. */
export class SkyModel {
  readonly k: number;
  private sun: Vec;
  private moon: Vec;
  private sunFactor: number;
  private sunTransmission: number;
  private moonFactor: number;
  private moonTransmission: number;
  private night: number;
  constructor(readonly lights: SkyLights) {
    const {sun, moon} = lights;
    this.k = extinction(lights.latitude, lights.month);
    this.sun = unit(sun.altitude, sun.azimuth);
    this.moon = unit(moon.altitude, moon.azimuth);
    this.sunFactor = 10 ** (-.4 * (SUN_MAGNITUDE - M0 + 43.27));
    this.sunTransmission = 10 ** (-.4 * this.k * airMass(90 - sun.altitude));
    const moonWeight = Math.max(0, Math.min(1, moon.altitude / MOON_FULL_ALTITUDE));
    this.moonFactor = moonWeight * 10 ** (-.4 * (lights.moonMagnitude - M0 + 43.27));
    this.moonTransmission = 10 ** (-.4 * this.k * airMass(90 - moon.altitude));
    this.night = 1e-13 * (1 + .3 * Math.cos(2 * Math.PI * (lights.year - 1992) / 11));
  }

  /** Sky brightness (nL) and its parts in a direction; below the horizon the horizon value is used. */
  sample(altitude: number, azimuth: number) {
    const alt = Math.max(0, altitude), z = 90 - alt, direction = unit(alt, azimuth);
    const t = 10 ** (-.4 * this.k * airMass(z)), inscatter = 1 - t;
    const rhoSun = Math.max(MIN_SOURCE_ANGLE, angleBetween(direction, this.sun));
    const day = this.sunFactor * inscatter * (scatteringFunction(rhoSun) * this.sunTransmission + 440000 * (1 - this.sunTransmission));
    const exponent = -.4 * (SUN_MAGNITUDE - M0 + 32.5 - this.lights.sun.altitude - z / (360 * Math.max(.05, this.k)));
    const twilight = exponent < -32 ? 0 : 10 ** exponent * 100 / rhoSun * inscatter;
    const sun = Math.min(day, twilight) * TO_NL;
    const moon = this.moonFactor > 0
      ? this.moonFactor * inscatter * (scatteringFunction(Math.max(MIN_SOURCE_ANGLE, angleBetween(direction, this.moon))) * this.moonTransmission + 440000 * (1 - this.moonTransmission)) * TO_NL
      : 0;
    const dark = this.night * (.4 + .6 * scatteringAirMass(z)) * t * TO_NL;
    return {total: sun + moon + dark, sun, moon, dark};
  }

  /** Dark sky at the zenith (nL), the reference for "how much brighter than a dark night". */
  get darkZenith() { return this.sample(90, 0).dark; }

  /** The Sun's zenith distance and the angle to the Sun (radians) for the colour. */
  sunGeometry(altitude: number, azimuth: number) {
    return {theta: (90 - Math.max(0, altitude)) * RAD, gamma: angleBetween(unit(Math.max(0, altitude), azimuth), this.sun) * RAD, thetaSun: (90 - this.lights.sun.altitude) * RAD};
  }
}

// ---------------------------------------------------------------- colour [P99, J01, sRGB]

/** Turbidity (own value: a clear but not perfectly clean sky; P99 uses 2–6 for real skies). */
export const TURBIDITY = 2.2;
const perez = (A: number, B: number, C: number, D: number, E: number, theta: number, gamma: number) =>
  (1 + A * Math.exp(B / Math.max(.02, Math.cos(theta)))) * (1 + C * Math.exp(D * gamma) + E * Math.cos(gamma) ** 2);
const coefficients = (T: number) => ({
  x: [-.01925 * T - .25922, -.06651 * T + .00081, -.00041 * T + .21247, -.06409 * T - .89887, -.00325 * T + .04517] as const,
  y: [-.01669 * T - .26078, -.09495 * T + .00921, -.00792 * T + .21023, -.04405 * T - 1.65369, -.01092 * T + .05291] as const,
});
/** Zenith chromaticity [P99 appendix A.2], θs in radians. */
export function zenithChromaticity(thetaSun: number, T = TURBIDITY) {
  const t = thetaSun, t2 = t * t, t3 = t2 * t;
  const x = (.00166 * t3 - .00375 * t2 + .00209 * t) * T * T + (-.02903 * t3 + .06377 * t2 - .03202 * t + .00394) * T + (.11693 * t3 - .21196 * t2 + .06052 * t + .25886);
  const y = (.00275 * t3 - .00610 * t2 + .00317 * t) * T * T + (-.04214 * t3 + .08970 * t2 - .04153 * t + .00516) * T + (.15346 * t3 - .26756 * t2 + .06670 * t + .26688);
  return {x, y};
}
/** Sky chromaticity (x, y) in a direction [P99]. The Sun's zenith distance is held at the horizon once it sets (own choice; the fit is for a Sun above the horizon). */
export function skyChromaticity(theta: number, gamma: number, thetaSun: number, T = TURBIDITY) {
  const ts = Math.min(thetaSun, Math.PI / 2), c = coefficients(T), zenith = zenithChromaticity(ts, T);
  const x = zenith.x * perez(...c.x, theta, gamma) / perez(...c.x, 0, ts);
  const y = zenith.y * perez(...c.y, theta, gamma) / perez(...c.y, 0, ts);
  return {x, y};
}

/** Scotopic blue shift [J01]: below about 0.01 cd/m² colour fades to night blue (x = y = 0.25), full colour above about 4 cd/m². */
export function blueShift(x: number, y: number, luminance: number) {
  const l = Math.log10(Math.max(1e-9, luminance));
  const u = Math.max(0, Math.min(1, (l + 2) / 2.6)), s = u * u * (3 - 2 * u);
  return {x: .25 + s * (x - .25), y: .25 + s * (y - .25), Y: luminance * (.4468 * (1 - s) + s)};
}

const toSrgb = (c: number) => c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055;
/** xyY (Y 0–1) → sRGB 0–255 (IEC 61966-2-1 matrix and transfer curve). */
export function xyYToRgb(x: number, y: number, Y: number): Vec {
  const X = x * Y / y, Z = (1 - x - y) * Y / y;
  const r = 3.2406 * X - 1.5372 * Y - .4986 * Z, g = -.9689 * X + 1.8758 * Y + .0415 * Z, b = .0557 * X - .2040 * Y + 1.0570 * Z;
  return [r, g, b].map(v => 255 * toSrgb(Math.max(0, Math.min(1, v)))) as Vec;
}

/** Own display values, set with screenshots (blue hour, late twilight, full Moon, dark night). */
export const DISPLAY = {
  /** cd/m² multiplied before the blue shift (lower = bluer, darker twilight). */
  scale: .2,
  /** Logarithmic adaptation curve: exposure, steepness, cap. */
  exposure: 1.15, steepness: 2.2, cap: .22,
  /** The eye never adapts below this (cd/m²); keeps a dark night dark instead of stretching it. */
  adaptationFloor: .4,
  /** Saturation about the white point (P99's clear-sky chromaticity is pale on a screen). */
  saturation: 1.5,
  /** Sunset warmth: low sky towards the Sun turns orange, low sky opposite rose (P99 alone gives a yellow-green horizon). */
  warmth: .75, rose: .6,
  /** Blue hour: the high sky deepens towards blue around sunset (P99 holds it near white for a low Sun). */
  blueHour: .55,
};

const WHITE = {x: .3127, y: .329}, BLUE = {x: .2, y: .2}, ORANGE = {x: .53, y: .41}, ROSE = {x: .34, y: .29};
/** Own display adjustment of the chromaticity (see DISPLAY); weights fall off with altitude and angle from the Sun. */
export function displayChromaticity(x: number, y: number, altitude: number, gamma: number, sunAltitude: number) {
  const {saturation, warmth, rose, blueHour} = DISPLAY;
  x = WHITE.x + saturation * (x - WHITE.x); y = WHITE.y + saturation * (y - WHITE.y);
  // Strongest from a few degrees above sunset to nautical twilight.
  const phase = Math.max(0, Math.min(1, (sunAltitude + 11) / 5)) * Math.max(0, Math.min(1, (10 - sunAltitude) / 8));
  if (phase > 0) {
    const low = Math.exp(-Math.max(0, altitude) / 12);
    const towards = phase * warmth * Math.exp(-gamma / .7) * low;
    const opposite = phase * rose * Math.exp(-(Math.PI - gamma) / .9) * Math.exp(-Math.max(0, altitude) / 9);
    x += towards * (ORANGE.x - x) + opposite * (ROSE.x - x);
    y += towards * (ORANGE.y - y) + opposite * (ROSE.y - y);
  }
  const hour = Math.max(0, Math.min(1, (sunAltitude + 10) / 6)) * Math.max(0, Math.min(1, (12 - sunAltitude) / 10));
  if (hour > 0) {
    const high = blueHour * hour * (1 - Math.exp(-Math.max(0, altitude) / 18)) * (1 - Math.exp(-gamma / .5));
    x += high * (BLUE.x - x); y += high * (BLUE.y - y);
  }
  return {x, y};
}

/** Display luminance 0–cap from scaled luminance, adapted to the brightest sky (log curve as in the star model's adaptation). */
export function adaptedLuminance(Y: number, adaptation: number) {
  const {exposure, steepness, cap} = DISPLAY;
  return Math.min(cap, exposure * Math.log(1 + steepness * Y) / Math.log(1 + steepness * Math.max(DISPLAY.adaptationFloor * DISPLAY.scale, adaptation)));
}

/** Noxari's own night ground tone (the earlier navy look), under the sky's light: zenith → horizon. */
export function nightTone(altitude: number): Vec {
  const t = 1 - Math.min(1, Math.max(0, altitude) / 60);
  return [10 + 8 * t * t, 19 + 11 * t * t, 34 + 16 * t * t];
}

/** Sky colour for one direction. `adaptation` is the scaled brightest luminance of the sky (see SkyTable). */
export function skyColour(model: SkyModel, altitude: number, azimuth: number, nl: number, adaptation: number): Vec {
  const {theta, gamma, thetaSun} = model.sunGeometry(altitude, azimuth);
  const raw = skyChromaticity(theta, gamma, thetaSun);
  const chroma = displayChromaticity(raw.x, raw.y, altitude, gamma, model.lights.sun.altitude);
  const shifted = blueShift(chroma.x, chroma.y, nlToCandela(nl) * DISPLAY.scale);
  const light = xyYToRgb(shifted.x, shifted.y, adaptedLuminance(shifted.Y, adaptation));
  const base = nightTone(altitude);
  // The sky's light adds to the ground tone, so a dark night keeps Noxari's navy.
  return [Math.min(255, base[0] + light[0]), Math.min(255, base[1] + light[1]), Math.min(255, base[2] + light[2])];
}

/**
 * Milky Way strength left at this mean sky brightness (ratio to the dark zenith, mean over the visible
 * sky above the horizon). Own values, tuned like step 2A: dark night 1, a high quarter Moon about two
 * thirds, a high full Moon a faint trace; twilight fades it the same way.
 */
export const MILKY_WAY_THRESHOLD = 2.2, MILKY_WAY_SOFTNESS = 1.6;
export const milkyWayInSky = (meanRatio: number) => Math.min(1, (MILKY_WAY_THRESHOLD / Math.max(MILKY_WAY_THRESHOLD, meanRatio)) ** MILKY_WAY_SOFTNESS);
