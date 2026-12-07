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

describe('one star model (F-079 step 2b, B-024)', () => {
  it('reproduces the earlier 1× look in a dark sky', async () => {
    const {starModelAlpha, starModelRadius, starModelLimit} = await import('../src/starModel');
    const {stellarBrightness} = await import('../src/skyVisibility');
    const limit = starModelLimit(1);
    for (const m of [6.5, 6, 5, 4, 3, 2, 1]) expect(starModelAlpha(m, limit)).toBeCloseTo(.28 + .72 * stellarBrightness(m), 2);
    expect(starModelRadius(6.5, limit)).toBeCloseTo(.9);
    expect(starModelRadius(4, limit)).toBeCloseTo(1.5);
    expect(starModelRadius(2, limit)).toBeCloseTo(2.2);
  });
  it('keeps fainter stars dimmer and smaller at every zoom, and fades them in at the limit', async () => {
    const {starModelAlpha, starModelRadius, starModelLimit, drawnStarLimit} = await import('../src/starModel');
    for (const zoom of [1, 2, 3, 6, 20, 200]) {
      const limit = starModelLimit(zoom);
      let alpha = Infinity, radius = Infinity;
      for (let m = -1.5; m <= 13; m += .05) {
        const a = starModelAlpha(m, limit), r = starModelRadius(m, limit);
        expect(a).toBeLessThanOrEqual(alpha + 1e-12); expect(r).toBeLessThanOrEqual(radius + 1e-12);
        alpha = a; radius = r;
      }
      if (limit + .35 <= 12) expect(starModelAlpha(drawnStarLimit(limit), limit)).toBeCloseTo(0);
    }
  });
  it('gives about the same number of stars per screen area from 1× to 12× (no blanket at 3×)', async () => {
    const {starModelLimit} = await import('../src/starModel');
    // Noxari's own catalogue counts (HYG to V 6.5, binocular stars to V 8.5, Gaia to G 11 and G 12),
    // interpolated in log; per zoom doubling the screen holds 1/4 of the sky area.
    const table: [number, number][] = [[6.5, 8920], [7, 15596], [7.5, 25789], [8, 41485], [8.5, 61814], [11, 1245507], [12, 3086095]];
    const count = (m: number) => {
      const i = Math.max(1, Math.min(table.length - 1, table.findIndex(([x]) => x >= m)));
      const [m0, n0] = table[i - 1], [m1, n1] = table[i];
      return n0 * (n1 / n0) ** ((Math.min(m, 12) - m0) / (m1 - m0));
    };
    const density = (zoom: number) => count(starModelLimit(zoom)) / zoom ** 2;
    const values = [1, 2, 3, 4, 6, 8, 12].map(density);
    expect(Math.max(...values) / Math.min(...values)).toBeLessThan(2.5);
  });
  it('lets moonlight and the Moon in view lower the limit', async () => {
    const {starAdaptation, moonInView} = await import('../src/starModel');
    expect(starAdaptation(0, 1)).toBe(0);
    expect(starAdaptation(1, 0)).toBeCloseTo(1.5, 1);
    expect(starAdaptation(1, moonInView(2, 1))).toBeGreaterThan(starAdaptation(1, moonInView(80, 1)));
    expect(moonInView(80, 1)).toBe(0);
  });
  it('shares the curves with the GPU shader', async () => {
    const {STAR_MODEL_GLSL} = await import('../src/starModel');
    expect(STAR_MODEL_GLSL).toContain('float starAlphaAt(float x)');
    expect(STAR_MODEL_GLSL).toContain('float starRadiusAt(float x)');
  });
});
