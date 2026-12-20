import {describe, expect, it} from 'vitest';
import {SkyModel, blueShift, extinction, milkyWayInSky, nlToCandela, nlToMagnitude, scatteringFunction, skyChromaticity, skyColour, xyYToRgb, zenithChromaticity, type SkyLights} from '../src/skyBrightness';

// Control values from docs/research/stellarium-sky.md section 3.10 (Stockholm, March 2026, sea level, 15 °C, 40 %).
const base: SkyLights = {sun: {altitude: -30, azimuth: 270}, moon: {altitude: -30, azimuth: 90}, moonMagnitude: -10, latitude: 59.3, month: 3, year: 2026};
/** The control values include Stellarium's own extra night tone (≈ 1 080 nL); Noxari does not add it. */
const EXTRA_TONE = nlToCandela(1080);
const zenith = (lights: SkyLights) => nlToCandela(new SkyModel(lights).sample(90, 0).total);

describe('Schaefer (1998) sky brightness (F-079 step 2c)', () => {
  it('gives the extinction of the control values', () => {
    expect(extinction(59.3, 3)).toBeCloseTo(.323, 2);
  });
  it('gives the dark zenith of the control values (≈ 83.8 nL, 21.5 mag/arcsec²)', () => {
    const nl = new SkyModel(base).sample(90, 0).total;
    expect(nl).toBeGreaterThan(80); expect(nl).toBeLessThan(88);
    expect(nlToMagnitude(nl)).toBeCloseTo(21.5, 1);
  });
  it('follows the twilight control table at the zenith', () => {
    for (const [h, value] of [[0, 1.6e2], [-3, 9.5], [-6, .58], [-9, .035 - EXTRA_TONE]] as const) {
      const ratio = zenith({...base, sun: {altitude: h, azimuth: 270}}) / value;
      expect(ratio).toBeGreaterThan(.85); expect(ratio).toBeLessThan(1.15);
    }
  });
  it('is brighter towards the Sun in twilight and darkens monotonically', () => {
    const sky = new SkyModel({...base, sun: {altitude: -6, azimuth: 270}});
    expect(sky.sample(10, 270).total).toBeGreaterThan(sky.sample(10, 90).total);
    let previous = Infinity;
    for (let h = 0; h >= -25; h -= .5) {
      const value = zenith({...base, sun: {altitude: h, azimuth: 270}});
      expect(value).toBeLessThanOrEqual(previous * 1.0001); previous = value;
    }
  });
  it('follows the full Moon control value (Moon 40° up, Sun −30°)', () => {
    const value = zenith({...base, moon: {altitude: 40, azimuth: 90}, moonMagnitude: -12.7});
    const ratio = value / (1.1e-2 - EXTRA_TONE);
    expect(ratio).toBeGreaterThan(.8); expect(ratio).toBeLessThan(1.2);
  });
  it('lets the Moon in gradually after moonrise', () => {
    const at = (altitude: number) => zenith({...base, moon: {altitude, azimuth: 90}, moonMagnitude: -12.7});
    expect(at(-1)).toBeCloseTo(at(-20), 8);
    expect(at(3)).toBeLessThan(at(12));
  });
  it('sums aureole, Mie and Rayleigh scattering', () => {
    expect(scatteringFunction(90)).toBeCloseTo(6.2e7 / 8100 + 10 ** (6.15 - 90 / 40) + 10 ** 5.36 * 1.06, -2);
    expect(scatteringFunction(5)).toBeGreaterThan(scatteringFunction(30));
  });
});

describe('sky colour (Preetham 1999, Jensen et al. 2001, own display values)', () => {
  it('matches the zenith chromaticity control values', () => {
    const at = (degrees: number, T: number) => zenithChromaticity(degrees * Math.PI / 180, T);
    expect(at(30, .96).x).toBeCloseTo(.250, 2); expect(at(30, .96).y).toBeCloseTo(.253, 2);
    expect(at(90, 2).x).toBeCloseTo(.283, 2); expect(at(90, 2).y).toBeCloseTo(.304, 2);
  });
  it('is the zenith chromaticity at the zenith', () => {
    const ts = 50 * Math.PI / 180, z = zenithChromaticity(ts), c = skyChromaticity(0, ts, ts);
    expect(c.x).toBeCloseTo(z.x, 6); expect(c.y).toBeCloseTo(z.y, 6);
  });
  it('shifts dim light to night blue and keeps bright light', () => {
    expect(blueShift(.4, .4, 1e-4)).toMatchObject({x: .25, y: .25});
    expect(blueShift(.4, .4, 10)).toMatchObject({x: .4, y: .4, Y: 10});
  });
  it('converts D65 white to neutral sRGB', () => {
    const [r, g, b] = xyYToRgb(.3127, .329, .5);
    expect(Math.abs(r - g)).toBeLessThan(2); expect(Math.abs(g - b)).toBeLessThan(2);
  });
  it('keeps the navy night, a blue day and an orange sunset horizon', () => {
    const colour = (lights: SkyLights, altitude: number, azimuth: number) => {
      const model = new SkyModel(lights), nl = model.sample(altitude, azimuth).total;
      return skyColour(model, altitude, azimuth, nl, nlToCandela(model.sample(5, lights.sun.azimuth).total) * .2);
    };
    const night = colour(base, 90, 0);
    expect(night[2]).toBeLessThan(45); expect(night[2]).toBeGreaterThan(night[0]);
    const day = colour({...base, sun: {altitude: 30, azimuth: 180}}, 80, 0);
    expect(day[2]).toBeGreaterThan(200); expect(day[2]).toBeGreaterThan(day[0] + 80);
    const sunset = colour({...base, sun: {altitude: -2, azimuth: 270}}, 3, 270);
    expect(sunset[0]).toBeGreaterThan(sunset[2] + 60);
  });
  it('fades the Milky Way with the mean sky brightness', () => {
    expect(milkyWayInSky(1)).toBe(1);
    expect(milkyWayInSky(5)).toBeLessThan(.5);
    expect(milkyWayInSky(60)).toBeLessThan(.01);
  });
});
