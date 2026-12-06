import {describe, expect, it} from 'vitest';
import {STAR_HALO, STAR_PROFILE_GLSL, starProfile, starReach} from '../src/starProfile';
import {milkyWayMoonFactor, moonSkyLight, moonlitMilkyWay} from '../src/moonlight';

describe('star disc with soft edge and faint halo (F-079 step 2A)', () => {
  it('is full inside, soft at the edge and only a faint halo outside', () => {
    expect(starProfile(0, 4, true)).toBe(1);
    expect(starProfile(4, 4, true)).toBeGreaterThan(.4);
    expect(starProfile(4, 4, true)).toBeLessThan(.65);
    expect(starProfile(7, 4, true)).toBeLessThan(STAR_HALO);
    expect(starProfile(7, 4, true)).toBeGreaterThan(0);
    expect(starProfile(starReach(4, true), 4, true)).toBe(0);
    expect(starProfile(3, 1.6, false)).toBe(0);
  });
  it('falls off monotonically, so the drawn star has no rings', () => {
    let previous = 2;
    for (let d = 0; d <= 16; d += .1) {
      const value = starProfile(d, 4, true);
      expect(value).toBeLessThanOrEqual(previous + 1e-12);
      previous = value;
    }
  });
  it('gives brighter (larger) stars more light in total', () => {
    const total = (radius: number, halo: boolean) => {
      let sum = 0;
      for (let y = -20; y <= 20; y += .25) for (let x = -20; x <= 20; x += .25) sum += starProfile(Math.hypot(x, y), radius, halo) * .0625;
      return sum;
    };
    const sizes = [[.8, false], [.9, false], [1.5, true], [2.2, true], [3, true]] as const;
    for (let i = 1; i < sizes.length; i++) expect(total(...sizes[i])).toBeGreaterThan(total(...sizes[i - 1]));
  });
  it('shares its constants with the GPU shader', () => {
    expect(STAR_PROFILE_GLSL).toContain(`${STAR_HALO}`);
    expect(STAR_PROFILE_GLSL).toContain('float starProfile(');
  });
});

describe('Milky Way in moonlight (F-079 step 2A)', () => {
  it('ignores a Moon below the horizon and counts a high one fully', () => {
    expect(moonSkyLight(-5, -12.7)).toBe(0);
    expect(moonSkyLight(40, -12.7)).toBeCloseTo(1);
    expect(moonSkyLight(5, -12.7)).toBeGreaterThan(0);
    expect(moonSkyLight(5, -12.7)).toBeLessThan(1);
  });
  it('leaves the band nearly untouched by a thin crescent and fades it in a full Moon', () => {
    expect(moonlitMilkyWay(0)).toBe(1);
    expect(moonlitMilkyWay(moonSkyLight(40, -7))).toBeGreaterThan(.95);
    const quarter = moonlitMilkyWay(moonSkyLight(40, -10.3)), full = moonlitMilkyWay(moonSkyLight(40, -12.7));
    expect(quarter).toBeGreaterThan(.4);
    expect(quarter).toBeLessThan(.75);
    expect(full).toBeLessThan(.2);
  });
  it('works from the real Moon for a time and place', () => {
    const stockholm = {latitude: 59.33, longitude: 18.07, name: 'Stockholm', timeZone: 'Europe/Stockholm'};
    // 2026-12-24 is near full Moon; at local midnight the Moon is high over Stockholm.
    const full = milkyWayMoonFactor(new Date('2026-12-23T23:00:00Z'), stockholm);
    // 2026-12-09 is near new Moon.
    const dark = milkyWayMoonFactor(new Date('2026-12-09T23:00:00Z'), stockholm);
    expect(full).toBeLessThan(.3);
    expect(dark).toBeGreaterThan(.95);
  });
});
