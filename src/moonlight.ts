import {Body, Illumination} from 'astronomy-engine';
import {positionAt, type ObservingLocation} from './astronomy';

/**
 * F-079 step 2A (clean room, from docs/research/stellarium-sky.md section 5 point 3; no Stellarium
 * code read): the Milky Way fades in moonlight. This is a deliberately simple display estimate, not
 * a sky-brightness model: the Moon's light comes from its calculated magnitude (Astronomy Engine,
 * which already includes the phase), it counts fully once the Moon is about 10° up and not at all
 * below the horizon, and the band dims as 1 / (1 + k · light). It only changes how the band is drawn;
 * it never changes observing suggestions or thresholds.
 */
export const FULL_MOON_MAGNITUDE = -12.7;
/** Tuned by screenshots: a high quarter Moon leaves about two thirds of the band, a high full Moon
 * only a faint trace (about a sixth). */
export const MOONLIGHT_SENSITIVITY = 5;

/** Moonlight relative to a full Moon well above the horizon (0 = no Moon up). */
export function moonSkyLight(moonAltitude: number, moonMagnitude: number) {
  const t = Math.max(0, Math.min(1, (moonAltitude + 1) / 11));
  const height = t * t * (3 - 2 * t);
  return height * 10 ** (-.4 * (moonMagnitude - FULL_MOON_MAGNITUDE));
}

/** Share (0–1] of the Milky Way's normal strength left under this much moonlight. */
export const moonlitMilkyWay = (light: number) => 1 / (1 + MOONLIGHT_SENSITIVITY * Math.max(0, light));

export function milkyWayMoonFactor(time: Date, location: ObservingLocation) {
  return moonlitMilkyWay(moonSkyLight(positionAt(Body.Moon, time, location).altitude, Illumination(Body.Moon, time).mag));
}

/** F-079 step 2b: the Moon's place and light, shared by the Milky Way dimming and the star model's adaptation. */
export function moonState(time: Date, location: ObservingLocation) {
  const position = positionAt(Body.Moon, time, location), light = moonSkyLight(position.altitude, Illumination(Body.Moon, time).mag);
  return {altitude: position.altitude, azimuth: position.azimuth, light, milkyWay: moonlitMilkyWay(light)};
}

/** Angle (degrees) between the view centre and a sky direction. */
export function separationFromView(view: {heading: number; pitch: number}, altitude: number, azimuth: number) {
  const r = Math.PI / 180;
  const cos = Math.sin(view.pitch * r) * Math.sin(altitude * r) + Math.cos(view.pitch * r) * Math.cos(altitude * r) * Math.cos((view.heading - azimuth) * r);
  return Math.acos(Math.max(-1, Math.min(1, cos))) / r;
}
