import {describe, expect, it} from 'vitest';
import {DARK_ZENITH_NL, SkyModel, darkSky, milkyWayInSky, moonIlluminance, nlToMagnitude, scatteredLight, skyAdaptation, skyColour, twilightFade} from '../src/skyBrightness';

describe('Krisciunas and Schaefer (1991) moonlight model (F-079 step 2c)', () => {
  it('reproduces the paper\'s Table 2 (Moon at Z 60°, k 0.172)', () => {
    // Table 2 rows (phase angle → B_moon in nL for ρ = 5, 30, 60, 90, 120°); sky positions on the great circle through Moon and zenith.
    const table: [number, number[]][] = [[30, [7216, 1160, 530, 437, 818]], [60, [3364, 541, 247, 204, 381]], [90, [1351, 217, 99, 82, 153]], [120, [391, 63, 29, 24, 44]]];
    const rhos = [5, 30, 60, 90, 120], zenith = [55, 30, 0, 30, 60];
    for (const [alpha, row] of table) row.forEach((expected, i) => {
      const value = scatteredLight(moonIlluminance(alpha), 60, zenith[i], rhos[i], .172);
      expect(Math.abs(value / expected - 1)).toBeLessThan(.03);
    });
  });
  it('uses the paper\'s dark sky and magnitude conversion', () => {
    expect(nlToMagnitude(79)).toBeCloseTo(21.59, 1);
    expect(darkSky(0)).toBeCloseTo(DARK_ZENITH_NL);
    expect(darkSky(80)).toBeGreaterThan(darkSky(0));
  });
});

describe('sky in twilight, moonlight and night (F-079 step 2c)', () => {
  const night = {sun: {altitude: -30, azimuth: 0}, moon: {altitude: -20, azimuth: 180}, moonPhaseAngle: 0};
  it('is the dark sky at night and brighter towards the horizon', () => {
    const sky = new SkyModel(night);
    expect(sky.sample(90, 0).total / DARK_ZENITH_NL).toBeCloseTo(1, 2);
    expect(sky.sample(5, 0).total).toBeGreaterThan(sky.sample(60, 0).total);
  });
  it('brightens the whole sky by about 3–4 magnitudes under a high full Moon, most near the Moon', () => {
    const sky = new SkyModel({...night, moon: {altitude: 50, azimuth: 180}});
    const zenith = sky.sample(90, 0).total;
    expect(nlToMagnitude(DARK_ZENITH_NL) - nlToMagnitude(zenith)).toBeGreaterThan(2.5);
    expect(nlToMagnitude(DARK_ZENITH_NL) - nlToMagnitude(zenith)).toBeLessThan(4.5);
    expect(sky.sample(45, 180).total).toBeGreaterThan(sky.sample(45, 0).total);
  });
  it('darkens monotonically through twilight and is dark by about −18°', () => {
    let previous = Infinity;
    for (let h = 0; h >= -24; h -= .5) {
      const sky = new SkyModel({...night, sun: {altitude: h, azimuth: 270}});
      const value = sky.sample(90, 0).total;
      expect(value).toBeLessThanOrEqual(previous);
      previous = value;
    }
    const dusk = new SkyModel({...night, sun: {altitude: -18, azimuth: 270}}).sample(90, 0).total;
    expect(dusk / DARK_ZENITH_NL).toBeLessThan(1.5);
    expect(twilightFade(0)).toBe(0);
  });
  it('is continuous at sunset and brighter towards the Sun in twilight', () => {
    const before = new SkyModel({...night, sun: {altitude: .05, azimuth: 270}}).sample(60, 90).total;
    const after = new SkyModel({...night, sun: {altitude: -.05, azimuth: 270}}).sample(60, 90).total;
    expect(Math.abs(after / before - 1)).toBeLessThan(.15);
    const sky = new SkyModel({...night, sun: {altitude: -6, azimuth: 270}});
    expect(sky.sample(5, 270).total).toBeGreaterThan(sky.sample(5, 90).total);
  });
  it('keeps the navy night colour and gets bluer and lighter with brightness', () => {
    expect(skyColour(new SkyModel(night), 90, 0).map(Math.round)).toEqual([10, 19, 34]);
    const day = skyColour(new SkyModel({...night, sun: {altitude: 40, azimuth: 180}}), 70, 0);
    expect(day[2]).toBeGreaterThan(150);
    const dusk = new SkyModel({...night, sun: {altitude: -4, azimuth: 270}});
    const towards = skyColour(dusk, 3, 270), away = skyColour(dusk, 3, 90);
    expect(towards[0] - towards[2]).toBeGreaterThan(away[0] - away[2]);
  });
  it('turns sky brightness into fewer stars and a fainter Milky Way', () => {
    expect(skyAdaptation(1)).toBe(0);
    expect(skyAdaptation(16)).toBeCloseTo(1.5, 1);
    expect(milkyWayInSky(1)).toBe(1);
    expect(milkyWayInSky(30)).toBeLessThan(.2);
  });
});
